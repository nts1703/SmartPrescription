// Candidate screening engine V3.1.
// Missing or unverified data never implies clinical safety.

export function candidateLevel(hit) {
  if (!hit) return 'UNKNOWN';

  if (![
    'UNREVIEWED',
    'NEEDS_REVIEW',
    'VERIFIED'
  ].includes(hit.reviewStatus)) {
    return 'UNKNOWN';
  }

  if (hit.evidence !== 'INTERACTION_FOUND') {
    return 'UNKNOWN';
  }

  if (
    typeof hit.sourceLocator !== 'string' ||
    !hit.sourceLocator.trim() ||
    !hit.source ||
    typeof hit.source.name !== 'string' ||
    !hit.source.name.trim()
  ) {
    return 'UNKNOWN';
  }

  const severity = String(
    hit.sourceSeverity ?? ''
  ).trim().toLowerCase();

  const expected = new Map([
    ['major', 'RED'],
    ['moderate', 'YELLOW'],
    ['minor', 'YELLOW']
  ]);

  const level = expected.get(severity);

  if (!level || hit.level !== level) {
    return 'UNKNOWN';
  }

  return level;
}

export function screen(entries, interactions) {
  const groups = new Map();
  const alerts = [];

  for (const entry of entries) {
    if (!entry.ingredientId) {
      alerts.push({
        type: 'UNKNOWN_DRUG',
        level: 'UNKNOWN',
        title: 'Chưa đủ thông tin thành phần',
        affectedItems: [entry.itemId],
        evidenceSnapshot: {
          candidate: true,
          clinicalVerified: false
        }
      });

      continue;
    }

    const key = entry.ingredientId;

    if (!groups.has(key)) {
      groups.set(key, []);
    }

    groups.get(key).push(entry);
  }

  const rank = {
    UNKNOWN: 0,
    YELLOW: 1,
    RED: 2
  };

  const getTarget = list => {
    const targets = new Set(
      list.map(entry => entry.targetId)
    );

    return targets.size === 1
      ? [...targets][0]
      : null;
  };

  for (const list of groups.values()) {
    const ids = [
      ...new Set(list.map(e => e.itemId))
    ];

    if (ids.length > 1) {
      alerts.push({
        type: 'DUPLICATE_INGREDIENT',
        level: 'UNKNOWN',
        title: 'Nghi trùng hoạt chất: ' + list[0].name,
        affectedItems: ids,
        evidenceSnapshot: {
          candidate: true,
          clinicalVerified: false
        }
      });
    }
  }

  const keys = [...groups.keys()].sort();

  let candidatePairs = 0;
  let unknownPairs = 0;
  let highestLevel = 'UNKNOWN';

  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {

      const a = groups.get(keys[i]);
      const b = groups.get(keys[j]);

      const x = getTarget(a);
      const y = getTarget(b);

      const hit = x && y && x !== y
        ? interactions.get(
            JSON.stringify([x, y].sort())
          )
        : null;

      const level = candidateLevel(hit);

      if (level === 'UNKNOWN') {
        unknownPairs++;
        continue;
      }

      candidatePairs++;

      if (rank[level] > rank[highestLevel]) {
        highestLevel = level;
      }

      alerts.push({
        type: 'INTERACTION',
        level,
        title:
          'Tương tác ứng viên: ' +
          a[0].name + ' - ' + b[0].name,
        interactionId: hit.id,
        affectedItems: [
          ...new Set(
            [...a, ...b].map(e => e.itemId)
          )
        ],
        evidenceSnapshot: {
          candidate: true,
          clinicalVerified: false,
          candidateLevel: level,
          sourceLevel: hit.level,
          sourceSeverity: hit.sourceSeverity ?? null,
          reviewStatus: hit.reviewStatus ?? null,
          reviewedAt: hit.reviewedAt
            ? new Date(hit.reviewedAt).toISOString()
            : null,
          sourceLocator: hit.sourceLocator,
          source: hit.source
        }
      });
    }
  }

  const totalIngredients = keys.length;

  const totalPairs =
    totalIngredients < 2
      ? 0
      : totalIngredients * (totalIngredients - 1) / 2;

  const unmappedItems = [
    ...new Set(
      entries
        .filter(e => {
          if (!e.ingredientId || !e.targetId) {
            return true;
          }

          return !getTarget(
            groups.get(e.ingredientId)
          );
        })
        .map(e => e.itemId)
    )
  ];

  alerts.push({
    type: 'INSUFFICIENT_DATA',
    level: 'UNKNOWN',
    title: 'Chưa đủ dữ liệu đã xác minh để kết luận an toàn',
    evidenceSnapshot: {
      candidate: true,
      clinicalVerified: false,
      unknownPairs,
      verifiedPairs: 0,
      unmappedItems
    }
  });

  return {
    totalIngredients,
    totalPairs,
    candidatePairs,
    unknownPairs,
    highestLevel,
    highestCandidateLevel: highestLevel,
    highestVerifiedLevel: 'UNKNOWN',
    verifiedPairs: 0,
    clinicalVerified: false,
    unmappedItems,
    alerts
  };
}
