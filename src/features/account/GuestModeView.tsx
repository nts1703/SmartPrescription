﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { accountService, GuestSessionState } from "@/services/frontend/account.service";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Checkbox } from "@/components/ui/Checkbox";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const GuestModeView: React.FC = () => {
  const [session, setSession] = useState<GuestSessionState | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    accountService.getGuestSession().then((res) => {
      setSession(res.data);
      setAccepted(res.data.acceptedTerms);
    });
  }, []);

  const handleStart = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await accountService.startGuestSession(accepted);
      setSession(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể khởi tạo phiên khách.");
    } finally {
      setLoading(false);
    }
  };

  const handleExpire = async () => {
    const res = await accountService.simulateGuestExpired();
    setSession(res.data);
  };

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Chế độ khách" }]} />

      <div>
        <h1 className="text-2xl font-bold text-slate-900">Chế độ khách (Guest Session — Mô phỏng)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Dùng thử tải đơn thuốc, rà soát OCR và xem phân tích tham khảo mà không cần đăng nhập tài khoản cố định.
        </p>
      </div>

      <Alert tone="warning" title="Lưu ý về phiên khách & phạm vi tham khảo y khoa">
        Dữ liệu trong phiên khách chỉ phục vụ trải nghiệm tạm thời (mô phỏng), có thể hết hạn sau thời gian không hoạt động và <strong>không thay thế tư vấn bác sĩ hoặc dược sĩ</strong>.
      </Alert>

      {errorMsg ? (
        <Alert tone="danger" title="Chưa thể bắt đầu phiên khách">
          {errorMsg}
        </Alert>
      ) : null}

      {session?.expired ? (
        <Alert tone="danger" title="Phiên khách đã hết hạn">
          Phiên khách trước đó đã hết hạn. Vui lòng tích xác nhận điều khoản và bấm <strong>Bắt đầu / Làm mới phiên khách</strong> để tiếp tục.
        </Alert>
      ) : null}

      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-base text-slate-900">Trạng thái phiên khách</h2>
          <Badge tone={session?.active ? "success" : session?.expired ? "danger" : "neutral"}>
            {session?.active ? "Đang hoạt động" : session?.expired ? "Đã hết hạn" : "Chưa khởi tạo"}
          </Badge>
        </div>

        {session?.sessionId ? (
          <p className="text-xs text-slate-600">
            Mã phiên: <strong>{session.sessionId}</strong> · Thời hạn: <strong>{session.expiresAtLabel}</strong>
          </p>
        ) : null}

        <Checkbox
          label="Tôi xác nhận đã đọc điều khoản sử dụng và hiểu rằng hệ thống chỉ hỗ trợ tham khảo thông tin thuốc, không thay thế tư vấn y tế."
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
        />

        <div className="flex flex-wrap gap-3 pt-2">
          <Button variant="primary" isLoading={loading} onClick={handleStart}>
            Bắt đầu / Làm mới phiên khách
          </Button>
          {session?.active ? (
            <>
              <Link href="/prescriptions/new">
                <Button variant="secondary">Tải đơn thuốc trong phiên khách</Button>
              </Link>
              <Button variant="outline" onClick={handleExpire}>
                Mô phỏng hết hạn phiên khách
              </Button>
            </>
          ) : null}
        </div>
      </Card>
    </div>
  );
};
