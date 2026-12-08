"use client";

import React from "react";
import { Modal } from "./Modal";
import { Button } from "./Button";

export interface DialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const Dialog: React.FC<DialogProps> = ({
  open,
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Hủy",
  danger = false,
  isLoading = false,
  onConfirm,
  onCancel,
}) => (
  <Modal open={open} title={title} onClose={() => (!isLoading ? onCancel() : undefined)} maxWidthClass="max-w-md">
    <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
    <div className="flex items-center justify-end gap-2 pt-4">
      <Button variant="outline" size="sm" disabled={isLoading} onClick={onCancel}>
        {cancelLabel}
      </Button>
      <Button
        variant={danger ? "danger" : "primary"}
        size="sm"
        isLoading={isLoading}
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </div>
  </Modal>
);
