/**
 * barcodeLabel.sm -> "is this unit Silk Certified?"
 *
 * `sm` is a plain string in the ERP and is '' (the schema default) on every unit
 * that is not silk-marked, so "has the field" really means "has a value".
 * Explicit negatives some operators type (No / N / 0 / false / NA …) are not
 * certification either.
 */
const NOT_CERTIFIED = new Set(["", "no", "n", "0", "false", "na", "n/a", "nil", "none", "null", "-"]);

export function isSilkCertified(sm: unknown): boolean {
  if (sm == null) return false;
  if (typeof sm === "boolean") return sm;
  const text = String(sm).trim().toLowerCase();
  return !NOT_CERTIFIED.has(text);
}
