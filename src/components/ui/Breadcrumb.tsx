import React from "react";
import Link from "next/link";

export interface BreadcrumbItem {
  label: string;
  href?: string;
}

export const Breadcrumb: React.FC<{ items: BreadcrumbItem[] }> = ({ items }) => (
  <nav aria-label="Đường dẫn trang" className="text-xs text-slate-600">
    <ol className="flex flex-wrap items-center gap-1.5">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1.5">
            {item.href && !isLast ? (
              <Link href={item.href} className="text-teal-700 hover:underline font-medium">
                {item.label}
              </Link>
            ) : (
              <span aria-current={isLast ? "page" : undefined} className="font-semibold text-slate-800">
                {item.label}
              </span>
            )}
            {!isLast ? <span aria-hidden="true">/</span> : null}
          </li>
        );
      })}
    </ol>
  </nav>
);
