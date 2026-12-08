import React from "react";

export const Skeleton: React.FC<{ className?: string }> = ({ className = "h-4 w-full" }) => (
  <div aria-hidden="true" className={`animate-pulse rounded-lg bg-slate-200 ${className}`} />
);

export const PageSkeleton: React.FC = () => (
  <div className="space-y-4 p-6 bg-white rounded-xl border border-slate-200" aria-busy="true">
    <Skeleton className="h-6 w-1/3" />
    <Skeleton className="h-4 w-2/3" />
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  </div>
);
