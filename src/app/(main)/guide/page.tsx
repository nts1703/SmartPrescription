import React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export default function GuidePage() {
  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Hướng dẫn sử dụng" }]} />
      <h1 className="text-2xl font-bold text-slate-900">Hướng dẫn sử dụng SmartPrescription</h1>
      <Card className="p-6 space-y-3 text-sm text-slate-700 leading-relaxed">
        <p><strong>Bước 1 — Tải ảnh hoặc nhập thủ công:</strong> Vào mục <em>Tải đơn thuốc</em>, chọn ảnh rõ nét hoặc nhập danh sách thuốc thủ công.</p>
        <p><strong>Bước 2 — Rà soát, đối sánh &amp; xác nhận:</strong> Kiểm tra từng dòng thuốc, chọn thuốc khớp trong danh mục nếu cần, lưu bản nháp và bấm <em>Xác nhận thông tin đơn</em>. Mọi chỉnh sửa sau khi xác nhận sẽ hủy trạng thái xác nhận cũ để bạn xác nhận lại.</p>
        <p><strong>Bước 3 — Xem phân tích &amp; đối chiếu chuyên môn:</strong> Đọc kỹ các cảnh báo trùng hoạt chất, tương tác thuốc, mục UNKNOWN và luôn tham khảo bác sĩ hoặc dược sĩ.</p>
        <div className="pt-2">
          <Link href="/prescriptions/new"><Button variant="primary" size="sm">Bắt đầu tải đơn thuốc</Button></Link>
        </div>
      </Card>
    </div>
  );
}
