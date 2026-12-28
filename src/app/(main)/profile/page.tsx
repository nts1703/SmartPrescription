"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import {
  me,
  consents,
  consent,
  live,
  json,
  message,
  type User,
  type Consent,
} from "@/services/frontend/live-api";
export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null),
    [c, setC] = useState<Consent | null>(null),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [password, setPassword] = useState("");
  useEffect(() => {
    Promise.all([me(), consents()])
      .then(([u, c]) => {
        setUser(u);
        setC(c);
      })
      .catch((e) => setErr(message(e)));
  }, []);
  async function update(type: "TERMS" | "IMAGE_STORAGE", accepted: boolean) {
    if (!c) return;
    setBusy(true);
    setErr("");
    try {
      setC(await consent(c, type, accepted));
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !password ||
      !window.confirm("Xóa vĩnh viễn tài khoản, hồ sơ và đơn thuốc của bạn?")
    )
      return;
    setBusy(true);
    try {
      await live("/api/me", json("DELETE", { password, confirm: true }));
      await signOut({ redirectTo: "/login" });
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Tài khoản & cài đặt</h1>
      {err && (
        <Alert tone="danger" title="Thông báo">
          {err}
        </Alert>
      )}
      {!user || !c ? (
        <Link href="/login">Đăng nhập tài khoản</Link>
      ) : (
        <>
          <Card className="p-6 space-y-3">
            <p>
              {user.name} · {user.email}
            </p>
            <p>Vai trò: {user.role}</p>
            <Link href="/profiles" className="text-teal-700 underline">
              Hồ sơ sức khỏe
            </Link>
            <div>
              <Link className="text-teal-700 underline" href="/feedback">
                Gửi và xem phản hồi của tôi
              </Link>
            </div>
            <div>
              <Button
                variant="outline"
                onClick={() => signOut({ redirectTo: "/login" })}
              >
                Đăng xuất
              </Button>
            </div>
          </Card>
          <Card className="p-6 space-y-4">
            <h2 className="font-bold">Quyền riêng tư & đồng ý sử dụng</h2>
            <Link
              href="/terms"
              target="_blank"
              className="text-teal-700 underline"
            >
              Đọc điều khoản sử dụng
            </Link>
            <p>Phiên bản: {c.version}</p>
            <label className="flex gap-2">
              <input
                type="checkbox"
                disabled={busy}
                checked={c.termsAccepted}
                onChange={(e) => update("TERMS", e.target.checked)}
              />
              Tôi đồng ý điều khoản và phạm vi tham khảo.
            </label>
            <label className="flex gap-2">
              <input
                type="checkbox"
                disabled={busy}
                checked={c.imageStorageAccepted}
                onChange={(e) => {
                  if (
                    e.target.checked ||
                    window.confirm(
                      "Thu hồi đồng ý sẽ yêu cầu xóa ảnh đơn đã lưu. Tiếp tục?",
                    )
                  )
                    void update("IMAGE_STORAGE", e.target.checked);
                }}
              />
              Cho phép lưu ảnh đơn thuốc (tùy chọn).
            </label>
            <p className="text-sm text-slate-600">
              Chỉ sử dụng ảnh tổng hợp hoặc đã loại bỏ thông tin cá nhân trong
              bản thử nghiệm.
            </p>
          </Card>
          {user.role === "USER" && (
            <Card className="p-6 space-y-3">
              <h2 className="font-bold">Xóa tài khoản</h2>
              <Input
                label="Nhập mật khẩu để xác nhận"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                variant="danger"
                disabled={busy || !password}
                onClick={remove}
              >
                Xóa tài khoản
              </Button>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
