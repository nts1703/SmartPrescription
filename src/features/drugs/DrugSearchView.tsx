﻿"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { drugService } from "@/services/frontend/drug.service";
import { DrugSummary } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchBox } from "@/components/ui/SearchBox";
import { Select } from "@/components/ui/Select";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const DrugSearchView: React.FC = () => {
const [query, setQuery] = useState("");
const [dosageForm, setDosageForm] = useState("");
const [manufacturer, setManufacturer] = useState("");
const [page, setPage] = useState(1);

const [items, setItems] = useState<DrugSummary[]>([]);
const [total, setTotal] = useState(0);
const [totalPages, setTotalPages] = useState(1);
const [dosageForms, setDosageForms] = useState<string[]>([]);
const [manufacturers, setManufacturers] = useState<string[]>([]);
const [loading, setLoading] = useState(true);

useEffect(() => {
let active = true;
setLoading(true);
drugService
  .searchDrugs({ query, dosageForm, manufacturer, page, pageSize: 6 })
  .then((res) => {
    if (!active) return;
    setItems(res.data.items);
    setTotal(res.data.total);
    setTotalPages(res.data.totalPages);
    setDosageForms(res.data.dosageForms);
    setManufacturers(res.data.manufacturers);
  })
  .finally(() => {
    if (active) setLoading(false);
  });
return () => {
  active = false;
};
}, [query, dosageForm, manufacturer, page]);

return (
<div className="space-y-6">
  <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tra cứu thuốc" }]} />

  <div>
    <h1 className="text-2xl font-bold text-slate-900">Tra cứu thuốc (Dữ liệu mô phỏng)</h1>
    <p className="mt-1 text-sm text-slate-600">
      Tìm kiếm theo tên thuốc, hoạt chất hoặc số đăng ký; lọc theo dạng bào chế và nhà sản xuất.
    </p>
  </div>

  <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
    <SearchBox
      label="Từ khóa (Tên thuốc, hoạt chất, SĐK)"
      value={query}
      onChange={(v) => {
        setQuery(v);
        setPage(1);
      }}
      placeholder="Ví dụ: Paracetamol, Panadol, VD-24561-16..."
    />
    <Select
      label="Dạng bào chế"
      value={dosageForm}
      onChange={(e) => {
        setDosageForm(e.target.value);
        setPage(1);
      }}
      options={[{ value: "", label: "Tất cả dạng bào chế" }, ...dosageForms.map((f) => ({ value: f, label: f }))]}
    />
    <Select
      label="Nhà sản xuất"
      value={manufacturer}
      onChange={(e) => {
        setManufacturer(e.target.value);
        setPage(1);
      }}
      options={[{ value: "", label: "Tất cả nhà sản xuất" }, ...manufacturers.map((m) => ({ value: m, label: m }))]}
    />
  </Card>

  {loading ? (
    <PageSkeleton />
  ) : items.length === 0 ? (
    <EmptyState
      title="Không tìm thấy thuốc phù hợp"
      description="Hãy thử đổi từ khóa hoặc xóa bớt điều kiện lọc."
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setQuery("");
            setDosageForm("");
            setManufacturer("");
            setPage(1);
          }}
        >
          Đặt lại bộ lọc
        </Button>
      }
    />
  ) : (
    <>
      <p className="text-xs text-slate-600">
        Hiển thị <strong>{items.length}</strong> / <strong>{total}</strong> thuốc mô phỏng.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {items.map((drug) => (
          <Card key={drug.id} className="p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-base text-slate-900">{drug.name}</h2>
                <Badge tone={drug.verificationStatus === "VERIFIED" ? "success" : "warning"}>
                  {drug.verificationStatus}
                </Badge>
              </div>
              <p className="text-xs text-slate-600">
                SĐK: <strong>{drug.registrationNumber}</strong> · Hàm lượng: {drug.strength}
              </p>
              <p className="text-xs text-slate-700">
                <strong>Hoạt chất:</strong> {drug.activeIngredients.join(", ")}
              </p>
              <p className="text-xs text-slate-500">
                {drug.dosageForm} · {drug.manufacturer}
              </p>
            </div>

            <Link href={`/drugs/${drug.id}`}>
              <Button variant="outline" size="sm" className="w-full">
                Xem chi tiết thuốc
              </Button>
            </Link>
          </Card>
        ))}
      </div>
      <Pagination page={page} totalPages={totalPages} onPageChange={setPage} />
    </>
  )}
</div>
);
};
