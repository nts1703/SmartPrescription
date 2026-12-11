"use client";

import React from "react";
import Link from "next/link";

export type FlowStepNumber = 1 | 2 | 3;

interface StepFlowBarProps {
  currentStep: FlowStepNumber;
  prescriptionId?: string;
  isConfirmed?: boolean;
  revision?: number;
  backHref?: string;
  backLabel?: string;
}

const STEPS: Array<{
  step: FlowStepNumber;
  title: string;
  hint: string;
}> = [
  {
    step: 1,
    title: "Bước 1: Tải ảnh đơn thuốc",
    hint: "Chọn ảnh đơn hoặc nhập thủ công thuốc",
  },
  {
    step: 2,
    title: "Bước 2: Rà soát & xác nhận",
    hint: "Đối chiếu ảnh gốc, sửa/chọn thuốc và xác nhận",
  },
  {
    step: 3,
    title: "Bước 3: Phân tích & xem kết quả",
    hint: "Xem cảnh báo tương tác, trùng hoạt chất & liều",
  },
];

export const StepFlowBar: React.FC<StepFlowBarProps> = ({
  currentStep,
  prescriptionId,
  isConfirmed = false,
  revision,
  backHref,
  backLabel = "Quay lại",
}) => {
  const resolveStepHref = (step: FlowStepNumber): string | null => {
    if (step === 1) return "/prescriptions/new";
    if (!prescriptionId) return null;
    if (step === 2) return "/prescriptions/" + prescriptionId + "/review";
    if (step === 3 && isConfirmed) return "/prescriptions/" + prescriptionId + "/analysis";
    return null;
  };

  const activeStepObj = STEPS.find((s) => s.step === currentStep);

  return (
    <section
      aria-label="Luồng thao tác đơn thuốc 3 bước"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-teal-800">
            {"Luồng xử lý đơn thuốc · Bước " + String(currentStep) + " / 3"}
          </p>
          <p className="text-base text-slate-700">
            {activeStepObj ? activeStepObj.hint : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof revision === "number" && (
            <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800">
              {"Phiên bản #" + String(revision) + " · " + (isConfirmed ? "Đã xác nhận" : "Chưa xác nhận")}
            </span>
          )}
          {backHref && (
            <Link
              href={backHref}
              className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-base font-medium text-slate-800 hover:bg-slate-50"
            >
              {backLabel}
            </Link>
          )}
        </div>
      </div>

      <ol className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {STEPS.map((item) => {
          const isCurrent = item.step === currentStep;
          const isDone = item.step < currentStep;
          const href = resolveStepHref(item.step);

          const toneClass = isCurrent
            ? "border-teal-700 bg-teal-50/70 text-slate-900"
            : isDone
              ? "border-emerald-300 bg-emerald-50/50 text-slate-900"
              : "border-slate-200 bg-slate-50/60 text-slate-700";

          const statusText = isCurrent
            ? "Đang thực hiện"
            : isDone
              ? "Hoàn tất"
              : item.step === 3 && !isConfirmed
                ? "Cần xác nhận ở Bước 2"
                : "Chờ thực hiện";

          const content = (
            <div className={"rounded-xl border p-3.5 h-full flex flex-col justify-between gap-1.5 " + toneClass}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-bold">{item.title}</span>
                <span className="text-sm font-semibold">{statusText}</span>
              </div>
              <p className="text-sm text-slate-700">{item.hint}</p>
            </div>
          );

          if (href && !isCurrent) {
            return (
              <li key={item.step}>
                <Link href={href} className="block h-full rounded-xl">
                  {content}
                </Link>
              </li>
            );
          }

          return <li key={item.step}>{content}</li>;
        })}
      </ol>
    </section>
  );
};