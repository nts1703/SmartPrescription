"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { Activity, ArrowRight, FileText, KeyRound, LockKeyhole, Mail, ShieldCheck, Sparkles, UserRound } from "lucide-react";
import { live, json, message as errorText } from "@/services/frontend/live-api";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";

export const AuthFormCard: React.FC<{
  mode: "LOGIN" | "REGISTER" | "FORGOT" | "RESET";
}> = ({ mode }) => {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [tokenOrCode, setTokenOrCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const titleMap: Record<typeof mode, string> = {
    LOGIN: "Đăng nhập tài khoản",
    REGISTER: "Đăng ký tài khoản mới",
    FORGOT: "Quên mật khẩu",
    RESET: "Đặt lại mật khẩu",
  };
  const passwordScore = [password.length >= 12, /[A-ZÀ-Ỹ]/u.test(password), /\d/u.test(password), /[^\p{L}\d]/u.test(password)]
    .filter(Boolean).length;
  const passwordStrength = passwordScore <= 1
    ? { label: "Yếu", width: "w-1/4", color: "bg-red-500" }
    : passwordScore <= 2
      ? { label: "Trung bình", width: "w-2/3", color: "bg-amber-500" }
      : { label: "Mạnh", width: "w-full", color: "bg-emerald-500" };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setMessage(null);
    setBusy(true);
    try {
      if (mode === "LOGIN") {
        const result = await signIn("credentials", {
          email: email.trim(),
          password,
          redirect: false,
        });
        if (!result || result.error || !result.ok)
          throw new Error(
            "Email hoặc mật khẩu không đúng, hoặc dịch vụ xác thực chưa sẵn sàng.",
          );
        window.dispatchEvent(new Event("account-changed"));
        router.replace("/profile");
        router.refresh();
      } else if (mode === "REGISTER") {
        if (password.length < 12)
          throw new Error("Mật khẩu cần ít nhất 12 ký tự.");
        await live(
          "/api/auth/register",
          json("POST", {
            email: email.trim(),
            name: fullName.trim(),
            password,
          }),
        );
        setMessage("Đăng ký thành công. Bạn có thể đăng nhập.");
        setPassword("");
      } else if (mode === "FORGOT") {
        const result = await live<{ message: string }>(
          "/api/auth/forgot-password",
          json("POST", { email: email.trim() }),
        );
        setMessage(result.message);
      } else {
        await live(
          "/api/auth/reset-password",
          json("POST", { token: tokenOrCode.trim(), password }),
        );
        setMessage("Đã đặt lại mật khẩu. Vui lòng đăng nhập.");
        setPassword("");
      }
    } catch (e) {
      setErrorMsg(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative isolate flex min-h-[100dvh] w-full flex-col overflow-hidden bg-slate-50 lg:grid lg:grid-cols-[minmax(0,.96fr)_minmax(0,1.04fr)]">
      <section aria-label="Giới thiệu SmartPrescription" className="relative hidden min-h-full overflow-hidden bg-gradient-to-br from-teal-950 via-teal-800 to-sky-900 p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="auth-aurora pointer-events-none absolute -left-24 -top-20 h-80 w-80 rounded-full bg-emerald-300/25 blur-3xl" />
        <div className="auth-aurora pointer-events-none absolute -bottom-24 -right-16 h-96 w-96 rounded-full bg-sky-300/20 blur-3xl [animation-delay:-6s]" />
        <div className="pointer-events-none absolute inset-0 opacity-[.08] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:20px_20px]" />
        <Link href="/" className="relative z-10 inline-flex w-fit items-center gap-3 text-xl font-extrabold">
          <span className="relative flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <span className="absolute inset-0 animate-ping rounded-2xl border border-white/25 [animation-duration:3s]" />SP
          </span>
          SmartPrescription
        </Link>
        <div className="relative z-10 mx-auto flex w-full max-w-lg flex-col items-center py-10">
          <div className="auth-float relative w-full max-w-[360px] rounded-3xl border border-white/20 bg-white/10 p-5 shadow-2xl shadow-slate-950/20 backdrop-blur-xl">
            <div className="mb-5 flex items-center justify-between">
              <span className="flex items-center gap-2 text-sm font-semibold"><FileText className="h-4 w-4" aria-hidden="true" />Đơn thuốc điện tử</span>
              <span className="rounded-full bg-emerald-300/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-100">ĐANG QUÉT OCR</span>
            </div>
            <div className="relative space-y-3 overflow-hidden rounded-2xl border border-slate-200/15 bg-slate-950/20 p-4">
              <span className="block h-2 w-2/3 rounded bg-white/70" />
              <span className="block h-2 w-5/6 rounded bg-white/35" />
              <span className="block h-2 w-1/2 rounded bg-white/25" />
              <span className="block h-2 w-3/4 rounded bg-white/45" />
              <span className="auth-scan-beam absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-emerald-200/40 to-transparent" />
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-300/15 text-emerald-100"><ShieldCheck className="h-5 w-5" aria-hidden="true" /></span>
              <div><p className="text-xs font-bold">Rà soát rõ ràng</p><p className="mt-0.5 text-[11px] text-teal-50/75">Đối chiếu trước mỗi quyết định</p></div>
            </div>
          </div>
          <div className="auth-float absolute -left-2 top-16 rounded-2xl border border-white/20 bg-white/10 p-3 shadow-xl backdrop-blur-xl [animation-delay:-1.4s] xl:-left-8">
            <p className="text-xs font-bold">160.000+ cặp tương tác</p><p className="mt-1 text-[10px] text-teal-50/75">Dữ liệu hỗ trợ tra cứu</p>
          </div>
          <div className="auth-float absolute -right-2 bottom-14 rounded-2xl border border-white/20 bg-white/10 p-3 shadow-xl backdrop-blur-xl [animation-delay:-3s] xl:-right-8">
            <p className="text-xs font-bold">RED · YELLOW</p><p className="mt-1 text-[10px] text-teal-50/75">Cảnh báo dễ nhận biết</p>
          </div>
        </div>
        <div className="relative z-10 max-w-lg">
          <p className="text-sm font-semibold text-emerald-100">Cùng bạn đọc hiểu đơn thuốc</p>
          <h2 className="mt-3 text-3xl font-extrabold leading-tight xl:text-4xl">Thông tin rõ ràng.<br />Rà soát an toàn hơn.</h2>
          <p className="mt-4 max-w-md text-sm leading-6 text-teal-50/75">Tra cứu dữ liệu, rà soát từng dòng thuốc và xem giới hạn của mỗi kết quả.</p>
        </div>
      </section>

      <section className="relative flex flex-1 flex-col lg:min-h-0 lg:items-center lg:justify-center lg:px-8 lg:py-10 xl:px-14">
        <div className="relative isolate h-[176px] overflow-hidden bg-gradient-to-br from-teal-900 via-teal-700 to-sky-800 px-5 pt-6 text-white lg:hidden">
          <span className="auth-aurora pointer-events-none absolute -right-10 -top-16 h-52 w-52 rounded-full bg-emerald-300/30 blur-3xl" />
          <span className="auth-aurora pointer-events-none absolute -left-12 top-16 h-36 w-36 rounded-full bg-sky-200/20 blur-3xl [animation-delay:-5s]" />
          <Link href="/" className="relative inline-flex items-center gap-2.5 text-lg font-extrabold">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">SP</span>
            SmartPrescription
          </Link>
          <p className="relative mt-3 text-xs text-teal-50/85">Cùng bạn đọc hiểu đơn thuốc</p>
        </div>

        <div className="auth-enter relative z-10 -mt-6 w-full flex-1 rounded-t-[28px] bg-white px-4 pb-8 pt-6 shadow-[0_-12px_36px_rgb(15_23_42/10%)] sm:px-7 lg:mt-0 lg:max-w-xl lg:flex-none lg:rounded-3xl lg:border lg:border-slate-200 lg:px-9 lg:py-9 lg:shadow-xl lg:shadow-slate-900/5">
          <div className="mx-auto w-full max-w-md space-y-5">
            {(mode === "LOGIN" || mode === "REGISTER") && (
              <div role="tablist" aria-label="Tài khoản" className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                <Link role="tab" aria-selected={mode === "LOGIN"} href="/login" className={`min-h-11 rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition ${mode === "LOGIN" ? "bg-white text-teal-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Đăng nhập</Link>
                <Link role="tab" aria-selected={mode === "REGISTER"} href="/register" className={`min-h-11 rounded-lg px-3 py-2.5 text-center text-sm font-semibold transition ${mode === "REGISTER" ? "bg-white text-teal-800 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>Đăng ký</Link>
              </div>
            )}
            <div className="auth-enter [animation-delay:80ms]">
              <p className="text-xs font-semibold uppercase tracking-[.14em] text-teal-800">SmartPrescription</p>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950 sm:text-3xl">{titleMap[mode]}</h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">{mode === "LOGIN" ? "Đăng nhập để tiếp tục theo dõi hồ sơ và đơn thuốc." : mode === "REGISTER" ? "Tạo tài khoản để quản lý thông tin sức khỏe gia đình." : "Làm theo hướng dẫn để tiếp tục an toàn."}</p>
            </div>

            {(mode === "FORGOT" || mode === "RESET") && (
              <Alert tone="info" title="Môi trường thử nghiệm">
                Chức năng khôi phục dùng mã thử nghiệm do quản trị viên cung cấp.
                Khả năng gửi email phụ thuộc cấu hình máy chủ.{" "}
                <Link href="/reset-password">Nhập mã đặt lại mật khẩu</Link>
              </Alert>
            )}
            {errorMsg ? <div className="auth-shake"><Alert tone="danger" title="Lỗi nhập liệu">{errorMsg}</Alert></div> : null}
            {message ? <Alert tone="info" title="Thông báo">{message}</Alert> : null}

            <form onSubmit={handleSubmit} className="auth-enter space-y-4 [animation-delay:140ms]">
              {mode === "REGISTER" ? (
                <Input label="Họ và tên" leadingIcon={<UserRound className="h-4 w-4" />} autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              ) : null}
              {mode !== "RESET" && (
                <Input label="Email" leadingIcon={<Mail className="h-4 w-4" />} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
              )}
              {mode === "RESET" ? (
                <Input label="Mã / token đặt lại mật khẩu" leadingIcon={<KeyRound className="h-4 w-4" />} required value={tokenOrCode} onChange={(e) => setTokenOrCode(e.target.value)} />
              ) : null}
              {mode === "LOGIN" || mode === "REGISTER" || mode === "RESET" ? (
                <div className="space-y-1.5">
                  <Input label={mode === "RESET" ? "Mật khẩu mới" : "Mật khẩu"} leadingIcon={<LockKeyhole className="h-4 w-4" />} type="password" autoComplete={mode === "LOGIN" ? "current-password" : "new-password"} required value={password} onChange={(e) => setPassword(e.target.value)} />
                  {mode === "REGISTER" && password.length > 0 && (
                    <div className="flex items-center gap-2" aria-live="polite">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full transition-all ${passwordStrength.width} ${passwordStrength.color}`} /></span>
                      <span className="w-20 text-right text-[11px] font-semibold text-slate-500">{passwordStrength.label}</span>
                    </div>
                  )}
                </div>
              ) : null}
              <Button type="submit" variant="primary" className="auth-shimmer min-h-12 w-full active:scale-[.98]" isLoading={busy}>
                {mode === "LOGIN" ? "Đăng nhập" : mode === "REGISTER" ? "Tạo tài khoản" : mode === "FORGOT" ? "Gửi yêu cầu khôi phục" : "Cập nhật mật khẩu"}
                {!busy && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
              </Button>
            </form>

            <div className="auth-enter space-y-3 [animation-delay:220ms]">
              {(mode === "LOGIN" || mode === "REGISTER") && (
                <Link href="/guest" className="group flex min-h-14 items-center gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 px-4 py-3 transition hover:border-teal-300 hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-teal-700">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-teal-800 shadow-sm"><Sparkles className="h-4 w-4" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-teal-950">Dùng thử không cần đăng nhập</span><span className="mt-0.5 block text-xs text-teal-800/75">Tiếp tục ở chế độ khách</span></span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-teal-800 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                {mode !== "LOGIN" ? <Link href="/login" className="font-semibold text-teal-800 hover:underline">Đăng nhập</Link> : <Link href="/register" className="font-semibold text-teal-800 hover:underline">Tạo tài khoản mới</Link>}
                <Link href="/forgot-password" className="font-medium text-slate-600 hover:text-teal-800">Quên mật khẩu?</Link>
                {mode !== "LOGIN" && mode !== "REGISTER" && <Link href="/guest" className="font-medium text-slate-600 hover:text-teal-800">Dùng chế độ khách</Link>}
              </div>
            </div>
            <p className="auth-enter flex items-start gap-2 text-[11px] leading-5 text-slate-500 [animation-delay:280ms]">
              <Activity className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />Dữ liệu hỗ trợ tham khảo, không thay thế tư vấn của bác sĩ hoặc dược sĩ.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};
