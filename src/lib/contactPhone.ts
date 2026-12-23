/**
 * A mobile number for a trip's operator (23 Dec 2026): any country's, since
 * visitors book trips too. A Saudi one may be typed as people do (05…); any
 * other needs its country code, or it would be read as another country's.
 * Returns "+9665…", or null when it can't be a number. The API reads it the same way.
 */
export function contactPhone(typed: string): string | null {
  const latin = typed
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
  const plain = latin.replace(/[\s().\-\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  const saudi = /^(?:0|\+?966|00966)?(5\d{8})$/.exec(plain);
  if (saudi) return `+966${saudi[1]}`;
  const abroad = /^(?:\+|00)([1-9]\d{7,14})$/.exec(plain);
  return abroad && !abroad[1].startsWith("966") ? `+${abroad[1]}` : null;
}
