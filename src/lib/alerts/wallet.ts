const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function decodeBase58(s: string): Uint8Array | null {
  if (!s) return null;
  const bytes: number[] = [0];
  for (const ch of s) {
    let carry = ALPHABET.indexOf(ch);
    if (carry < 0) return null;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }
  let zeros = 0;
  while (zeros < s.length && s[zeros] === "1") zeros++;
  const trimmed = bytes.reverse();
  while (trimmed.length > 1 && trimmed[0] === 0) trimmed.shift();
  const body = trimmed.length === 1 && trimmed[0] === 0 ? [] : trimmed;
  return Uint8Array.from([...new Array(zeros).fill(0), ...body]);
}

export function isWalletAddress(s: string): boolean {
  if (s.length < 32 || s.length > 44) return false;
  return decodeBase58(s)?.length === 32;
}
