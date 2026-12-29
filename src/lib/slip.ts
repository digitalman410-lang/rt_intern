import fs from "node:fs/promises";
import path from "node:path";

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import sharp from "sharp";

import {
  EVENT,
  STATUS_LABELS,
  formatRwf,
  type SubmittedStatus,
} from "./constants";
import { getBrandLogo } from "./brand";
import type { RegistrationDoc } from "./models";
import { formatPhoneForDisplay } from "./phone";
import { absoluteAppUrl } from "./public-env";
import { departmentName } from "./schemas";

/**
 * PDF registration slip generated on demand (pdf-lib). Embeds the owner's logo
 * (converted to PNG with sharp when it is a WebP) and summarises the submitted
 * registration, payment verification state and admin decision.
 */

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 48;
const MARGIN_TOP = 44;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const LABEL_WIDTH = 162;

const COLOR = {
  primary: rgb(10 / 255, 79 / 255, 128 / 255),
  primarySoft: rgb(0.902, 0.945, 0.973),
  ink: rgb(20 / 255, 32 / 255, 43 / 255),
  muted: rgb(74 / 255, 90 / 255, 106 / 255),
  subtle: rgb(91 / 255, 107 / 255, 123 / 255),
  line: rgb(0.851, 0.886, 0.918),
  accent: rgb(1, 95 / 255, 0),
  success: rgb(6 / 255, 118 / 255, 71 / 255),
  successSoft: rgb(0.906, 0.965, 0.925),
  warning: rgb(138 / 255, 75 / 255, 8 / 255),
  warningSoft: rgb(1, 0.957, 0.898),
  danger: rgb(180 / 255, 35 / 255, 24 / 255),
  dangerSoft: rgb(0.992, 0.925, 0.918),
} as const;

let cachedLogoPng: Promise<Buffer | null> | null = null;

async function loadLogoPng(): Promise<Buffer | null> {
  const logo = getBrandLogo();
  if (!logo) return null;
  try {
    const filePath = path.join(process.cwd(), "public", logo.src.replace(/^\/+/, ""));
    const raw = await fs.readFile(filePath);
    if (logo.type === "image/png") return raw;
    return await sharp(raw).png().toBuffer();
  } catch {
    return null;
  }
}

function logoPng(): Promise<Buffer | null> {
  if (!cachedLogoPng) cachedLogoPng = loadLogoPng();
  return cachedLogoPng;
}

/** Replace characters outside printable WinAnsi/Latin-1 with safe ASCII. */
function pdfSafe(input: string | undefined | null): string {
  if (!input) return "";
  const normalized = input
    .normalize("NFC")
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u00A0/g, " ");
  let out = "";
  for (const ch of normalized) {
    const code = ch.codePointAt(0) ?? 63;
    if (ch === "\n" || ch === "\r" || ch === "\t") {
      out += " ";
    } else if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += ch;
    } else {
      out += "?";
    }
  }
  return out.replace(/\s+/g, " ").trim();
}

function wrapText(
  text: string,
  font: PDFFont,
  size: number,
  maxWidth: number,
): string[] {
  const safe = pdfSafe(text);
  if (!safe) return [""];
  const words = safe.split(" ");
  const lines: string[] = [];
  let current = "";

  const pushWord = (word: string) => {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
      return;
    }
    if (current) lines.push(current);
    current = "";
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      return;
    }
    // Long token: break it by characters.
    let chunk = "";
    for (const ch of word) {
      if (font.widthOfTextAtSize(chunk + ch, size) <= maxWidth) {
        chunk += ch;
      } else {
        if (chunk) lines.push(chunk);
        chunk = ch;
      }
    }
    current = chunk;
  };

  for (const word of words) pushWord(word);
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [""];
}

function formatDate(value: Date | string | undefined | null): string {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatIsoDate(iso: string | undefined): string {
  if (!iso) return "-";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : iso;
}

function genderDisplay(value: string): string {
  if (value === "GABO") return "Gabo / Male";
  if (value === "GORE") return "Gore / Female";
  return value || "-";
}

function statusDisplay(status: SubmittedStatus): string {
  const labels = STATUS_LABELS[status];
  return `${labels.rw} / ${labels.en}`;
}

function statusColors(status: SubmittedStatus): { text: RGB; fill: RGB } {
  switch (status) {
    case "APPROVED":
      return { text: COLOR.success, fill: COLOR.successSoft };
    case "REJECTED":
      return { text: COLOR.danger, fill: COLOR.dangerSoft };
    case "PAYMENT_SUBMITTED":
      return { text: COLOR.primary, fill: COLOR.primarySoft };
    case "AWAITING_PAYMENT":
    default:
      return { text: COLOR.warning, fill: COLOR.warningSoft };
  }
}

interface Fonts {
  regular: PDFFont;
  bold: PDFFont;
}

class SlipWriter {
  readonly doc: PDFDocument;
  readonly fonts: Fonts;
  page: PDFPage;
  y: number;

  constructor(doc: PDFDocument, fonts: Fonts, page: PDFPage) {
    this.doc = doc;
    this.fonts = fonts;
    this.page = page;
    this.y = PAGE_HEIGHT - MARGIN_TOP;
  }

  ensureSpace(height: number): void {
    if (this.y - height >= MARGIN_BOTTOM) return;
    this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.y = PAGE_HEIGHT - MARGIN_TOP;
  }

  text(
    value: string,
    x: number,
    y: number,
    options: { font?: PDFFont; size?: number; color?: RGB } = {},
  ): void {
    this.page.drawText(pdfSafe(value), {
      x,
      y,
      size: options.size ?? 10,
      font: options.font ?? this.fonts.regular,
      color: options.color ?? COLOR.ink,
    });
  }

  rightText(
    value: string,
    rightX: number,
    y: number,
    options: { font?: PDFFont; size?: number; color?: RGB } = {},
  ): void {
    const font = options.font ?? this.fonts.regular;
    const size = options.size ?? 10;
    const safe = pdfSafe(value);
    const width = font.widthOfTextAtSize(safe, size);
    this.page.drawText(safe, {
      x: rightX - width,
      y,
      size,
      font,
      color: options.color ?? COLOR.ink,
    });
  }

  line(fromX: number, toX: number, y: number, color: RGB = COLOR.line, thickness = 0.75): void {
    this.page.drawLine({
      start: { x: fromX, y },
      end: { x: toX, y },
      thickness,
      color,
    });
  }

  sectionTitle(title: string): void {
    this.ensureSpace(34);
    this.y -= 16;
    this.text(title.toUpperCase(), MARGIN_X, this.y, {
      font: this.fonts.bold,
      size: 8.5,
      color: COLOR.primary,
    });
    this.line(MARGIN_X, PAGE_WIDTH - MARGIN_X, this.y - 4);
    this.y -= 13;
  }

  row(label: string, value: string): void {
    const valueWidth = CONTENT_WIDTH - LABEL_WIDTH - 12;
    const labelLines = wrapText(label, this.fonts.regular, 8.5, LABEL_WIDTH);
    const valueLines = wrapText(value || "-", this.fonts.bold, 9.5, valueWidth);
    const lineHeight = 12;
    const height = Math.max(labelLines.length, valueLines.length) * lineHeight + 3;
    this.ensureSpace(height);

    labelLines.forEach((line, index) => {
      this.text(line, MARGIN_X, this.y - index * lineHeight, {
        size: 8.5,
        color: COLOR.subtle,
      });
    });
    valueLines.forEach((line, index) => {
      this.text(line, MARGIN_X + LABEL_WIDTH + 12, this.y - index * lineHeight, {
        font: this.fonts.bold,
        size: 9.5,
        color: COLOR.ink,
      });
    });
    this.y -= height;
  }

  paragraph(
    value: string,
    options: { size?: number; color?: RGB; font?: PDFFont; gap?: number; x?: number; width?: number } = {},
  ): void {
    const size = options.size ?? 9.5;
    const x = options.x ?? MARGIN_X;
    const width = options.width ?? CONTENT_WIDTH;
    const font = options.font ?? this.fonts.regular;
    const lines = wrapText(value, font, size, width);
    const lineHeight = size * 1.35;
    this.ensureSpace(lines.length * lineHeight + (options.gap ?? 0));
    for (const line of lines) {
      this.text(line, x, this.y, { font, size, color: options.color ?? COLOR.ink });
      this.y -= lineHeight;
    }
    if (options.gap) this.y -= options.gap;
  }
}

function paymentStatusLabel(doc: RegistrationDoc): string {
  if (doc.paymentVerified) return "Yemejwe / Verified";
  if (doc.status === "PAYMENT_SUBMITTED") return "Byatanzwe - birategereje igenzura / Submitted - awaiting verification";
  if (doc.payment?.rejectionReason) return "Icyemezo cyanenzwe / Proof rejected";
  if (doc.status === "REJECTED") return "Ntibyemejwe / Not verified";
  return "Ntibyatanzwe / Not submitted";
}

export async function generateRegistrationSlip(doc: RegistrationDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${doc.regNumber} - ${EVENT.code} Registration slip`);
  pdf.setAuthor(EVENT.organizer);
  pdf.setSubject(`${EVENT.name} - registration slip`);
  pdf.setCreator(`${EVENT.organizerShort} HSW-2027`);

  const fonts: Fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  };
  const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  const writer = new SlipWriter(pdf, fonts, page);
  const form = doc.form;

  /* ── Header: logo (never redrawn) + slip label ─────────────────────────── */
  let logoHeight = 0;
  try {
    const png = await logoPng();
    if (png) {
      const image = await pdf.embedPng(png);
      const maxWidth = 168;
      const maxHeight = 46;
      const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
      const width = image.width * scale;
      logoHeight = image.height * scale;
      page.drawImage(image, {
        x: MARGIN_X,
        y: writer.y - logoHeight,
        width,
        height: logoHeight,
      });
    }
  } catch {
    logoHeight = 0;
  }

  if (logoHeight === 0) {
    writer.text(EVENT.organizerShort, MARGIN_X, writer.y - 16, {
      font: fonts.bold,
      size: 20,
      color: COLOR.primary,
    });
    writer.text(EVENT.tagline, MARGIN_X, writer.y - 30, {
      size: 9,
      color: COLOR.muted,
    });
    logoHeight = 34;
  }

  writer.rightText(EVENT.code, PAGE_WIDTH - MARGIN_X, writer.y - 11, {
    font: fonts.bold,
    size: 11,
    color: COLOR.primary,
  });
  writer.rightText("Ifishi y'iyandikishwa / Registration slip", PAGE_WIDTH - MARGIN_X, writer.y - 25, {
    font: fonts.bold,
    size: 9.5,
    color: COLOR.ink,
  });
  writer.rightText(formatDate(new Date()), PAGE_WIDTH - MARGIN_X, writer.y - 37, {
    size: 8,
    color: COLOR.subtle,
  });

  writer.y -= Math.max(logoHeight, 40) + 12;
  writer.line(MARGIN_X, PAGE_WIDTH - MARGIN_X, writer.y);
  writer.y -= 20;

  /* ── Event block ───────────────────────────────────────────────────────── */
  writer.paragraph(EVENT.name, { font: fonts.bold, size: 16, color: COLOR.ink });
  writer.y -= 2;
  writer.paragraph(EVENT.eventLine, { size: 9.5, color: COLOR.muted });
  writer.paragraph(
    `${EVENT.location}  |  ${EVENT.organizer} (${EVENT.organizerShort})  |  ${EVENT.tagline}`,
    { size: 8.5, color: COLOR.subtle, gap: 10 },
  );

  /* ── Registration number + status box ──────────────────────────────────── */
  const boxHeight = 62;
  writer.ensureSpace(boxHeight + 10);
  const boxTop = writer.y;
  const boxBottom = boxTop - boxHeight;
  page.drawRectangle({
    x: MARGIN_X,
    y: boxBottom,
    width: CONTENT_WIDTH,
    height: boxHeight,
    color: COLOR.primarySoft,
  });
  page.drawRectangle({
    x: MARGIN_X,
    y: boxBottom,
    width: 4,
    height: boxHeight,
    color: COLOR.accent,
  });
  writer.text("NIMERO Y'IYANDIKISHWA / REGISTRATION NUMBER", MARGIN_X + 16, boxTop - 17, {
    font: fonts.bold,
    size: 7.5,
    color: COLOR.muted,
  });
  writer.text(doc.regNumber, MARGIN_X + 16, boxTop - 42, {
    font: fonts.bold,
    size: 22,
    color: COLOR.primary,
  });

  const colors = statusColors(doc.status);
  const badgeWidth = 168;
  const badgeX = PAGE_WIDTH - MARGIN_X - badgeWidth - 12;
  page.drawRectangle({
    x: badgeX,
    y: boxTop - 46,
    width: badgeWidth,
    height: 34,
    color: colors.fill,
    borderColor: colors.text,
    borderWidth: 0.5,
  });
  writer.rightText("STATUS", PAGE_WIDTH - MARGIN_X - 20, boxTop - 22, {
    font: fonts.bold,
    size: 7,
    color: COLOR.muted,
  });
  writer.rightText(STATUS_LABELS[doc.status].en, PAGE_WIDTH - MARGIN_X - 20, boxTop - 37, {
    font: fonts.bold,
    size: 10,
    color: colors.text,
  });
  writer.rightText(
    doc.paymentVerified ? "Payment verified / Byemejwe" : "Payment not verified",
    PAGE_WIDTH - MARGIN_X - 20,
    boxTop - 52,
    { size: 7.5, color: COLOR.muted },
  );
  writer.y = boxBottom - 4;

  /* ── Student ───────────────────────────────────────────────────────────── */
  writer.sectionTitle("Umunyeshuri / Student");
  writer.row("Amazina / Full name", form.fullName);
  writer.row("Telefone / Phone", formatPhoneForDisplay(form.phone));
  writer.row("Imeri / Email", form.email);
  writer.row("Aho utuye / Residence", form.residence);
  writer.row("Itariki y'amavuko / Date of birth", formatIsoDate(form.dateOfBirth));
  writer.row("Igitsina / Gender", genderDisplay(form.gender));

  /* ── Academic ──────────────────────────────────────────────────────────── */
  writer.sectionTitle("Amashuri / Academic");
  writer.row("Ishuri / School", form.schoolName);
  writer.row("Urwego / Level", form.level);
  writer.row("Option / Trade", form.option);
  writer.row("Umwaka w'amashuri / Academic year", form.academicYear);
  writer.row("Umurezi / Supervisor", `${form.supervisorName} (${formatPhoneForDisplay(form.supervisorPhone)})`);

  /* ── Department ────────────────────────────────────────────────────────── */
  writer.sectionTitle("Ishami / Department");
  writer.row("Ishami rya mbere / First choice", departmentName(form.preferredDepartment));
  writer.row(
    "Ishami rya kabiri / Second choice",
    form.secondDepartment ? departmentName(form.secondDepartment) : "Nta rindi / None",
  );
  if (doc.departmentAssigned) {
    writer.row("Ishami ryatanzwe / Assigned department", departmentName(doc.departmentAssigned));
  }

  /* ── Payment ───────────────────────────────────────────────────────────── */
  writer.sectionTitle("Kwishyura / Payment");
  writer.row("Amafaranga / Fee", formatRwf(doc.feeRwf ?? EVENT.feeRwf));
  writer.row("Uburyo / Method", "Mobile Money (MoMo)");
  writer.row("Icyemezo / Payment status", paymentStatusLabel(doc));
  if (doc.payment?.transactionId) {
    writer.row("Transaction ID", doc.payment.transactionId);
  }
  if (doc.payment?.submittedAt) {
    writer.row("Byatanzwe / Proof submitted", formatDate(doc.payment.submittedAt));
  }
  if (doc.payment?.rejectionReason) {
    writer.row("Impamvu / Proof rejection reason", doc.payment.rejectionReason);
  }

  /* ── Decision ──────────────────────────────────────────────────────────── */
  writer.sectionTitle("Icyemezo / Decision");
  writer.row("Status", statusDisplay(doc.status));
  if (doc.approvedAt) writer.row("Byemejwe / Approved at", formatDate(doc.approvedAt));
  if (doc.rejectedAt) writer.row("Byanzwe / Rejected at", formatDate(doc.rejectedAt));
  if (doc.rejectionReason) writer.row("Impamvu / Rejection reason", doc.rejectionReason);
  if (doc.representative) writer.row("Uhagarariye RTGroup / Representative", doc.representative);
  if (doc.adminSignature) writer.row("Umukono / Signature", doc.adminSignature);

  /* ── Notice + footer ───────────────────────────────────────────────────── */
  writer.y -= 14;
  writer.ensureSpace(70);
  writer.line(MARGIN_X, PAGE_WIDTH - MARGIN_X, writer.y);
  writer.y -= 13;
  const notice =
    doc.status === "APPROVED" && doc.paymentVerified
      ? "Iyi ifishi yemejwe. Yerekana ku munsi wa HSW-2027. / This registration is approved. Present this slip at HSW-2027."
      : doc.status === "REJECTED"
        ? "Iyi yandikishwa yanzwe. Vugana na RTGroup ubashe kubona amakuru. / This registration was rejected. Contact RTGroup for details."
        : "Iyi ifishi yerekana ko ifishi yawe yatanzwe. Kwishyura kugomba kwemezwa mbere yuko winjira. / This slip confirms your form was submitted. Payment must be verified before admission.";
  writer.paragraph(notice, { size: 8.5, color: COLOR.muted, gap: 10 });

  const appUrl = absoluteAppUrl("/status");
  const footerBits = [
    `${EVENT.code}  |  ${EVENT.organizer} (${EVENT.organizerShort})  |  ${EVENT.location}`,
    appUrl ? `Status: ${appUrl}` : EVENT.tagline,
  ];
  for (const bit of footerBits) {
    writer.paragraph(bit, { size: 7.5, color: COLOR.subtle });
  }

  return pdf.save();
}
