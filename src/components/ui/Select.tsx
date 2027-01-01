import React, { useId } from "react";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: SelectOption[];
  error?: string;
}

export const Select: React.FC<SelectProps> = ({
  label,
  options,
  error,
  id,
  className = "",
  ...rest
}) => {
  const autoId = useId();
  const selectId = id || autoId;

  return (
    <div className="space-y-1">
      <label htmlFor={selectId} className="block text-xs font-semibold text-slate-800">
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={Boolean(error) || undefined}
        className={`w-full min-h-[44px] rounded-lg border px-3 py-2 text-base bg-white text-slate-900 focus:outline-2 focus:outline-teal-700 sm:text-sm ${
          error ? "border-red-600" : "border-slate-300"
        } ${className}`}
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
      {error ? (
        <p role="alert" className="text-xs font-medium text-red-700">
          Lỗi: {error}
        </p>
      ) : null}
    </div>
  );
};
