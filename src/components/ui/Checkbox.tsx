import React, { useId } from "react";

export interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
  description?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  label,
  description,
  id,
  className = "",
  ...rest
}) => {
  const autoId = useId();
  const checkboxId = id || autoId;

  return (
    <div className={`flex items-start gap-2.5 ${className}`}>
      <input
        id={checkboxId}
        type="checkbox"
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 cursor-pointer"
        {...rest}
      />
      <div className="text-sm">
        <label htmlFor={checkboxId} className="font-medium text-slate-800 cursor-pointer">
          {label}
        </label>
        {description ? <p className="text-xs text-slate-500 mt-0.5">{description}</p> : null}
      </div>
    </div>
  );
};
