import React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="max-w-3xl space-y-4">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            SmartPrescription · Hỗ trợ đọc hiểu đơn thuốc &amp; rà soát dược chất
          </p>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Rà soát thông tin đơn thuốc và cảnh báo dược chất rõ ràng, có kiểm chứng
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Tải ảnh hoặc nhập thủ công đơn thuốc, kiểm tra và xác nhận từng dòng thuốc trước khi phân tích tương tác, trùng hoạt chất và liều dùng.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link href="/prescriptions/new">
              <Button variant="primary" size="lg">
                Tải ảnh / Tạo đơn thuốc
              </Button>
            </Link>
            <Link href="/drugs">
              <Button variant="outline" size="lg">
                Tra cứu thuốc
              </Button>
            </Link>
            <Link href="/guest">
              <Button variant="secondary" size="lg">
                Dùng thử chế độ khách
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <Alert tone="warning" title="Thông báo phạm vi hỗ trợ y khoa">
        Hệ thống chỉ cung cấp thông tin tham khảo hỗ trợ tra cứu và rà soát đơn thuốc,{" "}
        <strong>không thay thế chẩn đoán, kê đơn hoặc tư vấn của bác sĩ và dược sĩ</strong>. Không tự ý thay đổi phác đồ điều trị.
      </Alert>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 space-y-2">
          <Badge tone="info">Bước 1 · Nhập &amp; OCR</Badge>
          <h2 className="text-base font-bold text-slate-900">Tải ảnh đơn hoặc nhập thủ công</h2>
          <p className="text-sm text-slate-600">
            Hỗ trợ mô phỏng kết quả OCR hoặc thêm từng dòng thuốc, liều dùng và tần suất rõ ràng.
          </p>
        </Card>
        <Card className="p-5 space-y-2">
          <Badge tone="warning">Bước 2 · Xác nhận bắt buộc</Badge>
          <h2 className="text-base font-bold text-slate-900">Kiểm tra &amp; xác nhận trước phân tích</h2>
          <p className="text-sm text-slate-600">
            Người dùng rà soát tên thuốc, đối sánh và xác nhận bản nháp; chỉnh sửa sau xác nhận sẽ tăng phiên bản và yêu cầu xác nhận lại.
          </p>
        </Card>
        <Card className="p-5 space-y-2">
          <Badge tone="success">Bước 3 · Phân tích tham khảo</Badge>
          <h2 className="text-base font-bold text-slate-900">Cảnh báo &amp; minh bạch dữ liệu</h2>
          <p className="text-sm text-slate-600">
            Hiển thị cảnh báo tương tác, trùng hoạt chất, đối chiếu liều và tách bạch mức xác minh / dữ liệu chưa đủ (UNKNOWN).
          </p>
        </Card>
      </section>
    </div>
  );
}