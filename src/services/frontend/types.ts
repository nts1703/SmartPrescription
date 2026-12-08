export type DataSourceMode = "MOCK" | "API";

export type PrescriptionStatus = "DRAFT" | "CONFIRMED" | "ANALYZED";

export type DrugMatchStatus = "EXACT" | "FUZZY" | "UNMATCHED" | "MANUAL";

export type VerificationBadgeStatus = "VERIFIED" | "CANDIDATE" | "PENDING_REVIEW" | "UNKNOWN";

export type SeverityLevel = "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "UNKNOWN";

export type MockScenarioCode =
  | "NORMAL"
  | "EMPTY"
  | "MISSING_FIELDS"
  | "UNAUTHORIZED_401"
  | "FORBIDDEN_403"
  | "SERVER_ERROR_500"
  | "GUEST_EXPIRED"
  | "REVISION_CONFLICT_409"
  | "UNVERIFIED_RESULT";

export interface ServiceResult<T> {
  sourceMode: DataSourceMode;
  data: T;
  message?: string;
}

export interface DrugSummary {
  id: string;
  name: string;
  registrationNumber: string;
  activeIngredients: string[];
  strength: string;
  dosageForm: string;
  manufacturer: string;
  country: string;
  packaging: string;
  verificationStatus: VerificationBadgeStatus;
  dataVersion: string;
  isMock: boolean;
}

export interface DrugDetail extends DrugSummary {
  route?: string;
  indicationsSummary?: string;
  contraindicationsSummary?: string;
  dataSourceName: string;
  sameIngredientDrugs: DrugSummary[];
  documents?: {id:string;documentType:string;title:string|null;url:string|null;sourceLocator:string|null}[];
}

export interface PrescriptionDraftItem {
  id: string;
  rawDrugName: string;
  matchedDrugId: string | null;
  matchedDrugName: string | null;
  strength: string | null;
  dosageForm: string | null;
  route: string | null;
  dosePerTime: string | null;
  timesPerDay: string | null;
  durationDays: number | null;
  quantity: number | null;
  unit: string | null;
  instructions: string | null;
  ocrConfidence: number;
  matchStatus: DrugMatchStatus;
  uncertain: boolean;
}

export interface PrescriptionRecord {
  id: string;
  revision: number;
  title: string;
  profileId: string;
  profileName: string;
  prescriptionDate: string | null;
  hospitalName: string | null;
  doctorName: string | null;
  imageUrl: string | null;
  imageName: string | null;
  rawOcrText: string;
  status: PrescriptionStatus;
  isConfirmedForAnalysis: boolean;
  confirmedAt: string | null;
  confirmedRevision: number | null;
  updatedAt: string;
  items: PrescriptionDraftItem[];
  isMock: true;
}

export interface InteractionFinding {
  id: string;
  pairLabel: string;
  severity: SeverityLevel;
  verificationStatus: VerificationBadgeStatus;
  mechanism: string;
  recommendation: string;
}

export interface DuplicateIngredientFinding {
  id: string;
  ingredientName: string;
  drugsInvolved: string[];
  severity: SeverityLevel;
  verificationStatus: VerificationBadgeStatus;
  note: string;
}

export interface DosageCheckFinding {
  id: string;
  drugName: string;
  status: "OK" | "CAUTION" | "EXCEED" | "UNKNOWN";
  verificationStatus: VerificationBadgeStatus;
  detail: string;
}

export interface PrescriptionAnalysisResult {
  prescriptionId: string;
  analyzedAt: string;
  basedOnConfirmedRevision: number;
  disclaimer: string;
  overallStatusNote: string;
  hasSufficientInteractionData: boolean;
  interactions: InteractionFinding[];
  duplicateIngredients: DuplicateIngredientFinding[];
  dosageChecks: DosageCheckFinding[];
  unknownItems: string[];
  isMock: true;
}

export interface PatientProfileOption {
  id: string;
  fullName: string;
  relationship: string;
  ageGroupNote: string;
}
