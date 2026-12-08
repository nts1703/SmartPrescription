﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { drugService } from "@/services/frontend/drug.service";
import { DrugDetail } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const DrugDetailView: React.FC<{ drugId: string }> = ({ drugId }) => {
const [drug, setDrug] = useState<DrugDetail | null>(null);
const [loading, setLoading] = useState(true);

useEffect(() => {
let active = true;
drugService
  .getDrugById(drugId)
  .then((res) => {
    if (active) setDrug(res.data);
  })
  .finally(() => {
    if (active) setLoading(false);
  });
return () => {
  active = false;
};
}, [drugId]);

if (loading) return <PageSkeleton />;

if (!drug) {
return (
  <EmptyState
    title="Không tìm thấy thông tin thuốc"
    description={`Không tìm thấy thuốc mã "${drugId}" trong danh mục mô phỏng.`}
    action={
      <Link href="/drugs">
        <Button variant="primary">Quay lại tra cứu thuốc</Button>
      </Link>
    }
  />
);
}

return (
<div className="space-y-6">
  <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tra cứu thuốc", href: "/drugs" }, { label: drug.name }]} />

  <Card className="p-6 space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{drug.name}</h1>
        <p className="text-xs text-slate-500 mt-1">
          Nguồn: {drug.dataSourceName} · Phiên bản: {drug.dataVersion}
        </p>
      </div>
      <Badge tone={drug.verificationStatus === "VERIFIED" ? "success" : "warning"}>
        Trạng thái dữ liệu: {drug.verificationStatus}
      </Badge>
    </div>

    <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm border-t border-slate-100 pt-4">
      <div>
        <dt className="text-xs text-slate-500">Số đăng ký</dt>
        <dd className="font-semibold text-slate-900">{drug.registrationNumber}</dd>
      </div>
      <div>
        <dt className="text-xs text-slate-500">Hoạt chất</dt>
        <dd className="font-semibold text-slate-900">{drug.activeIngredients.join(", ")}</dd>
      </div>
      <div>
        <dt className="text-xs text-slate-500">Hàm lượng</dt>
        <dd className="font-semibold text-slate-900">{drug.strength}</dd>
      </div>
      <div>
        <dt className="text-xs text-slate-500">Dạng bào chế / Đường dùng</dt>
        <dd className="font-semibold text-slate-900">
          {drug.dosageForm} · {drug.route || "Chưa rõ"}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-slate-500">Nhà sản xuất / Nước SX</dt>
        <dd className="font-semibold text-slate-900">
          {drug.manufacturer} ({drug.country})
        </dd>
      </div>
      <div>
        <dt className="text-xs text-slate-500">Quy cách đóng gói</dt>
        <dd className="font-semibold text-slate-900">{drug.packaging}</dd>
      </div>
    </dl>

    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 text-sm">
      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
        <p className="font-bold text-slate-900 text-xs uppercase mb-1">Tóm tắt chỉ định (tham khảo)</p>
        <p className="text-slate-700">{drug.indicationsSummary || "Chưa có dữ liệu mô phỏng."}</p>
      </div>
      <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200">
        <p className="font-bold text-slate-900 text-xs uppercase mb-1">Chống chỉ định &amp; lưu ý</p>
        <p className="text-slate-700">{drug.contraindicationsSummary || "Chưa có dữ liệu mô phỏng."}</p>
      </div>
    </div>
  </Card>

  <Card className="p-6 space-y-3">
    <h2 className="font-bold text-base text-slate-900">Thuốc cùng hoạt chất (Mô phỏng)</h2>
    {drug.sameIngredientDrugs.length === 0 ? (
      <p className="text-sm text-slate-600">Chưa có thuốc cùng hoạt chất khác trong danh mục mô phỏng.</p>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {drug.sameIngredientDrugs.map((same) => (
          <div key={same.id} className="p-4 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
            <div>
              <p className="font-bold text-sm text-slate-900">{same.name}</p>
              <p className="text-xs text-slate-600">
                {same.activeIngredients.join(", ")} · {same.strength}
              </p>
            </div>
            <Link href={`/drugs/${same.id}`}>
              <Button variant="outline" size="sm">Chi tiết</Button>
            </Link>
          </div>
        ))}
      </div>
    )}
  </Card>
</div>
);
};
