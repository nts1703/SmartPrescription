import React from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";

const ADMIN_CARDS = [
  { href: "/admin/drugs", title: "Danh mục thuốc", desc: "Quản lý danh mục thuốc, SĐK, dạng bào chế và trạng thái xác minh." },
  { href: "/admin/ingredients", title: "Danh mục hoạt chất", desc: "Quản lý hoạt chất chuẩn và trạng thái kiểm duyệt." },
  { href: "/admin/aliases", title: "Tên đồng nghĩa", desc: "Quản lý tên đồng nghĩa phục vụ đối sánh thuốc/hoạt chất." },
  { href: "/admin/drug-ingredients", title: "Ánh xạ hoạt chất", desc: "Liên kết thuốc với hoạt chất và hàm lượng tương ứng." },
  { href: "/admin/interactions", title: "Tương tác thuốc", desc: "Quản lý dữ liệu cặp tương tác và mức độ cảnh báo tham khảo." },
  { href: "/admin/dosage-rules", title: "Quy tắc liều dùng", desc: "Quản lý quy tắc liều tham chiếu và thông tin cảnh báo." },
  { href: "/admin/data-sources", title: "Nguồn dữ liệu", desc: "Quản lý nguồn dược thư/tài liệu và độ tin cậy nguồn." },
  { href: "/admin/drug-documents", title: "Tài liệu thuốc", desc: "Quản lý tài liệu tham khảo gắn với danh mục thuốc." },
  { href: "/admin/imports", title: "Nhập dữ liệu (Import)", desc: "Theo dõi các lô nhập dữ liệu dược lý ở chế độ mô phỏng." },
  { href: "/admin/reviews", title: "Rà soát & Xác minh", desc: "Xử lý các mục ở trạng thái ứng viên hoặc chờ kiểm duyệt." },
  { href: "/admin/data-versions", title: "Phiên bản dữ liệu", desc: "Quản lý phiên bản bộ dữ liệu dược lý hiện hành." },
  { href: "/admin/audit-logs", title: "Nhật ký thao tác", desc: "Nhật ký thao tác quản trị (không chứa dữ liệu bệnh án cá nhân)." },
  { href: "/admin/feedbacks", title: "Phản hồi người dùng", desc: "Tiếp nhận và phân loại phản hồi về dữ liệu hoặc giao diện." },
];

export default function AdminDashboardPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Tổng quan Khu vực Quản trị (Mock UI)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Quản lý dữ liệu dược lý, rà soát xác minh, phiên bản dữ liệu và nhật ký vận hành. Không hiển thị thông tin sức khỏe cá nhân của người dùng.
        </p>
      </div>

      <Alert tone="info" title="Lưu ý kiến trúc phân quyền">
        Giao diện ẩn/hiện chỉ hỗ trợ trải nghiệm người dùng; mọi kiểm tra quyền truy cập và ghi dữ liệu thực tế do Backend xử lý khi tích hợp API.
      </Alert>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {ADMIN_CARDS.map((c) => (
          <Card key={c.href} className="p-5 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h2 className="font-bold text-base text-slate-900">{c.title}</h2>
              <p className="text-xs text-slate-600 leading-relaxed">{c.desc}</p>
            </div>
            <Link href={c.href}>
              <Button variant="outline" size="sm" className="w-full">Mở mục quản trị</Button>
            </Link>
          </Card>
        ))}
      </div>
    </div>
  );
}
