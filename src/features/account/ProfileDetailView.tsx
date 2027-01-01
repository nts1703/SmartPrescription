"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FilePlus2, HeartPulse, Pill, ShieldAlert, Star, UserRoundPen } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Pagination } from "@/components/ui/Pagination";
import { Select } from "@/components/ui/Select";
import { live, json, message, profiles, rxLink, type Profile } from "@/services/frontend/live-api";
import { activeMeds, getRx, listRx, type Med, type RxListRow } from "@/services/frontend/rx-live";
import { useResource } from "@/services/frontend/use-resource";

type ProfileAlert = { id: string; type: string; level: string; title: string; description: string | null; recommendation: string | null; prescriptionId: string | null; createdAt: string };
type ProfileDetails = Profile & { recentAlerts?: ProfileAlert[] };
type DetailData = { profile: ProfileDetails; meds: Med[]; medsAvailable: boolean; rows: RxListRow[]; rowsPagination?: { page: number; total: number; totalPages: number }; alertsAvailable: boolean };
type Tab = "medications" | "history" | "safety";

const DEFAULT_PROFILE_KEY = "smartprescription.default-profile";
const relationOptions = [
  { value: "SELF", label: "Bản thân" }, { value: "PARENT", label: "Cha mẹ" }, { value: "CHILD", label: "Con" },
  { value: "SPOUSE", label: "Vợ/chồng" }, { value: "SIBLING", label: "Anh chị em" }, { value: "OTHER", label: "Khác" },
];

function ageOf(birthDate: string | null) {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

function riskBadge(level?: string | null) {
  if (level === "RED") return <Badge tone="danger">Nguy hiểm · Đỏ</Badge>;
  if (level === "YELLOW") return <Badge tone="warning">Thận trọng · Vàng</Badge>;
  if (level === "GREEN") return <Badge tone="success">An toàn</Badge>;
  if (level === "UNKNOWN") return <Badge tone="neutral">Chưa đủ dữ liệu</Badge>;
  return <Badge tone="neutral">Chưa phân tích</Badge>;
}

async function loadDetail(profileId: string, historyPage: number): Promise<DetailData> {
  let profile: ProfileDetails;
  let alertsAvailable = true;
  try {
    profile = await live<ProfileDetails>(`/api/profiles/${encodeURIComponent(profileId)}`);
  } catch {
    const fallbackProfiles = await profiles();
    const found = fallbackProfiles.find((candidate) => candidate.id === profileId);
    if (!found) throw new Error("Không tìm thấy hồ sơ này hoặc bạn không có quyền truy cập.");
    profile = found;
    alertsAvailable = false;
  }

  const [medicationResult, prescriptionResult] = await Promise.allSettled([
    activeMeds(profileId),
    listRx(historyPage, { profileId, limit: 20, sort: "newest" }),
  ]);
  const medsAvailable = medicationResult.status === "fulfilled";
  const meds = medsAvailable ? medicationResult.value.items : [];
  const rows = prescriptionResult.status === "fulfilled"
    ? prescriptionResult.value.items.filter((row) => row.profileId === profileId)
    : [];
  const rowsPagination = prescriptionResult.status === "fulfilled"
    ? prescriptionResult.value.pagination
    : undefined;
  if (prescriptionResult.status === "rejected") alertsAvailable = false;
  return { profile, meds, medsAvailable, rows, rowsPagination, alertsAvailable };
}

export function ProfileDetailView({ profileId }: { profileId: string }) {
  const router = useRouter();
  const [historyPage, setHistoryPage] = useState(1);
  const request = useCallback(() => loadDetail(profileId, historyPage), [profileId, historyPage]);
  const { data, error, loading, reload } = useResource(request);
  const [tab, setTab] = useState<Tab>("medications");
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [defaultId, setDefaultId] = useState("");
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [itemNames, setItemNames] = useState<Record<string, string[]>>({});
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => { setDefaultId(window.localStorage.getItem(DEFAULT_PROFILE_KEY) ?? ""); }, []);
  useEffect(() => {
    if (!data) return;
    setName(data.profile.name); setRelation(data.profile.relation ?? ""); setBirthDate(data.profile.birthDate?.slice(0, 10) ?? "");
  }, [data?.profile.id, data?.profile.name, data?.profile.relation, data?.profile.birthDate]);

  useEffect(() => {
    let current = true;
    const missing = (data?.rows ?? []).filter((row) => !row.itemNamesPreview?.length).slice(0, 5);
    if (!missing.length) return;
    Promise.allSettled(missing.map((row) => getRx(row.id))).then((results) => {
      if (!current) return;
      const next: Record<string, string[]> = {};
      results.forEach((result, index) => {
        if (result.status === "fulfilled") next[missing[index].id] = result.value.items.slice(0, 3).map((item) => item.drugName);
      });
      setItemNames(next);
    });
    return () => { current = false; };
  }, [data?.rows]);

  const age = data ? ageOf(data.profile.birthDate) : null;
  const alerts = useMemo(() => data?.profile.recentAlerts ?? [], [data?.profile.recentAlerts]);

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setActionError("");
    try {
      const normalized = name.trim().normalize("NFC");
      if (!/^[\p{L} '.-]+$/u.test(normalized)) throw new Error("Tên hồ sơ chỉ gồm chữ cái và dấu câu trong tên.");
      if (birthDate && (birthDate < "1900-01-01" || birthDate > today)) throw new Error("Ngày sinh phải từ 01/01/1900 đến hôm nay.");
      await live(`/api/profiles/${encodeURIComponent(profileId)}`, json("PATCH", { name: normalized, relation: relation || null, birthDate: birthDate || null }));
      setEditOpen(false); reload();
    } catch (cause) { setActionError(message(cause)); }
    finally { setBusy(false); }
  }

  async function deleteProfile() {
    setBusy(true); setActionError("");
    try {
      await live(`/api/profiles/${encodeURIComponent(profileId)}`, { method: "DELETE" });
      if (defaultId === profileId) window.localStorage.removeItem(DEFAULT_PROFILE_KEY);
      router.push("/profiles"); router.refresh();
    } catch (cause) { setActionError(message(cause)); }
    finally { setBusy(false); setDeleteOpen(false); }
  }

  function makeDefault() {
    if (!data) return;
    window.localStorage.setItem(DEFAULT_PROFILE_KEY, profileId); setDefaultId(profileId);
  }

  if (loading) return <div className="animate-pulse space-y-4"><div className="h-8 w-48 rounded bg-slate-200" /><div className="h-40 rounded-2xl bg-slate-200" /><div className="h-64 rounded-2xl bg-slate-200" /></div>;
  if (error || !data) return <div className="space-y-4"><Link href="/profiles" className="inline-flex items-center gap-2 text-sm font-semibold text-teal-800"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Quay lại hồ sơ</Link><Alert tone="danger" title="Không thể mở hồ sơ">{error ?? "Không tìm thấy hồ sơ."}</Alert></div>;

  const profile = data.profile;
  return (
    <div className="animate-fade-up space-y-5">
      <Link href="/profiles" className="inline-flex items-center gap-2 text-sm font-semibold text-teal-800 hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Tất cả hồ sơ</Link>
      <Card className="overflow-hidden p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-5">
          <div className="flex min-w-0 items-center gap-4"><span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-teal-50 text-xl font-bold text-teal-900">{profile.name.trim().split(/\s+/).slice(-2).map((part) => part[0]?.toLocaleUpperCase("vi")).join("")}</span><div><p className="text-sm font-semibold text-teal-800">Chi tiết hồ sơ</p><h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">{profile.name}</h1><p className="mt-1 text-sm text-slate-600">{relationOptions.find((option) => option.value === profile.relation)?.label ?? profile.relation ?? "Chưa chọn mối quan hệ"}{age !== null ? ` · ${age} tuổi` : " · Chưa có ngày sinh"}</p><div className="mt-2 flex flex-wrap gap-2">{defaultId === profileId && <Badge tone="info"><Star className="h-3 w-3" aria-hidden="true" />Hồ sơ mặc định</Badge>}{riskBadge(profile.recentRiskLevel)}</div></div></div>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap"><Button variant="outline" className="min-h-11 w-full sm:w-auto" onClick={() => setEditOpen(true)}><UserRoundPen className="h-4 w-4" aria-hidden="true" />Chỉnh sửa</Button><Link className="block" href={`/prescriptions/new?profileId=${encodeURIComponent(profileId)}`}><Button className="min-h-11 w-full sm:w-auto"><FilePlus2 className="h-4 w-4" aria-hidden="true" />Thêm đơn thuốc</Button></Link></div>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Đơn thuốc</p><p className="mt-1 text-lg font-bold text-slate-950">{profile.prescriptionCount ?? data.rows.length}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Thuốc đang dùng</p><p className="mt-1 text-lg font-bold text-slate-950">{profile.activeMedicationCount ?? (data.medsAvailable ? data.meds.length : "Chưa có dữ liệu")}</p></div><div className="rounded-xl bg-orange-50 p-3"><p className="text-xs text-orange-800">Dị ứng</p><p className="mt-1 text-sm font-semibold text-orange-950">Chưa có dữ liệu trong hồ sơ</p></div></div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4"><p className="text-xs text-slate-500">Hồ sơ lưu thông tin cơ bản và liên kết đơn thuốc.</p><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={defaultId === profileId} onClick={makeDefault}>{defaultId === profileId ? "Đang là hồ sơ mặc định" : "Đặt làm hồ sơ mặc định"}</Button><Button size="sm" variant="danger" onClick={() => setDeleteOpen(true)}>Xóa hồ sơ</Button></div></div>
      </Card>

      {actionError && <Alert tone="danger" title="Không thể cập nhật hồ sơ">{actionError}</Alert>}
      <div className="border-b border-slate-200"><div role="tablist" aria-label="Thông tin hồ sơ" className="flex gap-1 overflow-x-auto">{([ ["medications", "Thuốc đang dùng"], ["history", "Lịch sử đơn thuốc"], ["safety", "Dị ứng & an toàn"] ] as const).map(([key, label]) => <button key={key} role="tab" aria-selected={tab === key} className={`min-h-11 whitespace-nowrap rounded-t-xl px-4 text-sm font-semibold transition-colors ${tab === key ? "border-b-2 border-teal-700 bg-teal-50/70 text-teal-900" : "text-slate-600 hover:bg-slate-100"}`} onClick={() => setTab(key)}>{label}</button>)}</div></div>

      {tab === "medications" && <section className="space-y-3"><div className="flex items-center gap-2"><Pill className="h-5 w-5 text-teal-800" aria-hidden="true" /><h2 className="text-lg font-bold text-slate-950">Thuốc đang dùng</h2></div>{data.medsAvailable ? data.meds.length ? data.meds.map((med) => <Card key={med.id} className="p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-slate-950">{med.drugName}{med.strengthText ? ` · ${med.strengthText}` : ""}</h3><p className="mt-1 text-sm text-slate-600">{[med.dosePerIntake && `${med.dosePerIntake} ${med.doseUnit ?? ""}`, med.frequencyPerDay && `${med.frequencyPerDay} lần/ngày`, med.usageStatus === "ACTIVE" ? "Đang dùng" : med.usageStatus].filter(Boolean).join(" · ") || "Chưa ghi nhận liều hoặc tần suất"}</p><p className="mt-1 text-xs text-slate-500">Đơn nguồn: {med.prescription.title || "Đơn thuốc"}</p></div><Link href={rxLink(med.prescriptionId, "review", false)}><Button size="sm" variant="outline">Mở đơn nguồn</Button></Link></div></Card>) : <Card className="border-dashed p-6 text-sm text-slate-600">Chưa có thuốc được đánh dấu đang dùng trong hồ sơ này.</Card> : <Alert tone="warning" title="Danh sách thuốc chưa khả dụng">API thuốc đang dùng chưa được hỗ trợ trên máy chủ hiện tại. Bạn vẫn có thể mở đơn nguồn từ lịch sử bên dưới.</Alert>}</section>}

      {tab === "history" && <section className="space-y-3"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-bold text-slate-950">Lịch sử đơn thuốc</h2><Link href={`/prescriptions?profileId=${encodeURIComponent(profileId)}`} className="text-sm font-semibold text-teal-800 hover:underline">Mở bộ lọc lịch sử</Link></div>{data.rows.length ? data.rows.map((row) => { const names = row.itemNamesPreview?.length ? row.itemNamesPreview : itemNames[row.id] ?? []; return <Card key={row.id} className="p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-bold text-slate-950">{row.title || row.hospitalName || "Đơn thuốc"}</h3><p className="mt-1 text-xs text-slate-500">{row.prescriptionDate?.slice(0, 10) ?? row.updatedAt.slice(0, 10)} · {row._count.items} dòng thuốc</p></div><div className="flex gap-2"><Badge tone={row.status === "DRAFT" ? "warning" : "success"}>{row.status === "DRAFT" ? "Nháp" : row.status === "ANALYZED" ? "Đã phân tích" : "Đã xác nhận"}</Badge>{riskBadge(row.latestRiskLevel)}</div></div><div className="mt-3 flex flex-wrap gap-1.5">{names.length ? names.map((drug) => <Badge key={drug}>{drug}</Badge>) : <span className="text-xs text-slate-500">Tên thuốc chưa có trong phần tóm tắt.</span>}</div><div className="mt-3 flex gap-2"><Link href={rxLink(row.id, "review", false)}><Button size="sm" variant="outline">{row.status === "DRAFT" ? "Mở rà soát" : "Mở đơn"}</Button></Link>{row.status === "ANALYZED" && <Link href={rxLink(row.id, "analysis", false)}><Button size="sm">Xem phân tích</Button></Link>}</div></Card>; }) : <Card className="border-dashed p-6 text-sm text-slate-600">Chưa có đơn thuốc liên kết với hồ sơ.</Card>}</section>}

      {tab === "history" && data.rowsPagination && data.rowsPagination.totalPages > 1 && <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">{data.rowsPagination.total} đơn thuốc</p><Pagination page={historyPage} totalPages={Math.min(data.rowsPagination.totalPages, 1000)} onPageChange={setHistoryPage} /></div>}

      {tab === "safety" && <section className="space-y-4"><div className="flex items-center gap-2"><ShieldAlert className="h-5 w-5 text-orange-700" aria-hidden="true" /><h2 className="text-lg font-bold text-slate-950">Dị ứng và an toàn</h2></div><Alert tone="warning" title="Ghi chú dị ứng">Hồ sơ hiện không có trường lưu dị ứng. Hãy đối chiếu dị ứng đã biết trực tiếp với bác sĩ hoặc dược sĩ trước khi dùng thuốc.</Alert><Card className="p-5"><div className="flex items-center gap-2"><HeartPulse className="h-4 w-4 text-teal-800" aria-hidden="true" /><h3 className="font-semibold text-slate-950">Cảnh báo tương tác gần đây</h3></div>{!data.alertsAvailable ? <p className="mt-3 text-sm text-slate-600">Máy chủ hiện tại chưa trả về cảnh báo của hồ sơ.</p> : alerts.length ? <div className="mt-3 space-y-2">{alerts.slice(0, 10).map((alert) => <div key={alert.id} className="rounded-xl border border-slate-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-slate-950">{alert.title}</p>{riskBadge(alert.level)}</div>{alert.description && <p className="mt-1 text-sm text-slate-600">{alert.description}</p>}{alert.recommendation && <p className="mt-1 text-xs text-slate-600">Lưu ý: {alert.recommendation}</p>}{alert.prescriptionId && <Link className="mt-2 inline-block text-xs font-semibold text-teal-800 hover:underline" href={rxLink(alert.prescriptionId, "analysis", false)}>Mở phân tích nguồn</Link>}</div>)}</div> : <p className="mt-3 text-sm text-slate-600">Chưa có cảnh báo phân tích gần đây cho hồ sơ này.</p>}</Card></section>}

      <Modal open={editOpen} title="Chỉnh sửa hồ sơ" onClose={() => setEditOpen(false)}>
        <form className="space-y-4" onSubmit={saveProfile}><Input label="Tên hồ sơ" required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} /><Select label="Mối quan hệ" options={[{ value: "", label: "Chưa chọn" }, ...relationOptions]} value={relation} onChange={(event) => setRelation(event.target.value)} /><Input label="Ngày sinh (tùy chọn)" type="date" min="1900-01-01" max={today} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setEditOpen(false)}>Hủy</Button><Button type="submit" isLoading={busy}>Lưu thay đổi</Button></div></form>
      </Modal>
      <Modal open={deleteOpen} title="Xóa hồ sơ?" onClose={() => setDeleteOpen(false)}><p className="text-sm leading-6 text-slate-600">Bạn sẽ xóa hồ sơ <strong>{profile.name}</strong>. Hồ sơ có đơn thuốc sẽ được máy chủ giữ lại và yêu cầu xử lý các đơn trước.</p>{actionError && <Alert tone="danger" title="Không thể xóa hồ sơ">{actionError}</Alert>}<div className="mt-4 flex justify-end gap-2"><Button variant="outline" onClick={() => setDeleteOpen(false)}>Giữ hồ sơ</Button><Button variant="danger" isLoading={busy} onClick={deleteProfile}>Xóa hồ sơ</Button></div></Modal>
    </div>
  );
}
