import { MAX_FORM_STEP } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * Five-segment progress bar shown above the form.
 * Completed segments are navy, the current segment is the sparing orange
 * accent, and upcoming segments are neutral. The step count is also written
 * out so progress never depends on color alone.
 */
export function FormProgress({ step }: { step: number }) {
  const steps = Array.from({ length: MAX_FORM_STEP }, (_, index) => index + 1);

  return (
    <div role="group" aria-label="Intambwe z'ifishi / Form progress">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="whitespace-nowrap text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
          HSW-2027
        </p>
        <p className="whitespace-nowrap text-[0.6875rem] font-semibold text-muted">
          <span lang="rw">
            Intambwe {step} kuri {MAX_FORM_STEP}
          </span>
          <span aria-hidden="true" className="mx-1 opacity-70">
            /
          </span>
          <span lang="en">
            Step {step} of {MAX_FORM_STEP}
          </span>
        </p>
      </div>
      <ol className="mt-2 grid grid-cols-5 gap-1.5" aria-hidden="true">
        {steps.map((item) => (
          <li
            key={item}
            className={cn(
              "h-2 rounded-full transition-colors duration-200",
              item < step
                ? "bg-primary"
                : item === step
                  ? "bg-accent"
                  : "bg-line",
            )}
          />
        ))}
      </ol>
    </div>
  );
}
