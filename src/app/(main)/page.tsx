import React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

export default function HomePage() {
return (
<div className="space-y-8">
  <section className="rounded-2xl bg-white border border-slate-200 p-6 sm:p-8 shadow-2xs space-y-4">
    <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
      SmartPrescription · Hỗ trợ đọc hiểu đơn thuốc &amp; rà soát dược chất
    </p>
    <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
      Rà soát thông tin đơn thuốc và cảnh báo dược chất rõ ràng, có kiểm chứng
    </h1>
    <p className="text-sm sm:text-base text-slate-600 max-w-3xl leading-relaxed">
      Tải ảnh hoặc nhập thủ công đơn thuốc, kiểm tra và xác nhận từng dòng thuốc trước khi phân tích tương tác, trùng hoạt chất và liều dùng.
    </p>
    <div className="flex flex-wrap gap-3 pt-2">
      <Link href="/prescriptions/new">
        <Button variant="primary" size="lg">Tải ảnh / Tạo đơn thuốc</Button>
      </Link>
      <Link href="/drugs">
        <Button variant="outline" size="lg">Tra cứu thuốc</Button>
      </Link>
      <Link href="/guest">
        <Button variant="secondary" size="lg">Dùng thử chế độ khách</Button>
      </Link>
    </div>
  </section>

  <Alert tone="warning" title="Thông báo phạm vi hỗ trợ y khoa">
    Hệ thống chỉ cung cấp thông tin tham khảo hỗ trợ tra cứu và rà soát đơn thuốc, <strong>không thay thế chẩn đoán, kê đơn hoặc tư vấn của bác sĩ và dược sĩ</strong>. Không tự ý thay đổi phác đồ điều trị.
  </Alert>

  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
    <Card className="p-5 space-y-1.5">
      <h2 className="font-bold text-base text-slate-900">1. Tải ảnh hoặc nhập thủ công</h2>
      <p className="text-xs text-slate-600 leading-relaxed">
        Hỗ trợ xem trước ảnh đơn thuốc hoặc nhập từng dòng thuốc, hàm lượng và liều dùng.
      </p>
    </Card>
    <Card className="p-5 space-y-1.5">
      <h2 className="font-bold text-base text-slate-900">2. Đối sánh &amp; xác nhận bắt buộc</h2>
      <p className="text-xs text-slate-600 leading-relaxed">
        Không tự động chọn thuốc thay người dùng; yêu cầu xác nhận rõ ràng trước khi phân tích.
      </p>
    </Card>
    <Card className="p-5 space-y-1.5">
      <h2 className="font-bold text-base text-slate-900">3. Phân tích &amp; cảnh báo minh bạch</h2>
      <p className="text-xs text-slate-600 leading-relaxed">
        Phân biệt cảnh báo đã xác minh và ứng viên, hiển thị UNKNOWN khi thiếu dữ liệu.
      </p>
    </Card>
  </div>
</div>
);
}
