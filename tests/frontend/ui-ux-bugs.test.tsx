import { describe, expect, it } from "vitest";
import { formatCandidateOptionLabel, getDuplicateNameVariants, mergeAndDeduplicateCandidates } from "../../src/features/prescriptions/candidateUtils";
import { DrugSummary } from "../../src/services/frontend/types";
import { formatDraftStatus, formatMatchStatus, formatSessionModeLabel, toFriendlyVietnameseError } from "../../src/components/ui/terminology";

function makeDrug(partial: Partial<DrugSummary> & { id: string; name: string }): DrugSummary {
  return { id: partial.id, name: partial.name, registrationNumber: partial.registrationNumber ?? "VD-0001-20", strength: partial.strength ?? "500 mg", activeIngredients: partial.activeIngredients ?? ["Paracetamol"], dosageForm: partial.dosageForm ?? "Viên nén", manufacturer: partial.manufacturer ?? "NSX A", country: partial.country ?? "Việt Nam", packaging: partial.packaging ?? "Hộp 10 vỉ", dataVersion: partial.dataVersion ?? "MOCK-2026", verificationStatus: partial.verificationStatus ?? "VERIFIED", isMock: partial.isMock ?? true };
}

describe("BUG-19 & BUG-24 & BUG-26 regression checks", () => {
  it("merges duplicate IDs and keeps same-name variants distinct", () => {
    const merged = mergeAndDeduplicateCandidates([makeDrug({ id: "d-1", name: "Hapacol", strength: "500 mg" })], [makeDrug({ id: "d-1", name: "Hapacol", strength: "500 mg" }), makeDrug({ id: "d-2", name: "Hapacol", strength: "650 mg" })]);
    expect(merged).toHaveLength(2);
    expect(merged[0].sources).toEqual(["OCR", "SEARCH"]);
    expect(getDuplicateNameVariants(merged)).toHaveLength(2);
    expect(formatCandidateOptionLabel(merged[1])).toContain("650 mg");
  });
  it("formats terminology and maps errors safely", () => {
    expect(formatMatchStatus("UNKNOWN").label).toBe("Chưa đối sánh");
    expect(formatDraftStatus({ isConfirmed: false, revision: 2 }).label).toContain("Bản nháp đã chỉnh sửa");
    expect(formatSessionModeLabel("MOCK")).toContain("mô phỏng");
    expect(toFriendlyVietnameseError(new Error("HTTP 500 stack trace"))).toContain("tạm thời gián đoạn");
  });
});
