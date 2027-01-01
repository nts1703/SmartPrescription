import imageCompression from "browser-image-compression";
import {
  live,
  json,
  rxApi,
  guestMode,
  profiles,
  consents,
  guest,
  isStatus,
  type Profile,
} from "./live-api";
import { ApiClientError } from "../api-client";
export type Usage = "ACTIVE" | "STOPPED" | "COMPLETED" | "UNKNOWN";
export type Item = {
  id: string;
  drugId: string | null;
  drugName: string;
  drugNameRaw: string | null;
  strengthText: string | null;
  dosageForm: string | null;
  route: string | null;
  dosePerIntake: string | number | null;
  doseUnit: string | null;
  frequencyPerDay: string | number | null;
  durationDays: number | null;
  quantity: string | number | null;
  quantityUnit: string | null;
  usageText: string | null;
  matchStatus: string;
  matchScore: number | null;
  isConfirmed: boolean;
  usageStatus: Usage;
  sortOrder: number;
};
export type Candidate = {
  id: string;
  name: string;
  registrationNumber: string | null;
  strengthText: string | null;
  matchScore: number;
  strengthComparison?: string | null;
  matchMethod?: string | null;
};
export type OcrParsedFields = {
  rawText?: string;
  strengthText?: { value: string | null; raw: string | null };
  quantity?: { value: number | null; raw: string | null };
  quantityUnit?: { value: string | null; raw: string | null };
  dosePerIntake?: { value: number | null; raw: string | null };
  doseUnit?: { value: string | null; raw: string | null };
  frequencyPerDay?: { value: number | null; raw: string | null };
  durationDays?: { value: number | null; raw: string | null };
  route?: { value: string | null; raw: string | null };
  usageText?: { value: string | null; raw: string | null };
};
export type OcrSuggestion = {
  lineNumber?: number;
  raw: string;
  continuationLines?: string[];
  continuationRequiresReview?: boolean;
  reviewText?: string;
  matchedPrefix?: string | null;
  parsedFields?: OcrParsedFields;
  candidates: Candidate[];
  includedAsDraft: boolean;
  requiresReview?: boolean;
};
export type Rx = {
  id: string;
  profileId: string | null;
  title: string | null;
  prescriptionDate: string | null;
  hospitalName: string | null;
  doctorName: string | null;
  imageUrl: string | null;
  status: "DRAFT" | "CONFIRMED" | "ANALYZED";
  revision: number;
  confirmedAt: string | null;
  confirmedRevision: number | null;
  updatedAt: string;
  items: Item[];
  ocr: null | {
    rawText: string | null;
    confidence: number | null;
    extractedFields: null | {
      prescriptionRevision: number;
      suggestions?: OcrSuggestion[];
    };
  };
};
export type RxMetadata = Pick<
  Rx,
  "title" | "prescriptionDate" | "hospitalName" | "doctorName"
>;
export type RxListRow = Pick<
  Rx,
  "id" | "profileId" | "title" | "status" | "revision" | "updatedAt"
> & {
  confirmedRevision?: number | null;
  prescriptionDate?: string | null;
  hospitalName?: string | null;
  doctorName?: string | null;
  createdAt?: string;
  itemNamesPreview?: string[];
  latestRiskLevel?: string | null;
  latestAlertCount?: number;
  _count: { items: number };
};
export type RxListFilters = {
  limit?: number;
  q?: string;
  profileId?: string;
  status?: Rx["status"];
  riskLevel?: string;
  fromDate?: string;
  toDate?: string;
  sort?: "newest" | "oldest" | "most_items";
};
export type Page<T> = {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};
export type Med = {
  id: string;
  prescriptionId: string;
  drugName: string;
  strengthText: string | null;
  usageStatus: Usage;
  dosePerIntake: string | null;
  doseUnit: string | null;
  frequencyPerDay: string | null;
  prescription: { title: string | null; revision: number };
};
export type AnalysisComparisonType =
  | "NEW_VS_EXISTING"
  | "WITHIN_NEW"
  | "EXISTING_VS_EXISTING";
export type AnalysisMedicationSource = {
  source: "NEW" | "EXISTING";
  itemId: string;
  medicationName: string;
  strengthText?: string | null;
  prescriptionId?: string | null;
  prescribedAt?: string | null;
};
export type AnalysisScopeMedication = {
  itemId?: string;
  name: string;
  ingredients?: string[];
  strengthText?: string | null;
  dosageForm?: string | null;
  prescriptionId?: string | null;
  prescribedAt?: string | null;
};
export type AnalysisScopeSummary = {
  newMedicationCount: number;
  existingMedicationCount: number;
  newMedications: AnalysisScopeMedication[];
  existingMedications: AnalysisScopeMedication[];
};
export type AnalysisCheckedPair = {
  ingredientAId?: string | null;
  ingredientBId?: string | null;
  ingredientAName: string;
  ingredientBName: string;
  itemAId: string;
  itemBId: string;
  comparisonType: AnalysisComparisonType;
  sourceA?: AnalysisMedicationSource;
  sourceB?: AnalysisMedicationSource;
  sources?: AnalysisMedicationSource[];
  affectedItems?: string[];
  level: string;
  candidateLevel?: string;
  interactionId?: string | null;
};
export type AnalysisVerifiedAssessment = {
  highestLevel?: string;
  totalPairs?: number;
  verifiedPairs?: number;
  unknownPairs?: number;
  pairs?: AnalysisCheckedPair[];
  duplicates?: Array<{
    ingredientNameA?: string;
    ingredientNameB?: string;
    affectedItems?: string[];
    comparisonType?: AnalysisComparisonType;
    sources?: AnalysisMedicationSource[];
    level?: string;
  }>;
  clinicalVerified?: boolean;
};
export type AnalysisAlert = {
  id: string;
  type: string;
  level: string;
  title: string;
  description: string | null;
  recommendation: string | null;
  affectedItems: string[] | null;
  comparisonType?: AnalysisComparisonType | null;
  sources?: AnalysisMedicationSource[];
  evidenceSnapshot: {
    candidateLevel?: string;
    sourceSeverity?: string;
    sourceLocator?: string;
    source?: { name?: string; citation?: string };
    clinicalVerified?: boolean;
    comparisonType?: AnalysisComparisonType | null;
    sources?: AnalysisMedicationSource[];
    mechanism?: string | null;
    clinicalEffect?: string | null;
    reviewStatus?: string | null;
  } | null;
};
export type Analysis = {
  id: string;
  prescriptionId: string;
  prescriptionRevision: number;
  createdAt: string;
  stale: boolean;
  highestLevel: string;
  totalPairs: number;
  evaluatedPairs: number;
  unknownPairs: number;
  summary: string | null;
  assessmentSource?: "VERIFIED" | "CANDIDATE" | "UNKNOWN" | string;
  highestVerifiedLevel?: string;
  scopeSummary?: AnalysisScopeSummary | null;
  checkedPairs?: AnalysisCheckedPair[];
  verifiedAssessment?: AnalysisVerifiedAssessment | null;
  dataVersion: { version: string; status: string };
  alerts: AnalysisAlert[];
  resultSnapshot: {
    demo: boolean;
    clinicalVerified: boolean;
    assessmentSource?: string;
    highestCandidateLevel?: string;
    highestVerifiedLevel?: string;
    unmappedItems?: string[];
    scopeSummary?: AnalysisScopeSummary | null;
    checkedPairs?: AnalysisCheckedPair[];
    verifiedAssessment?: AnalysisVerifiedAssessment | null;
    dosageAssessment?: {
      status?: string;
      ruleCount?: number;
      totalKnownIngredients?: number;
      evaluatedIngredientCount?: number;
      unresolvedItemIds?: string[];
      assessments?: {
        ingredientId: string;
        affectedItems?: string[];
        status: string;
        reason?: string | null;
        dailyDose?: number | null;
        unit?: string | null;
        dailyLimit?: number | null;
        singleLimit?: number | null;
        sourceLocator?: string | null;
      }[];
    };
    notice?: string;
  } | null;
};
export const getRx = (id: string, isGuest = guestMode()) =>
  live<Rx>(rxApi(id, isGuest));
export const listRx = (page = 1, filters: RxListFilters = {}) => {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(filters.limit ?? 20),
  });
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  return live<Page<RxListRow>>("/api/prescriptions?" + params.toString());
};
export const history = (page = 1, q = "") =>
  live<Page<RxListRow>>(
    `/api/prescriptions/history?${new URLSearchParams({ page: String(page), limit: "20", q })}`,
  );
export const activeMeds = (id: string) =>
  live<{ items: Med[]; truncated: boolean }>(
    `/api/profiles/${encodeURIComponent(id)}/active-medications`,
  );
export async function checkOwner(isGuest: boolean): Promise<Profile[]> {
  if (isGuest) {
    const g = await guest();
    if (g.status !== "ACTIVE" || !g.consentAccepted)
      throw new Error(
        "Phiên khách chưa hợp lệ. Hãy bắt đầu phiên và đồng ý điều khoản.",
      );
    return [];
  }
  const c = await consents();
  if (!c.termsAccepted)
    throw new Error(
      "Vui lòng đồng ý điều khoản ở trang Tài khoản trước khi tạo đơn.",
    );
  return profiles();
}
export const emptyItem = (): Item => ({
  id: crypto.randomUUID(),
  drugId: null,
  drugName: "",
  drugNameRaw: null,
  strengthText: null,
  dosageForm: null,
  route: null,
  dosePerIntake: null,
  doseUnit: null,
  frequencyPerDay: null,
  durationDays: null,
  quantity: null,
  quantityUnit: null,
  usageText: null,
  matchStatus: "UNMATCHED",
  matchScore: null,
  isConfirmed: false,
  usageStatus: "UNKNOWN",
  sortOrder: 0,
});
export function itemPayload(i: Item, isGuest: boolean) {
  const txt = (v: string | null) => v?.trim() || null;
  const number = (v: string | number | null, digits: number, scale: number) => {
    if (v == null || String(v).trim() === "") return null;
    const s = String(v).trim();
    if (
      !new RegExp(`^\\d{1,${digits - scale}}(?:\\.\\d{1,${scale}})?$`).test(
        s,
      ) ||
      Number(s) <= 0
    )
      throw new Error(
        "Liều, tần suất và số lượng phải là số dương; nhập đơn vị ở ô riêng.",
      );
    return s;
  };
  if (!i.drugName.trim()) throw new Error("Mỗi dòng thuốc cần tên thuốc.");
  if (
    i.durationDays !== null &&
    (!Number.isInteger(i.durationDays) ||
      i.durationDays < 1 ||
      i.durationDays > 3650)
  )
    throw new Error("Số ngày dùng không hợp lệ.");
  return {
    drugId: i.drugId,
    drugName: i.drugName.trim(),
    drugNameRaw: txt(i.drugNameRaw),
    strengthText: txt(i.strengthText),
    dosageForm: txt(i.dosageForm),
    route: txt(i.route),
    dosePerIntake: number(i.dosePerIntake, 14, 6),
    doseUnit: txt(i.doseUnit),
    frequencyPerDay: number(i.frequencyPerDay, 10, 4),
    durationDays: i.durationDays,
    quantity: number(i.quantity, 14, 4),
    quantityUnit: txt(i.quantityUnit),
    usageText: txt(i.usageText),
    usageStatus: isGuest ? "UNKNOWN" : i.usageStatus,
  };
}
export const patchRx = (
  rx: Rx,
  items: Item[],
  isGuest = guestMode(),
  metadata?: RxMetadata,
) =>
  live<Rx>(
    rxApi(rx.id, isGuest),
    json("PATCH", {
      ...metadata,
      revision: rx.revision,
      items: items.map((i) => itemPayload(i, isGuest)),
    }),
  );
export const confirmRx = (rx: Rx, isGuest = guestMode()) =>
  live<Rx>(
    rxApi(rx.id, isGuest) + "/confirm",
    json("POST", { revision: rx.revision, reviewed: true }),
  );
export const analyzeRx = (
  rx: Rx,
  contextItemIds: string[],
  isGuest = guestMode(),
) =>
  live<Analysis>(
    rxApi(rx.id, isGuest) + "/analyze",
    json("POST", {
      revision: rx.revision,
      contextItemIds: isGuest ? [] : contextItemIds,
      contextIds: [],
      acknowledgeDemo: true,
    }),
  );
export const latest = (id: string, isGuest = guestMode()) =>
  live<Analysis | null>(rxApi(id, isGuest) + "/analyze");
export const uploadOcr = (
  rx: Rx,
  file: File,
  isGuest = guestMode(),
  replace = false,
  defaultUsageStatus: Usage = "ACTIVE",
) =>
  imageCompression(file, {
    maxSizeMB: 4,
    maxWidthOrHeight: 2400,
    useWebWorker: true,
  }).then((compressedFile) => live<Rx>(
    rxApi(rx.id, isGuest) +
      `/ocr?revision=${rx.revision}${replace ? "&replace=1" : ""}&defaultUsageStatus=${defaultUsageStatus}`,
    {
      method: "POST",
      headers: { "Content-Type": compressedFile.type || file.type, "x-demo-data": "1" },
      body: compressedFile,
    },
  ));

/**
 * Deduplicate candidate drugs that share the same id, strength, and registration number,
 * preserving distinct variants and capping at the card limit (default 3).
 */
export function dedupeCandidates(
  candidates: Candidate[],
  limit = 3,
): Candidate[] {
  const seen = new Set<string>();
  const result: Candidate[] = [];
  for (const candidate of candidates) {
    const key = [
      candidate.id,
      (candidate.strengthText ?? "").trim().toLowerCase(),
      (candidate.registrationNumber ?? "").trim().toLowerCase(),
    ].join("::");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(candidate);
    if (result.length >= limit) break;
  }
  return result;
}

export function getSuggestionKey(
  suggestion: OcrSuggestion,
  index: number,
): string {
  return suggestion.lineNumber != null
    ? `line-${suggestion.lineNumber}::${index}::${suggestion.raw}`
    : `idx-${index}::${suggestion.raw}`;
}

/**
 * Pair OCR suggestions with current prescription items 1-to-1 so duplicate
 * drug names receive their own candidates and unadded lines remain distinct.
 */
export function mapSuggestionsToItems(
  items: Item[],
  suggestions: OcrSuggestion[],
  explicitItemSuggestionMap: Record<string, string> = {},
): {
  itemToSuggestion: Record<string, OcrSuggestion>;
  unaddedSuggestions: { key: string; index: number; suggestion: OcrSuggestion }[];
} {
  const entries = suggestions.map((suggestion, index) => ({
    key: getSuggestionKey(suggestion, index),
    index,
    suggestion,
  }));

  const usedSuggestionKeys = new Set<string>();
  const itemToSuggestion: Record<string, OcrSuggestion> = {};

  // 1. Honor explicit in-session additions by item.id -> suggestionKey first.
  for (const item of items) {
    const explicitKey = explicitItemSuggestionMap[item.id];
    if (!explicitKey) continue;
    const matched = entries.find(
      (entry) => entry.key === explicitKey && !usedSuggestionKeys.has(entry.key),
    );
    if (matched) {
      itemToSuggestion[item.id] = matched.suggestion;
      usedSuggestionKeys.add(matched.key);
    }
  }

  // 2. Pair remaining items against includedAsDraft === true suggestions in order.
  for (const item of items) {
    if (itemToSuggestion[item.id] || !item.drugNameRaw) continue;
    const matched = entries.find(
      (entry) =>
        !usedSuggestionKeys.has(entry.key) &&
        entry.suggestion.includedAsDraft &&
        entry.suggestion.raw === item.drugNameRaw,
    );
    if (matched) {
      itemToSuggestion[item.id] = matched.suggestion;
      usedSuggestionKeys.add(matched.key);
    }
  }

  // 3. Pair any still-unpaired items (e.g., added from unadded suggestions before F5)
  //    against remaining suggestions matching raw text.
  for (const item of items) {
    if (itemToSuggestion[item.id] || !item.drugNameRaw) continue;
    const matched = entries.find(
      (entry) =>
        !usedSuggestionKeys.has(entry.key) &&
        entry.suggestion.raw === item.drugNameRaw,
    );
    if (matched) {
      itemToSuggestion[item.id] = matched.suggestion;
      usedSuggestionKeys.add(matched.key);
    }
  }

  const unaddedSuggestions = entries.filter(
    (entry) =>
      !entry.suggestion.includedAsDraft && !usedSuggestionKeys.has(entry.key),
  );

  return { itemToSuggestion, unaddedSuggestions };
}

function stripLeadingOcrNumbering(raw: string): string {
  const trimmed = raw.normalize("NFC").trim();
  const withoutPipe = trimmed.replace(/^\|\s*/u, "");
  const withoutNumber = withoutPipe.replace(
    /^\d{1,3}(?:\.(?!\d)\s*|[):|]\s*|\s+\|\s*|\s+(?=\p{L}))/u,
    "",
  );
  return (withoutNumber.trim() || trimmed).slice(0, 300);
}

/**
 * Create a draft item from an unadded OCR suggestion without auto-selecting drugId.
 */
export function createItemFromSuggestion(suggestion: OcrSuggestion): Item {
  const parsed = suggestion.parsedFields;
  const base = emptyItem();
  const durationVal = parsed?.durationDays?.value;
  return {
    ...base,
    drugId: null,
    drugName: stripLeadingOcrNumbering(suggestion.raw),
    drugNameRaw: suggestion.raw,
    strengthText: parsed?.strengthText?.value ?? null,
    route: parsed?.route?.value ?? null,
    dosePerIntake: parsed?.dosePerIntake?.value ?? null,
    doseUnit: parsed?.doseUnit?.value ?? null,
    frequencyPerDay: parsed?.frequencyPerDay?.value ?? null,
    durationDays:
      typeof durationVal === "number" && Number.isInteger(durationVal)
        ? durationVal
        : null,
    quantity: parsed?.quantity?.value ?? null,
    quantityUnit: parsed?.quantityUnit?.value ?? null,
    usageText: parsed?.usageText?.value ?? null,
    matchStatus: "UNMATCHED",
    isConfirmed: false,
    usageStatus: "UNKNOWN",
  };
}

export function isRevisionConflictError(error: unknown): boolean {
  if (isStatus(error, 409)) return true;
  if (error instanceof ApiClientError && error.code === "REVISION_CONFLICT") {
    return true;
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "REVISION_CONFLICT"
  );
}

export type SaveAndConfirmOutcome =
  | {
      status: "CONFIRMED";
      rx: Rx;
      patchedRx: Rx | null;
    }
  | {
      status: "DRAFT_SAVED_CONFIRM_FAILED";
      patchedRx: Rx;
      error: unknown;
    };

/**
 * Save dirty changes via PATCH to receive the fresh server revision, then POST /confirm
 * using that exact revision. Never retries on 409 or masks confirm failure after PATCH.
 */
export async function saveAndConfirmRx(params: {
  rx: Rx;
  items: Item[];
  isDirty: boolean;
  isGuest: boolean;
  metadata?: RxMetadata;
  reviewed: boolean;
  onDraftSaved?: (patched: Rx) => void;
}): Promise<SaveAndConfirmOutcome> {
  const { rx, items, isDirty, isGuest, metadata, reviewed, onDraftSaved } =
    params;
  if (!reviewed) {
    throw new Error(
      "Vui lòng xác nhận đã đối chiếu toàn bộ dòng thuốc với đơn gốc.",
    );
  }
  if (items.length === 0) {
    throw new Error("Cần ít nhất một dòng thuốc để xác nhận đơn.");
  }

  let targetRx = rx;
  let patchedRx: Rx | null = null;

  if (isDirty) {
    patchedRx = await patchRx(rx, items, isGuest, metadata);
    if (
      typeof patchedRx?.revision !== "number" ||
      !Number.isInteger(patchedRx.revision) ||
      patchedRx.revision < 1 ||
      patchedRx.status !== "DRAFT"
    ) {
      throw new Error(
        "Phản hồi lưu bản nháp không hợp lệ hoặc thiếu revision mới.",
      );
    }
    onDraftSaved?.(patchedRx);
    targetRx = patchedRx;
  } else {
    if (
      typeof targetRx.revision !== "number" ||
      !Number.isInteger(targetRx.revision) ||
      targetRx.revision < 1 ||
      targetRx.status !== "DRAFT"
    ) {
      throw new Error(
        "Đơn thuốc không ở trạng thái bản nháp hợp lệ để xác nhận.",
      );
    }
  }

  try {
    const confirmedRx = await confirmRx(targetRx, isGuest);
    return {
      status: "CONFIRMED",
      rx: confirmedRx,
      patchedRx,
    };
  } catch (error) {
    if (patchedRx) {
      return {
        status: "DRAFT_SAVED_CONFIRM_FAILED",
        patchedRx,
        error,
      };
    }
    throw error;
  }
}
