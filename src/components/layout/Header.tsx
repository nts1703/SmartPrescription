"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { me, type User } from "@/services/frontend/live-api";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";

const PUBLIC_AND_USER_LINKS = [
  { href: "/", label: "Trang chủ" },
  { href: "/dashboard", label: "Dashboard" },
  { href: "/prescriptions/new", label: "Tải đơn thuốc" },
  { href: "/prescriptions", label: "Lịch sử đơn" },
  { href: "/drugs", label: "Tra cứu thuốc" },
  { href: "/profiles", label: "Hồ sơ" },
  { href: "/guest", label: "Phiên khách" },
  { href: "/guide", label: "Hướng dẫn" },
  { href: "/admin", label: "Quản trị" },
];

export const Header: React.FC = () => {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [user,setUser]=useState<User|null>(null);
  useEffect(()=>{let sequence=0;function refresh(){const id=++sequence;me().then(u=>{if(id===sequence)setUser(u);},()=>{if(id===sequence)setUser(null);});}refresh();window.addEventListener('account-changed',refresh);return()=>{sequence++;window.removeEventListener('account-changed',refresh);};},[]);
  const links=PUBLIC_AND_USER_LINKS.filter(x=>x.href!=='/admin'||user?.role==='ADMIN');

  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div className="hidden bg-sky-950 px-4 py-1.5 text-xs text-sky-50 sm:block">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge tone="warning">DỮ LIỆU THẬT · BẢN THỬ NGHIỆM</Badge>
            <span>Hệ thống chỉ hỗ trợ tham khảo thông tin thuốc, không thay thế tư vấn bác sĩ hoặc dược sĩ.</span>
          </div>
          <Link href="/terms" className="underline hover:text-white">
            Điều khoản sử dụng
          </Link>
        </div>
      </div>

      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-6 lg:px-8">
        <Link href="/" className="flex min-w-0 shrink items-center gap-2 font-bold text-sm text-slate-900 sm:gap-2.5 sm:text-lg">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-sm font-extrabold text-white">
            SP
          </span>
          <span className="truncate">SmartPrescription</span>
        </Link>

        <nav aria-label="Điều hướng chính" className="hidden xl:flex items-center gap-1">
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? "bg-teal-50 text-teal-800 border border-teal-200"
                    : "text-slate-700 hover:text-teal-800 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden xl:flex items-center gap-2 shrink-0">
          <Link href="/profile">
            <Button variant="ghost" size="sm">Tài khoản</Button>
          </Link>
          {user?<Button variant="outline" size="sm" onClick={()=>signOut({redirectTo:'/login'})}>Đăng xuất</Button>:<Link href="/login"><Button variant="outline" size="sm">Đăng nhập</Button></Link>}
        </div>

        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-label="Mở hoặc đóng menu điều hướng"
          onClick={() => setMobileOpen((v) => !v)}
          className="xl:hidden min-h-11 shrink-0 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800 cursor-pointer"
        >
          {mobileOpen ? "Đóng menu" : "Menu"}
        </button>
      </div>

      {mobileOpen ? (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1.5">
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="block min-h-11 rounded-lg px-3 py-3 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              {item.label}
            </Link>
          ))}
          <div className="pt-2 border-t border-slate-100 flex gap-2">
            <Link href="/profile" onClick={() => setMobileOpen(false)}>
              <Button variant="outline" size="sm">Tài khoản</Button>
            </Link>
            {user?<Button size="sm" onClick={()=>signOut({redirectTo:'/login'})}>Đăng xuất</Button>:<Link href="/login" onClick={()=>setMobileOpen(false)}><Button variant="primary" size="sm">Đăng nhập</Button></Link>}
          </div>
        </div>
      ) : null}
    </header>
  );
};
