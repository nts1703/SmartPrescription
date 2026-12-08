"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface SidebarItem {
  href: string;
  label: string;
}

export const Sidebar: React.FC<{
  title: string;
  items: SidebarItem[];
}> = ({ title, items }) => {
  const pathname = usePathname();

  return (
    <aside aria-label={title} className="w-full lg:w-64 shrink-0">
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1">
        <p className="px-3 py-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          {title}
        </p>
        <nav className="space-y-0.5">
          {items.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`block px-3 py-2 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? "bg-teal-700 text-white"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
};
