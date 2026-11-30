﻿"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { prescriptionService } from "@/services/frontend/prescription.service";
import { MockScenarioCode, PatientProfileOption } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { ErrorState } from "@/components/ui/ErrorState";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_BYTES = 8 * 1024 * 1024;

interface ManualRow {
drugName: string;
strength: string;
dosePerTime: string;
timesPerDay: string;
instructions: string;
}

export const NewPrescriptionView: React.FC = () => {
const router = useRouter();
const [profiles, setProfiles] = useState<PatientProfileOption[]>([]);
const [mode, setMode] = useState<"OCR_UPLOAD" | "MANUAL">("OCR_UPLOAD");
const [scenario, setScenario] = useState<MockScenarioCode>(prescriptionService.getScenario());

const [title, setTitle] = useState("Đơn thuốc tải lên (Mô phỏng)");
const [profileId, setProfileId] = useState("profile-self");
const [prescriptionDate, setPrescriptionDate] = useState("");
const [hospitalName, setHospitalName] = useState("");
const [doctorName, setDoctorName] = useState("");

const [fileName, setFileName] = useState("");
const [previewUrl, setPreviewUrl] = useState<string | null>(null);
const [manualRows, setManualRows] = useState<ManualRow[]>([
{ drugName: "", strength: "", dosePerTime: "", timesPerDay: "", instructions: "" },
]);

const [submitting, setSubmitting] = useState(false);
const [errorMsg, setErrorMsg] = useState<string | null>(null);

useEffect(() => {
prescriptionService.getProfiles().then((res) => {
  setProfiles(res.data);
  if (res.data[0]) setProfileId(res.data[0].id);
});
}, []);

const handleScenarioChange = (next: MockScenarioCode) => {
setScenario(next);
prescriptionService.setScenario(next);
setErrorMsg(null);
};

const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
setErrorMsg(null);
const file = e.target.files?.[0];
if (!file) return;

if (!ACCEPTED_TYPES.includes(file.type)) {
  setErrorMsg("Định dạng file không được hỗ trợ (HTTP 415 mô phỏng). Vui lòng chọn JPG, PNG hoặc WEBP.");
  return;
}
if (file.size > MAX_FILE_BYTES) {
  setErrorMsg("File vượt quá dung lượng tối đa 8MB (HTTP 413 mô phỏng).");
  return;
}

setFileName(file.name);
const reader = new FileReader();
reader.onload = () => {
  setPreviewUrl(typeof reader.result === "string" ? reader.result : null);
};
reader.readAsDataURL(file);
};

const updateManualRow = (idx: number, field: keyof ManualRow, val: string) => {
setManualRows((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
};

const addManualRow = () => {
setManualRows((prev) => [
  ...prev,
  { drugName: "", strength: "", dosePerTime: "", timesPerDay: "", instructions: "" },
]);
};

const handleSubmit = async (e: React.FormEvent) => {
e.preventDefault();
setErrorMsg(null);

if (mode === "OCR_UPLOAD" && !fileName && scenario !== "EMPTY") {
  setErrorMsg("Vui lòng chọn ảnh đơn thuốc trước khi chạy OCR mô phỏng.");
  return;
}

const validManual = manualRows.filter((r) => r.drugName.trim().length > 0);
if (mode === "MANUAL" && validManual.length === 0 && scenario !== "EMPTY") {
  setErrorMsg("Vui lòng nhập ít nhất một tên thuốc ở chế độ nhập thủ công.");
  return;
}

setSubmitting(true);
try {
  const res = await prescriptionService.createAndRunMockOcr({
    title,
    profileId,
    prescriptionDate,
    hospitalName,
    doctorName,
    imageName: fileName || "nhap-thu-cong.png",
    imageDataUrl: previewUrl,
    manualItems: mode === "MANUAL" ? validManual : undefined,
  });
  router.push(`/prescriptions/${res.data.id}/review`);
} catch (err) {
  setErrorMsg(err instanceof Error ? err.message : "Không thể xử lý đơn thuốc.");
} finally {
  setSubmitting(false);
}
};

return (
<div className="space-y-6">
  <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tải / Tạo đơn thuốc" }]} />

  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold text-slate-900">Tải ảnh hoặc nhập đơn thuốc</h1>
      <p className="mt-1 text-sm text-slate-600">
        Sau khi trích xuất OCR mô phỏng hoặc nhập thủ công, bạn sẽ rà soát và xác nhận trước khi phân tích.
      </p>
    </div>
    <div className="flex gap-2">
      <Button variant={mode === "OCR_UPLOAD" ? "primary" : "outline"} size="sm" onClick={() => setMode("OCR_UPLOAD")}>
        Tải ảnh &amp; OCR mô phỏng
      </Button>
      <Button variant={mode === "MANUAL" ? "primary" : "outline"} size="sm" onClick={() => setMode("MANUAL")}>
        Nhập thủ công
      </Button>
    </div>
  </div>

  <Card className="p-4 bg-slate-50 border-slate-200">
    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
      <Select
        label="Kịch bản dữ liệu giả lập (Mock Scenario)"
        value={scenario}
        onChange={(e) => handleScenarioChange(e.target.value as MockScenarioCode)}
        options={[
          { value: "NORMAL", label: "Bình thường (Có mục chưa đối sánh / cần kiểm tra)" },
          { value: "EMPTY", label: "Không có dữ liệu (0 dòng thuốc)" },
          { value: "MISSING_FIELDS", label: "Dữ liệu thiếu trường liều/hàm lượng" },
          { value: "UNVERIFIED_RESULT", label: "Kết quả phân tích ở mức ứng viên / chưa xác minh" },
          { value: "GUEST_EXPIRED", label: "Phiên khách hết hạn" },
          { value: "UNAUTHORIZED_401", label: "Lỗi 401 (Chưa xác thực)" },
          { value: "FORBIDDEN_403", label: "Lỗi 403 (Không có quyền)" },
          { value: "REVISION_CONFLICT_409", label: "Lỗi 409 (Xung đột revision)" },
          { value: "SERVER_ERROR_500", label: "Lỗi 500 (Lỗi máy chủ)" },
        ]}
      />
      <div className="md:col-span-2 text-xs text-slate-600">
        Dùng để kiểm thử đủ các trạng thái giao diện khi Backend chưa ghép.
      </div>
    </div>
  </Card>

  {errorMsg ? <ErrorState title="Lỗi xử lý đơn thuốc" message={errorMsg} /> : null}

  <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
    <Card className="lg:col-span-5 p-5 space-y-4">
      <h2 className="font-bold text-base text-slate-900">Thông tin chung &amp; Hồ sơ</h2>
      <Input label="Tên / nhãn đơn thuốc" required value={title} onChange={(e) => setTitle(e.target.value)} />
      <Select
        label="Hồ sơ áp dụng"
        value={profileId}
        onChange={(e) => setProfileId(e.target.value)}
        options={profiles.map((p) => ({ value: p.id, label: `${p.fullName} (${p.relationship})` }))}
      />
      <Input label="Ngày kê đơn" type="date" value={prescriptionDate} onChange={(e) => setPrescriptionDate(e.target.value)} />
      <Input label="Cơ sở khám chữa bệnh" value={hospitalName} onChange={(e) => setHospitalName(e.target.value)} placeholder="Tùy chọn" />
      <Input label="Bác sĩ kê đơn" value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Tùy chọn" />
    </Card>

    <Card className="lg:col-span-7 p-5 space-y-4">
      {mode === "OCR_UPLOAD" ? (
        <>
          <h2 className="font-bold text-base text-slate-900">Tải ảnh đơn thuốc &amp; xem trước</h2>
          <Input
            label="Chọn file ảnh đơn thuốc (JPG, PNG, WEBP — tối đa 8MB)"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFileChange}
          />
          {previewUrl ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700">Xem trước ảnh: {fileName}</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewUrl}
                alt="Xem trước ảnh đơn thuốc"
                className="max-h-72 w-full object-contain rounded-xl border border-slate-200 bg-slate-50"
              />
            </div>
          ) : (
            <Alert tone="info" title="Chưa có ảnh xem trước">
              Hãy chọn file ảnh để xem trước trước khi chạy OCR mô phỏng.
            </Alert>
          )}
        </>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-base text-slate-900">Nhập danh sách thuốc thủ công</h2>
            <Button variant="outline" size="sm" onClick={addManualRow}>
              + Thêm dòng thuốc
            </Button>
          </div>
          {manualRows.map((row, idx) => (
            <div key={idx} className="p-3 rounded-xl border border-slate-200 space-y-2.5 bg-slate-50/50">
              <p className="text-xs font-bold text-slate-700">Dòng thuốc #{idx + 1}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <Input label="Tên thuốc" required={idx === 0} value={row.drugName} onChange={(e) => updateManualRow(idx, "drugName", e.target.value)} />
                <Input label="Hàm lượng" value={row.strength} onChange={(e) => updateManualRow(idx, "strength", e.target.value)} />
                <Input label="Liều mỗi lần" value={row.dosePerTime} onChange={(e) => updateManualRow(idx, "dosePerTime", e.target.value)} />
                <Input label="Số lần / ngày" value={row.timesPerDay} onChange={(e) => updateManualRow(idx, "timesPerDay", e.target.value)} />
              </div>
              <Input label="Cách dùng / ghi chú" value={row.instructions} onChange={(e) => updateManualRow(idx, "instructions", e.target.value)} />
            </div>
          ))}
        </div>
      )}

      <div className="pt-2">
        <Button type="submit" variant="primary" isLoading={submitting}>
          {mode === "OCR_UPLOAD" ? "Chạy OCR mô phỏng & chuyển rà soát" : "Lưu bản nháp & chuyển rà soát"}
        </Button>
      </div>
    </Card>
  </form>
</div>
);
};
