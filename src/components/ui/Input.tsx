import React, { useId } from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export const Input: React.FC<InputProps> = ({
  label,
  hint,
  error,
  id,
  className = "",
  ...rest
}) => {
  const autoId = useId();
  const inputId = id || autoId;

  return (
    <div className="space-y-1">
      <label htmlFor={inputId} className="block text-xs font-semibold text-slate-800">
        {label}
        {rest.required ? <span className="text-red-700 ml-0.5">*</span> : null}
      </label>
      <input
        id={inputId}
        aria-invalid={Boolean(error) || undefined}
        className={`w-full rounded-lg border px-3 py-2 text-sm bg-white text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-teal-700 disabled:bg-slate-100 disabled:text-slate-500 ${
          error ? "border-red-600" : "border-slate-300"
        } ${className}`}
        {...rest}
      />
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
