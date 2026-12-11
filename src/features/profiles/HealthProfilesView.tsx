"use client";
import React, { useState } from "react";
import Link from "next/link";
import { MOCK_PROFILES, MockProfileItem } from "@/mocks/prescriptions";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";
import { formatRelationshipLabel } from "@/components/ui/terminology";
function validateBirthInput(raw: string): string | null {
  const t = raw.trim(); if (!t) return null;
  const now = new Date(); const yrNow = now.getFullYear();
  if (/^\d{4}$/.test(t)) { const y = Number(t); if (y < 1900 || y > yrNow) return "Năm sinh không hợp lệ (không được vượt quá năm hiện tại " + String(yrNow) + ")."; return null; }
  const dt = new Date(t); if (Number.isNaN(dt.getTime())) return "Ngày sinh hoặc năm sinh chưa đúng định dạng.";
  const today = new Date(yrNow, now.getMonth(), now.getDate());
  if (dt > today) return "Ngày sinh không được ở tương lai.";
  if (dt.getFullYear() < 1900) return "Năm sinh không hợp lệ."; return null;
}
export const HealthProfilesView: React.FC = () => {
  const [profiles, setProfiles] = useState<MockProfileItem[]>(() => [...MOCK_PROFILES]);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [relationship, setRelationship] = useState("RELATIVE");
  const [birthInput, setBirthInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const openAdd = () => { setEditingId(null); setFullName(""); setRelationship("RELATIVE"); setBirthInput(""); setFormError(null); setIsEditorOpen(true); };
  const openEdit = (p: MockProfileItem) => { setEditingId(p.id); setFullName(p.fullName); setRelationship(p.relationship === "Bản thân" ? "SELF" : "RELATIVE"); setBirthInput(""); setFormError(null); setIsEditorOpen(true); };
  const handleSave = (e: React.FormEvent) => {
    e.preventDefault(); setFormError(null);
    if (!fullName.trim()) { setFormError("Vui lòng nhập tên hồ sơ."); return; }
    const err = validateBirthInput(birthInput); if (err) { setFormError(err); return; }
    const rel = formatRelationshipLabel(relationship);
    if (editingId) { setProfiles((prev) => prev.map((x) => x.id === editingId ? { ...x, fullName: fullName.trim(), relationship: rel } : x)); }
    else { setProfiles((prev) => [...prev, { id: "profile-" + String(Date.now()), fullName: fullName.trim(), relationship: rel, ageGroupNote: birthInput.trim() ? ("Năm/ngày sinh: " + birthInput.trim() + " (lưu tạm giao diện mô phỏng)") : "Hồ sơ lưu tạm trên giao diện mô phỏng" }]); }
    setIsEditorOpen(false); setNotice("Đã cập nhật trên giao diện mô phỏng (chưa lưu cơ sở dữ liệu thật khi chưa có API Backend).");
  };
  return (<div className="space-y-6"><Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Hồ sơ sức khỏe" }]} /><Card className="p-5 sm:p-6 space-y-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold text-slate-900">Hồ sơ sức khỏe thành viên</h1><p className="text-base text-slate-700">Quản lý thẻ hồ sơ bản thân và người thân để gắn với đơn thuốc.</p></div><Button type="button" variant="primary" onClick={openAdd} className="min-h-[48px]">+ Thêm hồ sơ</Button></div><Alert tone="info" title="Lưu ý bảo mật & lưu trữ mô phỏng">Không nhập thông tin định danh nhạy cảm thật trong môi trường mô phỏng. Các thay đổi chỉ lưu tạm trên giao diện phiên làm việc.</Alert>{notice && <Alert tone="warning" title="Trạng thái cập nhật">{notice}</Alert>}</Card><div className="grid grid-cols-1 md:grid-cols-2 gap-4">{profiles.map((p) => (<Card key={p.id} className="p-5 space-y-3"><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">{p.fullName}</h2><Badge tone="neutral">{formatRelationshipLabel(p.relationship)}</Badge></div><p className="text-sm text-slate-700">{p.ageGroupNote}</p><div className="flex gap-2 pt-2"><Button type="button" variant="outline" size="sm" onClick={() => openEdit(p)}>Chỉnh sửa</Button><Link href="/prescriptions/new"><Button type="button" variant="ghost" size="sm">Tạo đơn</Button></Link></div></Card>))}</div>{isEditorOpen && (<div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"><Card className="w-full max-w-lg p-5 sm:p-6 space-y-4"><h2 className="text-xl font-bold text-slate-900">{editingId ? "Chỉnh sửa hồ sơ" : "Thêm hồ sơ mới"}</h2>{formError && <Alert tone="danger" title="Lỗi nhập liệu">{formError}</Alert>}<form onSubmit={handleSave} className="space-y-3"><div><label className="block text-sm font-semibold text-slate-800 mb-1">Tên hồ sơ *</label><input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2" /></div><div><label className="block text-sm font-semibold text-slate-800 mb-1">Mối quan hệ</label><select value={relationship} onChange={(e) => setRelationship(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2"><option value="SELF">Bản thân</option><option value="RELATIVE">Người thân</option></select></div><div><label className="block text-sm font-semibold text-slate-800 mb-1">Năm sinh hoặc ngày sinh (YYYY / YYYY-MM-DD)</label><input type="text" value={birthInput} onChange={(e) => setBirthInput(e.target.value)} className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 py-2" /></div><div className="flex justify-end gap-2 pt-2"><Button type="button" variant="outline" onClick={() => setIsEditorOpen(false)}>Hủy</Button><Button type="submit" variant="primary">Lưu hồ sơ</Button></div></form></Card></div>)}</div>);
};
