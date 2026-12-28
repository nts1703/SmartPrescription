"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { live, json, message as errorText } from "@/services/frontend/live-api";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";

export const AuthFormCard: React.FC<{
  mode: "LOGIN" | "REGISTER" | "FORGOT" | "RESET";
}> = ({ mode }) => {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [tokenOrCode, setTokenOrCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const titleMap: Record<typeof mode, string> = {
    LOGIN: "Đăng nhập tài khoản",
    REGISTER: "Đăng ký tài khoản mới",
    FORGOT: "Quên mật khẩu",
    RESET: "Đặt lại mật khẩu",
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === "LOGIN") {
        const result = await signIn("credentials", {
          email: email.trim(),
          password,
          redirect: false,
        });
        if (!result || result.error || !result.ok)
          throw new Error(
            "Email hoặc mật khẩu không đúng, hoặc dịch vụ xác thực chưa sẵn sàng.",
          );
        window.dispatchEvent(new Event("account-changed"));
        router.replace("/profile");
        router.refresh();
      } else if (mode === "REGISTER") {
        if (password.length < 12)
          throw new Error("Mật khẩu cần ít nhất 12 ký tự.");
        await live(
          "/api/auth/register",
          json("POST", {
            email: email.trim(),
            name: fullName.trim(),
            password,
          }),
        );
        setMessage("Đăng ký thành công. Bạn có thể đăng nhập.");
        setPassword("");
      } else if (mode === "FORGOT") {
        const result = await live<{ message: string }>(
          "/api/auth/forgot-password",
          json("POST", { email: email.trim() }),
        );
        setMessage(result.message);
      } else {
        await live(
          "/api/auth/reset-password",
          json("POST", { token: tokenOrCode.trim(), password }),
        );
        setMessage("Đã đặt lại mật khẩu. Vui lòng đăng nhập.");
        setPassword("");
      }
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto space-y-4">
      <Card className="p-6 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">{titleMap[mode]}</h1>

        {(mode === "FORGOT" || mode === "RESET") && (
          <Alert tone="info" title="Môi trường thử nghiệm">
            Chức năng khôi phục dùng mã thử nghiệm do quản trị viên cung cấp.
            Khả năng gửi email phụ thuộc cấu hình máy chủ.{" "}
            <Link href="/reset-password">Nhập mã đặt lại mật khẩu</Link>
          </Alert>
        )}
        {errorMsg ? (
          <Alert tone="danger" title="Lỗi nhập liệu">
            {errorMsg}
          </Alert>
        ) : null}
        {message ? (
          <Alert tone="info" title="Thông báo">
            {message}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "REGISTER" ? (
            <Input
              label="Họ và tên"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          ) : null}
          {mode !== "RESET" && (
            <Input
              label="Email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
            />
          )}
          {mode === "RESET" ? (
            <Input
              label="Mã / token đặt lại mật khẩu"
              required
              value={tokenOrCode}
              onChange={(e) => setTokenOrCode(e.target.value)}
            />
          ) : null}
          {mode === "LOGIN" || mode === "REGISTER" || mode === "RESET" ? (
            <Input
              label={mode === "RESET" ? "Mật khẩu mới" : "Mật khẩu"}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          ) : null}
          <Button
            type="submit"
            variant="primary"
            className="w-full"
            isLoading={busy}
          >
            {mode === "LOGIN"
              ? "Đăng nhập"
              : mode === "REGISTER"
                ? "Đăng ký"
                : mode === "FORGOT"
                  ? "Gửi yêu cầu khôi phục"
                  : "Cập nhật mật khẩu"}
          </Button>
        </form>

        <div className="pt-2 border-t border-slate-100 flex flex-wrap justify-between gap-2 text-xs">
          {mode !== "LOGIN" ? (
            <Link
              href="/login"
              className="text-teal-700 hover:underline font-medium"
            >
              Đăng nhập
            </Link>
          ) : (
            <Link
              href="/register"
              className="text-teal-700 hover:underline font-medium"
            >
              Tạo tài khoản mới
            </Link>
          )}
          <Link
            href="/forgot-password"
            className="text-teal-700 hover:underline font-medium"
          >
            Quên mật khẩu
          </Link>
          <Link
            href="/guest"
            className="text-teal-700 hover:underline font-medium"
          >
            Dùng chế độ khách
          </Link>
        </div>
      </Card>
    </div>
  );
};
