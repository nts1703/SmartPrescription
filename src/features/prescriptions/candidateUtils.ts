import { DrugSummary } from "@/services/frontend/types";

export interface DrugCandidateOption extends DrugSummary {
  sources: Array<"OCR" | "SEARCH">;
}

export function mergeAndDeduplicateCandidates(
  ocrCandidates: DrugSummary[] = [],
  searchResults: DrugSummary[] = []
): DrugCandidateOption[] {
  const map = new Map<string, DrugCandidateOption>();

  const addItem = (item: DrugSummary, source: "OCR" | "SEARCH") => {
    if (!item || !item.id) return;
    const existing = map.get(item.id);
    if (existing) {
      if (!existing.sources.includes(source)) {
        existing.sources.push(source);
      }
      if (!existing.registrationNumber && item.registrationNumber) {
        existing.registrationNumber = item.registrationNumber;
      }
      if (!existing.strength && item.strength) {
        existing.strength = item.strength;
      }
      if (!existing.manufacturer && item.manufacturer) {
        existing.manufacturer = item.manufacturer;
      }
      return;
    }

    map.set(item.id, {
      ...item,
      activeIngredients: Array.isArray(item.activeIngredients) ? [...item.activeIngredients] : [],
      sources: [source],
    });
  };

  ocrCandidates.forEach((c) => addItem(c, "OCR"));
  searchResults.forEach((d) => addItem(d, "SEARCH"));

  return Array.from(map.values());
}

export function formatCandidateOptionLabel(candidate: DrugCandidateOption): string {
  const parts: string[] = [candidate.name];
  if (candidate.strength) parts.push("HL: " + candidate.strength);
  if (candidate.registrationNumber) parts.push("SĐK: " + candidate.registrationNumber);
  if (candidate.manufacturer) parts.push("NSX: " + candidate.manufacturer);
  return parts.join(" · ");
}

export function getDuplicateNameVariants(candidates: DrugCandidateOption[]): DrugCandidateOption[] {
  const nameCounts = new Map<string, number>();
  for (const c of candidates) {
    const key = c.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  return candidates.filter((c) => (nameCounts.get(c.name.trim().toLowerCase()) ?? 0) > 1);
}