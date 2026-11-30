﻿import React from "react";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export default function TermsPage() {
  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: "Trang chủ", href: "/" }, { label: "Điều khoản & Miễn trừ trách nhiệm" }]} />
      <h1 className="text-2xl font-bold text-slate-900">Điều khoản sử dụng &amp; Tuyên bố miễn trừ y khoa</h1>
      <Alert tone="warning" title="Không thay thế tư vấn y khoa chuyên nghiệp">
        SmartPrescription là công cụ hỗ trợ đọc hiểu thông tin đơn thuốc, đối sánh tham khảo và cảnh báo dược chất. Kết quả hiển thị <strong>không phải chẩn đoán y khoa, không phải đơn thuốc và không thay thế ý kiến của bác sĩ hoặc dược sĩ</strong>.
      </Alert>
      <Card className="p-6 space-y-3 text-sm text-slate-700 leading-relaxed">
        <p>1. Người dùng có trách nhiệm kiểm tra và xác nhận lại thông tin thuốc, liều lượng, tần suất so với đơn thuốc gốc do cơ sở y tế cấp.</p>
        <p>2. Khi dữ liệu còn thiếu hoặc chưa được xác minh đầy đủ, hệ thống có thể gắn trạng thái UNKNOWN hoặc cảnh báo ở mức ứng viên; sự vắng mặt của cảnh báo không đồng nghĩa kết luận an toàn tuyệt đối.</p>
        <p>3. Trong trường hợp khẩn cấp hoặc có biểu hiện bất thường sau dùng thuốc, hãy liên hệ cơ sở y tế hoặc bác sĩ/dược sĩ ngay lập tức.</p>
      </Card>
    </div>
  );
}
