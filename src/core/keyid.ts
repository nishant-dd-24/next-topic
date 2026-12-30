/** The first six characters of the SHA-256 of the question, a line feed, and the key points joined by "; ". */
export async function keyId(ask: string, key: readonly string[]): Promise<string> {
  await Promise.resolve();
  throw new Error('STEP 07: write this' + ask + key.join());
}
