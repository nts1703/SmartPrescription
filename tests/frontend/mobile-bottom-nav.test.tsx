// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";

vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href?: string }) => <a href={href} {...props}>{children}</a>,
}));

afterEach(() => cleanup());

describe("mobile bottom navigation", () => {
  it("offers five thumb-friendly routes and highlights the current route", () => {
    window.history.replaceState(null, "", "/drugs");
    render(<MobileBottomNav />);

    expect(screen.getByRole("navigation", { name: "Điều hướng nhanh" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Quét đơn" })).toBeTruthy();
    expect(screen.getAllByRole("link")).toHaveLength(5);
    expect(screen.getByRole("link", { name: "Tra cứu" }).getAttribute("aria-current")).toBe("page");
  });

  it("stays out of the authentication shell", () => {
    window.history.replaceState(null, "", "/login");
    const view = render(<MobileBottomNav />);
    expect(screen.queryByRole("navigation", { name: "Điều hướng nhanh" })).toBeNull();
    view.unmount();
  });
});
