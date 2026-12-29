/**
 * Bilingual inline label: Kinyarwanda first, English second, each marked with
 * its own `lang` attribute for screen readers.
 */
export function Bi({ rw, en }: { rw: string; en: string }) {
  return (
    <>
      <span lang="rw">{rw}</span>
      <span aria-hidden="true" className="mx-1 opacity-70">
        /
      </span>
      <span lang="en">{en}</span>
    </>
  );
}
