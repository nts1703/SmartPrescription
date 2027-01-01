// Candidate screening engine V3.3.
// Missing or unverified data never implies clinical safety.

export function candidateLevel(hit) {
  if (!hit) return 'UNKNOWN';

  if (![ 'UNREVIEWED', 'NEEDS_REVIEW', 'VERIFIED' ].includes(hit.reviewStatus)) {
    return 'UNKNOWN';
  }

  if (hit.evidence !== 'INTERACTION_FOUND') return 'UNKNOWN';
  if (typeof hit.sourceLocator !== 'string' || !hit.sourceLocator.trim()) return 'UNKNOWN';
  if (!hit.source || typeof hit.source.name !== 'string' || !hit.source.name.trim()) return 'UNKNOWN';

  const severity = String(hit.sourceSeverity ?? '').trim().toLowerCase();
  const expected = new Map([
    ['major', 'RED'],
    ['moderate', 'YELLOW'],
    ['minor', 'YELLOW']
  ]);
  const level = expected.get(severity);
  return level && hit.level === level ? level : 'UNKNOWN';
}

function sourceFor(entry) {
  return {
    source: entry.source === 'EXISTING' ? 'EXISTING' : 'NEW',
    itemId: entry.itemId,
    medicationName: entry.medicationName ?? entry.name,
    prescriptionId: entry.prescriptionId ?? null,
    prescribedAt: entry.prescribedAt ?? null
  };
}

function comparisonType(a, b) {
  if (a.source === 'EXISTING' && b.source === 'EXISTING') return 'EXISTING_VS_EXISTING';
  if (a.source !== b.source) return 'NEW_VS_EXISTING';
  return 'WITHIN_NEW';
}

function pairMetadata(a, b) {
  const sourceA = sourceFor(a);
  const sourceB = sourceFor(b);
  return {
    comparisonType: comparisonType(a, b),
    sourceA,
    sourceB,
    sources: [sourceA, sourceB],
    affectedItems: [...new Set([a.itemId, b.itemId])]
  };
}

export function buildComparisonPlan(entries) {
  const targetsBySource = new Map();
  for (const entry of entries) {
    if (!entry.ingredientId || !entry.targetId) continue;
    const targets = targetsBySource.get(entry.ingredientId) ?? new Set();
    targets.add(entry.targetId);
    targetsBySource.set(entry.ingredientId, targets);
  }

  const canonicalKey = entry => {
    const targets = targetsBySource.get(entry.ingredientId);
    return entry.targetId && targets?.size === 1
      ? `target:${entry.targetId}`
      : `source:${entry.ingredientId}`;
  };
  const byCanonicalIngredient = new Map();
  for (const entry of entries) {
    if (!entry.ingredientId) continue;
    const key = canonicalKey(entry);
    const group = byCanonicalIngredient.get(key) ?? [];
    group.push(entry);
    byCanonicalIngredient.set(key, group);
  }

  const groups = [...byCanonicalIngredient.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, group]) => {
      const targets = new Set(group.map(entry => entry.targetId).filter(Boolean));
      const targetId = targets.size === 1 && group.every(entry => entry.targetId === [...targets][0])
        ? [...targets][0]
        : null;
      return { key, entries: group, targetId };
    });

  const pairs = [];
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      for (const a of groups[i].entries) {
        for (const b of groups[j].entries) {
          pairs.push({
            ingredientAId: a.ingredientId,
            ingredientBId: b.ingredientId,
            ingredientAName: a.name,
            ingredientBName: b.name,
            targetAId: groups[i].targetId,
            targetBId: groups[j].targetId,
            itemAId: a.itemId,
            itemBId: b.itemId,
            ...pairMetadata(a, b)
          });
        }
      }
    }
  }

  const duplicates = [];
  for (const group of groups) {
    for (let i = 0; i < group.entries.length; i++) {
      for (let j = i + 1; j < group.entries.length; j++) {
        const a = group.entries[i];
        const b = group.entries[j];
        if (a.itemId === b.itemId) continue;
        duplicates.push({
          ingredientId: group.targetId ?? a.ingredientId,
          ingredientAId:a.ingredientId,
          ingredientBId:b.ingredientId,
          ingredientNameA: a.name,
          ingredientNameB: b.name,
          ...pairMetadata(a, b)
        });
      }
    }
  }

  return { groups, pairs, duplicates };
}

export function screen(entries, interactions) {
  const plan = buildComparisonPlan(entries);
  const alerts = [];
  const rank = { UNKNOWN: 0, GREEN: 1, YELLOW: 2, RED: 3 };
  let candidatePairs = 0;
  let unknownPairs = 0;
  let highestLevel = 'UNKNOWN';

  for (const entry of entries) {
    if (!entry.ingredientId) {
      const source = sourceFor(entry);
      alerts.push({
        type: 'UNKNOWN_DRUG',
        level: 'UNKNOWN',
        title: 'Chưa đủ thông tin thành phần: ' + source.medicationName,
        affectedItems: [entry.itemId],
        comparisonType: null,
        sources: [source],
        evidenceSnapshot: { candidate: true, clinicalVerified: false, sources: [source] }
      });
    }
  }

  for (const duplicate of plan.duplicates) {
    alerts.push({
      type: 'DUPLICATE_INGREDIENT',
      level: 'UNKNOWN',
      title: `Nghi trùng hoạt chất: ${duplicate.ingredientNameA} / ${duplicate.ingredientNameB}`,
      affectedItems: duplicate.affectedItems,
      comparisonType: duplicate.comparisonType,
      sources: duplicate.sources,
      evidenceSnapshot: {
        candidate: true,
        clinicalVerified: false,
        comparisonType: duplicate.comparisonType,
        sources: duplicate.sources
      }
    });
  }

  const checkedPairs = plan.pairs.map(pair => {
    const a = pair.targetAId;
    const b = pair.targetBId;
    const hit = a && b && a !== b
      ? interactions.get(JSON.stringify([a, b].sort()))
      : null;
    const level = candidateLevel(hit);
    if (level === 'UNKNOWN') {
      unknownPairs++;
    } else {
      candidatePairs++;
      if (rank[level] > rank[highestLevel]) highestLevel = level;
      alerts.push({
        type: 'INTERACTION',
        level,
        title: `Tương tác ứng viên: ${pair.ingredientAName} - ${pair.ingredientBName}`,
        interactionId: hit.id,
        affectedItems: pair.affectedItems,
        comparisonType: pair.comparisonType,
        sources: pair.sources,
        evidenceSnapshot: {
          candidate: true,
          clinicalVerified: false,
          candidateLevel: level,
          sourceLevel: hit.level,
          sourceSeverity: hit.sourceSeverity ?? null,
          reviewStatus: hit.reviewStatus ?? null,
          reviewedAt: hit.reviewedAt ? new Date(hit.reviewedAt).toISOString() : null,
          sourceLocator: hit.sourceLocator,
          source: hit.source,
          comparisonType: pair.comparisonType,
          sources: pair.sources
        }
      });
    }
    return { ...pair, level, candidateLevel: level, interactionId: hit?.id ?? null };
  });

  const unmappedItems = [...new Set([
    ...entries.filter(entry => !entry.ingredientId).map(entry => entry.itemId),
    ...plan.groups.filter(group => !group.targetId).flatMap(group => group.entries.map(entry => entry.itemId))
  ])];
  const comparisonCounts = Object.fromEntries(
    ['NEW_VS_EXISTING', 'WITHIN_NEW', 'EXISTING_VS_EXISTING'].map(type => [
      type,
      checkedPairs.filter(pair => pair.comparisonType === type).length
    ])
  );

  alerts.push({
    type: 'INSUFFICIENT_DATA',
    level: 'UNKNOWN',
    title: 'Chưa đủ dữ liệu đã xác minh để kết luận an toàn',
    evidenceSnapshot: {
      candidate: true,
      clinicalVerified: false,
      unknownPairs,
      verifiedPairs: 0,
      unmappedItems,
      comparisonCounts
    }
  });

  return {
    totalIngredients: plan.groups.length,
    totalPairs: checkedPairs.length,
    candidatePairs,
    unknownPairs,
    highestLevel,
    highestCandidateLevel: highestLevel,
    highestVerifiedLevel: 'UNKNOWN',
    verifiedPairs: 0,
    clinicalVerified: false,
    unmappedItems,
    checkedPairs,
    alerts
  };
}
