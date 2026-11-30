"use client";

import React, { useEffect, useState } from "react";
import { adminService, AdminManagedItem } from "@/services/frontend/admin.service";
import { VerificationBadgeStatus } from "@/services/frontend/types";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { SearchBox } from "@/components/ui/SearchBox";
import { Table, TableColumn } from "@/components/ui/Table";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { Breadcrumb } from "@/components/ui/Breadcrumb";

export const AdminSectionView: React.FC<{
  sectionKey: string;
  title: string;
  description: string;
}> = ({ sectionKey, title, description }) => {
  const [items, setItems] = useState<AdminManagedItem[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    adminService
      .listSection(sectionKey)
      .then((res) => setItems(res.data))
      .finally(() => setLoading(false));
  }, [sectionKey]);

  const handleStatusChange = async (id: string, status: VerificationBadgeStatus) => {
    const res = await adminService.updateVerification(sectionKey, id, status);
    setItems(res.data);
    if (res.message) setNotice(res.message);
  };

  const filtered = items.filter(
    (it) =>
      !query.trim() ||
      it.name.toLowerCase().includes(query.trim().toLowerCase()) ||
      it.detail.toLowerCase().includes(query.trim().toLowerCase())
  );

  const columns: TableColumn<AdminManagedItem>[] = [
    {
      key: "name",
      header: "Mục dữ liệu (Mô phỏng)",
      render: (row) => (
        <div>
          <p className="font-bold text-slate-900">{row.name}</p>
          <p className="text-xs text-slate-500">{row.category}</p>
        </div>
      ),
    },
    {
      key: "detail",
      header: "Thông tin chi tiết",
      render: (row) => <span className="text-xs text-slate-700">{row.detail}</span>,
    },
    {
      key: "status",
      header: "Trạng thái xác minh",
      render: (row) => (
        <Badge tone={row.verificationStatus === "VERIFIED" ? "success" : "warning"}>
          {row.verificationStatus}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "Thao tác mô phỏng",
      render: (row) => (
        <div className="flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleStatusChange(row.id, "VERIFIED")}
          >
            Đánh dấu VERIFIED
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => handleStatusChange(row.id, "CANDIDATE")}
          >
            Đặt CANDIDATE
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <Breadcrumb
        items={[
          { label: "Trang chủ", href: "/" },
          { label: "Quản trị", href: "/admin" },
          { label: title },
        ]}
      />

      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>

      {notice ? (
        <Alert tone="success" title="Cập nhật mô phỏng">
          {notice}
        </Alert>
      ) : null}

      <Card className="p-4">
        <SearchBox
          label="Lọc nhanh mục dữ liệu"
          value={query}
          onChange={setQuery}
          placeholder="Nhập tên mục hoặc nội dung..."
        />
      </Card>

      {loading ? (
        <PageSkeleton />
      ) : (
        <Table
          caption={title}
          columns={columns}
          data={filtered}
          rowKey={(r) => r.id}
        />
      )}
    </div>
  );
};
