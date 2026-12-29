/**
 * Rwandan phone number helpers.
 * Accepted inputs: 07[2389]XXXXXXX or +2507[2389]XXXXXXX (spaces/dashes allowed).
 * Stored format:   +2507[2389]XXXXXXX
 */

const LOCAL_PATTERN = /^07[2389]\d{7}$/;
const NORMALIZED_PATTERN = /^\+2507[2389]\d{7}$/;

export function cleanPhoneInput(input: string): string {
  return input.trim().replace(/[\s\-().]/g, "");
}

/** Returns the E.164-style +250 number, or null when the input is not valid. */
export function normalizePhone(input: string): string | null {
  const cleaned = cleanPhoneInput(input);
  if (LOCAL_PATTERN.test(cleaned)) return `+250${cleaned.slice(1)}`;
  if (NORMALIZED_PATTERN.test(cleaned)) return cleaned;
  return null;
}

export function isValidPhone(input: string): boolean {
  return normalizePhone(input) !== null;
}

/** Display helper: +250788123456 -> 0788 123 456 */
export function formatPhoneForDisplay(phone: string | null | undefined): string {
  if (!phone) return "";
  const match = /^\+250(7[2389]\d)(\d{3})(\d{3})$/.exec(phone);
  if (!match) return phone;
  return `0${match[1]} ${match[2]} ${match[3]}`;
}
