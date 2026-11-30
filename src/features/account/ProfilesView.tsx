"use client";

import React, { useEffect, useState } from "react";
import { accountService, HealthProfileRecord } from "@/services/frontend/account.service";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const ProfilesView: React.FC = () => {
  const [profiles, setProfiles] = useState<HealthProfileRecord[]>([]);
  const [fullName, setFullName] = useState("");
  const [relationship, setRelationship] = useState("Người thân");
  const [birthYear, setBirthYear] = useState("1990");
  const [allergiesNote, setAllergiesNote] = useState("");
  const [chronicConditionsNote, setChronicConditionsNote] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    accountService.listProfiles().then((res) => setProfiles(res.data));
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!fullName.trim()) {
      setErrorMsg("Vui lòng nhập tên hồ sơ.");
      return;
    }
    const res = await accountService.addProfile({
      fullName: fullName.trim(),
      relationship,
      birthYear: birthYear.trim() || "Chưa rõ",
      allergiesNote: allergiesNote.trim() || "Chưa ghi nhận",
      chronicConditionsNote: chronicConditionsNote.trim() || "Chưa ghi nhận",
    });
    setProfiles(res.data);
    setFullName("");
    setAllergiesNote("");
    setChronicConditionsNote("");
  };

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Hồ sơ sức khỏe" }]} />

      <div>
        <h1 className="text-2xl font-bold text-slate-900">Hồ sơ sức khỏe thành viên (Mô phỏng)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Quản lý hồ sơ cá nhân và người thân để gắn với đơn thuốc khi rà soát.
        </p>
      </div>

      <Alert tone="info" title="Lưu ý bảo mật dữ liệu mô phỏng">
        Đây là dữ liệu giả lập phục vụ kiểm thử giao diện; không nhập thông tin định danh nhạy cảm thật trong môi trường mô phỏng.
      </Alert>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-5 p-5 space-y-3 h-fit">
          <h2 className="font-bold text-base text-slate-900">Thêm hồ sơ mới</h2>
          {errorMsg ? (
            <Alert tone="danger" title="Lỗi">
              {errorMsg}
            </Alert>
          ) : null}
          <form onSubmit={handleCreate} className="space-y-3">
            <Input label="Tên hồ sơ" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ví dụ: Hồ sơ bố/mẹ (Mô phỏng)" />
            <Select
              label="Mối quan hệ"
              value={relationship}
              onChange={(e) => setRelationship(e.target.value)}
              options={[
                { value: "Bản thân", label: "Bản thân" },
                { value: "Người thân", label: "Người thân" },
                { value: "Con nhỏ", label: "Con nhỏ" },
              ]}
            />
            <Input label="Năm sinh" value={birthYear} onChange={(e) => setBirthYear(e.target.value)} />
            <Input label="Ghi chú dị ứng (nếu có)" value={allergiesNote} onChange={(e) => setAllergiesNote(e.target.value)} />
            <Input label="Ghi chú bệnh nền (nếu có)" value={chronicConditionsNote} onChange={(e) => setChronicConditionsNote(e.target.value)} />
            <Button type="submit" variant="primary">Lưu hồ sơ</Button>
          </form>
        </Card>

        <div className="lg:col-span-7 space-y-3">
          {profiles.map((p) => (
            <Card key={p.id} className="p-5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-base text-slate-900">{p.fullName}</h3>
                <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-2.5 py-0.5 rounded-full">
                  {p.relationship} · Sinh {p.birthYear}
                </span>
              </div>
              <p className="text-xs text-slate-700"><strong>Dị ứng:</strong> {p.allergiesNote}</p>
              <p className="text-xs text-slate-700"><strong>Bệnh nền:</strong> {p.chronicConditionsNote}</p>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
};
