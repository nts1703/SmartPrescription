import { MOCK_DRUGS } from "../../mocks/drugs";
import {
  MOCK_PRESCRIPTIONS,
  MOCK_PROFILES,
  buildMockAnalysisForPrescription,
} from "../../mocks/prescriptions";
import { ApiClientError, mapHttpStatusToError } from "../api-client";
import {
  DrugSummary,
  MockScenarioCode,
  PatientProfileOption,
  PrescriptionAnalysisResult,
  PrescriptionDraftItem,
  PrescriptionRecord,
  ServiceResult,
} from "./types";

const delay = (ms = 260) => new Promise((resolve) => setTimeout(resolve, ms));

const runtimeStore = new Map<string, PrescriptionRecord>(
  Object.entries(MOCK_PRESCRIPTIONS).map(([k, v]) => [k, { ...v }])
);
const analysisStore = new Map<string, PrescriptionAnalysisResult>();

let activeScenario: MockScenarioCode = "NORMAL";

export interface CreatePrescriptionInput {
  title: string;
  profileId: string;
  prescriptionDate?: string;
  hospitalName?: string;
  doctorName?: string;
  imageName: string;
  imageDataUrl: string | null;
  manualItems?: Array<{
    drugName: string;
    strength?: string;
    dosePerTime?: string;
    timesPerDay?: string;
    instructions?: string;
  }>;
}

function throwIfScenarioTriggered(context: "READ" | "WRITE" | "ANALYZE"): void {
  if (activeScenario === "NORMAL" || activeScenario === "EMPTY" || activeScenario === "MISSING_FIELDS" || activeScenario === "UNVERIFIED_RESULT") {
    return;
  }
  if (activeScenario === "UNAUTHORIZED_401") {
    throw mapHttpStatusToError(401, "MÃ´ phá»ng lá»—i 401: PhiÃªn lÃ m viá»‡c chÆ°a xÃ¡c thá»±c.");
  }
  if (activeScenario === "FORBIDDEN_403") {
    throw mapHttpStatusToError(403, "MÃ´ phá»ng lá»—i 403: KhÃ´ng cÃ³ quyá»n truy cáº­p Ä‘Æ¡n thuá»‘c nÃ y.");
  }
  if (activeScenario === "SERVER_ERROR_500") {
    throw mapHttpStatusToError(500, "MÃ´ phá»ng lá»—i 500: Dá»‹ch vá»¥ xá»­ lÃ½ Ä‘Æ¡n thuá»‘c Ä‘ang gáº·p sá»± cá»‘.");
  }
  if (activeScenario === "GUEST_EXPIRED") {
    throw new ApiClientError({
      status: 401,
      code: "GUEST_SESSION_EXPIRED",
      message: "PhiÃªn khÃ¡ch mÃ´ phá»ng Ä‘Ã£ háº¿t háº¡n. Vui lÃ²ng khá»Ÿi táº¡o phiÃªn khÃ¡ch má»›i Ä‘á»ƒ tiáº¿p tá»¥c.",
    });
  }
  if (activeScenario === "REVISION_CONFLICT_409" && (context === "WRITE" || context === "ANALYZE")) {
    throw mapHttpStatusToError(
      409,
      "MÃ´ phá»ng lá»—i 409: Revision Ä‘Æ¡n thuá»‘c Ä‘Ã£ thay Ä‘á»•i hoáº·c chÆ°a khá»›p báº£n xÃ¡c nháº­n. Vui lÃ²ng táº£i láº¡i dá»¯ liá»‡u vÃ  xÃ¡c nháº­n láº¡i."
    );
  }
}

export const prescriptionService = {
  getScenario(): MockScenarioCode {
    return activeScenario;
  },

  setScenario(code: MockScenarioCode): void {
    activeScenario = code;
  },

  async getProfiles(): Promise<ServiceResult<PatientProfileOption[]>> {
    await delay(120);
    return { sourceMode: "MOCK", data: MOCK_PROFILES };
  },

  async getCandidateDrugs(keyword = ""): Promise<ServiceResult<DrugSummary[]>> {
    await delay(140);
    const q = keyword.trim().toLowerCase();
    const list = !q
      ? MOCK_DRUGS
      : MOCK_DRUGS.filter(
          (d) =>
            d.name.toLowerCase().includes(q) ||
            d.activeIngredients.some((a) => a.toLowerCase().includes(q)) ||
            d.registrationNumber.toLowerCase().includes(q)
        );
    return { sourceMode: "MOCK", data: list };
  },

  async createAndRunMockOcr(
    input: CreatePrescriptionInput
  ): Promise<ServiceResult<PrescriptionRecord>> {
    await delay(420);
    throwIfScenarioTriggered("WRITE");

    const id = `rx-mock-${Date.now()}`;
    const profile =
      MOCK_PROFILES.find((p) => p.id === input.profileId) ?? MOCK_PROFILES[0];

    let items: PrescriptionDraftItem[];

    if (activeScenario === "EMPTY") {
      items = [];
    } else if (input.manualItems && input.manualItems.length > 0) {
      items = input.manualItems.map((m, i) => {
        const missing = !m.dosePerTime?.trim() || !m.timesPerDay?.trim();
        return {
          id: `item-man-${Date.now()}-${i}`,
          rawDrugName: m.drugName.trim(),
          matchedDrugId: null,
          matchedDrugName: null,
          strength: m.strength?.trim() || null,
          dosageForm: null,
          route: "Uá»‘ng",
          dosePerTime: m.dosePerTime?.trim() || null,
          timesPerDay: m.timesPerDay?.trim() || null,
          durationDays: null,
          quantity: null,
          unit: null,
          instructions: m.instructions?.trim() || null,
          ocrConfidence: 1,
          matchStatus: "MANUAL",
          uncertain: missing,
        };
      });
    } else {
      items = [
        {
          id: `item-${Date.now()}-1`,
          rawDrugName: "Panadol Extra",
          matchedDrugId: null,
          matchedDrugName: null,
          strength: "500 mg / 65 mg",
          dosageForm: "ViÃªn nÃ©n bao phim",
          route: "Uá»‘ng",
          dosePerTime: "1 viÃªn",
          timesPerDay: "2 láº§n/ngÃ y",
          durationDays: 3,
          quantity: 6,
          unit: "viÃªn",
          instructions: "Uá»‘ng sau Äƒn (OCR mÃ´ phá»ng)",
          ocrConfidence: 0.91,
          matchStatus: "UNMATCHED",
          uncertain: false,
        },
        {
          id: `item-${Date.now()}-2`,
          rawDrugName: "Hapacol ?",
          matchedDrugId: null,
          matchedDrugName: null,
          strength: activeScenario === "MISSING_FIELDS" ? null : "650 mg",
          dosageForm: null,
          route: "Uá»‘ng",
          dosePerTime: activeScenario === "MISSING_FIELDS" ? null : "1 viÃªn",
          timesPerDay: null,
          durationDays: null,
          quantity: null,
          unit: null,
          instructions: null,
          ocrConfidence: 0.52,
          matchStatus: "UNMATCHED",
          uncertain: true,
        },
      ];
    }

    const record: PrescriptionRecord = {
      id,
      revision: 1,
      title: input.title.trim() || "ÄÆ¡n thuá»‘c mÃ´ phá»ng má»›i",
      profileId: profile.id,
      profileName: profile.fullName,
      prescriptionDate: input.prescriptionDate?.trim() || null,
      hospitalName: input.hospitalName?.trim() || null,
      doctorName: input.doctorName?.trim() || null,
      imageUrl: input.imageDataUrl,
      imageName: input.imageName,
      rawOcrText:
        items.length > 0
          ? items.map((x) => `${x.rawDrugName} (${x.strength || "chÆ°a rÃµ hÃ m lÆ°á»£ng"})`).join("\n")
          : "[KhÃ´ng trÃ­ch xuáº¥t Ä‘Æ°á»£c dÃ²ng thuá»‘c nÃ o trong ká»‹ch báº£n trá»‘ng]",
      status: "DRAFT",
      isConfirmedForAnalysis: false,
      confirmedAt: null,
      confirmedRevision: null,
      updatedAt: new Date().toISOString(),
      isMock: true,
      items,
    };

    runtimeStore.set(id, record);
    return {
      sourceMode: "MOCK",
      data: record,
      message:
        "ÄÃ£ táº¡o báº£n nhÃ¡p (OCR mÃ´ phá»ng). Há»‡ thá»‘ng khÃ´ng tá»± Ä‘á»™ng chá»n thuá»‘c; vui lÃ²ng Ä‘á»‘i sÃ¡nh vÃ  xÃ¡c nháº­n trÆ°á»›c khi phÃ¢n tÃ­ch.",
    };
  },

  async getPrescriptionById(
    id: string
  ): Promise<ServiceResult<PrescriptionRecord | null>> {
    await delay(180);
    throwIfScenarioTriggered("READ");
    const found = runtimeStore.get(id) ?? null;
    return { sourceMode: "MOCK", data: found ? { ...found } : null };
  },

  async saveDraftItems(
    id: string,
    items: PrescriptionDraftItem[]
  ): Promise<ServiceResult<PrescriptionRecord>> {
    await delay(220);
    throwIfScenarioTriggered("WRITE");
    const current = runtimeStore.get(id);
    if (!current) {
      throw mapHttpStatusToError(404, "KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n thuá»‘c trong phiÃªn lÃ m viá»‡c hiá»‡n táº¡i.");
    }

    const wasConfirmed = current.isConfirmedForAnalysis;
    const nextRevision = current.revision + 1;
    const updated: PrescriptionRecord = {
      ...current,
      revision: nextRevision,
      items,
      status: "DRAFT",
      isConfirmedForAnalysis: false,
      confirmedAt: null,
      confirmedRevision: null,
      updatedAt: new Date().toISOString(),
    };

    runtimeStore.set(id, updated);
    analysisStore.delete(id);

    return {
      sourceMode: "MOCK",
      data: updated,
      message: wasConfirmed
        ? `ÄÆ¡n thuá»‘c Ä‘Ã£ tÄƒng lÃªn revision #${nextRevision} sau khi chá»‰nh sá»­a. Tráº¡ng thÃ¡i xÃ¡c nháº­n trÆ°á»›c Ä‘Ã³ Ä‘Ã£ bá»‹ há»§y â€” vui lÃ²ng xÃ¡c nháº­n láº¡i trÆ°á»›c khi phÃ¢n tÃ­ch.`
        : `ÄÃ£ lÆ°u báº£n nhÃ¡p (revision #${nextRevision}).`,
    };
  },

  async confirmPrescription(
    id: string,
    items: PrescriptionDraftItem[]
  ): Promise<ServiceResult<PrescriptionRecord>> {
    await delay(240);
    throwIfScenarioTriggered("WRITE");
    const current = runtimeStore.get(id);
    if (!current) {
      throw mapHttpStatusToError(404, "KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n thuá»‘c Ä‘á»ƒ xÃ¡c nháº­n.");
    }
    if (items.length === 0) {
      throw mapHttpStatusToError(400, "Cáº§n cÃ³ Ã­t nháº¥t 1 dÃ²ng thuá»‘c trÆ°á»›c khi xÃ¡c nháº­n Ä‘Æ¡n thuá»‘c.");
    }

    const confirmed: PrescriptionRecord = {
      ...current,
      items,
      status: "CONFIRMED",
      isConfirmedForAnalysis: true,
      confirmedAt: new Date().toISOString(),
      confirmedRevision: current.revision,
      updatedAt: new Date().toISOString(),
    };

    runtimeStore.set(id, confirmed);
    return {
      sourceMode: "MOCK",
      data: confirmed,
      message: `ÄÃ£ xÃ¡c nháº­n Ä‘Æ¡n thuá»‘c á»Ÿ revision #${current.revision}. CÃ³ thá»ƒ tiáº¿n hÃ nh phÃ¢n tÃ­ch.`,
    };
  },

  async analyzeConfirmedPrescription(
    id: string
  ): Promise<ServiceResult<PrescriptionAnalysisResult>> {
    await delay(340);
    throwIfScenarioTriggered("ANALYZE");
    const current = runtimeStore.get(id);
    if (!current) {
      throw mapHttpStatusToError(404, "KhÃ´ng tÃ¬m tháº¥y Ä‘Æ¡n thuá»‘c Ä‘á»ƒ phÃ¢n tÃ­ch.");
    }
    if (
      !current.isConfirmedForAnalysis ||
      current.status === "DRAFT" ||
      current.confirmedRevision !== current.revision
    ) {
      throw mapHttpStatusToError(
        409,
        "ÄÆ¡n thuá»‘c chÆ°a Ä‘Æ°á»£c xÃ¡c nháº­n hoáº·c Ä‘Ã£ thay Ä‘á»•i revision. Vui lÃ²ng xÃ¡c nháº­n láº¡i trÆ°á»›c khi phÃ¢n tÃ­ch."
      );
    }

    const result = buildMockAnalysisForPrescription(current, {
      unverifiedOnly: activeScenario === "UNVERIFIED_RESULT",
    });
    analysisStore.set(id, result);

    runtimeStore.set(id, {
      ...current,
      status: "ANALYZED",
      updatedAt: new Date().toISOString(),
    });

    return { sourceMode: "MOCK", data: result };
  },

  async getAnalysisResult(
    id: string
  ): Promise<ServiceResult<PrescriptionAnalysisResult | null>> {
    await delay(180);
    throwIfScenarioTriggered("READ");
    const current = runtimeStore.get(id);
    if (
      !current ||
      !current.isConfirmedForAnalysis ||
      current.confirmedRevision !== current.revision
    ) {
      return { sourceMode: "MOCK", data: null };
    }
    const existing =
      analysisStore.get(id) ??
      buildMockAnalysisForPrescription(current, {
        unverifiedOnly: activeScenario === "UNVERIFIED_RESULT",
      });
    return { sourceMode: "MOCK", data: existing };
  },
};

