import React from "react";
import { AdminSectionView } from "@/features/admin/AdminSectionView";

export default function AdminSubPage() {
  return <AdminSectionView sectionKey="audit-logs" title="Nhật ký thao tác quản trị" description="Theo dõi thao tác quản trị (không hiển thị PII/dữ liệu sức khỏe người dùng)." />;
}
