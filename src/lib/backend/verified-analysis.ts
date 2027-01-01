import {
  buildComparisonPlan,
  type Entry,
  type MedicationSource,
  type ComparisonType
} from './analysis-engine-v3.mjs';
import {
  verifiedInteractionLevel,
  summarizeVerifiedRisk,
  type VerifiedInteraction,
  type RiskLevel
} from './verified-risk-policy';

export type VerifiedEntry = Entry & {
  identityVerified: boolean;
  mappingVerified: boolean;
};

function entryVerified(entry: VerifiedEntry) {
  return Boolean(
    entry.ingredientId &&
    entry.targetId &&
    entry.identityVerified &&
    entry.mappingVerified
  );
}

export function evaluateVerifiedAnalysis(
  entries: readonly VerifiedEntry[],
  interactions: ReadonlyMap<string, VerifiedInteraction>,
  version: { id: string; status: string }
) {
  const plan = buildComparisonPlan([...entries]);
  const unresolvedItems = new Set<string>();
  const pairLevels: RiskLevel[] = [];
  const duplicateLevels: RiskLevel[] = [];

  for (const entry of entries) {
    if (!entryVerified(entry)) unresolvedItems.add(entry.itemId);
  }

  const pairs = plan.pairs.map(pair => {
    const a = entries.find(entry =>
      entry.itemId === pair.itemAId &&
      entry.ingredientId === pair.ingredientAId
    );
    const b = entries.find(entry =>
      entry.itemId === pair.itemBId &&
      entry.ingredientId === pair.ingredientBId
    );
    const hit = pair.targetAId && pair.targetBId && pair.targetAId !== pair.targetBId
      ? interactions.get(JSON.stringify([pair.targetAId, pair.targetBId].sort())) ?? null
      : null;
    const level = a && b && pair.targetAId && pair.targetBId && pair.targetAId !== pair.targetBId
      ? verifiedInteractionLevel(hit, {
          ingredientAId: pair.targetAId,
          ingredientBId: pair.targetBId,
          dataVersionId: version.id,
          publicationStatus: version.status,
          mappingVerified: entryVerified(a) && entryVerified(b)
        })
      : 'UNKNOWN';

    pairLevels.push(level);
    return {
      ...pair,
      interactionId: hit?.id ?? null,
      level
    };
  });

  const duplicates = plan.duplicates.map(duplicate => {
    const a = entries.find(entry =>
      entry.itemId === duplicate.sourceA.itemId &&
      entry.ingredientId === duplicate.ingredientAId
    );
    const b = entries.find(entry =>
      entry.itemId === duplicate.sourceB.itemId &&
      entry.ingredientId === duplicate.ingredientBId
    );
    const level: RiskLevel =
      version.status === 'PUBLISHED' &&
      a && b &&
      entryVerified(a) && entryVerified(b)
        ? 'YELLOW'
        : 'UNKNOWN';
    duplicateLevels.push(level);
    return { ...duplicate, level };
  });

  const summary = summarizeVerifiedRisk(
    pairLevels,
    duplicateLevels,
    unresolvedItems.size
  );

  return {
    ...summary,
    totalIngredients: plan.groups.length,
    unresolvedItemIds: [...unresolvedItems],
    pairs,
    duplicates,
    clinicalVerified: summary.fullyAssessed
  };
}
