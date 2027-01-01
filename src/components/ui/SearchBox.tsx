import React, { useId } from "react";
import { Search, X } from "lucide-react";

export interface SearchBoxProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  onSubmit?: () => void;
  onCompositionStart?: React.CompositionEventHandler<HTMLInputElement>;
  onCompositionEnd?: React.CompositionEventHandler<HTMLInputElement>;
  onFocus?: React.FocusEventHandler<HTMLInputElement>;
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
}

export const SearchBox: React.FC<SearchBoxProps> = ({
  label,
  value,
  onChange,
  placeholder = "Nhập từ khóa tìm kiếm...",
  onSubmit,
  onCompositionStart,
  onCompositionEnd,
  onFocus,
  onBlur,
}) => {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-800">
        {label}
      </label>
      <div className="relative flex items-center">
        <Search className="h-4 w-4 text-slate-400 absolute left-3 pointer-events-none" aria-hidden="true" />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onCompositionStart={onCompositionStart}
          onCompositionEnd={onCompositionEnd}
          onFocus={onFocus}
          onBlur={onBlur}
          onKeyDown={(e) => {
            if (e.key === "Enter" && onSubmit) {
              e.preventDefault();
              onSubmit();
            }
          }}
          placeholder={placeholder}
          className="w-full min-h-[44px] rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-base text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-teal-700 sm:text-sm"
        />
        {value ? (
          <button
            type="button"
            aria-label="Xóa từ khóa tìm kiếm"
            onClick={() => onChange("")}
            className="absolute right-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
};
