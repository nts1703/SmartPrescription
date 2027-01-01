"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  FilePlus2,
  Pill,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { profiles, message, rxLink, type Profile } from "@/services/frontend/live-api";
import { activeMeds, getRx, listRx, type Med, type RxListRow } from "@/services/frontend/rx-live";

const DEFAULT_PROFILE_KEY = "smartprescription.default-profile";

function riskBadge(level?: string | null) {
  if (!level) return null;
  const tone = level === "RED" ? "danger" : level === "YELLOW" ? "warning" : level === "GREEN" ? "success" : "neutral";
  const label = level === "RED" ? "Nguy hiểm · Đỏ" : level === "YELLOW" ? "Thận trọng · Vàng" : level === "GREEN" ? "An toàn · Xanh" : "Chưa đủ dữ liệu";
  return <Badge tone={tone}>{label}</Badge>;
}

export function DashboardView() {
  const [people, setPeople] = useState<Profile[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [rows, setRows] = useState<RxListRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [draftCount, setDraftCount] = useState(0);
  const [meds, setMeds] = useState<Med[]>([]);
  const [rxNames, setRxNames] = useState<Record<string, string[]>>({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [medLoading, setMedLoading] = useState(false);

  useEffect(() => {
    let current = true;
    (async () => {
      try {
        const [profilesResult, prescriptions, drafts] = await Promise.all([
          profiles(),
          listRx(1, { limit: 50, sort: "newest" }),
          listRx(1, { limit: 50, status: "DRAFT" }),
        ]);
        if (!current) return;
        setPeople(profilesResult);
        setRows(prescriptions.items);
        setTotalCount(prescriptions.pagination.total);
        setDraftCount(drafts.pagination.total);
        const saved = window.localStorage.getItem(DEFAULT_PROFILE_KEY);
        setSelectedId(
          profilesResult.some((profile) => profile.id === saved)
            ? saved!
            : profilesResult.find((profile) => profile.relation === "SELF")?.id ?? profilesResult[0]?.id ?? "",
        );
      } catch (cause) {
        if (current) setError(message(cause));
      } finally {
        if (current) setLoading(false);
      }
    })();
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setMeds([]);
      return;
    }
    let current = true;
    setMedLoading(true);
    activeMeds(selectedId)
      .then((result) => { if (current) setMeds(result.items); })
      .catch(() => { if (current) setMeds([]); })
      .finally(() => { if (current) setMedLoading(false); });
    return () => { current = false; };
  }, [selectedId]);

  useEffect(() => {
    let current = true;
    const missing = rows.filter((row) => !row.itemNamesPreview?.length).slice(0, 5);
    if (!missing.length) return;
    Promise.allSettled(missing.map((row) => getRx(row.id)))
      .then((results) => {
        if (!current) return;
        const names: Record<string, string[]> = {};
        results.forEach((result, index) => {
          if (result.status === "fulfilled") {
            names[missing[index].id] = result.value.items.slice(0, 3).map((item) => item.drugName);
          }
        });
        setRxNames(names);
      });
    return () => { current = false; };
  }, [rows]);

  const chosen = people.find((profile) => profile.id === selectedId);
  const selectedMeds = meds;
  const handleProfileChange = useCallback((id: string) => {
    setSelectedId(id);
    if (id) window.localStorage.setItem(DEFAULT_PROFILE_KEY, id);
  }, []);

  if (loading) return <div className="animate-pulse space-y-4" aria-label="Đang tải tổng quan"><div className="h-9 w-64 rounded bg-slate-200" /><div className="h-28 rounded-2xl bg-slate-200" /><div className="grid gap-3 sm:grid-cols-3"><div className="h-24 rounded-2xl bg-slate-200" /><div className="h-24 rounded-2xl bg-slate-200" /><div className="h-24 rounded-2xl bg-slate-200" /></div></div>;

  return (
    <div className="animate-fade-up space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-800">Trung tâm sức khỏe</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Xin chào</h1>
          <p className="mt-1 text-slate-600">Theo dõi đơn thuốc và thông tin của gia đình tại một nơi.</p>
        </div>
        <Link href="/prescriptions/new"><Button><FilePlus2 className="h-4 w-4" aria-hidden="true" />Tạo đơn thuốc<ArrowRight className="h-4 w-4" aria-hidden="true" /></Button></Link>
      </header>

      {error && <Alert tone="danger" title="Chưa thể tải dữ liệu">{error} <Link className="underline" href="/login">Đăng nhập lại</Link></Alert>}

      <Card className="grid gap-4 p-4 sm:grid-cols-[minmax(220px,1fr)_auto] sm:items-end sm:p-5">
        <div className="min-w-0 space-y-3">
          <Select
            label="Hồ sơ đang xem"
            value={selectedId}
            onChange={(event) => handleProfileChange(event.target.value)}
            options={people.length ? people.map((profile) => ({ value: profile.id, label: `${profile.name}${profile.relation === "SELF" ? " · Bản thân" : ""}` })) : [{ value: "", label: "Chưa có hồ sơ" }]}
          />
          {people.length > 1 && <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 sm:hidden" aria-label="Chọn nhanh hồ sơ">
            {people.map((person) => <button key={person.id} type="button" aria-pressed={selectedId === person.id} onClick={() => handleProfileChange(person.id)} className={`min-h-10 shrink-0 snap-start rounded-full border px-3 text-xs font-semibold ${selectedId === person.id ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-200 bg-white text-slate-600"}`}>{person.name}</button>)}
          </div>}
        </div>
        <Link href="/profiles"><Button variant="outline"><UsersRound className="h-4 w-4" aria-hidden="true" />Quản lý hồ sơ</Button></Link>
      </Card>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="Thống kê đơn thuốc">
        {[
          { icon: ClipboardList, label: "Tổng số đơn", value: String(totalCount), detail: "Tất cả hồ sơ" },
          { icon: FilePlus2, label: "Đơn chờ rà soát", value: String(draftCount), detail: "Bản nháp cần hoàn tất" },
          { icon: Pill, label: "Thuốc đang dùng", value: medLoading ? "…" : String(selectedMeds.length), detail: chosen?.name ?? "Chọn hồ sơ để xem" },
          { icon: ShieldCheck, label: "Cảnh báo gần nhất", value: chosen?.recentRiskLevel ? "" : "—", detail: chosen?.recentRiskLevel ? "Theo phân tích gần nhất" : "Chưa có kết quả phân tích", risk: chosen?.recentRiskLevel },
        ].map(({ icon: Icon, label, value, detail, risk }) => (
          <Card key={label} className="card-lift p-4">
            <div className="flex items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600">{label}</p><Icon className="h-4 w-4 text-teal-800" aria-hidden="true" /></div>
            {risk ? <div className="mt-3">{riskBadge(risk)}</div> : <p className="mt-2 text-2xl font-bold text-slate-950">{value}</p>}
            <p className="mt-1 text-xs text-slate-500">{detail}</p>
          </Card>
        ))}
      </section>

      <section className="space-y-3">
        <div><h2 className="text-xl font-bold text-slate-950">Bắt đầu nhanh</h2><p className="mt-1 text-sm text-slate-600">Chọn một bước để tiếp tục.</p></div>
        <div className="grid gap-3 md:grid-cols-3">
          {[
            { href: "/prescriptions/new", icon: FilePlus2, step: "01", title: "Quét hoặc tải ảnh đơn mới", detail: "Tạo bản nháp để rà soát từng dòng thuốc." },
            { href: "/drugs", icon: Pill, step: "02", title: "Tra cứu thuốc", detail: "Tìm theo tên, hoạt chất hoặc số đăng ký." },
            { href: "/profiles", icon: UsersRound, step: "03", title: "Quản lý hồ sơ và thuốc", detail: "Xem thông tin của bạn và người thân." },
          ].map(({ href, icon: Icon, step, title, detail }) => <Link key={href} href={href} className="group"><Card className="card-lift h-full p-5"><div className="flex items-center justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800"><Icon className="h-5 w-5" aria-hidden="true" /></span><span className="text-xs font-bold tracking-widest text-slate-300">{step}</span></div><h3 className="mt-4 font-bold text-slate-950">{title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{detail}</p><span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-teal-800">Mở trang <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span></Card></Link>)}
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_.8fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-950">Đơn thuốc gần đây</h2><p className="mt-1 text-sm text-slate-600">{chosen ? `Hồ sơ: ${chosen.name}` : "Các đơn mới nhất"}</p></div><Link className="text-sm font-semibold text-teal-800 hover:underline" href="/prescriptions">Xem lịch sử</Link></div>
          <div className="mt-4 space-y-3">
            {rows.filter((row) => !selectedId || row.profileId === selectedId).slice(0, 5).map((row) => {
              const names = row.itemNamesPreview?.length ? row.itemNamesPreview : rxNames[row.id] ?? [];
              return <div key={row.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-slate-950">{row.title || row.hospitalName || "Đơn thuốc"}</p><p className="mt-1 text-xs text-slate-500">{row.prescriptionDate?.slice(0, 10) ?? row.updatedAt.slice(0, 10)} · {row._count.items} dòng thuốc</p></div><Badge tone={row.status === "DRAFT" ? "warning" : "success"}>{row.status === "DRAFT" ? "Nháp" : row.status === "ANALYZED" ? "Đã phân tích" : "Đã xác nhận"}</Badge></div>
                {names.length ? <div className="mt-3 flex flex-wrap gap-1.5">{names.slice(0, 3).map((name) => <Badge key={name}>{name}</Badge>)}{row._count.items > names.length && <Badge tone="neutral">+{row._count.items - names.length} thuốc khác</Badge>}</div> : <p className="mt-3 text-xs text-slate-500">{row._count.items} thuốc · Tên thuốc chưa có trong bản tóm tắt</p>}
                <div className="mt-3 flex flex-wrap items-center gap-2">{riskBadge(row.latestRiskLevel)}<Link href={rxLink(row.id, row.status === "ANALYZED" ? "analysis" : "review", false)}><Button size="sm" variant="outline">{row.status === "DRAFT" ? "Tiếp tục rà soát" : row.status === "ANALYZED" ? "Xem kết quả phân tích" : "Mở đơn thuốc"}</Button></Link></div>
              </div>;
            })}
            {!rows.length && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">Chưa có đơn thuốc. Bạn có thể tạo đơn đầu tiên để bắt đầu.</p>}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2"><div><h2 className="text-lg font-bold text-slate-950">Thuốc đang dùng</h2><p className="mt-1 text-sm text-slate-600">{chosen?.name ?? "Hồ sơ đang chọn"}</p></div><Pill className="h-5 w-5 text-teal-800" aria-hidden="true" /></div>
          <div className="mt-4 space-y-3">{selectedMeds.slice(0, 8).map((med) => <div key={med.id} className="rounded-xl border border-slate-200 p-3"><p className="font-semibold text-slate-950">{med.drugName}{med.strengthText ? ` · ${med.strengthText}` : ""}</p><p className="mt-1 text-xs text-slate-600">{[med.dosePerIntake && `${med.dosePerIntake} ${med.doseUnit ?? ""}`, med.frequencyPerDay && `${med.frequencyPerDay} lần/ngày`].filter(Boolean).join(" · ") || "Chưa ghi nhận liều dùng"}</p><Link className="mt-2 inline-block text-xs font-semibold text-teal-800 hover:underline" href={rxLink(med.prescriptionId, "review", false)}>Mở đơn nguồn</Link></div>)}{!selectedMeds.length && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">{medLoading ? "Đang tải thuốc…" : "Chưa có thuốc được ghi nhận đang dùng cho hồ sơ này."}</p>}</div>
        </Card>
      </div>
      <Alert tone="warning" title="Thông tin tham khảo">Cảnh báo và dữ liệu trên trang hỗ trợ tra cứu, không thay thế tư vấn của bác sĩ hoặc dược sĩ.</Alert>
    </div>
  );
}
