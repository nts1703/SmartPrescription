"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, FilePlus2, RotateCcw } from "lucide-react";
import { useResource } from "@/services/frontend/use-resource";
import { getRx, latest } from "@/services/frontend/rx-live";
import { rxLink } from "@/services/frontend/live-api";
import type {
  AnalysisAlert,
  AnalysisCheckedPair,
  AnalysisComparisonType,
  AnalysisMedicationSource,
  AnalysisScopeMedication,
} from "@/services/frontend/rx-live";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

type PairFilter = "ALL" | "NEW_VS_EXISTING" | "WITHIN_NEW" | "HAS_ALERT";

const riskStyles: Record<
  string,
  { panel: string; label: string; badge: BadgeTone }
> = {
  RED: {
    panel: "border-red-200 bg-red-50 text-red-950",
    label: "Nguy cơ cao",
    badge: "danger",
  },
  YELLOW: {
    panel: "border-amber-200 bg-amber-50 text-amber-950",
    label: "Cần thận trọng",
    badge: "warning",
  },
  GREEN: {
    panel: "border-emerald-200 bg-emerald-50 text-emerald-950",
    label: "Không phát hiện tương tác đã biết",
    badge: "success",
  },
  UNKNOWN: {
    panel: "border-slate-200 bg-slate-50 text-slate-900",
    label: "Chưa đủ dữ liệu kết luận",
    badge: "neutral",
  },
};

const comparisonLabels: Record<AnalysisComparisonType, string> = {
  NEW_VS_EXISTING: "Đơn mới × Thuốc cũ",
  WITHIN_NEW: "Trong đơn mới",
  EXISTING_VS_EXISTING: "Thuốc cũ × Thuốc cũ",
};

function comparisonLabel(value?: AnalysisComparisonType | null) {
  return value ? comparisonLabels[value] : "Chưa rõ phạm vi";
}

function effectiveAlertLevel(alert: AnalysisAlert, candidateMode: boolean) {
  const level = (alert.level ?? "UNKNOWN").toUpperCase();
  if (level !== "UNKNOWN") return level;
  const candidate = alert.evidenceSnapshot?.candidateLevel?.toUpperCase();
  if (candidateMode && (candidate === "RED" || candidate === "YELLOW" || candidate === "GREEN")) {
    return candidate;
  }
  return level;
}

function alertLabel(alert: AnalysisAlert, candidateMode = false) {
  const level = effectiveAlertLevel(alert, candidateMode);
  if (alert.type === "DUPLICATE_INGREDIENT") {
    return level === "UNKNOWN" ? "NGHI TRÙNG HOẠT CHẤT" : "TRÙNG HOẠT CHẤT";
  }
  if (alert.type === "DOSAGE") return "CẢNH BÁO LIỀU";
  if (alert.type === "UNKNOWN_DRUG") return "THIẾU THÔNG TIN THUỐC";
  if (level === "RED") return candidateMode && alert.level === "UNKNOWN" ? "NGUY HIỂM (ỨNG VIÊN)" : "NGUY HIỂM";
  if (level === "YELLOW") return candidateMode && alert.level === "UNKNOWN" ? "THẬN TRỌNG (ỨNG VIÊN)" : "THẬN TRỌNG";
  return "TƯƠNG TÁC";
}

function alertTone(alert: AnalysisAlert, candidateMode = false): BadgeTone {
  const level = effectiveAlertLevel(alert, candidateMode);
  if (level === "RED") return "danger";
  if (level === "YELLOW") return "warning";
  if (level === "GREEN") return "success";
  return "neutral";
}

function medicationStrength(
  source: AnalysisMedicationSource,
  scope: AnalysisScopeMedication[],
  rxItems: { id: string; strengthText: string | null }[],
) {
  if (source.strengthText) return source.strengthText;
  const scoped = scope.find((item) => item.itemId === source.itemId);
  if (scoped?.strengthText) return scoped.strengthText;
  return rxItems.find((item) => item.id === source.itemId)?.strengthText ?? null;
}

function sourceName(
  source: AnalysisMedicationSource,
  scope: AnalysisScopeMedication[],
  rxItems: { id: string; strengthText: string | null }[],
) {
  const strength = medicationStrength(source, scope, rxItems);
  const baseName = source.medicationName?.trim() || "Chưa rõ tên thuốc";
  return strength && !baseName.toLowerCase().includes(strength.toLowerCase())
    ? `${baseName} ${strength}`
    : baseName;
}

function sourceList(alert: AnalysisAlert): AnalysisMedicationSource[] {
  return alert.sources ?? alert.evidenceSnapshot?.sources ?? [];
}

function pairHasWarning(pair: AnalysisCheckedPair, candidateMode: boolean) {
  return (
    pair.level === "RED" ||
    pair.level === "YELLOW" ||
    (candidateMode &&
      (pair.candidateLevel === "RED" || pair.candidateLevel === "YELLOW"))
  );
}

function dateLabel(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium" }).format(date);
}

function ScopeGroup({
  title,
  medications,
  emptyText,
  showUnavailable = false,
}: {
  title: string;
  medications: AnalysisScopeMedication[];
  emptyText: string;
  showUnavailable?: boolean;
}) {
  return (
    <section className="min-w-0">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
        {title}
      </h3>
      {medications.length ? (
        <ul className="space-y-2">
          {medications.map((medication, index) => (
            <li
              key={medication.itemId ?? `${medication.name}-${index}`}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2"
            >
              <p className="break-words text-sm font-semibold text-slate-900">
                {medication.name}
                {medication.strengthText ? ` · ${medication.strengthText}` : ""}
              </p>
              {!!medication.ingredients?.length && (
                <p className="mt-0.5 break-words text-xs text-slate-600">
                  {medication.ingredients.join(" · ")}
                </p>
              )}
              {medication.prescribedAt && (
                <p className="mt-0.5 text-xs text-slate-500">
                  Đơn ngày {dateLabel(medication.prescribedAt)}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {showUnavailable ? "API chưa cung cấp danh sách thuốc cũ." : emptyText}
        </p>
      )}
    </section>
  );
}

export function PrescriptionAnalysisView({
  prescriptionId,
  isGuest: g,
}: {
  prescriptionId: string;
  isGuest: boolean;
}) {
  const [scopeOpen, setScopeOpen] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const [pairFilter, setPairFilter] = useState<PairFilter>("ALL");
  const {
    data,
    error: err,
    loading,
    reload: load,
  } = useResource(
    useCallback(async () => {
      const rx = await getRx(prescriptionId, g);
      if (rx.status === "DRAFT" || rx.confirmedRevision !== rx.revision)
        throw new Error("Đơn chưa được xác nhận ở revision hiện tại.");
      const analysis = await latest(rx.id, g);
      if (!analysis || analysis.stale || analysis.prescriptionRevision !== rx.revision)
        throw new Error(
          "Kết quả đã cũ hoặc chưa có. Hãy quay lại rà soát và phân tích lại.",
        );
      return { rx, analysis };
    }, [prescriptionId, g]),
  );

  const rx = data?.rx;
  const analysis = data?.analysis;
  const dosage = analysis?.resultSnapshot?.dosageAssessment;
  const scope =
    analysis?.scopeSummary ?? analysis?.resultSnapshot?.scopeSummary ?? null;
  const newMedications =
    scope?.newMedications ??
    rx?.items.map((item) => ({
      itemId: item.id,
      name: item.drugName,
      strengthText: item.strengthText,
      ingredients: [],
    })) ??
    [];
  const existingMedications = scope?.existingMedications ?? [];
  const pairs =
    analysis?.checkedPairs ??
    analysis?.resultSnapshot?.checkedPairs ??
    analysis?.verifiedAssessment?.pairs ??
    [];
  const verified =
    analysis?.assessmentSource === "VERIFIED" ||
    analysis?.resultSnapshot?.assessmentSource === "VERIFIED" ||
    analysis?.verifiedAssessment?.clinicalVerified === true ||
    analysis?.resultSnapshot?.clinicalVerified === true;
  const candidateMode = !verified;
  const rawVerifiedLevel = (
    analysis?.highestVerifiedLevel ??
    analysis?.verifiedAssessment?.highestLevel ??
    analysis?.highestLevel ??
    "UNKNOWN"
  ).toUpperCase();
  const candidateTopLevel = (analysis?.resultSnapshot?.highestCandidateLevel ?? "UNKNOWN").toUpperCase();
  const riskLevel =
    rawVerifiedLevel === "UNKNOWN" &&
    candidateMode &&
    (candidateTopLevel === "RED" || candidateTopLevel === "YELLOW" || candidateTopLevel === "GREEN")
      ? candidateTopLevel
      : rawVerifiedLevel;
  const risk = riskStyles[riskLevel] ?? riskStyles.UNKNOWN;
  const snapshotObj = analysis?.resultSnapshot as { unresolvedCandidatePairs?: number } | undefined;
  const unknownPairs = candidateMode
    ? (snapshotObj?.unresolvedCandidatePairs ?? analysis?.unknownPairs ?? 0)
    : (analysis?.unknownPairs ?? 0);
  const totalPairs = pairs.length || analysis?.totalPairs || 0;
  const riskAlerts =
    analysis?.alerts.filter(
      (alert) =>
        (alert.type === "INTERACTION" ||
          alert.type === "DUPLICATE_INGREDIENT" ||
          alert.type === "DOSAGE") &&
        ["RED", "YELLOW"].includes(effectiveAlertLevel(alert, candidateMode)),
    ) ?? [];
  const conclusion =
    riskLevel === "RED"
      ? `Phát hiện ${Math.max(1, riskAlerts.length)} cảnh báo nguy cơ cao${candidateMode ? " (sàng lọc ứng viên)" : ""}`
      : riskLevel === "YELLOW"
        ? `Phát hiện ${Math.max(1, riskAlerts.length)} cảnh báo cần lưu ý${candidateMode ? " (sàng lọc ứng viên)" : ""}`
        : riskLevel === "GREEN"
          ? "Không phát hiện tương tác đã biết"
          : unknownPairs > 0
            ? "Chưa đủ dữ liệu để kết luận an toàn"
            : "Chưa có cảnh báo tương tác đã xác minh";
  const filteredPairs = pairs.filter((pair) => {
    if (pairFilter === "NEW_VS_EXISTING")
      return pair.comparisonType === "NEW_VS_EXISTING";
    if (pairFilter === "WITHIN_NEW")
      return pair.comparisonType === "WITHIN_NEW";
    if (pairFilter === "HAS_ALERT") return pairHasWarning(pair, candidateMode);
    return true;
  });
  const itemNames = (ids: string[] = []) =>
    ids
      .map((id) => rx?.items.find((item) => item.id === id)?.drugName ?? id)
      .join(", ");

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4 px-4 pb-28 pt-5 sm:space-y-5 sm:px-6 sm:pb-10 sm:pt-8">
      <header className="space-y-1">
        <p className="text-sm font-medium text-teal-800">Phân tích tương tác thuốc</p>
        <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
          Kết quả phân tích đơn thuốc
        </h1>
      </header>

      {loading ? (
        <Card className="p-5 text-sm text-slate-600" aria-live="polite">
          Đang tải kết quả phân tích...
        </Card>
      ) : err ? (
        <Card className="space-y-4 border-amber-200 bg-amber-50 p-4 sm:p-5">
          <div>
            <h2 className="font-bold text-amber-950">Chưa có kết quả hợp lệ</h2>
            <p className="mt-1 text-sm text-amber-900">{err}</p>
          </div>
          <Button onClick={load} size="sm">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Tải lại
          </Button>
        </Card>
      ) : analysis && rx ? (
        <>
          <Card className={`space-y-3 border p-4 sm:p-5 ${risk.panel}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone={verified ? "success" : "neutral"}>
                {verified ? "Dữ liệu đã kiểm chứng" : "Chế độ tham khảo"}
              </Badge>
              <Badge tone={risk.badge}>{risk.label}</Badge>
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold leading-snug sm:text-xl">
                {conclusion}
              </h2>
              <p className="mt-1 break-words text-sm opacity-80">
                {rx.title || "Đơn thuốc"} · Lần xác nhận #{analysis.prescriptionRevision} ·{" "}
                {analysis.dataVersion.version}
              </p>
            </div>
            <p className="flex flex-wrap gap-x-2 gap-y-1 text-sm font-medium">
              <span>{riskAlerts.length} cảnh báo</span>
              <span aria-hidden="true">·</span>
              <span>{totalPairs} cặp đã kiểm tra</span>
              <span aria-hidden="true">·</span>
              <span>{unknownPairs} chưa có dữ liệu</span>
            </p>
          </Card>

          <Card className="overflow-hidden">
            <button
              type="button"
              aria-expanded={scopeOpen}
              onClick={() => setScopeOpen((open) => !open)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-700 sm:px-5"
            >
              <span className="min-w-0">
                <span className="block text-sm font-bold text-slate-900 sm:text-base">
                  Phạm vi đối chiếu
                </span>
                <span className="mt-0.5 block break-words text-xs text-slate-600 sm:text-sm">
                  {scope
                    ? `Đã đối chiếu: ${scope.newMedicationCount} thuốc đơn mới × ${scope.existingMedicationCount} thuốc đang dùng`
                    : `Đã đối chiếu: ${newMedications.length} thuốc đơn mới × — thuốc đang dùng`}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-teal-800 sm:text-sm">
                {scopeOpen ? "Thu gọn" : "Xem danh sách"}
                <ChevronDown
                  className={`h-4 w-4 transition-transform ${scopeOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </span>
            </button>
            {scopeOpen && (
              <div className="grid gap-4 border-t border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 sm:p-5">
                <ScopeGroup
                  title="Thuốc trong đơn mới"
                  medications={newMedications}
                  emptyText="Đơn mới không có dòng thuốc."
                />
                <ScopeGroup
                  title="Thuốc cũ đang dùng của hồ sơ"
                  medications={existingMedications}
                  emptyText="Không có thuốc cũ trong phạm vi đối chiếu."
                  showUnavailable={!scope}
                />
              </div>
            )}
          </Card>

          <section aria-labelledby="analysis-alerts-title" className="space-y-3">
            <div className="flex items-end justify-between gap-3">
              <h2 id="analysis-alerts-title" className="text-lg font-bold text-slate-950">
                Cảnh báo cần xem
              </h2>
              <span className="text-xs text-slate-500">
                {analysis.alerts.length} mục
              </span>
            </div>
            {analysis.alerts.length ? (
              <ul className="space-y-3">
                {analysis.alerts.map((alert) => {
                  const sources = sourceList(alert);
                  const evidence = alert.evidenceSnapshot;
                  const comparisonType =
                    alert.comparisonType ?? evidence?.comparisonType;
                  const mainText =
                    alert.description ||
                    (alert.type === "DUPLICATE_INGREDIENT"
                      ? "Hai dòng thuốc có thể chứa cùng hoạt chất. Kiểm tra tổng liều với bác sĩ hoặc dược sĩ."
                      : effectiveAlertLevel(alert, candidateMode) === "UNKNOWN"
                        ? "Chưa có đủ dữ liệu xác minh cho nội dung này."
                        : alert.title);
                  const nextStep = alert.recommendation;
                  return (
                    <li key={alert.id}>
                      <Card className="space-y-3 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={alertTone(alert, candidateMode)}>{alertLabel(alert, candidateMode)}</Badge>
                          <Badge
                            tone={comparisonType === "NEW_VS_EXISTING" ? "info" : "neutral"}
                          >
                            {comparisonLabel(comparisonType)}
                          </Badge>
                          <span className="min-w-0 flex-1 break-words text-sm font-bold text-slate-950 sm:text-base">
                            {alert.title}
                          </span>
                        </div>

                        {!!sources.length && (
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            {sources.map((source, index) => (
                              <span key={`${source.itemId}-${index}`} className="contents">
                                {index > 0 && (
                                  <span className="text-xs text-slate-400" aria-hidden="true">
                                    ↔
                                  </span>
                                )}
                                <span className="max-w-full break-words rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                                  <span className="font-bold">
                                    {source.source === "EXISTING" ? "Đang dùng" : "Đơn mới"}
                                  </span>{" "}
                                  {sourceName(
                                    source,
                                    [...newMedications, ...existingMedications],
                                    rx.items,
                                  )}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="space-y-1 text-sm leading-relaxed text-slate-700">
                          <p className="line-clamp-2 break-words">{mainText}</p>
                          {nextStep && (
                            <p className="line-clamp-2 break-words font-medium text-slate-800">
                              {nextStep}
                            </p>
                          )}
                        </div>

                        <details className="group border-t border-slate-100 pt-2">
                          <summary className="flex min-h-9 cursor-pointer list-none items-center gap-1 text-xs font-semibold text-teal-800 [&::-webkit-details-marker]:hidden">
                            <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" aria-hidden="true" />
                            Chi tiết bằng chứng
                          </summary>
                          <div className="space-y-1 break-words pb-1 pl-5 text-xs leading-relaxed text-slate-600">
                            {evidence?.clinicalVerified != null && (
                              <p>
                                Trạng thái: {evidence.clinicalVerified ? "Đã xác minh" : "Chưa xác minh"}
                              </p>
                            )}
                            {evidence?.candidateLevel && (
                              <p>
                                Mức ứng viên: {evidence.candidateLevel}
                                {evidence.sourceSeverity ? ` · Mức nguồn: ${evidence.sourceSeverity}` : ""}
                              </p>
                            )}
                            {evidence?.source?.name && (
                              <p>Nguồn: {evidence.source.name}</p>
                            )}
                            {evidence?.sourceLocator && (
                              <p>Mã tham chiếu: {evidence.sourceLocator}</p>
                            )}
                            {evidence?.mechanism && <p>Cơ chế: {evidence.mechanism}</p>}
                            {evidence?.clinicalEffect && (
                              <p>Ảnh hưởng: {evidence.clinicalEffect}</p>
                            )}
                            {!!alert.affectedItems?.length && !sources.length && (
                              <p>Dòng thuốc: {itemNames(alert.affectedItems)}</p>
                            )}
                          </div>
                        </details>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Card className="p-4 text-sm text-slate-600">
                Chưa có cảnh báo cụ thể được API trả về.
              </Card>
            )}
          </section>

          <Card className="overflow-hidden">
            <button
              type="button"
              aria-expanded={pairsOpen}
              onClick={() => setPairsOpen((open) => !open)}
              className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-700 sm:px-5"
            >
              <span className="min-w-0 text-sm font-bold text-slate-900 sm:text-base">
                Chi tiết {totalPairs} cặp hoạt chất đã kiểm tra
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-teal-800 transition-transform ${pairsOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {pairsOpen && (
              <div className="border-t border-slate-200 p-3 sm:p-4">
                <div
                  className="-mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-1"
                  role="group"
                  aria-label="Lọc cặp hoạt chất"
                >
                  {(
                    [
                      ["ALL", "Tất cả"],
                      ["NEW_VS_EXISTING", "Đơn mới × Thuốc cũ"],
                      ["WITHIN_NEW", "Trong đơn mới"],
                      ["HAS_ALERT", "Có cảnh báo"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={pairFilter === value}
                      onClick={() => setPairFilter(value)}
                      className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 ${
                        pairFilter === value
                          ? "border-teal-700 bg-teal-700 text-white"
                          : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {filteredPairs.length ? (
                  <ul className="divide-y divide-slate-100">
                    {filteredPairs.map((pair, index) => {
                      const pairTone: BadgeTone =
                        pair.level === "RED"
                          ? "danger"
                          : pair.level === "YELLOW"
                            ? "warning"
                            : pair.level === "GREEN"
                              ? "success"
                              : "neutral";
                      const pairBadge =
                        pair.level === "UNKNOWN" &&
                        candidateMode &&
                        pair.candidateLevel &&
                        pair.candidateLevel !== "UNKNOWN"
                          ? `Ứng viên ${pair.candidateLevel}`
                          : pair.level;
                      return (
                        <li
                          key={`${pair.itemAId}-${pair.itemBId}-${index}`}
                          className="flex min-w-0 items-start justify-between gap-3 py-3 first:pt-1 last:pb-1"
                        >
                          <div className="min-w-0">
                            <p className="break-words text-sm font-semibold text-slate-900">
                              {pair.ingredientAName} <span className="text-slate-400">↔</span>{" "}
                              {pair.ingredientBName}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {comparisonLabel(pair.comparisonType)}
                            </p>
                          </div>
                          <Badge tone={pairTone} className="shrink-0">
                            {pairBadge}
                          </Badge>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                    {pairs.length
                      ? "Không có cặp phù hợp với bộ lọc này."
                      : "API chưa trả danh sách cặp hoạt chất cho kết quả này."}
                  </p>
                )}
              </div>
            )}
          </Card>

          {dosage && (
            <details className="group rounded-xl border border-slate-200 bg-white">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-slate-900 [&::-webkit-details-marker]:hidden sm:px-5">
                Đối chiếu liều dùng
                <ChevronDown className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="space-y-3 border-t border-slate-200 p-4 text-sm text-slate-700 sm:p-5">
                <p>
                  {dosage.status ?? "UNKNOWN"} · Đã đánh giá {dosage.evaluatedIngredientCount ?? 0}/
                  {dosage.totalKnownIngredients ?? "—"} hoạt chất · {dosage.ruleCount ?? "—"} quy tắc
                </p>
                {!!dosage.unresolvedItemIds?.length && (
                  <p>Dòng chưa đủ dữ liệu: {itemNames(dosage.unresolvedItemIds)}</p>
                )}
                {dosage.assessments?.map((row) => (
                  <article key={row.ingredientId} className="rounded-lg border border-slate-200 p-3">
                    <h3 className="font-semibold">{row.ingredientId}</h3>
                    <p className="mt-1 text-xs text-slate-600">
                      {row.status}{row.reason ? ` · ${row.reason}` : ""}
                      {row.dailyDose != null ? ` · Liều ngày ${row.dailyDose} ${row.unit ?? ""}` : ""}
                      {row.dailyLimit != null ? ` · Ngưỡng ngày ${row.dailyLimit} ${row.unit ?? ""}` : ""}
                      {row.singleLimit != null ? ` · Ngưỡng mỗi lần ${row.singleLimit} ${row.unit ?? ""}` : ""}
                    </p>
                    {row.sourceLocator && <p className="mt-1 text-xs">Nguồn: {row.sourceLocator}</p>}
                  </article>
                ))}
              </div>
            </details>
          )}

          <footer className="space-y-4 pt-1">
            <p className="text-xs leading-relaxed text-slate-500">
              Kết quả hỗ trợ sàng lọc, không thay thế tư vấn y tế; cặp chưa đủ dữ liệu cần được bác sĩ hoặc dược sĩ kiểm tra.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <Link
                href={rxLink(prescriptionId, "review", g)}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:w-auto"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Quay lại kiểm tra
              </Link>
              <Link
                href={`/prescriptions/new${g ? "?guest=1" : ""}`}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:w-auto"
              >
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                Quét đơn mới
              </Link>
            </div>
          </footer>
        </>
      ) : null}
    </main>
  );
}
