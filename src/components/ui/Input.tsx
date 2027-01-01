import React, { useId } from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
  neutralEmpty?: boolean;
  leadingIcon?: React.ReactNode;
}

export const Input: React.FC<InputProps> = ({
  label,
  hint,
  error,
  neutralEmpty = false,
  leadingIcon,
  id,
  className = "",
  ...rest
}) => {
  const autoId = useId();
  const inputId = id || autoId;

  const surfaceClass = error
    ? "bg-white border-red-600"
    : neutralEmpty
      ? "bg-slate-50 border-dashed border-slate-300"
      : "bg-white border-slate-300";

  return (
    <div className="space-y-1">
      <label htmlFor={inputId} className="block text-xs font-semibold text-slate-800">
        {label}
        {rest.required ? <span className="text-red-700 ml-0.5">*</span> : null}
      </label>
      <div className={`relative ${leadingIcon ? "focus-within:rounded-lg focus-within:ring-4 focus-within:ring-teal-500/15" : ""}`}>
        {leadingIcon && <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400" aria-hidden="true">{leadingIcon}</span>}
        <input
          id={inputId}
          aria-invalid={Boolean(error) || undefined}
          className={`w-full min-h-[44px] rounded-lg border px-3 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-teal-700 sm:text-sm disabled:bg-slate-100 disabled:text-slate-500 ${leadingIcon ? "pl-10" : ""} ${surfaceClass} ${className}`}
          {...rest}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          Lỗi: {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
};
