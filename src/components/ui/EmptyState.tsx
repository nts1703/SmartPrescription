import React from "react";
import { Card } from "./Card";

export const EmptyState: React.FC<{
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ title, description, action }) => (
  <Card className="p-8 text-center space-y-2">
    <p className="font-bold text-base text-slate-900">{title}</p>
    <p className="text-sm text-slate-600 max-w-md mx-auto">{description}</p>
    {action ? <div className="pt-2">{action}</div> : null}
  </Card>
);
