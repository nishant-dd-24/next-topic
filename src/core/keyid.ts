const encoder = new TextEncoder();

/** The first six characters of the SHA-256 of the question, a line feed, and the key points joined by "; ". */
export async function keyId(ask: string, key: readonly string[]): Promise<string> {
  const bytes = encoder.encode(ask + '\n' + key.join('; '));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest.subarray(0, 3), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
