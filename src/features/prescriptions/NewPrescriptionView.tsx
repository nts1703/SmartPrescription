"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { prescriptionService } from "@/services/frontend/prescription.service";
import { MockScenarioCode, PatientProfileOption } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { StepFlowBar } from "@/components/ui/StepFlowBar";
import { toFriendlyVietnameseError } from "@/components/ui/terminology";

const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const NewPrescriptionView: React.FC = () => {
  const router = useRouter();
  const [mode, setMode] = useState<"OCR" | "MANUAL">("OCR");
  const [scenario, setScenario] = useState<MockScenarioCode>("NORMAL");
  const [title, setTitle] = useState<string>("Đơn thuốc rà soát (Mô phỏng)");
  const [profiles, setProfiles] = useState<PatientProfileOption[]>([]);
  const [profileId, setProfileId] = useState<string>("profile-self");
  const [prescriptionDate, setPrescriptionDate] = useState<string>("");
  const [hospitalName, setHospitalName] = useState<string>("");
  const [doctorName, setDoctorName] = useState<string>("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    prescriptionService
      .getProfiles()
      .then((res) => {
        if (!active) return;
        const list = res.data ?? [];
        setProfiles(list);
        if (list.length > 0 && !list.some((p) => p.id === profileId)) {
          setProfileId(list[0].id);
        }
      })
      .catch(() => {
        // Giữ giá trị mặc định nếu chưa tải được danh sách hồ sơ
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    const file = e.target.files?.[0] ?? null;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setSelectedFile(null);
      setErrorMsg("Định dạng ảnh chưa hỗ trợ. Vui lòng chọn ảnh JPG, PNG hoặc WEBP.");
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setSelectedFile(null);
      setErrorMsg("Dung lượng ảnh vượt quá giới hạn 8 MB. Vui lòng chọn ảnh nhỏ hơn hoặc chuyển sang nhập thủ công.");
      return;
    }

    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (!title.trim()) {
      setErrorMsg("Vui lòng nhập tên hoặc nhãn đơn thuốc trước khi tiếp tục.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      prescriptionService.setScenario(scenario);
      const chosenProfile = profiles.find((p) => p.id === profileId);
      const created = await prescriptionService.createAndRunMockOcr({
        title: title.trim(),
        profileId,
        prescriptionDate: prescriptionDate || undefined,
        hospitalName: hospitalName.trim() || undefined,
        doctorName: doctorName.trim() || undefined,
        imageName: selectedFile?.name || (mode === "MANUAL" ? "nhap-thu-cong.txt" : "don-thuoc-tai-len.jpg"),
        imageDataUrl: previewUrl ?? null,
      });

      router.push("/prescriptions/" + created.data.id + "/review");
    } catch (err) {
      setErrorMsg(
        toFriendlyVietnameseError(
          err,
          "Không thể tạo đơn thuốc lúc này. Bạn có thể thử lại hoặc chuyển sang chế độ nhập thủ công."
        )
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[{ label: "Trang chủ", href: "/" }, { label: "Tải / Tạo đơn thuốc" }]}
      />

      <StepFlowBar currentStep={1} backHref="/" backLabel="Trang chủ" />

      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-slate-900">
              Tải ảnh đơn thuốc hoặc nhập thủ công
            </h1>
            <p className="text-base text-slate-700">
              Sau khi tạo bản nháp, bạn sẽ chuyển sang Bước 2 để đối chiếu ảnh gốc, chỉnh sửa từng dòng thuốc và xác nhận trước khi phân tích.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0" role="group" aria-label="Chọn cách tạo đơn">
            <Button
              type="button"
              variant={mode === "OCR" ? "primary" : "outline"}
              onClick={() => {
                setMode("OCR");
                setErrorMsg(null);
              }}
              className="min-h-[48px] text-base"
            >
              Tải ảnh &amp; OCR mô phỏng
            </Button>
            <Button
              type="button"
              variant={mode === "MANUAL" ? "primary" : "outline"}
              onClick={() => {
                setMode("MANUAL");
                setErrorMsg(null);
              }}
              className="min-h-[48px] text-base"
            >
              Nhập thủ công
            </Button>
          </div>
        </div>

        {errorMsg && (
          <Alert tone="danger" title="Không thể tiếp tục">
            <div className="space-y-2">
              <p>{errorMsg}</p>
              {mode === "OCR" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setMode("MANUAL");
                    setErrorMsg(null);
                  }}
                >
                  Chuyển sang nhập thủ công
                </Button>
              )}
            </div>
          </Alert>
        )}
      </Card>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Thông tin chung &amp; hồ sơ</h2>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Tên / nhãn đơn thuốc *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Hồ sơ áp dụng
            </label>
            <select
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
            >
              {profiles.length > 0 ? (
                profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.relationship})
                  </option>
                ))
              ) : (
                <option value="profile-self">Hồ sơ cá nhân (Mô phỏng)</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Kịch bản dữ liệu mẫu (khi chưa nối Backend)
            </label>
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value as MockScenarioCode)}
              disabled={submitting}
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
            >
              <option value="NORMAL">Mặc định (Có mục chưa đối sánh / cần kiểm tra)</option>
              <option value="DUPLICATE_PARACETAMOL">Kịch bản trùng hoạt chất Paracetamol</option>
              <option value="MISSING_DOSE">Kịch bản thiếu thông tin liều dùng (UNKNOWN)</option>
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Ngày kê đơn
              </label>
              <input
                type="date"
                value={prescriptionDate}
                onChange={(e) => setPrescriptionDate(e.target.value)}
                disabled={submitting}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-800 mb-1">
                Cơ sở khám chữa bệnh
              </label>
              <input
                type="text"
                value={hospitalName}
                onChange={(e) => setHospitalName(e.target.value)}
                disabled={submitting}
                placeholder="Tùy chọn"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-800 mb-1">
              Bác sĩ kê đơn
            </label>
            <input
              type="text"
              value={doctorName}
              onChange={(e) => setDoctorName(e.target.value)}
              disabled={submitting}
              placeholder="Tùy chọn"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-base text-slate-900"
            />
          </div>
        </Card>

        <Card className="lg:col-span-6 p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            {mode === "OCR" ? "Tải ảnh đơn thuốc & xem trước" : "Khởi tạo danh sách thuốc thủ công"}
          </h2>

          {mode === "OCR" ? (
            <>
              <div>
                <label className="block text-sm font-semibold text-slate-800 mb-1">
                  Chọn file ảnh đơn thuốc (JPG, PNG, WEBP — tối đa 8 MB)
                </label>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={submitting}
                  className="block w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm sm:text-base text-slate-800"
                />
              </div>

              {previewUrl ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    Ảnh xem trước: {selectedFile?.name}
                  </p>
                  <img
                    src={previewUrl}
                    alt="Xem trước ảnh đơn thuốc"
                    className="max-h-72 w-auto mx-auto rounded-lg object-contain"
                  />
                </div>
              ) : (
                <Alert tone="info" title="Chưa có ảnh xem trước">
                  Bạn có thể chọn file ảnh để đối chiếu ở Bước 2, hoặc bấm tiếp tục để khởi tạo bản nháp và thêm/sửa từng dòng thuốc.
                </Alert>
              )}
            </>
          ) : (
            <Alert tone="info" title="Chế độ nhập thủ công">
              Hệ thống sẽ tạo bản nháp đơn thuốc trống hoặc mẫu để bạn tự thêm/sửa từng dòng thuốc, liều dùng và đối sánh danh mục ở Bước 2.
            </Alert>
          )}

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              disabled={submitting}
              className="min-h-[48px] px-5 text-base"
            >
              {submitting
                ? "Đang xử lý & chuyển sang rà soát..."
                : mode === "OCR"
                  ? "Chạy OCR mô phỏng & chuyển rà soát"
                  : "Tạo bản nháp & chuyển rà soát"}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
};