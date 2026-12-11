import {
  DrugMatchStatus,
  PrescriptionAnalysisResult,
  PrescriptionRecord,
} from "../services/frontend/types";

export interface MockProfileItem {
  id: string;
  fullName: string;
  relationship: string;
  ageGroupNote: string;
}

export const MOCK_PROFILES: MockProfileItem[] = [
  {
    id: "profile-self",
    fullName: "Hồ sơ cá nhân (Mô phỏng)",
    relationship: "Bản thân",
    ageGroupNote: "Người trưởng thành (thông tin mô phỏng)",
  },
  {
    id: "profile-parent",
    fullName: "Hồ sơ người thân (Mô phỏng)",
    relationship: "Người thân",
    ageGroupNote: "Người cao tuổi (thông tin mô phỏng)",
  },
];

export const MOCK_PRESCRIPTIONS: Record<string, PrescriptionRecord> = {
  "rx-demo-001": {
        id: "rx-demo-001",
    title: "Đơn thuốc mẫu - Kiểm tra trùng Paracetamol (Mô phỏng)",
    profileId: "profile-self",
    profileName: "Hồ sơ cá nhân (Mô phỏng)",
    prescriptionDate: "2026-11-30",
    hospitalName: "Phòng khám mẫu (Mô phỏng)",
    doctorName: "Bác sĩ mẫu (Mô phỏng)",
    imageUrl: null,
    imageName: "don-thuoc-mau-01.jpg",
    rawOcrText: "Panadol Extra 500mg/65mg | Hapacol 650mg | Augmentin 1g",
    confirmedRevision: null,
    status: "DRAFT",
    isMock: true,    revision: 1,
    isConfirmedForAnalysis: false,
    confirmedAt: null,
    updatedAt: "2026-11-30T08:00:00.000Z",
    items: [
      {
        id: "item-1",
        rawDrugName: "Panadol Extra 500mg/65mg",
        matchedDrugId: "drug-mock-001",
        matchedDrugName: "Panadol Extra (Dữ liệu mô phỏng)",
        strength: "500 mg / 65 mg",
        dosageForm: "Viên nén bao phim",
        route: "Uống",
        quantity: 10,
        unit: "viên",
        dosePerTime: "1 viên",
        timesPerDay: "2 lần/ngày",
        durationDays: 5,
        instructions: "Uống sau ăn (dữ liệu mô phỏng)",
        matchStatus: "MATCHED" as DrugMatchStatus,
        ocrConfidence: 0,
        uncertain: false,
      },
      {
        id: "item-2",
        rawDrugName: "Hapacol 650mg",
        matchedDrugId: "drug-mock-002",
        matchedDrugName: "Hapacol 650 (Dữ liệu mô phỏng)",
        strength: "650 mg",
        dosageForm: "Viên nén bao phim",
        route: "Uống",
        quantity: 9,
        unit: "viên",
        dosePerTime: "1 viên",
        timesPerDay: "3 lần/ngày",
        durationDays: 3,
        instructions: "Khi sốt trên 38.5°C (dữ liệu mô phỏng)",
        matchStatus: "MATCHED" as DrugMatchStatus,
        ocrConfidence: 0,
        uncertain: false,
      },
      {
        id: "item-3",
        rawDrugName: "Augmentin 1g (chưa rõ hàm lượng thành phần)",
        matchedDrugId: "drug-mock-003",
        matchedDrugName: "Augmentin 1g (Dữ liệu mô phỏng)",
        strength: "875 mg / 125 mg",
        dosageForm: "Viên nén bao phim",
        route: "Uống",
        quantity: 14,
        unit: "viên",
        dosePerTime: "",
        timesPerDay: "",
        durationDays: 7,
        instructions: "",
        matchStatus: "UNMATCHED" as DrugMatchStatus,
        ocrConfidence: 0,
        uncertain: true,
      },
    ],
  },
};

export function buildMockAnalysisForPrescription(
  prescription: PrescriptionRecord,
  _options?: { unverifiedOnly?: boolean }
): PrescriptionAnalysisResult {
  const unknownItems: string[] = [];
  const dosageChecks = prescription.items.map((item, idx) => {
    const doseText = (item.dosePerTime ?? "").trim();
    const freqText = (item.timesPerDay ?? "").trim();
    const missing = !doseText || !freqText;
    const drugLabel = item.matchedDrugName || item.rawDrugName || ("Mục #" + String(idx + 1));
    if (missing) {
      unknownItems.push(drugLabel + ": thiếu liều mỗi lần hoặc số lần/ngày");
    }
    return {
      id: "dose-" + item.id + "-" + String(idx + 1),
      itemId: item.id,
      drugName: drugLabel,
      status: missing ? ("UNKNOWN" as const) : ("OK" as const),
      verificationStatus: missing ? ("UNKNOWN" as const) : ("VERIFIED" as const),
      detail: missing
        ? "Chưa đủ dữ liệu liều dùng để đối chiếu tham khảo (UNKNOWN)."
        : "Liều ghi nhận: " + doseText + ", " + freqText + " (dữ liệu mô phỏng).",
    };
  });

  const hasParacetamolPair =
    prescription.items.some((i) =>
      (i.rawDrugName + " " + (i.matchedDrugName ?? "")).toLowerCase().includes("panadol")
    ) &&
    prescription.items.some((i) =>
      (i.rawDrugName + " " + (i.matchedDrugName ?? "")).toLowerCase().includes("hapacol")
    );

  const duplicateIngredients = hasParacetamolPair
    ? [
        {
          id: "dup-mock-1",
          ingredientName: "Paracetamol (Dữ liệu mô phỏng)",
          drugsInvolved: [
            "Panadol Extra (Dữ liệu mô phỏng)",
            "Hapacol 650 (Dữ liệu mô phỏng)",
          ],
          severity: "HIGH" as const,
          verificationStatus: "VERIFIED" as const,
          note: "Cả hai thuốc mô phỏng đều có thể chứa Paracetamol; cần rà soát tổng liều với bác sĩ/dược sĩ.",
        },
      ]
    : [];

  const interactions = hasParacetamolPair
    ? [
        {
          id: "ix-mock-1",
          pairLabel: "Paracetamol + Rượu/bia (Mô phỏng)",
          severity: "HIGH" as const,
          verificationStatus: "VERIFIED" as const,
          mechanism: "Tăng chuyển hóa tạo chất chuyển hóa ảnh hưởng tế bào gan (dữ liệu mô phỏng).",
          recommendation: "Cảnh báo tham khảo: tránh rượu/bia và hỏi ý kiến bác sĩ hoặc dược sĩ.",
        },
      ]
    : [];

  return {
    prescriptionId: prescription.id,
    basedOnConfirmedRevision: prescription.revision > 0 ? prescription.revision : 1,
    hasSufficientInteractionData: prescription.items.length > 0,
    isMock: true,
    analyzedAt: new Date().toISOString(),
    disclaimer:
      "Thông tin phân tích chỉ phục vụ mục đích tham khảo và minh họa giao diện, không thay thế tư vấn chuyên môn của bác sĩ hoặc dược sĩ.",
    overallStatusNote:
      interactions.length > 0 || duplicateIngredients.length > 0 || unknownItems.length > 0
        ? "Đã ghi nhận một số cảnh báo tham khảo, trùng hoạt chất mô phỏng hoặc thông tin chưa đầy đủ (UNKNOWN). Cần đối chiếu lại với nhân viên y tế."
        : "Chưa phát hiện cặp tương tác hay trùng hoạt chất trong bộ dữ liệu mô phỏng hiện tại; thông tin chỉ mang tính tham khảo và không khẳng định an toàn tuyệt đối.",
    interactions,
    duplicateIngredients,
    dosageChecks,
    unknownItems,
  };
}