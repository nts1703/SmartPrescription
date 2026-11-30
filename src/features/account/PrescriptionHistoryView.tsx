﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { accountService } from "../../services/frontend/account.service";
import { PrescriptionRecord } from "../../services/frontend/types";
import { Card } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { Badge } from "../../components/ui/Badge";
import { EmptyState } from "../../components/ui/EmptyState";
import { Breadcrumb } from "../../components/ui/Breadcrumb";

export const PrescriptionHistoryView: React.FC = () => {
  const [list, setList] = useState<PrescriptionRecord[]>([]);

  useEffect(() => {
    accountService.listPrescriptions().then((res) => setList(res.data));
  }, []);

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Lịch sử đơn thuốc" }]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lịch sử đơn thuốc (Mô phỏng)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Xem lại các đơn thuốc đã tạo, tiếp tục rà soát OCR hoặc xem phân tích.
          </p>
        </div>
        <Link href="/prescriptions/new">
          <Button variant="primary" size="sm">+ Tải đơn thuốc mới</Button>
        </Link>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title="Chưa có đơn thuốc nào"
          description="Hãy tải ảnh hoặc nhập thủ công đơn thuốc đầu tiên."
          action={
            <Link href="/prescriptions/new">
              <Button variant="primary">Tải đơn thuốc</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {list.map((rx) => (
            <Card key={rx.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-bold text-base text-slate-900">{rx.title}</h2>
                  <Badge tone={rx.isConfirmedForAnalysis ? "success" : "warning"}>
                    {rx.isConfirmedForAnalysis ? "Đã xác nhận" : "Bản nháp / Chưa xác nhận"}
                  </Badge>
                  <Badge tone="info">Revision #{rx.revision}</Badge>
                </div>
                <p className="text-xs text-slate-600">
                  Hồ sơ: {rx.profileName} · Số dòng thuốc: {rx.items.length}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link href={`/prescriptions/${rx.id}`}>
                  <Button variant="outline" size="sm">Chi tiết đơn</Button>
                </Link>
                <Link href={`/prescriptions/${rx.id}/review`}>
                  <Button variant="secondary" size="sm">Rà soát OCR</Button>
                </Link>
                <Link href={`/prescriptions/${rx.id}/analysis`}>
                  <Button variant="primary" size="sm">Xem phân tích</Button>
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};