﻿"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";

export const AuthFormCard: React.FC<{
  mode: "LOGIN" | "REGISTER" | "FORGOT" | "RESET";
}> = ({ mode }) => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [tokenOrCode, setTokenOrCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const titleMap: Record<typeof mode, string> = {
    LOGIN: "Đăng nhập tài khoản (Mô phỏng)",
    REGISTER: "Đăng ký tài khoản mới (Mô phỏng)",
    FORGOT: "Quên mật khẩu",
    RESET: "Đặt lại mật khẩu",
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    if (!email.trim()) {
      setErrorMsg("Vui lòng nhập địa chỉ email.");
      return;
    }
    setMessage(
      `Đã ghi nhận yêu cầu "${titleMap[mode]}" ở chế độ mô phỏng Frontend. Khi tích hợp Backend, biểu mẫu này sẽ gọi endpoint xác thực tương ứng.`
    );
  };

  return (
    <div className="max-w-md mx-auto space-y-4">
      <Card className="p-6 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">{titleMap[mode]}</h1>

        {errorMsg ? (
          <Alert tone="danger" title="Lỗi nhập liệu">
            {errorMsg}
          </Alert>
        ) : null}
        {message ? (
          <Alert tone="info" title="Thông báo chế độ mô phỏng">
            {message}
          </Alert>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "REGISTER" ? (
            <Input label="Họ và tên" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
          ) : null}
          <Input
            label="Email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
          {mode === "RESET" ? (
            <Input label="Mã / token đặt lại mật khẩu" required value={tokenOrCode} onChange={(e) => setTokenOrCode(e.target.value)} />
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
          <Button type="submit" variant="primary" className="w-full">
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
            <Link href="/login" className="text-teal-700 hover:underline font-medium">
              Đăng nhập
            </Link>
          ) : (
            <Link href="/register" className="text-teal-700 hover:underline font-medium">
              Tạo tài khoản mới
            </Link>
          )}
          <Link href="/forgot-password" className="text-teal-700 hover:underline font-medium">
            Quên mật khẩu
          </Link>
          <Link href="/guest" className="text-teal-700 hover:underline font-medium">
            Dùng chế độ khách
          </Link>
        </div>
      </Card>
    </div>
  );
};
