"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { profiles, live, json, rxLink, message } from "@/services/frontend/live-api";
import { listRx, type RxListRow } from "@/services/frontend/rx-live";
import { useResource } from "@/services/frontend/use-resource";

type StatusFilter = "" | "DRAFT" | "CONFIRMED";
type DateFilter = "" | "7" | "30" | "90";
type SortFilter = "newest" | "oldest" | "most_items";

function dateFromDays(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function riskLabel(level?: string | null) {
  if (level === "RED") return <Badge tone="danger">Nguy hiểm · Đỏ</Badge>;
  if (level === "YELLOW") return <Badge tone="warning">Thận trọng · Vàng</Badge>;
  if (level === "GREEN") return <Badge tone="success">An toàn</Badge>;
  if (level === "UNKNOWN") return <Badge tone="neutral">Chưa đủ dữ liệu</Badge>;
  return null;
}

export function PrescriptionHistoryView({ initialProfileId = "" }: { initialProfileId?: string }) {
  const [page, setPage] = useState(1);
  const [qDraft, setQDraft] = useState("");
  const [q, setQ] = useState("");
  const [profileId, setProfileId] = useState(initialProfileId);
  const [status, setStatus] = useState<StatusFilter>("");
  const [riskLevel, setRiskLevel] = useState("");
  const [dateRange, setDateRange] = useState<DateFilter>("");
  const [sort, setSort] = useState<SortFilter>("newest");
  const [localError, setLocalError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const { data: people } = useResource(useCallback(() => profiles(), []));
  const fromDate = dateRange ? dateFromDays(Number(dateRange)) : undefined;
  const { data, error, loading, reload } = useResource(
    useCallback(
      () => listRx(page, {
        limit: 50,
        q: q || undefined,
        profileId: profileId || undefined,
        status: status === "DRAFT" ? "DRAFT" : undefined,
        riskLevel: riskLevel || undefined,
        fromDate,
        sort,
      }),
      [page, q, profileId, status, riskLevel, fromDate, sort],
    ),
  );

  const visibleRows = useMemo(() => {
    const rows = data?.items ?? [];
    const normalizedQuery = q.trim().toLocaleLowerCase("vi");
    const filtered = rows.filter((row) => {
      if (status === "CONFIRMED" && row.status === "DRAFT") return false;
      if (profileId && row.profileId !== profileId) return false;
      // Older API responses may not include the optional risk summary. Keep those
      // rows visible until the backend can identify their risk level.
      if (riskLevel && row.latestRiskLevel && row.latestRiskLevel !== riskLevel) return false;
      const rowDate = (row.prescriptionDate ?? row.createdAt ?? row.updatedAt).slice(0, 10);
      if (fromDate && rowDate < fromDate) return false;
      if (normalizedQuery) {
        const haystack = [row.title, row.hospitalName, row.doctorName, ...(row.itemNamesPreview ?? [])]
          .filter(Boolean).join(" ").toLocaleLowerCase("vi");
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });
    if (sort === "most_items") return [...filtered].sort((a, b) => b._count.items - a._count.items);
    if (sort === "oldest") return [...filtered].sort((a, b) => (a.prescriptionDate ?? a.updatedAt).localeCompare(b.prescriptionDate ?? b.updatedAt));
    return filtered;
  }, [data?.items, q, profileId, status, riskLevel, fromDate, sort]);

  async function remove(row: RxListRow) {
    if (!window.confirm("Xóa đơn thuốc và dữ liệu phân tích liên quan?")) return;
    setBusy(true);
    setLocalError("");
    try {
      await live("/api/prescriptions/" + encodeURIComponent(row.id), json("DELETE", { revision: row.revision, confirm: true }));
      reload();
    } catch (cause) {
      setLocalError(message(cause));
    } finally {
      setBusy(false);
    }
  }

  const activeFilters = [
    q && { label: `Từ khóa: ${q}`, clear: () => { setQ(""); setQDraft(""); } },
    profileId && { label: `Hồ sơ: ${people?.find((p) => p.id === profileId)?.name ?? "đã chọn"}`, clear: () => setProfileId("") },
    status && { label: `Trạng thái: ${status === "DRAFT" ? "Nháp / chờ rà soát" : "Đã xác nhận"}`, clear: () => setStatus("") },
    riskLevel && { label: `Cảnh báo: ${riskLevel}`, clear: () => setRiskLevel("") },
    dateRange && { label: `Thời gian: ${dateRange} ngày qua`, clear: () => setDateRange("") },
    sort !== "newest" && { label: `Sắp xếp: ${sort === "oldest" ? "Cũ nhất" : "Nhiều thuốc nhất"}`, clear: () => setSort("newest") },
  ].filter((item): item is { label: string; clear: () => void } => Boolean(item));

  function resetFilters() {
    setQ(""); setQDraft(""); setProfileId(""); setStatus(""); setRiskLevel(""); setDateRange(""); setSort("newest"); setPage(1);
  }

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-semibold text-teal-800">Đơn thuốc của bạn</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Lịch sử đơn thuốc</h1><p className="mt-1 text-sm text-slate-600">Tìm và mở lại bản nháp hoặc kết quả đã phân tích.</p></div>
        <Link href="/prescriptions/new"><Button>+ Tạo đơn thuốc</Button></Link>
      </header>

      <Card className="space-y-4 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="hidden items-center gap-2 md:flex"><SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" /><h2 className="font-semibold text-slate-950">Lọc đơn thuốc</h2></div>
          <button type="button" aria-expanded={filtersOpen} aria-controls="prescription-history-filters" onClick={() => setFiltersOpen((open) => !open)} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700 md:hidden"><SlidersHorizontal className="h-4 w-4 text-teal-800" aria-hidden="true" />Bộ lọc{activeFilters.length > 0 && <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-teal-700 px-1.5 text-xs text-white">{activeFilters.length}</span>}</button>
        </div>
        <div id="prescription-history-filters" className={`${filtersOpen ? "block" : "hidden"} space-y-4 md:block`}>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => { event.preventDefault(); setPage(1); setQ(qDraft.trim()); }}>
          <div className="sm:col-span-2 lg:col-span-3"><Input label="Tìm kiếm" placeholder="Tên thuốc, bệnh viện, bác sĩ hoặc tiêu đề đơn" value={qDraft} maxLength={100} onChange={(event) => setQDraft(event.target.value)} /></div>
          <Select label="Hồ sơ sức khỏe" value={profileId} onChange={(event) => { setPage(1); setProfileId(event.target.value); }} options={[{ value: "", label: "Tất cả hồ sơ" }, ...(people ?? []).map((person) => ({ value: person.id, label: person.name }))]} />
          <Select label="Trạng thái" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value as StatusFilter); }} options={[{ value: "", label: "Tất cả trạng thái" }, { value: "DRAFT", label: "Nháp / chờ rà soát" }, { value: "CONFIRMED", label: "Đã xác nhận" }]} />
          <Select label="Mức cảnh báo" value={riskLevel} onChange={(event) => { setPage(1); setRiskLevel(event.target.value); }} options={[{ value: "", label: "Tất cả mức cảnh báo" }, { value: "RED", label: "Nguy hiểm · Đỏ" }, { value: "YELLOW", label: "Thận trọng · Vàng" }, { value: "GREEN", label: "An toàn" }, { value: "UNKNOWN", label: "Chưa đủ dữ liệu" }]} />
          <Select label="Khoảng thời gian" value={dateRange} onChange={(event) => { setPage(1); setDateRange(event.target.value as DateFilter); }} options={[{ value: "", label: "Tất cả thời gian" }, { value: "7", label: "7 ngày qua" }, { value: "30", label: "30 ngày qua" }, { value: "90", label: "3 tháng qua" }]} />
          <Select label="Sắp xếp" value={sort} onChange={(event) => { setPage(1); setSort(event.target.value as SortFilter); }} options={[{ value: "newest", label: "Mới nhất" }, { value: "oldest", label: "Cũ nhất" }, { value: "most_items", label: "Nhiều thuốc nhất" }]} />
          <div className="flex items-end gap-2"><Button type="submit" variant="outline"><Search className="h-4 w-4" aria-hidden="true" />Tìm kiếm</Button><Button type="button" variant="ghost" onClick={resetFilters}>Xóa lọc</Button></div>
        </form>
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3" aria-label="Lọc nhanh">
          <span className="mr-1 text-xs font-semibold text-slate-500">Lọc nhanh</span>
          <Button size="sm" variant={status === "DRAFT" ? "primary" : "outline"} onClick={() => { setPage(1); setStatus(status === "DRAFT" ? "" : "DRAFT"); }}>Đơn nháp</Button>
          <Button size="sm" variant={riskLevel === "RED" ? "primary" : "outline"} onClick={() => { setPage(1); setRiskLevel(riskLevel === "RED" ? "" : "RED"); }}>Cảnh báo đỏ</Button>
          <Button size="sm" variant={dateRange === "30" ? "primary" : "outline"} onClick={() => { setPage(1); setDateRange(dateRange === "30" ? "" : "30"); }}>30 ngày qua</Button>
        </div>
        {activeFilters.length > 0 && <div className="flex flex-wrap gap-2" aria-label="Bộ lọc đang bật">{activeFilters.map((filter) => <button type="button" key={filter.label} onClick={() => { filter.clear(); setPage(1); }} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-3 text-xs font-medium text-teal-900 hover:bg-teal-100">{filter.label}<X className="h-3.5 w-3.5" aria-hidden="true" /></button>)}</div>}
        </div>
      </Card>

      {(localError || error) && <Alert tone="danger" title="Không thể xử lý yêu cầu">{localError || error} <Link className="underline" href="/login">Đăng nhập</Link></Alert>}
      <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-slate-600" aria-live="polite">{loading ? "Đang tải đơn thuốc…" : `${visibleRows.length} kết quả trên trang này${data ? ` · ${data.pagination.total} tổng cộng` : ""}`}</p>{busy && <span className="text-xs text-slate-500">Đang xóa…</span>}</div>

      <div className="space-y-3">
        {!loading && visibleRows.length === 0 && <Card className="border-dashed p-8 text-center"><p className="font-semibold text-slate-900">Chưa có đơn phù hợp</p><p className="mt-1 text-sm text-slate-600">Thử xóa bớt bộ lọc hoặc tạo đơn thuốc mới.</p></Card>}
        {visibleRows.map((row) => {
          const names = row.itemNamesPreview ?? [];
          return <Card key={row.id} className="card-lift p-4 sm:p-5 md:hidden">
            <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate font-bold text-slate-950">{row.title || row.hospitalName || "Đơn thuốc"}</h2><p className="mt-1 text-sm text-slate-600">{row.hospitalName || "Chưa ghi nhận cơ sở y tế"}{row.doctorName ? ` · ${row.doctorName}` : ""}</p><p className="mt-1 text-xs text-slate-500">{row.prescriptionDate?.slice(0, 10) ?? row.updatedAt.slice(0, 10)} · {row._count.items} dòng thuốc · Phiên bản {row.revision}</p></div><div className="flex flex-wrap gap-2"><Badge tone={row.status === "DRAFT" ? "warning" : "success"}>{row.status === "DRAFT" ? "Nháp / chờ rà soát" : row.status === "ANALYZED" ? "Đã phân tích" : "Đã xác nhận"}</Badge>{riskLabel(row.latestRiskLevel)}</div></div>
            <div className="mt-3 flex flex-wrap gap-1.5">{names.length ? <>{names.slice(0, 3).map((name) => <Badge key={name}>{name}</Badge>)}{row._count.items > names.length && <Badge tone="neutral">+{row._count.items - names.length} thuốc khác</Badge>}</> : <span className="text-xs text-slate-500">Chưa có tên thuốc trong phần tóm tắt · {row._count.items} dòng</span>}</div>
            <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap"><Link className="block" href={rxLink(row.id, "review", false)}><Button size="sm" variant="outline" className="w-full sm:w-auto">{row.status === "DRAFT" ? "Tiếp tục rà soát" : "Mở đơn thuốc"}</Button></Link>{row.status === "ANALYZED" && <Link className="block" href={rxLink(row.id, "analysis", false)}><Button size="sm" className="w-full sm:w-auto">Xem kết quả phân tích</Button></Link>}<Button size="sm" variant="danger" className="w-full sm:w-auto" disabled={busy} onClick={() => remove(row)}>Xóa đơn</Button></div>
          </Card>;
        })}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm md:block">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3 font-semibold">Đơn thuốc</th><th className="px-4 py-3 font-semibold">Ngày</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 font-semibold">Thuốc</th><th className="px-4 py-3 font-semibold">Thao tác</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {visibleRows.map((row) => (
              <tr key={row.id} className="align-top hover:bg-slate-50/70">
                <td className="max-w-[260px] px-4 py-3"><p className="truncate font-semibold text-slate-900">{row.title || row.hospitalName || "Đơn thuốc"}</p><p className="mt-1 truncate text-xs text-slate-500">{row.hospitalName || "Chưa ghi nhận cơ sở y tế"}{row.doctorName ? ` · ${row.doctorName}` : ""}</p></td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">{row.prescriptionDate?.slice(0, 10) ?? row.updatedAt.slice(0, 10)}</td>
                <td className="px-4 py-3"><div className="flex flex-col items-start gap-1"><Badge tone={row.status === "DRAFT" ? "warning" : "success"}>{row.status === "DRAFT" ? "Nháp" : row.status === "ANALYZED" ? "Đã phân tích" : "Đã xác nhận"}</Badge>{riskLabel(row.latestRiskLevel)}</div></td>
                <td className="px-4 py-3 text-slate-600">{row._count.items} dòng{row.itemNamesPreview?.length ? ` · ${row.itemNamesPreview.slice(0, 2).join(", ")}` : ""}</td>
                <td className="px-4 py-3"><div className="flex flex-wrap gap-1.5"><Link href={rxLink(row.id, "review", false)}><Button size="sm" variant="outline">Mở đơn</Button></Link>{row.status === "ANALYZED" && <Link href={rxLink(row.id, "analysis", false)}><Button size="sm">Phân tích</Button></Link>}</div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">Trang {page} · {data.pagination.total} đơn</p><Pagination page={page} totalPages={Math.min(1000, data.pagination.totalPages)} onPageChange={setPage} /></div>}
    </div>
  );
}
