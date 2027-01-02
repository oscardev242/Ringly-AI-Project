// Shared display formatter for E.164 numbers — AU is the primary format
// (mobile "04XX XXX XXX", landline "0X XXXX XXXX"); US/NANP is kept for any
// already-connected legacy US number ("(XXX) XXX-XXXX"). Falls through to
// the raw E.164 string for anything else rather than guessing.
export function formatPhoneNumber(e164: string): string {
  const au = e164.match(/^\+61(\d{9})$/);
  if (au) {
    const digits = `0${au[1]}`; // restore the trunk "0", 10 digits total
    if (digits[1] === "4") {
      // Mobile: 0412 345 678
      return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 10)}`;
    }
    // Landline: 03 9123 4567
    return `${digits.slice(0, 2)} ${digits.slice(2, 6)} ${digits.slice(6, 10)}`;
  }
  const us = e164.match(/^\+1(\d{3})(\d{3})(\d{4})$/);
  if (us) return `(${us[1]}) ${us[2]}-${us[3]}`;
  return e164;
}
