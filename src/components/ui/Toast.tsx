"use client";

import React from "react";
import { AlertTone } from "./Alert";

export interface ToastMessage {
  id: string;
  tone: AlertTone;
  title: string;
  description?: string;
}

export const ToastBanner: React.FC<{
  toast: ToastMessage | null;
  onDismiss: () => void;
}> = ({ toast, onDismiss }) => {
  if (!toast) return null;
  const colorMap: Record<AlertTone, string> = {
    info: "bg-sky-900 text-white",
    success: "bg-emerald-900 text-white",
    warning: "bg-amber-900 text-white",
    danger: "bg-red-900 text-white",
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-50 max-w-sm rounded-xl px-4 py-3 shadow-lg flex items-start gap-3 ${colorMap[toast.tone]}`}
    >
      <div className="text-xs flex-1 space-y-0.5">
        <p className="font-bold">{toast.title}</p>
        {toast.description ? <p className="opacity-90">{toast.description}</p> : null}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Đóng thông báo"
        className="text-xs opacity-80 hover:opacity-100 font-bold cursor-pointer"
      >
        Đóng
      </button>
    </div>
  );
};
