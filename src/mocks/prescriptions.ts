import {
  PatientProfileOption,
  PrescriptionAnalysisResult,
  PrescriptionRecord,
} from "@/services/frontend/types";

export const MOCK_PROFILES: PatientProfileOption[] = [
  {
    id: "profile-self",
    fullName: "Há»“ sÆ¡ cÃ¡ nhÃ¢n (MÃ´ phá»ng)",
    relationship: "Báº£n thÃ¢n",
    ageGroupNote: "NgÆ°á»i lá»›n",
  },
  {
    id: "profile-parent",
    fullName: "Há»“ sÆ¡ ngÆ°á»i thÃ¢n (MÃ´ phá»ng)",
    relationship: "NgÆ°á»i thÃ¢n",
    ageGroupNote: "NgÆ°á»i cao tuá»•i",
  },
];

export const MOCK_PRESCRIPTIONS: Record<string, PrescriptionRecord> = {
  "rx-demo-001": {
    id: "rx-demo-001",
    revision: 1,
    title: "ÄÆ¡n thuá»‘c máº«u â€” Kiá»ƒm tra trÃ¹ng Paracetamol (MÃ´ phá»ng)",
    profileId: "profile-self",
    profileName: "Há»“ sÆ¡ cÃ¡ nhÃ¢n (MÃ´ phá»ng)",
    prescriptionDate: "2026-11-25",
    hospitalName: "PhÃ²ng khÃ¡m Äa khoa MÃ´ phá»ng",
    doctorName: "BS. MÃ´ phá»ng",
    imageUrl: null,
    imageName: "don-thuoc-mau-01.png",
    rawOcrText:
      "1. Panadol Extra 500mg/65mg - Uá»‘ng 1 viÃªn x 2 láº§n/ngÃ y sau Äƒn\n2. Hapacol 650mg - Uá»‘ng 1 viÃªn khi sá»‘t/Ä‘au",
    status: "DRAFT",
    isConfirmedForAnalysis: false,
    confirmedAt: null,
    confirmedRevision: null,
    updatedAt: "2026-11-29T10:00:00.000Z",
    isMock: true,
    items: [
      {
        id: "item-1",
        rawDrugName: "Panadol Extra",
        matchedDrugId: "drug-mock-001",
        matchedDrugName: "Panadol Extra (Dá»¯ liá»‡u mÃ´ phá»ng)",
        strength: "500 mg / 65 mg",
        dosageForm: "ViÃªn nÃ©n bao phim",
        route: "Uá»‘ng",
        dosePerTime: "1 viÃªn",
        timesPerDay: "2 láº§n/ngÃ y",
        durationDays: 5,
        quantity: 10,
        unit: "viÃªn",
        instructions: "Uá»‘ng sau Äƒn",
        ocrConfidence: 0.94,
        matchStatus: "EXACT",
        uncertain: false,
      },
      {
        id: "item-2",
        rawDrugName: "Hapacol 650",
        matchedDrugId: "drug-mock-002",
        matchedDrugName: "Hapacol 650 (Dá»¯ liá»‡u mÃ´ phá»ng)",
        strength: "650 mg",
        dosageForm: "ViÃªn nÃ©n",
        route: "Uá»‘ng",
        dosePerTime: "1 viÃªn",
        timesPerDay: "Tá»‘i Ä‘a 3 láº§n/ngÃ y náº¿u sá»‘t",
        durationDays: 5,
        quantity: 15,
        unit: "viÃªn",
        instructions: "CÃ¡ch nhau Ã­t nháº¥t 4-6 giá»",
        ocrConfidence: 0.78,
        matchStatus: "FUZZY",
        uncertain: true,
      },
      {
        id: "item-3",
        rawDrugName: "Augmentin ?",
        matchedDrugId: null,
        matchedDrugName: null,
        strength: null,
        dosageForm: null,
        route: null,
        dosePerTime: null,
        timesPerDay: null,
        durationDays: null,
        quantity: null,
        unit: null,
        instructions: null,
        ocrConfidence: 0.45,
        matchStatus: "UNMATCHED",
        uncertain: true,
      },
    ],
  },
};

export function buildMockAnalysisForPrescription(
  rx: PrescriptionRecord,
  options?: { unverifiedOnly?: boolean }
): PrescriptionAnalysisResult {
  const drugNames = rx.items.map(
    (i) => i.matchedDrugName || i.rawDrugName || "Thuá»‘c chÆ°a rÃµ tÃªn"
  );
  const hasParacetamolCombo =
    drugNames.some((n) => n.toLowerCase().includes("panadol")) &&
    drugNames.some((n) => n.toLowerCase().includes("hapacol"));

  const unknownItems: string[] = [];
  const dosageChecks = rx.items.map((item, idx) => {
    const label = item.matchedDrugName || item.rawDrugName || `DÃ²ng thuá»‘c #${idx + 1}`;
    const missingDose = !item.dosePerTime || !item.timesPerDay;
    if (missingDose) {
      unknownItems.push(label);
      return {
        id: `dosage-${item.id}`,
        drugName: label,
        status: "UNKNOWN" as const,
        verificationStatus: "UNKNOWN" as const,
        detail: "Thiáº¿u thÃ´ng tin liá»u dÃ¹ng hoáº·c táº§n suáº¥t rÃµ rÃ ng (UNKNOWN) â€” cáº§n kiá»ƒm tra láº¡i trÃªn Ä‘Æ¡n gá»‘c.",
      };
    }
    return {
      id: `dosage-${item.id}`,
      drugName: label,
      status: "OK" as const,
      verificationStatus: options?.unverifiedOnly ? ("CANDIDATE" as const) : ("VERIFIED" as const),
      detail: `Liá»u ghi nháº­n: ${item.dosePerTime}, ${item.timesPerDay} (chá»‰ mang tÃ­nh tham kháº£o).`,
    };
  });

  const duplicateIngredients = hasParacetamolCombo
    ? [
        {
          id: "dup-para-1",
          ingredientName: "Paracetamol",
          drugsInvolved: drugNames.filter(
            (n) => n.toLowerCase().includes("panadol") || n.toLowerCase().includes("hapacol")
          ),
          severity: "HIGH" as const,
          verificationStatus: options?.unverifiedOnly ? ("CANDIDATE" as const) : ("VERIFIED" as const),
          note: "PhÃ¡t hiá»‡n nhiá»u thuá»‘c cÃ³ thá»ƒ chá»©a Paracetamol â€” cáº§n Ä‘á»‘i chiáº¿u tá»•ng hÃ m lÆ°á»£ng trong ngÃ y Ä‘á»ƒ trÃ¡nh quÃ¡ liá»u.",
        },
      ]
    : [];

  const interactions =
    rx.items.length >= 2
      ? [
          {
            id: "inter-1",
            pairLabel: `${drugNames[0]} & ${drugNames[1]}`,
            severity: "MODERATE" as const,
            verificationStatus: options?.unverifiedOnly ? ("CANDIDATE" as const) : ("VERIFIED" as const),
            mechanism: "Cáº·p dá»¯ liá»‡u mÃ´ phá»ng phá»¥c vá»¥ Ä‘á»‘i chiáº¿u tÆ°Æ¡ng tÃ¡c dÆ°á»£c cháº¥t.",
            recommendation: "Tham kháº£o bÃ¡c sÄ© hoáº·c dÆ°á»£c sÄ© trÆ°á»›c khi phá»‘i há»£p thuá»‘c.",
          },
        ]
      : [];

  return {
    prescriptionId: rx.id,
    analyzedAt: new Date().toISOString(),
    basedOnConfirmedRevision: rx.confirmedRevision ?? rx.revision,
    disclaimer:
      "Káº¿t quáº£ phÃ¢n tÃ­ch mÃ´ phá»ng chá»‰ phá»¥c vá»¥ má»¥c Ä‘Ã­ch tham kháº£o vÃ  há»— trá»£ rÃ  soÃ¡t thÃ´ng tin, khÃ´ng thay tháº¿ cháº©n Ä‘oÃ¡n hoáº·c chá»‰ Ä‘á»‹nh cá»§a bÃ¡c sÄ©/dÆ°á»£c sÄ©.",
    overallStatusNote:
      interactions.length === 0
        ? "ChÆ°a ghi nháº­n cáº·p tÆ°Æ¡ng tÃ¡c nÃ o trong dá»¯ liá»‡u mÃ´ phá»ng hiá»‡n táº¡i (khÃ´ng Ä‘á»“ng nghÄ©a káº¿t luáº­n an toÃ n tuyá»‡t Ä‘á»‘i)."
        : "ÄÃ£ tá»•ng há»£p cÃ¡c má»¥c cáº§n lÆ°u Ã½ dá»±a trÃªn dá»¯ liá»‡u Ä‘Æ¡n thuá»‘c Ä‘Ã£ xÃ¡c nháº­n (cháº¿ Ä‘á»™ mÃ´ phá»ng).",
    hasSufficientInteractionData: interactions.length > 0,
    interactions,
    duplicateIngredients,
    dosageChecks,
    unknownItems,
    isMock: true,
  };
}
