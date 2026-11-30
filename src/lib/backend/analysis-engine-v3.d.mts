export type Entry = {
  itemId: string;
  ingredientId: string | null;
  targetId: string | null;
  name: string;
};

export type Level =
  'UNKNOWN' | 'GREEN' | 'YELLOW' | 'RED';

export type ReviewStatus =
  'UNREVIEWED' |
  'NEEDS_REVIEW' |
  'VERIFIED' |
  'REJECTED';

export type Hit = {
  id: string;
  level: Level;
  evidence: string;
  sourceLocator: string | null;
  sourceSeverity: string | null;
  reviewStatus: ReviewStatus;
  reviewedAt: Date | string | null;
  source: {
    name: string;
    citation: string;
    url: string | null;
  };
};

export type Alert = {
  type:
    'INTERACTION' |
    'DUPLICATE_INGREDIENT' |
    'UNKNOWN_DRUG' |
    'INSUFFICIENT_DATA';
  level: Level;
  title: string;
  interactionId?: string;
  affectedItems?: string[];
  evidenceSnapshot: Record<string, unknown>;
};

export type ScreeningResult = {
  totalIngredients: number;
  totalPairs: number;
  candidatePairs: number;
  unknownPairs: number;
  highestLevel: Level;
  highestCandidateLevel: Level;
  highestVerifiedLevel: 'UNKNOWN';
  verifiedPairs: number;
  clinicalVerified: false;
  unmappedItems: string[];
  alerts: Alert[];
};

export function candidateLevel(
  hit: Hit | null | undefined
): Level;

export function screen(
  entries: Entry[],
  interactions: Map<string, Hit>
): ScreeningResult;
