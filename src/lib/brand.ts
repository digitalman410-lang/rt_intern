import fs from "node:fs";
import path from "node:path";

/** Accepted owner-provided logo files, in order of preference. */
export const BRAND_LOGO_CANDIDATES = [
  { file: "logo.png", type: "image/png" },
  { file: "logo.webp", type: "image/webp" },
] as const;

export interface BrandLogo {
  /** Public URL of the owner-provided logo file. */
  src: string;
  /** MIME type of the file (for favicon metadata). */
  type: string;
}

/**
 * Resolve the owner-provided brand logo from `public/logo/` (server only).
 * The PNG at `public/logo/logo.png` is preferred; a `logo.webp` placed there
 * by the owner is used as-is too (never redrawn or recolored). Checked at
 * build/request time so we never render a broken image or favicon link while
 * no file is present; the typographic fallback is used instead. Rebuild after
 * adding or replacing the file.
 */
export function getBrandLogo(): BrandLogo | null {
  for (const candidate of BRAND_LOGO_CANDIDATES) {
    try {
      const file = path.join(process.cwd(), "public", "logo", candidate.file);
      const stat = fs.statSync(file);
      if (stat.isFile() && stat.size > 0) {
        return { src: `/logo/${candidate.file}`, type: candidate.type };
      }
    } catch {
      // Candidate missing: try the next accepted format.
    }
  }
  return null;
}

/** True when an owner-provided brand logo file exists. */
export function hasBrandLogo(): boolean {
  return getBrandLogo() !== null;
}
