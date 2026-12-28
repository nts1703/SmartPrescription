import React from "react";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { Sidebar, SidebarItem } from "@/components/layout/Sidebar";
import { Alert } from "@/components/ui/Alert";
import { requireUser } from "@/lib/backend/auth";
import { redirect } from "next/navigation";

const ADMIN_MENU: SidebarItem[] = [
  { href: "/admin", label: "Tổng quan quản trị" },
  { href: "/admin/users", label: "Tài khoản người dùng" },
  { href: "/admin/ingredient-mappings", label: "Đối sánh giữa các hoạt chất" },
  { href: "/admin/clinical-information", label: "Thông tin lâm sàng" },
  { href: "/admin/catalog-governance", label: "Vòng đời danh mục" },
  { href: "/admin/drugs", label: "Danh mục thuốc" },
  { href: "/admin/ingredients", label: "Danh mục hoạt chất" },
  { href: "/admin/aliases", label: "Tên đồng nghĩa" },
  { href: "/admin/drug-ingredients", label: "Ánh xạ hoạt chất" },
  { href: "/admin/interactions", label: "Tương tác thuốc" },
  { href: "/admin/dosage-rules", label: "Quy tắc liều dùng" },
  { href: "/admin/data-sources", label: "Nguồn dữ liệu" },
  { href: "/admin/drug-documents", label: "Tài liệu thuốc" },
  { href: "/admin/imports", label: "Nhập dữ liệu (Import)" },
  { href: "/admin/reviews", label: "Rà soát & Xác minh" },
  { href: "/admin/data-versions", label: "Phiên bản dữ liệu" },
  { href: "/admin/audit-logs", label: "Nhật ký thao tác" },
  { href: "/admin/feedbacks", label: "Phản hồi người dùng" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try { user=await requireUser(); } catch(e) {if(typeof e==='object'&&e!==null&&'status' in e&&e.status===401)redirect('/login');return <Alert tone="danger" title="Không thể xác thực quản trị">Dịch vụ chưa sẵn sàng.</Alert>;}
  if(user.role!=='ADMIN')return <Alert tone="danger" title="403 - Không có quyền">Chỉ tài khoản quản trị được truy cập.</Alert>;
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Header />
      <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-4">
        <Alert tone="warning" title="Khu vực Quản trị Dữ liệu Dược">
          Quyền truy cập được kiểm tra tại Backend. Màn hình quản trị không hiển thị dữ liệu sức khỏe cá nhân của người dùng.
        </Alert>
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <Sidebar title="Quản trị dược lý" items={ADMIN_MENU} />
          <main className="flex-1 min-w-0 w-full">{children}</main>
        </div>
      </div>
      <Footer />
    </div>
  );
}
