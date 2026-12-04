// Task 4.1 — cosine distance in [0, 2]; zero vectors are maximally distant (1).
export function cosineDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length) {
    throw new Error(`cosineDistance: vector lengths differ (${a.length} vs ${b.length})`);
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    magA += a[i]! * a[i]!;
    magB += b[i]! * b[i]!;
  }
  if (magA === 0 || magB === 0) return 1;
  const d = 1 - dot / (Math.sqrt(magA) * Math.sqrt(magB));
  return Math.min(2, Math.max(0, d)); // clamp float drift
}
