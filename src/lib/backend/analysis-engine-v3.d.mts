export type ComparisonType =
  'NEW_VS_EXISTING' |
  'WITHIN_NEW' |
  'EXISTING_VS_EXISTING';

export type MedicationSource = {
  source: 'NEW' | 'EXISTING';
  itemId: string;
  medicationName: string;
  prescriptionId?: string | null;
  prescribedAt?: string | null;
};

export type Entry = {
  itemId: string;
  ingredientId: string | null;
  targetId: string | null;
  name: string;
  medicationName?: string;
  source?: 'NEW' | 'EXISTING';
  prescriptionId?: string | null;
  prescribedAt?: string | null;
};

export type Level = 'UNKNOWN' | 'GREEN' | 'YELLOW' | 'RED';
export type ReviewStatus = 'UNREVIEWED' | 'NEEDS_REVIEW' | 'VERIFIED' | 'REJECTED';

export type Hit = {
  id: string;
  level: Level;
  evidence: string;
  sourceLocator: string | null;
  sourceSeverity: string | null;
  reviewStatus: ReviewStatus;
  reviewedAt: Date | string | null;
  source: { name: string; citation: string; url: string | null };
};

export type CheckedPair = {
  ingredientAId: string | null;
  ingredientBId: string | null;
  ingredientAName: string;
  ingredientBName: string;
  targetAId: string | null;
  targetBId: string | null;
  itemAId: string;
  itemBId: string;
  comparisonType: ComparisonType;
  sourceA: MedicationSource;
  sourceB: MedicationSource;
  sources: MedicationSource[];
  affectedItems: string[];
  level: Level;
  candidateLevel: Level;
  interactionId: string | null;
};

export type Alert = {
  type: 'INTERACTION' | 'DUPLICATE_INGREDIENT' | 'UNKNOWN_DRUG' | 'INSUFFICIENT_DATA';
  level: Level;
  title: string;
  interactionId?: string;
  affectedItems?: string[];
  comparisonType?: ComparisonType | null;
  sources?: MedicationSource[];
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
  checkedPairs: CheckedPair[];
  alerts: Alert[];
};

export function candidateLevel(hit: Hit | null | undefined): Level;
export function buildComparisonPlan(entries: Entry[]): {
  groups: Array<{ key: string; entries: Entry[]; targetId: string | null }>;
  pairs: Array<Omit<CheckedPair, 'level' | 'candidateLevel' | 'interactionId'>>;
  duplicates: Array<{
    ingredientId: string | null;
    ingredientAId: string | null;
    ingredientBId: string | null;
    ingredientNameA: string;
    ingredientNameB: string;
    comparisonType: ComparisonType;
    sourceA: MedicationSource;
    sourceB: MedicationSource;
    sources: MedicationSource[];
    affectedItems: string[];
  }>;
};
export function screen(entries: Entry[], interactions: Map<string, Hit>): ScreeningResult;
