import React from "react";
import { ResponsivePageShell } from "@/components/layout/ResponsivePageShell";

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return <ResponsivePageShell>{children}</ResponsivePageShell>;
}
