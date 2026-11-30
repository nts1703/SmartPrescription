﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { prescriptionService } from "@/services/frontend/prescription.service";
import { DrugSummary, PrescriptionDraftItem, PrescriptionRecord } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const PrescriptionReviewView: React.FC<{ prescriptionId: string }> = ({ prescriptionId }) => {
const router = useRouter();
const [rx, setRx] = useState<PrescriptionRecord | null>(null);
const [items, setItems] = useState<PrescriptionDraftItem[]>([]);
const [candidates, setCandidates] = useState<DrugSummary[]>([]);
const [loading, setLoading] = useState(true);
const [saving, setSaving] = useState(false);
const [confirming, setConfirming] = useState(false);
const [analyzing, setAnalyzing] = useState(false);
const [errorMsg, setErrorMsg] = useState<string | null>(null);
const [statusMsg, setStatusMsg] = useState<string | null>(null);
const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

const loadData = async () => {
setLoading(true);
setErrorMsg(null);
try {
  const [rxRes, drugRes] = await Promise.all([
    prescriptionService.getPrescriptionById(prescriptionId),
    prescriptionService.getCandidateDrugs(""),
  ]);
  setRx(rxRes.data);
  setItems(rxRes.data ? rxRes.data.items.map((x) => ({ ...x })) : []);
  setCandidates(drugRes.data);
  setHasUnsavedChanges(false);
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Không thể tải dữ liệu đơn thuốc.");
} finally {
  setLoading(false);
}
};

useEffect(() => {
loadData();
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [prescriptionId]);

const mutateItem = (itemId: string, updater: (prev: PrescriptionDraftItem) => PrescriptionDraftItem) => {
setItems((prev) => prev.map((it) => (it.id === itemId ? updater(it) : it)));
setHasUnsavedChanges(true);
setStatusMsg(null);
};

const handleSelectCandidate = (itemId: string, drugId: string) => {
const found = candidates.find((c) => c.id === drugId);
mutateItem(itemId, (prev) => {
  if (!found) {
    return { ...prev, matchedDrugId: null, matchedDrugName: null, matchStatus: "UNMATCHED", uncertain: true };
  }
  return {
    ...prev,
    matchedDrugId: found.id,
    matchedDrugName: found.name,
    strength: prev.strength || found.strength,
    dosageForm: prev.dosageForm || found.dosageForm,
    matchStatus: "EXACT",
    uncertain: false,
  };
});
};

const handleSaveDraft = async () => {
setSaving(true);
setErrorMsg(null);
try {
  const res = await prescriptionService.saveDraftItems(prescriptionId, items);
  setRx(res.data);
  setItems(res.data.items.map((x) => ({ ...x })));
  setHasUnsavedChanges(false);
  setStatusMsg(res.message || "Đã lưu bản nháp.");
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Lỗi khi lưu bản nháp.");
} finally {
  setSaving(false);
}
};

const handleConfirm = async () => {
setConfirming(true);
setErrorMsg(null);
try {
  const res = await prescriptionService.confirmPrescription(prescriptionId, items);
  setRx(res.data);
  setItems(res.data.items.map((x) => ({ ...x })));
  setHasUnsavedChanges(false);
  setStatusMsg(res.message || "Đã xác nhận đơn thuốc.");
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Lỗi khi xác nhận đơn thuốc.");
} finally {
  setConfirming(false);
}
};

const handleAnalyze = async () => {
setAnalyzing(true);
setErrorMsg(null);
try {
  await prescriptionService.analyzeConfirmedPrescription(prescriptionId);
  router.push(`/prescriptions/${prescriptionId}/analysis`);
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Không thể phân tích đơn thuốc.");
} finally {
  setAnalyzing(false);
}
};

if (loading) return <PageSkeleton />;

if (errorMsg && !rx) {
return (
  <div className="space-y-4">
    <ErrorState message={errorMsg} onRetry={loadData} />
    <Link href="/prescriptions/new">
      <Button variant="outline">Quay lại tải đơn thuốc</Button>
    </Link>
  </div>
);
}

if (!rx) {
return (
  <EmptyState
    title="Không tìm thấy đơn thuốc"
    description={`Đơn thuốc mã "${prescriptionId}" không tồn tại trong phiên dữ liệu mô phỏng hiện tại.`}
    action={
      <Link href="/prescriptions/new">
        <Button variant="primary">Tải đơn thuốc mới</Button>
      </Link>
    }
  />
);
}

const canAnalyzeNow =
Boolean(rx.isConfirmedForAnalysis) &&
rx.status !== "DRAFT" &&
rx.confirmedRevision === rx.revision &&
!hasUnsavedChanges;

return (
<div className="space-y-6">
  <Breadcrumb
    items={[
      { label: "Trang chủ", href: "/" },
      { label: "Tải đơn thuốc", href: "/prescriptions/new" },
      { label: "Rà soát & Xác nhận OCR" },
    ]}
  />

  <div className="flex flex-wrap items-start justify-between gap-4">
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-2xl font-bold text-slate-900">{rx.title}</h1>
        <Badge tone={canAnalyzeNow ? "success" : "warning"}>
          {canAnalyzeNow ? "Đã xác nhận (Sẵn sàng phân tích)" : "Chưa xác nhận / Cần rà soát"}
        </Badge>
        <Badge tone="info">Revision #{rx.revision}</Badge>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        Hồ sơ: <strong>{rx.profileName}</strong> · Hệ thống không tự động chọn ứng viên thuốc thay bạn.
      </p>
    </div>

    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" isLoading={saving} onClick={handleSaveDraft}>
        Lưu bản nháp
      </Button>
      <Button variant="secondary" size="sm" isLoading={confirming} onClick={handleConfirm}>
        Xác nhận thông tin đơn
      </Button>
      <Button variant="primary" size="sm" disabled={!canAnalyzeNow} isLoading={analyzing} onClick={handleAnalyze}>
        Phân tích đơn thuốc
      </Button>
    </div>
  </div>

  {!canAnalyzeNow ? (
    <Alert tone="warning" title="Bắt buộc xác nhận đơn trước khi phân tích">
      Bạn phải bấm <strong>Lưu bản nháp</strong> (nếu vừa sửa) và bấm <strong>Xác nhận thông tin đơn</strong> trước khi phân tích. Nếu chỉnh sửa sau khi đã xác nhận, trạng thái xác nhận cũ sẽ bị hủy để tránh phân tích trên dữ liệu cũ.
    </Alert>
  ) : null}

  {errorMsg ? <ErrorState message={errorMsg} onRetry={loadData} /> : null}
  {statusMsg ? (
    <Alert tone="success" title="Trạng thái thao tác">
      {statusMsg}
    </Alert>
  ) : null}

  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
      <h2 className="font-bold text-sm text-slate-900">Ảnh đơn thuốc &amp; Văn bản OCR thô</h2>
      {rx.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={rx.imageUrl} alt={rx.title} className="w-full max-h-64 object-contain rounded-lg border border-slate-200 bg-slate-50" />
      ) : null}
      <pre className="whitespace-pre-wrap font-sans text-xs bg-slate-50 p-3 rounded-lg border border-slate-200 text-slate-700">
        {rx.rawOcrText || "Không có văn bản OCR"}
      </pre>
    </Card>

    <div className="lg:col-span-8 space-y-4">
      {items.length === 0 ? (
        <EmptyState title="Đơn thuốc chưa có dòng thuốc nào" description="Không có dòng thuốc nào được trích xuất hoặc thêm vào đơn này." />
      ) : (
        items.map((item, idx) => (
          <Card key={item.id} className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-slate-900">
                  Thuốc #{idx + 1}: {item.rawDrugName || "(Chưa nhập tên)"}
                </span>
                <Badge tone={item.uncertain || !item.matchedDrugId ? "warning" : "success"}>
                  {item.matchedDrugId ? `Đã đối sánh (${item.matchStatus})` : "Chưa đối sánh thuốc"}
                </Badge>
              </div>
              <span className="text-xs text-slate-500">Độ tin cậy OCR: {Math.round(item.ocrConfidence * 100)}%</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor={`raw-${item.id}`} className="block font-semibold text-slate-700 mb-1">
                  Tên thuốc ghi nhận / chỉnh sửa
                </label>
                <input
                  id={`raw-${item.id}`}
                  value={item.rawDrugName}
                  onChange={(e) => mutateItem(item.id, (prev) => ({ ...prev, rawDrugName: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div>
                <label htmlFor={`match-${item.id}`} className="block font-semibold text-slate-700 mb-1">
                  Đối sánh danh mục thuốc (chọn thủ công)
                </label>
                <select
                  id={`match-${item.id}`}
                  value={item.matchedDrugId ?? ""}
                  onChange={(e) => handleSelectCandidate(item.id, e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="">-- Chưa chọn thuốc khớp --</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.strength})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor={`dose-${item.id}`} className="block font-semibold text-slate-700 mb-1">
                  Liều mỗi lần
                </label>
                <input
                  id={`dose-${item.id}`}
                  value={item.dosePerTime ?? ""}
                  onChange={(e) => mutateItem(item.id, (prev) => ({ ...prev, dosePerTime: e.target.value || null }))}
                  placeholder="Ví dụ: 1 viên"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
              <div>
                <label htmlFor={`freq-${item.id}`} className="block font-semibold text-slate-700 mb-1">
                  Tần suất / ngày
                </label>
                <input
                  id={`freq-${item.id}`}
                  value={item.timesPerDay ?? ""}
                  onChange={(e) => mutateItem(item.id, (prev) => ({ ...prev, timesPerDay: e.target.value || null }))}
                  placeholder="Ví dụ: 2 lần/ngày"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                />
              </div>
            </div>
          </Card>
        ))
      )}
    </div>
  </div>
</div>
);
};
