"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowRight, ArrowUpRight, Building2, Filter, Layers3, Pill } from "lucide-react";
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

export function formatManufacturerName(value: string): string {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized || normalized !== normalized.toLocaleUpperCase("vi")) return normalized;

  return normalized
    .toLocaleLowerCase("vi")
    .replace(/(^|[\s/.-])(\p{L})/gu, (_, separator: string, letter: string) =>
      separator + letter.toLocaleUpperCase("vi"),
    )
    .replace(/\b(dhg|opc|tnhh|ctcp|jsc|usa)\b/giu, (acronym) => acronym.toLocaleUpperCase("vi"));
}

function formatCount(value: number): string {
  return value.toLocaleString("vi-VN");
}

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
  const [filtersOpen, setFiltersOpen] = useState(false);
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

  useEffect(() => {
    if (!selected) return;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpandedGroup(null);
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [selected]);

  const visibleVariants = (variants?.items ?? []).filter((item) => {
    const needle = variantSearch.trim().toLocaleLowerCase("vi");
    return !needle ||
      item.name.toLocaleLowerCase("vi").includes(needle) ||
      item.manufacturer.toLocaleLowerCase("vi").includes(needle) ||
      item.registrationNumber.toLocaleLowerCase("vi").includes(needle);
  });
  const formOptions = [{ value: "", label: "Tất cả dạng bào chế" },
    ...(data?.dosageForms ?? []).map((value) => ({ value, label: value }))];
  const manufacturerOptions = [{ value: "", label: "Tất cả nhà sản xuất" },
    ...(data?.manufacturers ?? []).map((value) => ({ value, label: value }))];
  const activeFilterCount = [dosageForm, strength, manufacturer].filter(Boolean).length;
  const totalRegistrationLabel = totalRegistrations === null
    ? formatCount(data?.groups.reduce((sum, group) => sum + group.variantCount, 0) ?? 0)
    : formatCount(totalRegistrations);
  const variantFormOptions = [
    { value: "", label: "Tất cả dạng bào chế" },
    ...(selected?.dosageForms ?? []).map((value) => ({ value, label: value })),
  ];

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

      <Card className="space-y-3 p-3 sm:p-4">
        <div className="flex items-end gap-2 sm:gap-3">
          <div className="min-w-0 flex-1">
            <SearchBox
              label="Tìm thuốc"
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
          </div>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="drug-search-filters"
            onClick={() => setFiltersOpen((open) => !open)}
            className="mb-px inline-flex h-[42px] shrink-0 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition hover:border-teal-300 hover:bg-teal-50/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
          >
            <Filter className="h-4 w-4" aria-hidden="true" />
            Bộ lọc
            {activeFilterCount > 0 && (
              <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-teal-700 px-1.5 py-0.5 text-xs font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
        {filtersOpen && (
          <div id="drug-search-filters" className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <Select label="Dạng bào chế" options={formOptions} value={dosageForm}
              onChange={(event) => { setShowAllGroups(false); update({ dosageForm: event.target.value, page: "" }); }} />
            <Input label="Hàm lượng" placeholder="Ví dụ: 500 mg" value={strength}
              onChange={(event) => { setShowAllGroups(false); update({ strength: event.target.value, page: "" }); }} />
            <Select label="Hãng sản xuất" options={manufacturerOptions} value={manufacturer}
              onChange={(event) => { setShowAllGroups(false); update({ manufacturer: event.target.value, page: "" }); }} />
            {(query || dosageForm || strength || manufacturer) && (
              <div className="flex items-end">
                <Button size="sm" variant="ghost" className="w-full sm:w-auto" onClick={() => {
                  setShowAllGroups(false);
                  setQueryDraft("");
                  update({ q: "", dosageForm: "", strength: "", manufacturer: "", page: "" });
                }}>Xóa bộ lọc</Button>
              </div>
            )}
          </div>
        )}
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
          <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-4">
            <p className="min-w-0 truncate text-xs text-slate-600 sm:text-sm" title={queryDraft.trim() ? `Kết quả phù hợp với ${queryDraft.trim()}` : undefined}>
              {grouped
                ? showAllGroups
                  ? `${formatCount(data.total)} nhóm · ${totalRegistrationLabel} SĐK`
                  : `${Math.min(6, data.total)} thuốc nổi bật (${formatCount(data.total)} nhóm · ${totalRegistrationLabel} SĐK)`
                : `${formatCount(data.total)} SĐK`}
              {queryDraft.trim() ? ` · “${queryDraft.trim()}”` : ""}
            </p>
            <div role="group" aria-label="Chế độ xem" className="flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button type="button" aria-pressed={grouped}
                onClick={() => { setShowAllGroups(false); setExpandedGroup(null); update({ grouped: "", page: "" }); }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${grouped ? "bg-white text-teal-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                <Layers3 className="h-3.5 w-3.5" aria-hidden="true" /> Gom nhóm
              </button>
              <button type="button" aria-pressed={!grouped}
                onClick={() => { setShowAllGroups(false); setExpandedGroup(null); update({ grouped: "0", page: "" }); }}
                className={`rounded-md px-2 py-1.5 text-xs font-semibold transition sm:px-3 ${!grouped ? "bg-white text-teal-800 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                Tất cả SĐK
              </button>
            </div>
          </div>
          {grouped && showAllGroups && (
            <div>
              <Button size="sm" variant="ghost" onClick={() => { setShowAllGroups(false); update({ page: "" }); }}>
                Thu gọn (6 thuốc nổi bật)
              </Button>
            </div>
          )}
          {grouped ? (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visibleGroups.map((group) => (
                <button
                  key={group.groupKey}
                  type="button"
                  aria-label={`Mở biến thể ${group.displayName}`}
                  aria-haspopup="dialog"
                  onClick={() => {
                    setExpandedGroup(group.groupKey);
                    setVariantSearch("");
                    setVariantStrength("");
                    setVariantForm("");
                    setVariantPage(1);
                  }}
                  className="group min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition duration-150 hover:border-teal-300 hover:bg-teal-50/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:p-4"
                >
                  <span className="flex min-w-0 items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-bold text-slate-950 sm:text-lg">{group.displayName}</span>
                    <span className="flex shrink-0 items-center gap-2 text-teal-800">
                      <Badge tone="info" className="px-2">{formatCount(group.variantCount)} SĐK</Badge>
                      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </span>
                  <span className="mt-1 block truncate text-sm text-slate-600">
                    {group.activeIngredients.join(" · ") || "Chưa có thông tin hoạt chất"}
                  </span>
                  <span className="mt-2 flex min-w-0 items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                      {group.strengths.slice(0, 3).map((value) => (
                        <span key={value} className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">{value}</span>
                      ))}
                      {group.strengths.length > 3 && (
                        <span className="shrink-0 text-[11px] font-semibold text-slate-500">+{group.strengths.length - 3}</span>
                      )}
                      {!group.strengths.length && <span className="text-[11px] text-slate-500">Chưa rõ hàm lượng</span>}
                    </span>
                    <span className="min-w-0 max-w-[48%] truncate text-right text-xs text-slate-500" title={group.dosageForms.join(" · ")}>
                      {group.dosageForms[0] || "Chưa rõ dạng"}
                      {group.dosageForms.length > 1 ? ` · +${group.dosageForms.length - 1} dạng khác` : ""}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {data.items.map((drug) => (
                <Link key={drug.id} href={"/drugs/" + encodeURIComponent(drug.id)}
                  className="group rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition hover:border-teal-300 hover:bg-teal-50/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 sm:p-4">
                  <span className="flex min-w-0 items-center justify-between gap-3">
                    <span className="min-w-0 truncate text-base font-bold text-slate-950">{drug.name}</span>
                    <Badge tone={drug.verificationStatus === "VERIFIED" ? "success" : "warning"} className="shrink-0 px-2">
                      {drug.verificationStatus === "VERIFIED" ? "Đã xác minh" : drug.verificationStatus === "CANDIDATE" ? "Cần rà soát" : "Chưa xác minh"}
                    </Badge>
                  </span>
                  <span className="mt-1 block truncate text-sm text-slate-600">
                    SĐK {drug.registrationNumber || "chưa ghi nhận"} · {drug.strength || "Chưa rõ hàm lượng"} · {drug.dosageForm || "Chưa rõ dạng"}
                  </span>
                  <span className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                    <span className="min-w-0 truncate">{formatManufacturerName(drug.manufacturer) || "Chưa rõ nhà sản xuất"}</span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-teal-700 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          )}
          {grouped && !showAllGroups && data.total > 6 && (
            <div className="flex justify-center pt-2">
              <Button size="md" variant="outline" className="border-teal-200 text-teal-800 hover:bg-teal-50" onClick={() => { setShowAllGroups(true); update({ page: "" }); }}>
                Xem thêm tất cả {formatCount(data.total)} loại thuốc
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
      {selected && (
        <div role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setExpandedGroup(null); }} className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-[2px]">
          <section role="dialog" aria-modal="true" aria-labelledby="drug-group-dialog-title" onMouseDown={(event) => event.stopPropagation()} className="drug-sheet-enter absolute inset-x-0 bottom-0 flex max-h-[86dvh] flex-col overflow-hidden rounded-t-3xl border border-slate-200 bg-white shadow-2xl md:inset-y-0 md:left-auto md:right-0 md:h-full md:max-h-full md:w-full md:max-w-xl md:rounded-none md:border-y-0 md:border-r-0 md:border-l md:shadow-2xl">
            <div className="shrink-0 border-b border-slate-100 px-4 pb-3 pt-2 sm:px-6 sm:pt-5">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 md:hidden" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 id="drug-group-dialog-title" className="truncate text-lg font-bold text-slate-950">{selected.displayName}</h2>
                  <p className="mt-0.5 text-xs text-slate-500">{formatCount(selected.variantCount)} số đăng ký trong nhóm</p>
                </div>
                <button type="button" aria-label="Đóng danh sách sản phẩm" onClick={() => setExpandedGroup(null)} className="flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700">Đóng</button>
              </div>
            </div>
            <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 md:pb-6">
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Building2 className="h-4 w-4 text-teal-700" aria-hidden="true" />
              <span>{selected.activeIngredients.join(" · ") || "Thông tin hoạt chất chưa có"}</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(190px,0.55fr)]">
              <Input
                label="Tìm nhanh hãng hoặc SĐK"
                placeholder="Tên thuốc, nhà sản xuất, số đăng ký"
                value={variantSearch}
                onChange={(event) => setVariantSearch(event.target.value)}
                autoFocus
              />
              <Select label="Dạng bào chế" options={variantFormOptions} value={variantForm}
                onChange={(event) => { setVariantPage(1); setVariantForm(event.target.value); }} />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Lọc nhanh hàm lượng">
              <button type="button" aria-pressed={!variantStrength}
                onClick={() => { setVariantPage(1); setVariantStrength(""); }}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${!variantStrength ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-teal-300"}`}>
                Tất cả
              </button>
              {selected.strengths.map((value) => (
                <button key={value} type="button" aria-pressed={variantStrength === value}
                  onClick={() => { setVariantPage(1); setVariantStrength(variantStrength === value ? "" : value); }}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${variantStrength === value ? "border-teal-700 bg-teal-700 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-teal-300"}`}>
                  {value}
                </button>
              ))}
            </div>
            {variantLoading ? (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Đang tải sản phẩm…</p>
            ) : visibleVariants.length ? (
              <div className="space-y-2">
                {visibleVariants.map((variant) => (
                  <Link key={variant.id} href={"/drugs/" + encodeURIComponent(variant.id)}
                    className="group flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 transition hover:border-teal-300 hover:bg-teal-50/40 focus-visible:outline-2 focus-visible:outline-teal-700">
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold text-slate-900">{variant.name}</span>
                        {variant.strength && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{variant.strength}</span>}
                      </span>
                      <span className="mt-1 block truncate text-xs text-slate-600">
                        {variant.dosageForm || "Chưa rõ dạng"} · {formatManufacturerName(variant.manufacturer) || "Chưa rõ nhà sản xuất"} · SĐK {variant.registrationNumber || "chưa ghi nhận"}
                      </span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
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
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
                Không có sản phẩm khớp bộ lọc này.
              </p>
            )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
