"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { Footer } from "./Footer";
import { Header } from "./Header";
import { MobileBottomNav } from "./MobileBottomNav";

const authPaths = new Set(["/login", "/register", "/forgot-password", "/reset-password"]);

export function ResponsivePageShell({ children }: { children: React.ReactNode }) {
  const auth = authPaths.has(usePathname());
  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-clip bg-[#F5F8FA] text-slate-900">
      {!auth && <Header />}
      <main className={auth
        ? "flex w-full flex-1"
        : "mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 sm:px-6 md:pb-8 lg:px-8"}>
        {children}
      </main>
      {!auth && <Footer />}
      <MobileBottomNav />
    </div>
  );
}
