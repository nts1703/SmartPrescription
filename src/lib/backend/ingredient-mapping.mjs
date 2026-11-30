// Candidate mapping selection.
// This does not establish clinical equivalence.

export function buildMappingIndex(rows) {
  const index = new Map();

  for (const row of rows) {

    if (!row.sourceIngredientId ||
        !row.targetIngredientId ||
        row.sourceIngredientId ===
          row.targetIngredientId) {
      continue;
    }

    if (![
      'UNREVIEWED',
      'NEEDS_REVIEW',
      'VERIFIED'
    ].includes(row.reviewStatus)) {
      continue;
    }

    if (
      row.reviewStatus === 'VERIFIED' &&
      (!row.reviewedById || !row.reviewedAt)
    ) {
      continue;
    }

    const targets =
      index.get(row.sourceIngredientId) ??
      new Set();

    targets.add(row.targetIngredientId);

    index.set(
      row.sourceIngredientId,
      targets
    );
  }

  return index;
}

export function selectMapping(index, sourceId) {
  const candidates = index.get(sourceId);

  if (!candidates || candidates.size !== 1) {
    return null;
  }

  return [...candidates][0];
}
