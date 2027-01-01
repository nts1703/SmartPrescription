"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Alert } from "@/components/ui/Alert";
import { Checkbox } from "@/components/ui/Checkbox";
import {
  live,
  json,
  rxApi,
  rxLink,
  message,
  type Profile,
} from "@/services/frontend/live-api";
import { checkOwner, uploadOcr, type Rx } from "@/services/frontend/rx-live";
export function NewPrescriptionView({ isGuest }: { isGuest: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedProfileId = searchParams.get("profileId") ?? "";
  const [ready, setReady] = useState(false),
    [profiles, setProfiles] = useState<Profile[]>([]),
    [profile, setProfile] = useState(""),
    [defaultUsageStatus, setDefaultUsageStatus] = useState<"ACTIVE" | "STOPPED" | "COMPLETED">("ACTIVE"),
    [title, setTitle] = useState("Đơn thuốc mới"),
    [date, setDate] = useState(""),
    [hospital, setHospital] = useState(""),
    [doctor, setDoctor] = useState(""),
    [mode, setMode] = useState<"OCR" | "MANUAL">("OCR"),
    [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState(""),
    [accepted, setAccepted] = useState(false),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [created, setCreated] = useState<Rx | null>(null);
  useEffect(() => {
    let active = true;
    checkOwner(isGuest)
      .then((p) => {
        if (active) {
          setProfiles(p);
          const savedDefault = window.localStorage.getItem("smartprescription.default-profile") ?? "";
          setProfile(
            p.some((profile) => profile.id === requestedProfileId)
              ? requestedProfileId
              : p.some((profile) => profile.id === savedDefault)
                ? savedDefault
                : p.find((profile) => profile.relation === "SELF")?.id ?? p[0]?.id ?? "",
          );
          setReady(true);
        }
      })
      .catch((e) => {
        if (active) setErr(message(e));
      });
    return () => {
      active = false;
    };
  }, [isGuest, requestedProfileId]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready || !accepted || (!isGuest && !profile)) return;
    if (mode === "OCR" && !file) return;
    setBusy(true);
    setErr("");
    try {
      let rx = created;
      if (!rx) {
        rx = await live<Rx>(
          rxApi("", isGuest),
          json("POST", {
            title: title.trim(),
            prescriptionDate: date || null,
            hospitalName: hospital.trim() || null,
            doctorName: doctor.trim() || null,
            ...(isGuest ? {} : { profileId: profile }),
            ...(!isGuest ? { defaultUsageStatus } : {}),
          }),
        );
        setCreated(rx);
      }
      if (mode === "OCR" && file) rx = await uploadOcr(rx, file, isGuest, false, defaultUsageStatus);
      router.push(`${rxLink(rx.id, "review", isGuest)}${isGuest ? "&" : "?"}defaultUsageStatus=${defaultUsageStatus}`);
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold sm:text-3xl">Tải ảnh hoặc nhập đơn thuốc</h1>
      <Alert tone="warning" title="Môi trường đồ án">
        Chỉ tải ảnh tổng hợp hoặc đã xóa thông tin định danh; OCR và phân tích
        là tham khảo, chưa xác minh lâm sàng.
      </Alert>
      {err && (
        <Alert tone="danger" title="Lỗi">
          {err}
        </Alert>
      )}
      {!ready ? (
        <div className="flex gap-4">
          <Link href="/login">Đăng nhập</Link>
          <Link href="/profile">Điều khoản tài khoản</Link>
          <Link href="/guest">Bắt đầu phiên khách</Link>
        </div>
      ) : (
        <form onSubmit={submit} className="grid min-w-0 gap-4 sm:gap-5 lg:grid-cols-12">
          <Card className="h-fit min-w-0 space-y-3 p-4 sm:p-5 lg:col-span-5">
            <h2 className="font-bold">Thông tin chung & hồ sơ</h2>
            <Input
              label="Tên đơn thuốc"
              required
              maxLength={200}
              value={title}
              disabled={!!created || busy}
              onChange={(e) => setTitle(e.target.value)}
            />
            {isGuest ? (
              <p>Phiên khách tạm thời</p>
            ) : (
              <Select
                label="Hồ sơ áp dụng"
                options={profiles.map((p) => ({ value: p.id, label: p.name }))}
                value={profile}
                disabled={!!created || busy}
                onChange={(e) => setProfile(e.target.value)}
              />
            )}
            {!isGuest && (
              <Select
                label="Trạng thái sử dụng của đơn thuốc này"
                value={defaultUsageStatus}
                disabled={!!created || busy}
                onChange={(e) => setDefaultUsageStatus(e.target.value as "ACTIVE" | "STOPPED" | "COMPLETED")}
                options={[
                  { value: "ACTIVE", label: "Đang dùng" },
                  { value: "STOPPED", label: "Đã ngừng" },
                  { value: "COMPLETED", label: "Đã hoàn thành" },
                ]}
              />
            )}
            <Input
              label="Ngày kê đơn"
              type="date"
              value={date}
              disabled={!!created || busy}
              onChange={(e) => setDate(e.target.value)}
            />
            <Input
              label="Cơ sở khám chữa bệnh"
              maxLength={200}
              value={hospital}
              disabled={!!created || busy}
              onChange={(e) => setHospital(e.target.value)}
            />
            <Input
              label="Bác sĩ kê đơn"
              maxLength={150}
              value={doctor}
              disabled={!!created || busy}
              onChange={(e) => setDoctor(e.target.value)}
            />
          </Card>
          <Card className="min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Button
                disabled={busy}
                variant={mode === "OCR" ? "primary" : "outline"}
                className="min-h-11"
                onClick={() => setMode("OCR")}
              >
                Tải ảnh & OCR
              </Button>
              <Button
                disabled={busy}
                variant={mode === "MANUAL" ? "primary" : "outline"}
                className="min-h-11"
                onClick={() => setMode("MANUAL")}
              >
                Nhập thủ công
              </Button>
            </div>
            {mode === "OCR" ? (
              <>
                <Input
                  label="Ảnh JPG, PNG hoặc WEBP (tối đa 8 MB)"
                  type="file"
                  accept="image/*"
                  disabled={busy}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    setFile(null);
                    setPreview("");
                    setErr("");
                    if (
                      f &&
                      ["image/jpeg", "image/png", "image/webp"].includes(
                        f.type,
                      ) &&
                      f.size > 0 &&
                      f.size <= 8 * 1024 * 1024
                    ) {
                      setFile(f);
                      setPreview(URL.createObjectURL(f));
                    } else if (f) setErr("Ảnh sai định dạng hoặc kích thước.");
                  }}
                />
                {preview && (
                  <Image
                    width={640}
                    height={480}
                    unoptimized
                    src={preview}
                    alt="Ảnh xem trước"
                    className="w-full max-h-72 object-contain"
                  />
                )}
              </>
            ) : (
              <p>
                Nhập từng dòng thuốc tại bước rà soát; không tự động xác nhận.
              </p>
            )}
            <Checkbox
              label="Tôi xác nhận dữ liệu thử nghiệm đã loại bỏ thông tin cá nhân."
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              disabled={busy}
            />
            <Button
              type="submit"
              className="min-h-11 w-full sm:w-auto"
              isLoading={busy}
              disabled={
                !accepted || (!isGuest && !profile) || (mode === "OCR" && !file)
              }
            >
              {mode === "OCR" ? "Chạy OCR" : "Tạo đơn và nhập thuốc"}
            </Button>
            {created && (
              <Link
                href={rxLink(created.id, "review", isGuest)}
                className="block text-teal-700 underline"
              >
                Mở bản nháp đã tạo (nếu OCR thất bại)
              </Link>
            )}
          </Card>
        </form>
      )}
    </div>
  );
}
