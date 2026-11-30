import React from "react";
import { Alert } from "./Alert";
import { Button } from "./Button";

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = "Không thể tải dữ liệu", message, onRetry }) => (
  <div className="space-y-3">
    <Alert tone="danger" title={title}>
      {message}
    </Alert>
    {onRetry ? (
      <Button variant="outline" size="sm" onClick={onRetry}>
        Thử lại
      </Button>
    ) : null}
  </div>
);
