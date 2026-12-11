"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { prescriptionService } from "@/services/frontend/prescription.service";
import {
  PrescriptionAnalysisResult,
  PrescriptionRecord,
} from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { StepFlowBar } from "@/components/ui/StepFlowBar";
import { PageSkeleton } from "@/components/ui/Skeleton";
import {
  formatDraftStatus,
  formatVerificationLabel,
  toFriendlyVietnameseError,
} from "@/components/ui/terminology";

function formatSeverityMeta(severity?: string | null): {
  label: string;
  tone: "danger" | "warning" | "info" | "neutral";
  icon: string;
} {
  const s = (severity ?? "").trim().toUpperCase();
  if (s === "HIGH" || s === "CRITICAL" || s === "SEVERE") {
    return { label: "Mức độ cao - Cần lưu ý", tone: "danger", icon: "!" };
  }
  if (s === "MODERATE" || s === "MEDIUM") {
    return { label: "Mức độ trung bình", tone: "warning", icon: "^" };
  }
  if (s === "LOW" || s === "MINOR") {
    return { label: "Mức độ thấp (tham khảo)", tone: "info", icon: "i" };
  }
  return { label: "Chưa đủ dữ liệu để đánh giá", tone: "neutral", icon: "?" };
}

export const PrescriptionAnalysisView: React.FC<{ prescriptionId: string }> = ({
  prescriptionId,
}) => {
  const [record, setRecord] = useState<PrescriptionRecord | null>(null);
  const [analysis, setAnalysis] = useState<PrescriptionAnalysisResult | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showEvidence, setShowEvidence] = useState<boolean>(false);
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);

    Promise.all([
      prescriptionService.getPrescriptionById(prescriptionId),
      prescriptionService.getAnalysisResult(prescriptionId),
    ])
      .then(([rxRes, anaRes]) => {
        if (!active) return;
        setRecord(rxRes.data);
        setAnalysis(anaRes.data);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          toFriendlyVietnameseError(
            err,
            "Không thể hiển thị kết quả phân tích. Vui lòng rà soát và xác nhận đơn thuốc trước khi phân tích."
          )
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [prescriptionId]);

  const toggleEvidenceRow = (id: string) => {
    setExpandedEvidenceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (loading) return <PageSkeleton />;

  if (errorMsg || !analysis) {
    return (
      <div className="space-y-6">
        <Breadcrumb
          items={[
            { label: "Trang chủ", href: "/" },
            { label: "Lịch sử đơn", href: "/prescriptions" },
            { label: "Rà soát", href: "/prescriptions/" + prescriptionId + "/review" },
            { label: "Kết quả phân tích" },
          ]}
        />
        <StepFlowBar
          currentStep={3}
          prescriptionId={prescriptionId}
          isConfirmed={false}
          backHref={"/prescriptions/" + prescriptionId + "/review"}
          backLabel="Quay lại Bước 2: Rà soát"
        />
        <Alert tone="warning" title="Chưa thể hiển thị kết quả phân tích">
          {errorMsg ||
            "Đơn thuốc chưa được xác nhận ở phiên bản hiện tại hoặc đang thiếu thông tin cần thiết."}
        </Alert>
        <div className="flex flex-wrap gap-3">
          <Link href={"/prescriptions/" + prescriptionId + "/review"}>
            <Button variant="primary">Đi tới Bước 2: Rà soát &amp; xác nhận</Button>
          </Link>
          <Link href="/prescriptions">
            <Button variant="outline">Danh sách đơn thuốc</Button>
          </Link>
        </div>
      </div>
    );
  }

  const interactions = analysis.interactions ?? [];
  const duplicates = analysis.duplicateIngredients ?? [];
  const dosageChecks = analysis.dosageChecks ?? [];
  const unknownItems = analysis.unknownItems ?? [];

  const unknownDosages = dosageChecks.filter(
    (d) => d.status === "UNKNOWN" || d.verificationStatus === "UNKNOWN"
  );
  const evaluableDosages = dosageChecks.filter(
    (d) => d.status !== "UNKNOWN" && d.verificationStatus !== "UNKNOWN"
  );

  const hasAnyUnknownOrIncomplete =
    unknownItems.length > 0 ||
    unknownDosages.length > 0 ||
    !analysis.hasSufficientInteractionData;

  const hasFindings =
    interactions.length > 0 || duplicates.length > 0 || hasAnyUnknownOrIncomplete;

  const draftBadge = formatDraftStatus({
    isConfirmed: record?.isConfirmedForAnalysis ?? true,
    revision: analysis.basedOnConfirmedRevision ?? record?.revision ?? 1,
  });

  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Lịch sử đơn", href: "/prescriptions" },
          { label: "Rà soát", href: "/prescriptions/" + prescriptionId + "/review" },
          { label: "Kết quả phân tích" },
        ]}
      />

      <StepFlowBar
        currentStep={3}
        prescriptionId={prescriptionId}
        isConfirmed={record?.isConfirmedForAnalysis ?? true}
        revision={analysis.basedOnConfirmedRevision ?? record?.revision}
        backHref={"/prescriptions/" + prescriptionId + "/review"}
        backLabel="Quay lại rà soát / sửa đơn"
      />

      <Card className="p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">
              Kết quả phân tích tham khảo đơn thuốc
            </h1>
            <Badge tone="info">{draftBadge.versionText}</Badge>
            {analysis.isMock && <Badge tone="warning">Dữ liệu mô phỏng</Badge>}
          </div>
          <Link href={"/prescriptions/" + prescriptionId + "/review"}>
            <Button type="button" variant="outline" size="sm" className="min-h-[44px]">
              Chỉnh sửa đơn (sẽ cần xác nhận lại)
            </Button>
          </Link>
        </div>

        <p className="text-base text-slate-800">{analysis.overallStatusNote}</p>

        {hasAnyUnknownOrIncomplete ? (
          <Alert tone="warning" title="Chưa đủ dữ liệu để kết luận toàn diện (UNKNOWN)">
            Một số thuốc hoặc tiêu chí đánh giá đang thiếu dữ liệu hoặc chưa đủ cơ sở đối chiếu. Hệ thống không kết luận đơn thuốc là an toàn khi còn mục chưa đủ dữ liệu.
          </Alert>
        ) : (
          <Alert tone="info" title="Lưu ý khi đọc kết quả tham khảo">
            Việc chưa ghi nhận tương tác hoặc trùng hoạt chất trong phạm vi dữ liệu hiện tại không đồng nghĩa với an toàn tuyệt đối trên mọi cơ địa hoặc mọi chế phẩm.
          </Alert>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-3">
        <h2 className="text-lg font-bold text-slate-900">2. Các vấn đề cần chú ý</h2>
        {!hasFindings ? (
          <p className="text-base text-slate-700">
            Hiện chưa ghi nhận cặp tương tác, trùng hoạt chất hay mục thiếu dữ liệu nổi bật trong phạm vi kiểm tra hiện tại. Vẫn cần tham khảo ý kiến bác sĩ hoặc dược sĩ.
          </p>
        ) : (
          <ul className="space-y-2 text-base text-slate-800 list-disc pl-5">
            {interactions.length > 0 && (
              <li>
                <strong>Tương tác thuốc:</strong> Ghi nhận {interactions.length} mục cảnh báo cần rà soát.
              </li>
            )}
            {duplicates.length > 0 && (
              <li>
                <strong>Trùng lặp hoạt chất:</strong> Ghi nhận {duplicates.length} hoạt chất xuất hiện ở nhiều mục thuốc.
              </li>
            )}
            {hasAnyUnknownOrIncomplete && (
              <li>
                <strong>Chưa đủ dữ liệu để đánh giá:</strong> Có {unknownItems.length + unknownDosages.length} mục thiếu thông tin hoặc chưa đủ dữ liệu tham chiếu.
              </li>
            )}
          </ul>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">3. Tương tác thuốc</h2>
          <Badge tone={interactions.length > 0 ? "danger" : "neutral"}>
            {interactions.length > 0 ? String(interactions.length) + " cảnh báo" : "Chưa ghi nhận tương tác trong phạm vi"}
          </Badge>
        </div>

        {!analysis.hasSufficientInteractionData && (
          <Alert tone="warning" title="Dữ liệu tương tác chưa đầy đủ">
            Chưa đủ thông tin đối chiếu tương tác hoàn chỉnh cho toàn bộ đơn thuốc. Không đánh đồng việc chưa thấy mục tương tác với việc hoàn toàn không có tương tác.
          </Alert>
        )}

        {interactions.length === 0 ? (
          <p className="text-base text-slate-700">
            Chưa phát hiện cặp tương tác thuốc nào trong dữ liệu tham chiếu hiện tại. Lưu ý: không tìm thấy tương tác trong danh sách kiểm tra không đồng nghĩa với không có tương tác.
          </p>
        ) : (
          <div className="space-y-3">
            {interactions.map((ix) => {
              const sev = formatSeverityMeta(ix.severity);
              const ver = formatVerificationLabel(ix.verificationStatus);
              return (
                <div
                  key={ix.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      [{sev.icon}] {ix.pairLabel}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={sev.tone}>{sev.label}</Badge>
                      <Badge tone={ver.tone}>{ver.label}</Badge>
                    </div>
                  </div>
                  {ix.mechanism && (
                    <p className="text-sm sm:text-base text-slate-700">
                      <strong>Cơ chế tham khảo:</strong> {ix.mechanism}
                    </p>
                  )}
                  <p className="text-sm sm:text-base text-slate-800">
                    <strong>Khuyến cáo:</strong> {ix.recommendation}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">4. Trùng lặp hoạt chất</h2>
          <Badge tone={duplicates.length > 0 ? "warning" : "neutral"}>
            {duplicates.length > 0 ? String(duplicates.length) + " hoạt chất trùng" : "Chưa ghi nhận trùng hoạt chất"}
          </Badge>
        </div>

        {duplicates.length === 0 ? (
          <p className="text-base text-slate-700">
            Chưa ghi nhận hoạt chất trùng lặp giữa các dòng thuốc đã đối chiếu trong đơn.
          </p>
        ) : (
          <div className="space-y-3">
            {duplicates.map((dup) => {
              const sev = formatSeverityMeta(dup.severity);
              const ver = formatVerificationLabel(dup.verificationStatus);
              return (
                <div
                  key={dup.id}
                  className="rounded-xl border border-amber-300 bg-amber-50/40 p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-slate-900">
                      [{sev.icon}] Hoạt chất: {dup.ingredientName}
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone={sev.tone}>{sev.label}</Badge>
                      <Badge tone={ver.tone}>{ver.label}</Badge>
                    </div>
                  </div>
                  <p className="text-sm sm:text-base text-slate-800">
                    <strong>Thuốc liên quan:</strong> {dup.drugsInvolved.join(", ")}
                  </p>
                  <p className="text-sm sm:text-base text-slate-700">{dup.note}</p>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">5. Đánh giá liều nếu có đủ dữ liệu</h2>
        {evaluableDosages.length === 0 ? (
          <p className="text-base text-slate-700">
            Chưa có dòng thuốc nào đủ dữ liệu liều dùng để đánh giá tham chiếu.
          </p>
        ) : (
          <div className="space-y-2.5">
            {evaluableDosages.map((d) => {
              const ver = formatVerificationLabel(d.verificationStatus);
              return (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <p className="text-base font-bold text-slate-900">{d.drugName}</p>
                    <p className="text-sm sm:text-base text-slate-700">{d.detail}</p>
                  </div>
                  <Badge tone={ver.tone}>{ver.label}</Badge>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            6. Những thuốc chưa đủ thông tin để đánh giá
          </h2>
          <Badge tone="neutral">Chưa đủ dữ liệu để đánh giá</Badge>
        </div>

        {unknownItems.length === 0 && unknownDosages.length === 0 ? (
          <p className="text-base text-slate-700">
            Không có mục bổ sung nào bị thiếu thông tin liều cơ bản trong danh sách kiểm tra.
          </p>
        ) : (
          <div className="space-y-3">
            {unknownItems.map((msg, idx) => (
              <div
                key={"unk-item-" + String(idx)}
                className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-1"
              >
                <p className="text-base font-semibold text-slate-900">{msg}</p>
                <p className="text-sm text-slate-600">
                  Lý do: thiếu thông tin đầu vào cần thiết nên chưa thể đánh giá; không kết luận là an toàn.
                </p>
              </div>
            ))}
            {unknownDosages.map((d) => (
              <div
                key={"unk-dose-" + d.id}
                className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-1"
              >
                <p className="text-base font-semibold text-slate-900">{d.drugName}</p>
                <p className="text-sm text-slate-700">
                  Lý do chưa thể phân tích liều: {d.detail}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">7. Chi tiết bằng chứng và nguồn dữ liệu</h2>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowEvidence((v) => !v)}
            className="min-h-[44px]"
          >
            {showEvidence ? "Thu gọn chi tiết bằng chứng" : "Mở rộng chi tiết bằng chứng"}
          </Button>
        </div>

        {showEvidence && (
          <div className="space-y-3 pt-1 text-sm sm:text-base text-slate-700">
            <p>
              <strong>Nguồn / chế độ dữ liệu:</strong>{" "}
              {analysis.isMock
                ? "Dữ liệu mô phỏng phục vụ giao diện & kiểm thử"
                : "Dữ liệu từ hệ thống Backend"}
              {analysis.analyzedAt ? (" · Thời điểm phân tích: " + analysis.analyzedAt) : ""}
            </p>
            {dosageChecks.map((d) => {
              const isOpen = Boolean(expandedEvidenceIds[d.id]);
              const ver = formatVerificationLabel(d.verificationStatus);
              return (
                <div key={"ev-" + d.id} className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{d.drugName}</span>
                    <div className="flex items-center gap-2">
                      <Badge tone={ver.tone}>{ver.label}</Badge>
                      <button
                        type="button"
                        onClick={() => toggleEvidenceRow(d.id)}
                        className="text-sm font-semibold text-teal-800 underline"
                      >
                        {isOpen ? "Ẩn chi tiết" : "Xem chi tiết"}
                      </button>
                    </div>
                  </div>
                  {isOpen && (
                    <p className="text-sm text-slate-700">
                      Trạng thái đối chiếu: {d.status} · Ghi chú: {d.detail}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card className="p-5 sm:p-6 space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          8. Hành động tiếp theo và cảnh báo giới hạn hệ thống
        </h2>
        <div className="flex flex-wrap gap-3">
          <Link href={"/prescriptions/" + prescriptionId + "/review"}>
            <Button type="button" variant="outline" className="min-h-[48px]">
              Quay lại rà soát đơn
            </Button>
          </Link>
          <Link href="/drugs">
            <Button type="button" variant="secondary" className="min-h-[48px]">
              Tra cứu thông tin thuốc
            </Button>
          </Link>
          <Link href="/prescriptions/new">
            <Button type="button" variant="primary" className="min-h-[48px]">
              Tạo / tải đơn thuốc khác
            </Button>
          </Link>
        </div>

        <Alert tone="warning" title="Giới hạn hệ thống & tuyên bố miễn trừ y khoa">
          {analysis.disclaimer ||
            "Hệ thống chỉ hỗ trợ tham khảo thông tin đơn thuốc và dược chất, không thay thế chẩn đoán, kê đơn hoặc tư vấn của bác sĩ và dược sĩ."}
        </Alert>
      </Card>
    </div>
  );
};