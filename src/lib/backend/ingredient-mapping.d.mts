export type MappingRow = {
  sourceIngredientId: string;
  targetIngredientId: string;
  reviewStatus: string;
  reviewedById?: string | null;
  reviewedAt?: Date | string | null;
};

export function buildMappingIndex(
  rows: MappingRow[]
): Map<string, Set<string>>;

export function selectMapping(
  index: Map<string, Set<string>>,
  sourceId: string
): string | null;
