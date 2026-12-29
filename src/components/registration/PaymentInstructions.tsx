"use client";

import { useState } from "react";

import { Bi } from "@/components/i18n/Bi";
import { formatRwf } from "@/lib/constants";
import { getMissingPublicEnv, publicEnv } from "@/lib/public-env";

import { cardClass } from "./ui";

/**
 * Manual Mobile Money instructions: 31,000 RWF to the configured MoMo code.
 * Shows a clear setup error when NEXT_PUBLIC_MOMO_CODE / NEXT_PUBLIC_MOMO_NAME
 * were not provided at build time.
 */
export function PaymentInstructions({
  regNumber,
  feeRwf,
}: {
  regNumber: string;
  feeRwf: number;
}) {
  const [copied, setCopied] = useState(false);
  const missing = getMissingPublicEnv(["momoCode", "momoName"]);
  const momoCode = publicEnv.momoCode;
  const momoName = publicEnv.momoName;
  const configured = missing.length === 0;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(momoCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable (e.g. insecure context): the code stays visible.
    }
  }

  return (
    <section className={cardClass} aria-labelledby="payment-instructions-heading">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 id="payment-instructions-heading" className="text-base font-bold leading-snug text-ink">
          <Bi rw="Kwishyura kuri Mobile Money" en="Pay via Mobile Money" />
        </h2>
        <p className="text-lg font-bold tracking-tight text-primary">{formatRwf(feeRwf)}</p>
      </div>

      {configured ? (
        <>
          <dl className="mt-4 space-y-3 border-t border-line pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-medium leading-relaxed text-subtle">
                <Bi rw="Kode ya MoMo" en="MoMo code" />
              </dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="text-base font-bold tracking-wide text-ink">{momoCode}</span>
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex min-h-11 items-center rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-primary transition-colors duration-150 hover:bg-canvas active:bg-line/40"
                >
                  {copied ? (
                    <Bi rw="Byandukuwe" en="Copied" />
                  ) : (
                    <Bi rw="Koporora" en="Copy" />
                  )}
                </button>
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-xs font-medium leading-relaxed text-subtle">
                <Bi rw="Izina rya konti" en="Account name" />
              </dt>
              <dd className="text-sm font-semibold text-ink">{momoName}</dd>
            </div>
          </dl>

          <ol className="mt-4 list-decimal space-y-2 border-t border-line pt-3 pl-5 text-[0.8125rem] leading-relaxed text-muted marker:font-semibold marker:text-primary">
            <li>
              <Bi
                rw="Koresha Mobile Money (MTN MoMo cyangwa Airtel Money) uhitamo kohereza amafaranga."
                en="Open your Mobile Money menu (MTN MoMo or Airtel Money) and choose Send Money."
              />
            </li>
            <li>
              <Bi
                rw={`Ohereza ${formatRwf(feeRwf)} kuri kode ${momoCode} (${momoName}).`}
                en={`Send ${formatRwf(feeRwf)} to code ${momoCode} (${momoName}).`}
              />
            </li>
            <li>
              <Bi
                rw={`Niba bishoboka, andika ${regNumber} nka reference y'ubwishyu.`}
                en={`If possible, use ${regNumber} as the payment reference.`}
              />
            </li>
            <li>
              <Bi
                rw="Bika ubutumwa cyangwa screenshot y'icyemezo cy'ubwishyu, hanyuma uyishyire hepfo."
                en="Keep the confirmation SMS or screenshot, then upload it below."
              />
            </li>
          </ol>
        </>
      ) : (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-warning/40 bg-warning-soft p-3.5"
        >
          <p className="text-sm font-semibold text-warning">
            <Bi rw="Sisitemu ntabwo yiteguye" en="Setup required" />
          </p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed text-ink">
            <Bi
              rw="Amabwiriza yo kwishyura ntashobora kwerekana kode ya MoMo kuko ibyifuzo bikurikira bitarashyirwaho:"
              en="Payment instructions cannot show the MoMo code because these build-time variables are missing:"
            />{" "}
            <code className="break-all font-semibold">{missing.join(", ")}</code>.{" "}
            <Bi
              rw="Saba umuyobozi kuyishyira mu .env.local hanyuma asubire yubake."
              en="Ask the administrator to set them in .env.local and rebuild."
            />
          </p>
        </div>
      )}
    </section>
  );
}
