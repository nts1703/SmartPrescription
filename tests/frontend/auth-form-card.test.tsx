// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AuthFormCard } from "@/features/account/AuthFormCard";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ children, href, ...props }: { children: React.ReactNode; href?: string }) => <a href={href} {...props}>{children}</a>,
}));

vi.mock("next-auth/react", () => ({ signIn: vi.fn() }));

vi.mock("@/services/frontend/live-api", () => ({
  live: vi.fn(),
  json: vi.fn(),
  message: (error: unknown) => String(error),
}));

afterEach(() => cleanup());

describe("AuthFormCard responsive shell", () => {
  it("shows the shared account switcher, guest action, and live password strength", () => {
    render(<AuthFormCard mode="REGISTER" />);

    expect(screen.getByRole("tab", { name: "Đăng nhập" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "Đăng ký" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Dùng thử không cần đăng nhập/ })).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Mật khẩu", { exact: false }), { target: { value: "SmartPass123!" } });
    expect(screen.getByText("Mạnh")).toBeTruthy();
  });

  it("keeps the login form action and recovery link available", () => {
    render(<AuthFormCard mode="LOGIN" />);

    expect(screen.getByRole("button", { name: "Đăng nhập" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Quên mật khẩu?" })).toBeTruthy();
  });
});
