"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, HeartPulse, Plus, Star, UsersRound } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { live, json, profiles, message, type Profile } from "@/services/frontend/live-api";
import { activeMeds, listRx } from "@/services/frontend/rx-live";
import { useResource } from "@/services/frontend/use-resource";

const DEFAULT_PROFILE_KEY = "smartprescription.default-profile";
const relations = [
  { value: "SELF", label: "Bản thân" }, { value: "PARENT", label: "Cha mẹ" },
  { value: "CHILD", label: "Con" }, { value: "SPOUSE", label: "Vợ/chồng" },
  { value: "SIBLING", label: "Anh chị em" }, { value: "OTHER", label: "Khác" },
];

function ageOf(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age -= 1;
  return age >= 0 ? age : null;
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(-2).map((part) => part[0]?.toLocaleUpperCase("vi") ?? "").join("") || "HS";
}

export function ProfilesView() {
  const { data: items, error, loading, reload } = useResource(profiles);
  const [name, setName] = useState("");
  const [relation, setRelation] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [counts, setCounts] = useState<Record<string, { prescriptions?: number; medications?: number }>>({});
  const [defaultId, setDefaultId] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const today = new Date().toISOString().slice(0, 10);

  useEffect(() => { setDefaultId(window.localStorage.getItem(DEFAULT_PROFILE_KEY) ?? ""); }, []);

  useEffect(() => {
    if (!items?.length) return;
    let current = true;
    (async () => {
      const results = await Promise.all(items.map(async (profile) => {
        const fallback: { prescriptions?: number; medications?: number } = {};
        const requests: Promise<void>[] = [];
        if (profile.prescriptionCount === undefined) {
          requests.push(listRx(1, { profileId: profile.id, limit: 50 }).then((page) => {
            fallback.prescriptions = page.items.filter((row) => row.profileId === profile.id).length === page.items.length
              ? page.pagination.total
              : page.items.filter((row) => row.profileId === profile.id).length;
          }).catch(() => undefined));
        }
        if (profile.activeMedicationCount === undefined) {
          requests.push(activeMeds(profile.id).then((result) => { fallback.medications = result.items.length; }).catch(() => undefined));
        }
        await Promise.all(requests);
        return [profile.id, fallback] as const;
      }));
      if (current) setCounts(Object.fromEntries(results));
    })();
    return () => { current = false; };
  }, [items]);

  function reset() { setEditing(null); setName(""); setRelation(""); setBirthDate(""); setErr(""); }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setErr("");
    try {
      const normalizedName = name.trim().normalize("NFC");
      if (!/^[\p{L} '.-]+$/u.test(normalizedName)) throw new Error("Tên hồ sơ chỉ gồm chữ cái và dấu câu trong tên.");
      if (birthDate && (birthDate < "1900-01-01" || birthDate > today)) throw new Error("Ngày sinh phải từ 01/01/1900 đến hôm nay.");
      await live("/api/profiles" + (editing ? "/" + encodeURIComponent(editing) : ""), json(editing ? "PATCH" : "POST", {
        name: normalizedName,
        relation: relation || null,
        birthDate: birthDate || null,
      }));
      reset(); reload();
    } catch (cause) { setErr(message(cause)); }
    finally { setBusy(false); }
  }

  async function remove(profile: Profile) {
    if (!window.confirm(`Xóa hồ sơ ${profile.name}? Hệ thống sẽ giữ lại hồ sơ nếu hồ sơ còn đơn thuốc.`)) return;
    setBusy(true); setErr("");
    try {
      await live("/api/profiles/" + encodeURIComponent(profile.id), { method: "DELETE" });
      if (defaultId === profile.id) { window.localStorage.removeItem(DEFAULT_PROFILE_KEY); setDefaultId(""); }
      if (editing === profile.id) reset();
      reload();
    } catch (cause) { setErr(message(cause)); }
    finally { setBusy(false); }
  }

  function setDefault(profile: Profile) {
    window.localStorage.setItem(DEFAULT_PROFILE_KEY, profile.id);
    setDefaultId(profile.id);
  }

  return (
    <div className="animate-fade-up space-y-5">
      <header><p className="text-sm font-semibold text-teal-800">Sức khỏe gia đình</p><h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Hồ sơ sức khỏe</h1><p className="mt-1 text-sm text-slate-600">Mỗi đơn thuốc được gắn với một hồ sơ để dễ theo dõi.</p></header>
      {(err || error) && <Alert tone="danger" title="Không thể hoàn tất thao tác">{err || error}</Alert>}
      {loading ? <div className="h-40 animate-pulse rounded-2xl bg-slate-200" /> : !items ? <Link href="/login" className="font-semibold text-teal-800 underline">Đăng nhập để quản lý hồ sơ</Link> : <div className="grid gap-5 lg:grid-cols-[minmax(260px,.75fr)_minmax(0,1.25fr)]">
        <Card className="h-fit p-5">
          <form onSubmit={save} className="space-y-4">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-800"><Plus className="h-5 w-5" aria-hidden="true" /></span><div><h2 className="font-bold text-slate-950">{editing ? "Chỉnh sửa hồ sơ" : "Thêm hồ sơ"}</h2><p className="text-xs text-slate-500">Thông tin cơ bản để gắn đơn thuốc.</p></div></div>
            <Input label="Tên hồ sơ" required maxLength={100} placeholder="Ví dụ: Nguyễn Minh Anh" value={name} onChange={(event) => setName(event.target.value)} />
            <Select label="Mối quan hệ" options={[{ value: "", label: "Chưa chọn" }, ...relations]} value={relation} onChange={(event) => setRelation(event.target.value)} />
            <Input label="Ngày sinh (tùy chọn)" type="date" min="1900-01-01" max={today} value={birthDate} onChange={(event) => setBirthDate(event.target.value)} />
            <p className="text-xs leading-5 text-slate-500">Hồ sơ hiện lưu tên, mối quan hệ và ngày sinh. Thông tin dị ứng chưa được hỗ trợ lưu trữ.</p>
            <div className="flex flex-wrap gap-2"><Button type="submit" isLoading={busy}>{editing ? "Lưu thay đổi" : "Tạo hồ sơ"}</Button>{editing && <Button type="button" variant="outline" onClick={reset}>Hủy</Button>}</div>
          </form>
        </Card>

        <section className="space-y-3" aria-label="Danh sách hồ sơ">
          {!items.length && <Card className="p-8 text-center"><UsersRound className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" /><h2 className="mt-3 font-bold text-slate-950">Chưa có hồ sơ</h2><p className="mt-1 text-sm text-slate-600">Thêm hồ sơ để tạo đơn thuốc cho bạn hoặc người thân.</p></Card>}
          {items.map((profile) => {
            const age = ageOf(profile.birthDate);
            const relationship = relations.find((entry) => entry.value === profile.relation)?.label ?? profile.relation ?? "Chưa chọn mối quan hệ";
            const prescriptionCount = profile.prescriptionCount ?? counts[profile.id]?.prescriptions;
            const medicationCount = profile.activeMedicationCount ?? counts[profile.id]?.medications;
            const isDefault = defaultId === profile.id;
            return <Card key={profile.id} className="card-lift p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-50 text-sm font-bold text-teal-900">{initials(profile.name)}</span><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-lg font-bold text-slate-950">{profile.name}</h2>{isDefault && <Badge tone="info"><Star className="h-3 w-3" aria-hidden="true" />Mặc định</Badge>}</div><p className="mt-1 text-sm text-slate-600">{relationship}{age !== null ? ` · ${age} tuổi` : " · Chưa có ngày sinh"}</p></div></div>
                <div className="flex flex-wrap gap-2"><Link href={`/profiles/${encodeURIComponent(profile.id)}`}><Button size="sm" variant="outline">Chi tiết<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Button></Link><Button size="sm" variant="outline" disabled={busy} onClick={() => { setEditing(profile.id); setName(profile.name); setRelation(profile.relation ?? ""); setBirthDate(profile.birthDate?.slice(0, 10) ?? ""); }} >Sửa</Button></div>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Đơn thuốc</p><p className="mt-1 font-bold text-slate-900">{prescriptionCount ?? "Chưa có dữ liệu"}</p></div>
                <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Thuốc đang dùng</p><p className="mt-1 font-bold text-slate-900">{medicationCount ?? "Chưa có dữ liệu"}</p></div>
                <div className="rounded-xl bg-orange-50 p-3"><p className="text-xs text-orange-800">Dị ứng</p><p className="mt-1 text-sm font-semibold text-orange-950">Chưa có dữ liệu trong hồ sơ</p></div>
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3"><span className="inline-flex items-center gap-2 text-xs text-slate-500"><HeartPulse className="h-4 w-4 text-teal-700" aria-hidden="true" />Thông tin đơn thuốc được liên kết theo hồ sơ.</span><div className="flex gap-2"><Button size="sm" variant="ghost" disabled={busy || isDefault} onClick={() => setDefault(profile)}>{isDefault ? "Đang là hồ sơ mặc định" : "Đặt làm mặc định"}</Button><Button size="sm" variant="danger" disabled={busy || items.length <= 1} onClick={() => remove(profile)}>Xóa hồ sơ</Button></div></div>
            </Card>;
          })}
        </section>
      </div>}
    </div>
  );
}
