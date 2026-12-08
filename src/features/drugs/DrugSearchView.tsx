"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { drugService } from "@/services/frontend/drug.service";
import { DrugSummary } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { SearchBox } from "@/components/ui/SearchBox";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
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
const [error,setError]=useState("");
const [loading, setLoading] = useState(true);

useEffect(() => {
let active = true;
setLoading(true);setError("");
const timer=setTimeout(()=>{
drugService
  .searchDrugs({ query, dosageForm, manufacturer, page, pageSize: 6 })
  .then((res) => {
    if (!active) return;
    setItems(res.data.items);
    setTotal(res.data.total);
    setTotalPages(res.data.totalPages);

  })
  .catch(e=>{if(active){setError(e instanceof Error?e.message:"Không thể tra cứu thuốc");setItems([]);setTotal(0);}})
  .finally(() => {
    if (active) setLoading(false);
  });
},250);
return () => {
  clearTimeout(timer);active = false;
};
}, [query, dosageForm, manufacturer, page]);

return (
<div className="space-y-6">
  <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tra cứu thuốc" }]} />

  <div>
    <h1 className="text-2xl font-bold text-slate-900">Tra cứu thuốc</h1>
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
    <Input
      label="Dạng bào chế" placeholder="Nhập dạng bào chế" maxLength={100}
      value={dosageForm}
      onChange={(e) => {
        setDosageForm(e.target.value);
        setPage(1);
      }}
    />
    <Input
      label="Nhà sản xuất" placeholder="Nhập nhà sản xuất" maxLength={150}
      value={manufacturer}
      onChange={(e) => {
        setManufacturer(e.target.value);
        setPage(1);
      }}
    />
  </Card>

  {error ? <Alert tone="danger" title="Không thể tra cứu">{error}</Alert> : loading ? (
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
        Hiển thị <strong>{items.length}</strong> / <strong>{total}</strong> bản ghi thuốc. Danh mục chưa xác minh lâm sàng.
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
