"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Checkbox } from "@/components/ui/Checkbox";
import { Badge } from "@/components/ui/Badge";
import {
  live,
  json,
  guest,
  message,
  type Guest,
} from "@/services/frontend/live-api";
export function GuestModeView() {
  const [state, setState] = useState<Guest | null>(null),
    [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  useEffect(() => {
    guest()
      .then((s) => {
        setState(s);
        setAccepted(s.consentAccepted);
      })
      .catch((e) => setErr(message(e)));
  }, []);
  async function start() {
    if (!accepted) return;
    setBusy(true);
    setErr("");
    try {
      const s = await live<Guest>("/api/guest/session", { method: "POST" });
      setState(
        await live<Guest>(
          "/api/guest/consent",
          json("POST", { version: s.requiredConsentVersion, accepted: true }),
        ),
      );
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function end() {
    if (!window.confirm("Kết thúc phiên và xóa đơn tạm thời?")) return;
    setBusy(true);
    try {
      await live("/api/guest/session", { method: "DELETE" });
      setState(await guest());
      setAccepted(false);
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  const active = state?.status === "ACTIVE" && state.consentAccepted;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Chế độ khách</h1>
      <Alert tone="warning" title="Phiên tạm thời">
        Phiên hết hạn sau 30 phút không hoạt động hoặc tối đa 24 giờ. Không lưu
        lịch sử tài khoản; chỉ dùng dữ liệu thử nghiệm đã ẩn danh.
      </Alert>
      {err && (
        <Alert tone="danger" title="Lỗi">
          {err}
        </Alert>
      )}
      <Card className="p-6 space-y-4">
        <Badge tone={active ? "success" : "warning"}>
          {active ? "Đang hoạt động" : (state?.status ?? "Đang kiểm tra")}
        </Badge>
        {state?.idleExpiresAt && (
          <p>
            Thời hạn không hoạt động:{" "}
            {new Date(state.idleExpiresAt).toLocaleString("vi-VN")}
          </p>
        )}
        <Link href="/terms" className="text-teal-700 underline">
          Điều khoản sử dụng
        </Link>
        <Checkbox
          label="Tôi đã đọc và đồng ý điều khoản, hiểu kết quả chỉ để tham khảo."
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
        />
        <div className="flex flex-wrap gap-2">
          <Button disabled={!accepted} isLoading={busy} onClick={start}>
            Bắt đầu / Làm mới phiên khách
          </Button>
          {active && (
            <>
              <Link href="/prescriptions/new?guest=1">
                <Button variant="secondary">
                  Tải đơn thuốc trong phiên khách
                </Button>
              </Link>
              <Button variant="outline" disabled={busy} onClick={end}>
                Kết thúc phiên
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
