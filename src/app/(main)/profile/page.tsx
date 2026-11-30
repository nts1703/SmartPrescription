import React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export default function ProfilePage() {
  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Tài khoản của tôi" }]} />
      <h1 className="text-2xl font-bold text-slate-900">Tài khoản &amp; cài đặt (Mô phỏng)</h1>
      <Alert tone="info" title="Chế độ xem giao diện">
        Thông tin tài khoản hiển thị ở chế độ mô phỏng. Vui lòng quản lý hồ sơ sức khỏe hoặc bắt đầu phiên khách tại các liên kết bên dưới.
      </Alert>
      <Card className="p-6 space-y-3">
        <p className="text-sm text-slate-700">Trạng thái: <strong>Chưa đăng nhập / Mock Session</strong></p>
        <div className="flex flex-wrap gap-2">
          <Link href="/profiles"><Button variant="primary" size="sm">Hồ sơ sức khỏe</Button></Link>
          <Link href="/guest"><Button variant="outline" size="sm">Chế độ khách</Button></Link>
          <Link href="/login"><Button variant="outline" size="sm">Đăng nhập</Button></Link>
        </div>
      </Card>
    </div>
  );
}
