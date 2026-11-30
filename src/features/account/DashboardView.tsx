"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { accountService, ActiveMedicationRecord, HealthProfileRecord } from "@/services/frontend/account.service";
import { PrescriptionRecord } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const DashboardView: React.FC = () => {
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [profiles, setProfiles] = useState<HealthProfileRecord[]>([]);
  const [meds, setMeds] = useState<ActiveMedicationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      accountService.listPrescriptions(),
      accountService.listProfiles(),
      accountService.listActiveMedications(),
    ])
      .then(([rxRes, pfRes, medRes]) => {
        setPrescriptions(rxRes.data);
        setProfiles(pfRes.data);
        setMeds(medRes.data);
      })
      .finally(() => setLoading(false));
  }, []);

  const handleToggleMed = async (id: string) => {
    const res = await accountService.toggleMedicationStatus(id);
    setMeds(res.data);
  };

  if (loading) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Dashboard" }]} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tổng quan cá nhân &amp; Hồ sơ (Mô phỏng)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Theo dõi nhanh đơn thuốc gần đây, hồ sơ thành viên và danh sách thuốc đang sử dụng.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/prescriptions/new">
            <Button variant="primary" size="sm">+ Tải đơn thuốc mới</Button>
          </Link>
          <Link href="/profiles">
            <Button variant="outline" size="sm">Quản lý hồ sơ</Button>
          </Link>
        </div>
      </div>

      <Alert tone="info" title="Lưu ý tham khảo">
        Các số liệu và trạng thái thuốc dưới đây là dữ liệu mô phỏng phục vụ giao diện; mọi điều chỉnh liều dùng cần tuân theo chỉ định bác sĩ hoặc dược sĩ.
      </Alert>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-5">
          <p className="text-xs text-slate-500">Đơn thuốc mẫu</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{prescriptions.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-slate-500">Hồ sơ sức khỏe (mô phỏng)</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{profiles.length}</p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-slate-500">Thuốc đang theo dõi</p>
          <p className="text-2xl font-extrabold text-slate-900 mt-1">{meds.length}</p>
        </Card>
      </div>

      <Card className="p-5 space-y-3">
        <h2 className="font-bold text-base text-slate-900">Thuốc đang sử dụng / theo dõi</h2>
        <div className="space-y-2.5">
          {meds.map((m) => (
            <div key={m.id} className="p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-sm text-slate-900">{m.drugName}</p>
                  <Badge tone={m.status === "ACTIVE" ? "success" : m.status === "UNKNOWN" ? "warning" : "neutral"}>
                    {m.status}
                  </Badge>
                </div>
                <p className="text-xs text-slate-600">
                  {m.profileName} · {m.dosageText}
                </p>
                <p className="text-xs text-slate-500">{m.note}</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => handleToggleMed(m.id)}>
                {m.status === "ACTIVE" ? "Tạm dừng theo dõi" : "Đánh dấu đang dùng"}
              </Button>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};
