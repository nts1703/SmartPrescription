"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpRight, Building2, ChevronDown, ChevronUp, Layers3, Pill } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { SearchBox } from "@/components/ui/SearchBox";
import { Select } from "@/components/ui/Select";
import { useResource } from "@/services/frontend/use-resource";
import { drugService, type DrugVariantPage } from "@/services/frontend/drug.service";

const pageValue = (value: string | null) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 1000 ? parsed : 1;
};

export const DrugSearchView: React.FC = () => {
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  const dosageForm = params.get("dosageForm") ?? "";
  const strength = params.get("strength") ?? "";
  const manufacturer = params.get("manufacturer") ?? "";
  const grouped = params.get("grouped") !== "0";
  const page = pageValue(params.get("page"));
  const [queryDraft, setQueryDraft] = useState(query);
  const [composing, setComposing] = useState(false);
  const [showAllGroups, setShowAllGroups] = useState(false);
  const [totalRegistrations, setTotalRegistrations] = useState<number | null>(null);
  const composingRef = useRef(false);
  const focusedRef = useRef(false);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);
  const [variantSearch, setVariantSearch] = useState("");
  const [variantStrength, setVariantStrength] = useState("");
  const [variantForm, setVariantForm] = useState("");
  const [variantPage, setVariantPage] = useState(1);
  const [variants, setVariants] = useState<DrugVariantPage | null>(null);
  const [variantLoading, setVariantLoading] = useState(false);

  function update(values: Record<string, string>, push = false) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (push) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }

  useEffect(() => {
    if (!focusedRef.current && !composing) setQueryDraft(query);
  }, [query, composing]);
  useEffect(() => {
    if (composing || queryDraft === query) return;
    const timer = window.setTimeout(() => update({ q: queryDraft, page: "" }), 350);
    return () => window.clearTimeout(timer);
  }, [queryDraft, query, composing]);

  useEffect(() => {
    setShowAllGroups(false);
  }, [query, dosageForm, strength, manufacturer, grouped]);

  useEffect(() => {
    if (!grouped) {
      setTotalRegistrations(null);
      return;
    }
    let current = true;
    setTotalRegistrations(null);
    drugService.searchDrugs({
      query,
      dosageForm,
      strength,
      manufacturer,
      page: 1,
      pageSize: 1,
      grouped: false,
    }).then((result) => {
      if (current) setTotalRegistrations(result.data.total);
    }).catch(() => {
      if (current) setTotalRegistrations(null);
    });
    return () => { current = false; };
  }, [query, dosageForm, strength, manufacturer, grouped]);

  const { data, error, loading } = useResource(
    useCallback(
      () => drugService.searchDrugs({
        query,
        dosageForm,
        strength,
        manufacturer,
        page: grouped && !showAllGroups ? 1 : page,
        pageSize: grouped ? (showAllGroups ? 12 : 50) : 6,
        grouped,
      }).then((result) => result.data),
      [query, dosageForm, strength, manufacturer, page, grouped, showAllGroups],
    ),
  );

  const expandedFallbackPagination = Boolean(
    grouped && showAllGroups && data && data.totalPages <= 1 && data.groups.length > 12,
  );
  const expandedTotalPages = expandedFallbackPagination && data
    ? Math.ceil(data.groups.length / 12)
    : data?.totalPages ?? 1;
  const visibleGroups = data && grouped
    ? showAllGroups
      ? expandedFallbackPagination
        ? data.groups.slice((page - 1) * 12, page * 12)
        : data.groups
      : data.groups.slice(0, 6)
    : [];

  const selected = data?.groups.find((group) => group.groupKey === expandedGroup);
  const selectedName = selected?.displayName ?? "";
  useEffect(() => {
    if (!selectedName) {
      setVariants(null);
      return;
    }
    let current = true;
    setVariantLoading(true);
    drugService.listGroupVariants(
      selectedName,
      { strength: variantStrength, dosageForm: variantForm },
      variantPage,
      50,
    ).then((result) => {
      if (current) setVariants(result.data);
    }).catch(() => {
      if (current) setVariants({ items: [], total: 0, page: 1, totalPages: 1 });
    }).finally(() => {
      if (current) setVariantLoading(false);
    });
    return () => { current = false; };
  }, [selectedName, variantStrength, variantForm, variantPage]);

  const visibleVariants = (variants?.items ?? []).filter((item) => {
    const needle = variantSearch.trim().toLocaleLowerCase("vi");
    return !needle ||
      item.manufacturer.toLocaleLowerCase("vi").includes(needle) ||
      item.registrationNumber.toLocaleLowerCase("vi").includes(needle);
  });
  const formOptions = [{ value: "", label: "Tất cả dạng bào chế" },
    ...(data?.dosageForms ?? []).map((value) => ({ value, label: value }))];
  const manufacturerOptions = [{ value: "", label: "Tất cả nhà sản xuất" },
    ...(data?.manufacturers ?? []).map((value) => ({ value, label: value }))];

  return (
    <div className="animate-fade-up space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tra cứu thuốc" }]} />
      <header className="max-w-3xl">
        <Badge tone="info"><Pill className="h-3.5 w-3.5" aria-hidden="true" /> Danh mục tra cứu</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-950">Tra cứu thuốc</h1>
        <p className="mt-2 leading-7 text-slate-600">
          Tìm theo tên thuốc, hoạt chất hoặc số đăng ký. Thông tin danh mục có thể cần đối chiếu.
        </p>
      </header>

      <Card className="grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-[minmax(240px,1.6fr)_1fr_1fr_1fr]">
        <SearchBox
          label="Từ khóa"
          value={queryDraft}
          onChange={(value) => {
            setShowAllGroups(false);
            setQueryDraft(value);
            update({ page: "" });
          }}
          onFocus={() => { focusedRef.current = true; }}
          onBlur={() => { focusedRef.current = false; }}
          onCompositionStart={() => { composingRef.current = true; setComposing(true); }}
          onCompositionEnd={(event) => {
            composingRef.current = false;
            setComposing(false);
            setShowAllGroups(false);
            setQueryDraft(event.currentTarget.value);
            update({ page: "" });
          }}
          placeholder="Tên thuốc, hoạt chất hoặc số đăng ký"
        />
        <Select label="Dạng bào chế" options={formOptions} value={dosageForm}
          onChange={(event) => { setShowAllGroups(false); update({ dosageForm: event.target.value, page: "" }); }} />
        <Input label="Hàm lượng" placeholder="Ví dụ: 500 mg" value={strength}
          onChange={(event) => { setShowAllGroups(false); update({ strength: event.target.value, page: "" }); }} />
        <Select label="Nhà sản xuất" options={manufacturerOptions} value={manufacturer}
          onChange={(event) => { setShowAllGroups(false); update({ manufacturer: event.target.value, page: "" }); }} />
        <div className="flex flex-wrap items-center gap-2 md:col-span-2 xl:col-span-4">
          <span className="mr-1 text-xs font-semibold text-slate-500">Chế độ xem</span>
          <Button size="sm" variant={grouped ? "primary" : "outline"} onClick={() => {
            setShowAllGroups(false); setExpandedGroup(null); update({ grouped: "", page: "" });
          }}>
            <Layers3 className="h-4 w-4" aria-hidden="true" /> Gom theo tên thuốc
          </Button>
          <Button size="sm" variant={!grouped ? "primary" : "outline"} onClick={() => {
            setShowAllGroups(false); setExpandedGroup(null); update({ grouped: "0", page: "" });
          }}>Xem tất cả SĐK</Button>
          {(query || dosageForm || strength || manufacturer) && (
            <Button size="sm" variant="ghost" onClick={() => {
              setShowAllGroups(false);
              setQueryDraft("");
              update({ q: "", dosageForm: "", strength: "", manufacturer: "", page: "" });
            }}>Xóa bộ lọc</Button>
          )}
        </div>
      </Card>

      {error ? (
        <Alert tone="danger" title="Chưa thể tải danh mục thuốc">{error}</Alert>
      ) : loading ? (
        <PageSkeleton />
      ) : !data || data.total === 0 ? (
        <EmptyState title="Không tìm thấy thuốc phù hợp"
          description="Thử từ khóa khác hoặc bỏ bớt điều kiện lọc." />
      ) : (
        <section className="space-y-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            {grouped ? data.total + " nhóm thuốc" : data.total + " số đăng ký"}
            {queryDraft.trim() ? " phù hợp với “" + queryDraft.trim() + "”" : ""}
          </p>
          {grouped && showAllGroups && <Button size="sm" variant="outline" onClick={() => { setShowAllGroups(false); update({ page: "" }); }}>Thu gọn (chỉ xem 6 loại tiêu biểu)</Button>}
          </div>
          {grouped ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleGroups.map((group) => {
                const isOpen = expandedGroup === group.groupKey;
                return (
                  <Card key={group.groupKey} className="card-lift overflow-hidden">
                    <div className="space-y-4 p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="text-lg font-bold text-slate-950">{group.displayName}</h2>
                          <p className="mt-1 text-sm text-slate-600">
                            {group.activeIngredients.join(", ") || "Chưa có thông tin hoạt chất"}
                          </p>
                        </div>
                        <Badge tone="info">{group.variantCount} NSX / SĐK</Badge>
                      </div>
                      <div>
                        <p className="mb-2 text-xs font-semibold text-slate-500">Hàm lượng</p>
                        <div className="flex flex-wrap gap-2">
                          {group.strengths.map((value) => <Badge key={value}>{value}</Badge>)}
                          {!group.strengths.length && <span className="text-sm text-slate-500">Chưa ghi nhận</span>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                        <p className="text-xs text-slate-500">
                          {group.dosageForms.join(" · ") || "Chưa rõ dạng bào chế"}
                          {group.sampleManufacturers.length ? " · " + group.sampleManufacturers.slice(0, 2).join(", ") : ""}
                        </p>
                        <Button size="sm" variant={isOpen ? "secondary" : "outline"}
                          aria-expanded={isOpen} onClick={() => {
                            setExpandedGroup(isOpen ? null : group.groupKey);
                            setVariantSearch(""); setVariantStrength(""); setVariantForm(""); setVariantPage(1);
                          }}>
                          {isOpen ? "Đóng danh sách" : "Xem " + group.variantCount + " sản phẩm"}
                          {isOpen ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
                            : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
                        </Button>
                      </div>
                    </div>
                    {isOpen && (
                      <div className="space-y-4 border-t border-slate-200 bg-slate-50/70 p-4 sm:p-5">
                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-teal-800" aria-hidden="true" />
                          <h3 className="font-semibold text-slate-900">Chọn nhà sản xuất hoặc số đăng ký</h3>
                        </div>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Input label="Tìm nhà sản xuất / SĐK" placeholder="Mekophar, VD-..."
                            value={variantSearch} onChange={(event) => setVariantSearch(event.target.value)} />
                          <Input label="Lọc hàm lượng" placeholder="Ví dụ: 500mg" value={variantStrength}
                            onChange={(event) => { setVariantPage(1); setVariantStrength(event.target.value); }} />
                          <Input label="Lọc dạng bào chế" placeholder="Ví dụ: viên nén" value={variantForm}
                            onChange={(event) => { setVariantPage(1); setVariantForm(event.target.value); }} />
                        </div>
                        {variantLoading ? <p className="text-sm text-slate-600">Đang tải biến thể…</p> :
                          visibleVariants.length ? (
                            <div className="space-y-2">
                              {visibleVariants.map((variant) => (
                                <Link key={variant.id} href={"/drugs/" + encodeURIComponent(variant.id)}
                                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 transition-colors hover:border-teal-300 hover:bg-teal-50/40 focus-visible:outline-2 focus-visible:outline-teal-700">
                                  <div>
                                    <p className="font-semibold text-slate-900">{variant.manufacturer || "Chưa rõ nhà sản xuất"}</p>
                                    <p className="mt-1 text-xs text-slate-600">
                                      SĐK: {variant.registrationNumber || "Chưa ghi nhận"} · {variant.strength || "Chưa rõ hàm lượng"} · {variant.dosageForm || "Chưa rõ dạng"}
                                    </p>
                                  </div>
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                                    Chi tiết <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                </Link>
                              ))}
                              {variants && variants.totalPages > 1 && (
                                <div className="flex items-center justify-between pt-2">
                                  <span className="text-xs text-slate-500">Trang {variants.page} / {variants.totalPages}</span>
                                  <div className="flex gap-2">
                                    <Button size="sm" variant="outline" disabled={variantPage <= 1}
                                      onClick={() => setVariantPage((value) => value - 1)}>Trước</Button>
                                    <Button size="sm" variant="outline" disabled={variantPage >= variants.totalPages}
                                      onClick={() => setVariantPage((value) => value + 1)}>Sau</Button>
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-sm text-slate-600">
                              Không có biến thể khớp bộ lọc trên trang này.
                            </p>
                          )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {data.items.map((drug) => (
                <Card key={drug.id} className="card-lift flex flex-col justify-between gap-4 p-5">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-bold text-slate-950">{drug.name}</h2>
                      <Badge tone={drug.verificationStatus === "VERIFIED" ? "success" : "warning"}>{drug.verificationStatus}</Badge>
                    </div>
                    <p className="text-xs leading-5 text-slate-600">
                      SĐK: {drug.registrationNumber || "Chưa ghi nhận"} · Hàm lượng: {drug.strength || "Chưa ghi nhận"}
                    </p>
                    <p className="text-sm text-slate-700"><strong>Hoạt chất:</strong> {drug.activeIngredients.join(", ") || "Chưa có thông tin"}</p>
                    <p className="text-xs text-slate-500">{drug.dosageForm || "Chưa rõ dạng"} · {drug.manufacturer || "Chưa rõ nhà sản xuất"}</p>
                  </div>
                  <Link href={"/drugs/" + encodeURIComponent(drug.id)}>
                    <Button variant="outline" size="sm" className="w-full">Xem chi tiết thuốc</Button>
                  </Link>
                </Card>
              ))}
            </div>
          )}
          {grouped && !showAllGroups && data.total > 6 && (
            <div className="flex justify-center pt-2">
              <Button size="lg" className="shadow-sm" onClick={() => { setShowAllGroups(true); update({ page: "" }); }}>
                Xem tất cả ({data.total.toLocaleString("vi-VN")} loại thuốc · {(totalRegistrations ?? data.groups.reduce((sum, group) => sum + group.variantCount, 0)).toLocaleString("vi-VN")} SĐK)
              </Button>
            </div>
          )}
          {grouped && showAllGroups && expandedTotalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600">Trang {page} / {expandedTotalPages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) }, true)}>Trước</Button>
                <Button variant="outline" size="sm" disabled={page >= expandedTotalPages}
                  onClick={() => update({ page: String(page + 1) }, true)}>Sau</Button>
              </div>
            </div>
          )}
          {!grouped && data.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-600">Trang {page} / {data.totalPages}</span>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) }, true)}>Trước</Button>
                <Button variant="outline" size="sm" disabled={page >= data.totalPages}
                  onClick={() => update({ page: String(page + 1) }, true)}>Sau</Button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
