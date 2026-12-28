"use client";

import React, { useCallback } from "react";
import Link from "next/link";
import { drugService } from "@/services/frontend/drug.service";
import { useResource } from "@/services/frontend/use-resource";
import { useSearchParams } from "next/navigation";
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
  const params = useSearchParams();
  const query = params.get("q") ?? "",
    dosageForm = params.get("dosageForm") ?? "",
    manufacturer = params.get("manufacturer") ?? "";
  const rawPage = Number(params.get("page"));
  const page =
    Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 1000
      ? rawPage
      : 1;
  function update(values: Record<string, string>, push = false) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (push) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }
  const { data, error, loading } = useResource(
    useCallback(
      async () =>
        (
          await drugService.searchDrugs({
            query,
            dosageForm,
            manufacturer,
            page,
            pageSize: 6,
          })
        ).data,
      [query, dosageForm, manufacturer, page],
    ),
  );
  const { items = [], total = 0, totalPages = 1 } = data ?? {};
  return (
    <div className="space-y-6">
      <Breadcrumb
        items={[{ label: "Trang chủ", href: "/" }, { label: "Tra cứu thuốc" }]}
      />

      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tra cứu thuốc</h1>
        <p className="mt-1 text-sm text-slate-600">
          Tìm kiếm theo tên thuốc, hoạt chất hoặc số đăng ký; lọc theo dạng bào
          chế và nhà sản xuất.
        </p>
      </div>

      <Card className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <SearchBox
          label="Từ khóa (Tên thuốc, hoạt chất, SĐK)"
          value={query}
          onChange={(v) => {
            update({ q: v, page: "" });
          }}
          placeholder="Ví dụ: Paracetamol, Panadol, VD-24561-16..."
        />
        <Input
          label="Dạng bào chế"
          placeholder="Nhập dạng bào chế"
          maxLength={100}
          value={dosageForm}
          onChange={(e) => {
            update({ dosageForm: e.target.value, page: "" });
          }}
        />
        <Input
          label="Nhà sản xuất"
          placeholder="Nhập nhà sản xuất"
          maxLength={150}
          value={manufacturer}
          onChange={(e) => {
            update({ manufacturer: e.target.value, page: "" });
          }}
        />
      </Card>

      {error ? (
        <Alert tone="danger" title="Không thể tra cứu">
          {error}
        </Alert>
      ) : loading ? (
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
                update({ q: "", dosageForm: "", manufacturer: "", page: "" });
              }}
            >
              Đặt lại bộ lọc
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-xs text-slate-600">
            Hiển thị <strong>{items.length}</strong> / <strong>{total}</strong>{" "}
            bản ghi thuốc. Danh mục chưa xác minh lâm sàng.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {items.map((drug) => (
              <Card
                key={drug.id}
                className="p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-bold text-base text-slate-900">
                      {drug.name}
                    </h2>
                    <Badge
                      tone={
                        drug.verificationStatus === "VERIFIED"
                          ? "success"
                          : "warning"
                      }
                    >
                      {drug.verificationStatus}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    SĐK: <strong>{drug.registrationNumber}</strong> · Hàm lượng:{" "}
                    {drug.strength}
                  </p>
                  <p className="text-xs text-slate-700">
                    <strong>Hoạt chất:</strong>{" "}
                    {drug.activeIngredients.join(", ")}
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
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={(n) => update({ page: String(n) }, true)}
          />
        </>
      )}
    </div>
  );
};
