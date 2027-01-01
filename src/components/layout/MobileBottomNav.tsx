"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Clock3, FilePlus2, House, Pill, UsersRound } from "lucide-react";

const items = [
  { href: "/dashboard", label: "Tổng quan", icon: House },
  { href: "/drugs", label: "Tra cứu", icon: Pill },
  { href: "/prescriptions/new", label: "Quét đơn", icon: FilePlus2, primary: true },
  { href: "/prescriptions", label: "Lịch sử", icon: Clock3 },
  { href: "/profiles", label: "Hồ sơ", icon: UsersRound },
];

const authPaths = new Set(["/login", "/register", "/forgot-password", "/reset-password"]);

export function MobileBottomNav() {
  const pathname = usePathname();
  if (authPaths.has(pathname)) return null;

  return (
    <nav aria-label="Điều hướng nhanh" className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pt-1.5 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgb(15_23_42/8%)] backdrop-blur md:hidden">
      <ul className="mx-auto grid max-w-lg grid-cols-5 items-end gap-1">
        {items.map(({ href, label, icon: Icon, primary }) => {
          const active = pathname === href || (href === "/dashboard" && pathname === "/") || (href !== "/" && pathname.startsWith(href + "/"));
          return (
            <li key={href} className="min-w-0">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition-colors ${primary ? "-mt-4 text-teal-800" : active ? "text-teal-800" : "text-slate-500 hover:text-slate-800"}`}
              >
                <span className={primary ? "flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-white shadow-lg shadow-teal-900/20" : "flex h-6 items-center justify-center"}>
                  <Icon className={primary ? "h-5 w-5" : "h-5 w-5"} aria-hidden="true" />
                </span>
                <span className="max-w-full truncate">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
