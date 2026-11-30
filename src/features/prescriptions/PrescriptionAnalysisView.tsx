﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { prescriptionService } from "@/services/frontend/prescription.service";
import { PrescriptionAnalysisResult, PrescriptionRecord } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const PrescriptionAnalysisView: React.FC<{ prescriptionId: string }> = ({ prescriptionId }) => {
const [rx, setRx] = useState<PrescriptionRecord | null>(null);
const [analysis, setAnalysis] = useState<PrescriptionAnalysisResult | null>(null);
const [loading, setLoading] = useState(true);
const [errorMsg, setErrorMsg] = useState<string | null>(null);

const loadAnalysis = async () => {
setLoading(true);
setErrorMsg(null);
try {
  const rxRes = await prescriptionService.getPrescriptionById(prescriptionId);
  setRx(rxRes.data);
  if (!rxRes.data || !rxRes.data.isConfirmedForAnalysis || rxRes.data.status === "DRAFT" || rxRes.data.confirmedRevision !== rxRes.data.revision) {
    setAnalysis(null);
    setLoading(false);
    return;
  }
  const res = await prescriptionService.getAnalysisResult(prescriptionId);
  setAnalysis(res.data);
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Không thể tải kết quả phân tích.");
} finally {
  setLoading(false);
}
};

useEffect(() => {
loadAnalysis();
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [prescriptionId]);

if (loading) return <PageSkeleton />;
if (errorMsg) return <ErrorState message={errorMsg} onRetry={loadAnalysis} />;

if (!rx || !rx.isConfirmedForAnalysis || !analysis) {
return (
  <div className="space-y-4">
    <Breadcrumb
      items={[
        { label: "Trang chủ", href: "/" },
        { label: "Rà soát OCR", href: `/prescriptions/${prescriptionId}/review` },
        { label: "Kết quả phân tích" },
      ]}
    />
    <Alert tone="warning" title="Chưa thể hiển thị kết quả phân tích hợp lệ">
      Đơn thuốc chưa được xác nhận ở phiên bản hiện tại (revision). Vui lòng quay lại bước rà soát và bấm <strong>Xác nhận thông tin đơn</strong> trước khi phân tích.
    </Alert>
    <Link href={`/prescriptions/${prescriptionId}/review`}>
      <Button variant="primary">Quay lại trang rà soát &amp; xác nhận</Button>
    </Link>
  </div>
);
}

return (
<div className="space-y-6">
  <Breadcrumb
    items={[
      { label: "Trang chủ", href: "/" },
      { label: "Rà soát OCR", href: `/prescriptions/${prescriptionId}/review` },
      { label: "Kết quả phân tích" },
    ]}
  />

  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Kết quả phân tích đơn thuốc (Mô phỏng)</h1>
      <p className="mt-1 text-sm text-slate-600">
        Đơn: <strong>{rx.title}</strong> · Phân tích dựa trên xác nhận Revision #<strong>{analysis.basedOnConfirmedRevision}</strong>
      </p>
    </div>
    <Link href={`/prescriptions/${prescriptionId}/review`}>
      <Button variant="outline" size="sm">Sửa &amp; xác nhận lại đơn</Button>
    </Link>
  </div>

  <Alert tone="info" title="Lưu ý tham khảo y khoa">
    {analysis.disclaimer}
  </Alert>

  <Alert tone={analysis.hasSufficientInteractionData ? "warning" : "info"} title="Nhận định tổng quan">
    {analysis.overallStatusNote}
  </Alert>

  <Card className="p-5 space-y-3">
    <h2 className="font-bold text-base text-slate-900">1. Cảnh báo trùng hoạt chất</h2>
    {analysis.duplicateIngredients.length === 0 ? (
      <p className="text-sm text-slate-600">Chưa phát hiện trùng hoạt chất trong dữ liệu mô phỏng hiện tại.</p>
    ) : (
      analysis.duplicateIngredients.map((dup) => (
        <div key={dup.id} className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/50 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sm text-slate-900">Hoạt chất: {dup.ingredientName}</span>
            <Badge tone="warning">Mức độ: {dup.severity}</Badge>
            <Badge tone={dup.verificationStatus === "VERIFIED" ? "info" : "neutral"}>
              {dup.verificationStatus === "VERIFIED" ? "Đã xác minh (Mock)" : "Ứng viên / Chưa xác minh"}
            </Badge>
          </div>
          <p className="text-xs text-slate-700">Thuốc liên quan: {dup.drugsInvolved.join(", ")}</p>
          <p className="text-xs text-slate-800">{dup.note}</p>
        </div>
      ))
    )}
  </Card>

  <Card className="p-5 space-y-3">
    <h2 className="font-bold text-base text-slate-900">2. Tương tác thuốc</h2>
    {analysis.interactions.length === 0 ? (
      <p className="text-sm text-slate-600">Không có dữ liệu tương tác ghi nhận trong kịch bản này (không suy luận thành kết luận an toàn).</p>
    ) : (
      analysis.interactions.map((inter) => (
        <div key={inter.id} className="p-3.5 rounded-xl border border-slate-200 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-sm text-slate-900">{inter.pairLabel}</span>
            <Badge tone="warning">Mức độ: {inter.severity}</Badge>
            <Badge tone={inter.verificationStatus === "VERIFIED" ? "info" : "neutral"}>
              {inter.verificationStatus === "VERIFIED" ? "Đã xác minh (Mock)" : "Ứng viên / Chưa xác minh"}
            </Badge>
          </div>
          <p className="text-xs text-slate-700">Cơ chế: {inter.mechanism}</p>
          <p className="text-xs text-slate-800">Khuyến nghị: {inter.recommendation}</p>
        </div>
      ))
    )}
  </Card>

  <Card className="p-5 space-y-3">
    <h2 className="font-bold text-base text-slate-900">3. Kiểm tra liều dùng &amp; thông tin UNKNOWN</h2>
    {analysis.unknownItems.length > 0 ? (
      <Alert tone="warning" title="Các mục còn thiếu thông tin (UNKNOWN)">
        {analysis.unknownItems.join(", ")} — cần kiểm tra lại trên đơn gốc hoặc hỏi nhân viên y tế.
      </Alert>
    ) : null}
    <div className="space-y-2">
      {analysis.dosageChecks.map((dc) => (
        <div key={dc.id} className="p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <p className="font-bold text-sm text-slate-900">{dc.drugName}</p>
            <p className="text-slate-700">{dc.detail}</p>
          </div>
          <Badge tone={dc.status === "UNKNOWN" ? "warning" : "info"}>
            {dc.status} ({dc.verificationStatus})
          </Badge>
        </div>
      ))}
    </div>
  </Card>
</div>
);
};
