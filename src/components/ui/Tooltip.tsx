import React from "react";

export const Tooltip: React.FC<{
  content: string;
  children: React.ReactNode;
}> = ({ content, children }) => (
  <span className="relative group inline-flex items-center" title={content}>
    {children}
    <span
      role="tooltip"
      className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 z-40 w-max max-w-xs rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-md"
    >
      {content}
    </span>
  </span>
);
