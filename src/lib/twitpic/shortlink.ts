/**
 * Tiny share links: a video's numeric X id written in base 62, so
 * /v/1866392615822012801 becomes /s/2dS64DIYqS5. No database: the code is the id.
 */
const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const BASE = BigInt(ALPHABET.length);

export function encodeId(id: string): string | null {
  if (!/^\d{1,20}$/.test(id)) return null;
  let n = BigInt(id);
  if (n === 0n) return "0";
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % BASE)] + out;
    n /= BASE;
  }
  return out;
}

export function decodeCode(code: string): string | null {
  if (!/^[0-9a-zA-Z]{1,12}$/.test(code)) return null;
  let n = 0n;
  for (const ch of code) n = n * BASE + BigInt(ALPHABET.indexOf(ch));
  const id = n.toString();
  return id.length <= 20 ? id : null;
}

/** The tiny link for a video id on this site (falls back to the long link for odd ids). */
export function tinyPath(id: string): string {
  const code = encodeId(id);
  return code ? `/s/${code}` : `/v/${id}`;
}
