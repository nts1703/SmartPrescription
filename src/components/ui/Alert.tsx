import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";

export type AlertTone = "info" | "warning" | "danger" | "success";

const TONE_MAP: Record<
  AlertTone,
  { box: string; badge: string; label: string; Icon: React.FC<{ className?: string }> }
> = {
  info: {
    box: "bg-sky-50 border-sky-200 text-sky-950",
    badge: "bg-sky-700 text-white",
    label: "Thông tin",
    Icon: Info,
  },
  warning: {
    box: "bg-amber-50 border-amber-300 text-amber-950",
    badge: "bg-amber-700 text-white",
    label: "Cần lưu ý",
    Icon: AlertTriangle,
  },
  danger: {
    box: "bg-red-50 border-red-200 text-red-950",
    badge: "bg-red-700 text-white",
    label: "Cảnh báo quan trọng",
    Icon: ShieldAlert,
  },
  success: {
    box: "bg-emerald-50 border-emerald-200 text-emerald-950",
    badge: "bg-emerald-700 text-white",
    label: "Xác nhận",
    Icon: CheckCircle2,
  },
};

export const Alert: React.FC<{
  tone?: AlertTone;
  title: string;
  children?: React.ReactNode;
  className?: string;
}> = ({ tone = "info", title, children, className = "" }) => {
  const { box, badge, label, Icon } = TONE_MAP[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={`border rounded-xl p-4 ${box} ${className}`}
    >
      <div className="flex items-start gap-3">
        <Icon className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center px-2 py-0.5 text-[11px] font-bold rounded ${badge}`}>
              {label}
            </span>
            <p className="font-semibold text-sm">{title}</p>
          </div>
          {children ? <div className="mt-1.5 text-sm leading-relaxed">{children}</div> : null}
        </div>
      </div>
    </div>
  );
};
