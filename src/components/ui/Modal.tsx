"use client";

import React, { useEffect } from "react";

export interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  title,
  onClose,
  children,
  maxWidthClass = "max-w-lg",
}) => {
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sp-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className={`w-full ${maxWidthClass} rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-4`}>
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <h2 id="sp-modal-title" className="text-lg font-bold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 rounded cursor-pointer"
          >
            Đóng (Esc)
          </button>
        </div>
        <div>{children}</div>
      </div>
    </div>
  );
};
