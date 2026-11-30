import { DrugDetail } from "@/services/frontend/types";

export const MOCK_DRUGS: DrugDetail[] = [
  {
    id: "drug-mock-001",
    name: "Panadol Extra (Dá»¯ liá»‡u mÃ´ phá»ng)",
    registrationNumber: "VN-19842-16",
    activeIngredients: ["Paracetamol", "Caffeine"],
    strength: "500 mg / 65 mg",
    dosageForm: "ViÃªn nÃ©n bao phim",
    manufacturer: "Haleon / GSK",
    country: "Viá»‡t Nam",
    packaging: "Há»™p 15 vá»‰ x 12 viÃªn",
    verificationStatus: "VERIFIED",
    dataVersion: "mock-v1.0",
    dataSourceName: "Cá»¥c Quáº£n lÃ½ DÆ°á»£c Viá»‡t Nam (MÃ´ phá»ng Frontend)",
    route: "Uá»‘ng",
    indicationsSummary: "Há»— trá»£ giáº£m Ä‘au nháº¹ Ä‘áº¿n vá»«a vÃ  háº¡ sá»‘t (thÃ´ng tin tham kháº£o).",
    contraindicationsSummary: "Máº«n cáº£m vá»›i thÃ nh pháº§n thuá»‘c; tháº­n trá»ng á»Ÿ ngÆ°á»i bá»‡nh gan.",
    isMock: true,
    sameIngredientDrugs: [
      {
        id: "drug-mock-002",
        name: "Hapacol 650 (Dá»¯ liá»‡u mÃ´ phá»ng)",
        registrationNumber: "VD-24561-16",
        activeIngredients: ["Paracetamol"],
        strength: "650 mg",
        dosageForm: "ViÃªn nÃ©n",
        manufacturer: "DÆ°á»£c Háº­u Giang",
        country: "Viá»‡t Nam",
        packaging: "Há»™p 10 vá»‰ x 10 viÃªn",
        verificationStatus: "VERIFIED",
        dataVersion: "mock-v1.0",
        isMock: true,
      },
    ],
  },
  {
    id: "drug-mock-002",
    name: "Hapacol 650 (Dá»¯ liá»‡u mÃ´ phá»ng)",
    registrationNumber: "VD-24561-16",
    activeIngredients: ["Paracetamol"],
    strength: "650 mg",
    dosageForm: "ViÃªn nÃ©n",
    manufacturer: "DÆ°á»£c Háº­u Giang",
    country: "Viá»‡t Nam",
    packaging: "Há»™p 10 vá»‰ x 10 viÃªn",
    verificationStatus: "VERIFIED",
    dataVersion: "mock-v1.0",
    dataSourceName: "Cá»¥c Quáº£n lÃ½ DÆ°á»£c Viá»‡t Nam (MÃ´ phá»ng Frontend)",
    route: "Uá»‘ng",
    indicationsSummary: "Há»— trá»£ giáº£m Ä‘au vÃ  háº¡ sá»‘t (thÃ´ng tin tham kháº£o).",
    contraindicationsSummary: "KhÃ´ng dÃ¹ng vÆ°á»£t liá»u khuyáº¿n cÃ¡o hoáº·c trÃ¹ng hoáº¡t cháº¥t Paracetamol.",
    isMock: true,
    sameIngredientDrugs: [
      {
        id: "drug-mock-001",
        name: "Panadol Extra (Dá»¯ liá»‡u mÃ´ phá»ng)",
        registrationNumber: "VN-19842-16",
        activeIngredients: ["Paracetamol", "Caffeine"],
        strength: "500 mg / 65 mg",
        dosageForm: "ViÃªn nÃ©n bao phim",
        manufacturer: "Haleon / GSK",
        country: "Viá»‡t Nam",
        packaging: "Há»™p 15 vá»‰ x 12 viÃªn",
        verificationStatus: "VERIFIED",
        dataVersion: "mock-v1.0",
        isMock: true,
      },
    ],
  },
  {
    id: "drug-mock-003",
    name: "Augmentin 1g (Dá»¯ liá»‡u mÃ´ phá»ng)",
    registrationNumber: "VN-21588-18",
    activeIngredients: ["Amoxicillin", "Clavulanic acid"],
    strength: "875 mg / 125 mg",
    dosageForm: "ViÃªn nÃ©n bao phim",
    manufacturer: "GlaxoSmithKline",
    country: "Bá»‰",
    packaging: "Há»™p 2 vá»‰ x 7 viÃªn",
    verificationStatus: "CANDIDATE",
    dataVersion: "mock-v1.0",
    dataSourceName: "Nguá»“n dÆ°á»£c thÆ° mÃ´ phá»ng Frontend (á»¨ng viÃªn chá» xÃ¡c minh)",
    route: "Uá»‘ng",
    indicationsSummary: "KhÃ¡ng sinh nhÃ³m Penicillin phá»‘i há»£p cháº¥t á»©c cháº¿ beta-lactamase (tham kháº£o).",
    contraindicationsSummary: "Tiá»n sá»­ dá»‹ á»©ng Penicillin hoáº·c vÃ ng da á»© máº­t liÃªn quan thuá»‘c.",
    isMock: true,
    sameIngredientDrugs: [],
  },
];

export const MOCK_DOSAGE_FORMS: string[] = Array.from(
  new Set(MOCK_DRUGS.map((d) => d.dosageForm))
);

export const MOCK_MANUFACTURERS: string[] = Array.from(
  new Set(MOCK_DRUGS.map((d) => d.manufacturer))
);
