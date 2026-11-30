export type MatchCandidate = {
  id: string;
  score: number;
};

export const MAX_MATCH_CANDIDATES = 3;

export function selectTopCandidates<
  T extends MatchCandidate
>(
  candidates: readonly T[]
): T[] {

  const unique = new Map<string, T>();

  for (const candidate of candidates) {

    if (
      typeof candidate.id !== 'string' ||
      !candidate.id.trim() ||
      !Number.isFinite(candidate.score) ||
      candidate.score < 0 ||
      candidate.score > 1
    ) {
      continue;
    }

    const existing = unique.get(candidate.id);

    if (
      !existing ||
      candidate.score > existing.score
    ) {
      unique.set(
        candidate.id,
        candidate
      );
    }
  }

  return [...unique.values()]
    .sort((a,b) => {

      if (a.score !== b.score) {
        return b.score-a.score;
      }

      return a.id < b.id
        ? -1
        : a.id > b.id
          ? 1
          : 0;
    })
    .slice(0,MAX_MATCH_CANDIDATES);
}
