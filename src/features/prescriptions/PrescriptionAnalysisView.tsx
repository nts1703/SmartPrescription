"use client";
import { useResource } from "@/services/frontend/use-resource";
import { useCallback } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getRx, latest } from "@/services/frontend/rx-live";
import { rxLink } from "@/services/frontend/live-api";
export function PrescriptionAnalysisView({
  prescriptionId,
  isGuest: g,
}: {
  prescriptionId: string;
  isGuest: boolean;
}) {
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
      const a = await latest(rx.id, g);
      if (!a || a.stale || a.prescriptionRevision !== rx.revision)
        throw new Error(
          "Kết quả đã cũ hoặc chưa có. Hãy quay lại rà soát và phân tích lại.",
        );
      return { rx, a };
    }, [prescriptionId, g]),
  );
  const { rx, a } = data ?? {};
  const dosage = a?.resultSnapshot?.dosageAssessment;
  const itemNames = (ids: string[] = []) =>
    ids
      .map((id) => rx?.items.find((i) => i.id === id)?.drugName ?? id)
      .join(", ");
  const groups = [
    ["DUPLICATE_INGREDIENT", "Trùng hoạt chất (ứng viên)"],
    ["INTERACTION", "Tương tác thuốc (ứng viên)"],
    ["DOSAGE", "Cảnh báo liều"],
    ["UNKNOWN_DRUG", "Thiếu thông tin thuốc"],
    ["INSUFFICIENT_DATA", "Dữ liệu chưa đủ"],
  ];
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Kết quả phân tích đơn thuốc</h1>
      <Link
        href={rxLink(prescriptionId, "review", g)}
        className="text-teal-700 underline"
      >
        Quay lại rà soát
      </Link>
      {loading ? (
        <p>Đang tải kết quả...</p>
      ) : err ? (
        <>
          <Alert tone="warning" title="Chưa có kết quả hợp lệ">
            {err}
          </Alert>
          <Button onClick={load}>Tải lại</Button>
        </>
      ) : a && rx ? (
        <>
          <Alert tone="warning" title="Chưa xác minh lâm sàng">
            {a.resultSnapshot?.notice ??
              a.summary ??
              "Kết quả chỉ để tham khảo."}{" "}
            Không có cảnh báo không đồng nghĩa an toàn.
          </Alert>
          <Card className="p-5 space-y-2">
            <p>
              {rx.title} · Revision #{a.prescriptionRevision}
            </p>
            <p>
              Phiên bản dữ liệu: {a.dataVersion.version} ({a.dataVersion.status}
              )
            </p>
            <p>
              Đánh giá tổng thể: <Badge tone="warning">{a.highestLevel}</Badge>{" "}
              · Mức ứng viên cao nhất:{" "}
              {a.resultSnapshot?.highestCandidateLevel ?? "UNKNOWN"}
            </p>
            <p>
              Cặp hoạt chất: {a.totalPairs} · Đã đánh giá xác minh:{" "}
              {a.evaluatedPairs} · Chưa đủ dữ liệu: {a.unknownPairs}
            </p>
          </Card>
          {groups.map(([type, label]) => (
            <Card key={type} className="p-5 space-y-3">
              <h2 className="font-bold">{label}</h2>
              {a.alerts.filter((x) => x.type === type).length === 0 && (
                <p className="text-sm">
                  Không có cảnh báo loại này được trả về; không suy ra an toàn.
                </p>
              )}
              {a.alerts
                .filter((x) => x.type === type)
                .map((x) => (
                  <div
                    key={x.id}
                    className="border border-slate-200 rounded-lg p-3 space-y-1"
                  >
                    <h3 className="font-bold">{x.title}</h3>
                    <Badge tone="warning">{x.level} · Chưa xác minh</Badge>
                    {x.evidenceSnapshot?.candidateLevel && (
                      <p>
                        Mức ứng viên: {x.evidenceSnapshot.candidateLevel} (
                        {x.evidenceSnapshot.sourceSeverity ?? "Chưa rõ"})
                      </p>
                    )}
                    {x.description && <p>{x.description}</p>}
                    {x.recommendation && <p>{x.recommendation}</p>}
                    {x.evidenceSnapshot?.source?.name && (
                      <p className="text-xs">
                        Nguồn: {x.evidenceSnapshot.source.name} ·{" "}
                        {x.evidenceSnapshot.sourceLocator ?? "Chưa rõ"}
                      </p>
                    )}
                    {x.affectedItems?.length && (
                      <p className="text-xs">
                        Dòng liên quan:{" "}
                        {x.affectedItems
                          .map(
                            (id) =>
                              rx.items.find((i) => i.id === id)?.drugName ?? id,
                          )
                          .join(", ")}
                      </p>
                    )}
                  </div>
                ))}
            </Card>
          ))}
          <Card className="p-5 space-y-2">
            <h2 className="font-bold">Đối chiếu liều dùng</h2>
            <Alert tone="warning" title="UNKNOWN">
              Khi thiếu dữ liệu, kết quả là UNKNOWN. Không suy diễn liều an
              toàn.
            </Alert>
            {dosage && (
              <>
                <p>
                  Trạng thái: {dosage.status ?? "UNKNOWN"} · Đã đánh giá{" "}
                  {dosage.evaluatedIngredientCount ?? 0}/
                  {dosage.totalKnownIngredients ?? "—"} hoạt chất · Quy tắc
                  trong danh mục: {dosage.ruleCount ?? "—"}
                </p>
                {!!dosage.unresolvedItemIds?.length && (
                  <p>
                    Dòng chưa đủ dữ liệu: {itemNames(dosage.unresolvedItemIds)}
                  </p>
                )}
                {dosage.assessments?.map((row) => (
                  <article
                    key={row.ingredientId}
                    className="rounded border p-3"
                  >
                    <h3 className="font-bold">Hoạt chất {row.ingredientId}</h3>
                    <p>
                      Dòng thuốc: {itemNames(row.affectedItems) || "Chưa rõ"}
                    </p>
                    <p>
                      {row.status} {row.reason && " · " + row.reason}
                    </p>
                    {row.dailyDose != null && (
                      <p>
                        Liều hằng ngày: {row.dailyDose} {row.unit}
                      </p>
                    )}
                    {row.dailyLimit != null && (
                      <p>
                        Ngưỡng ngày đối chiếu: {row.dailyLimit} {row.unit}
                      </p>
                    )}
                    {row.singleLimit != null && (
                      <p>
                        Ngưỡng mỗi lần: {row.singleLimit} {row.unit}
                      </p>
                    )}
                    {row.sourceLocator && <p>Nguồn: {row.sourceLocator}</p>}
                  </article>
                ))}
              </>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
