"use client";
import { useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Pagination } from "@/components/ui/Pagination";
import { useEndpoint } from "@/services/frontend/use-resource";
import { Select } from "@/components/ui/Select";
import { FeedbackEditor, feedbackStatuses } from "./FeedbackEditor";
type Row = Record<string, unknown> & { id: string };
type Data = { items: Row[]; total: number; page: number; limit: number };
export function AdminSectionView({
  sectionKey,
  title,
  description,
}: {
  sectionKey: string;
  title: string;
  description: string;
}) {
  const [q, setQ] = useState(""),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(1),
    [filters, setFilters] = useState<Record<string, string>>({});
  const resource =
    sectionKey === "aliases"
      ? "drug-aliases"
      : sectionKey === "feedbacks"
        ? "feedback"
        : sectionKey;
  const hasVersion = [
    "interactions",
    "ingredient-mappings",
    "drug-ingredients",
    "dosage-rules",
    "clinical-information",
    "drug-documents",
    "drug-aliases",
  ].includes(resource);
  const selects: { key: string; label: string; values: string[] }[] = [];
  if (resource === "feedback")
    selects.push({
      key: "status",
      label: "Trạng thái phản hồi",
      values: feedbackStatuses,
    });
  if (resource === "interactions")
    selects.push({
      key: "level",
      label: "Mức cảnh báo",
      values: ["RED", "YELLOW", "GREEN", "UNKNOWN"],
    });
  if (
    [
      "interactions",
      "ingredient-mappings",
      "dosage-rules",
      "clinical-information",
    ].includes(resource)
  )
    selects.push({
      key: "reviewStatus",
      label: "Trạng thái rà soát",
      values: ["UNREVIEWED", "NEEDS_REVIEW", "VERIFIED", "REJECTED"],
    });
  if (resource === "drug-ingredients")
    selects.push({
      key: "mappingStatus",
      label: "Trạng thái ánh xạ",
      values: ["UNMAPPED", "PARTIAL", "MAPPED", "NEEDS_REVIEW", "VERIFIED"],
    });
  const params = new URLSearchParams({
    q: query,
    page: String(page),
    limit: "20",
    ...filters,
  });
  const {
    data,
    error: err,
    loading,
    reload,
  } = useEndpoint<Data>("/api/admin/" + resource + "?" + params);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p>{description.replace(/ mô phỏng/g, "")}</p>
      <form
        className="flex flex-wrap gap-2 items-end"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setQuery(q.trim());
          const fields = new FormData(e.currentTarget);
          setFilters(
            Object.fromEntries(
              Array.from(fields, ([k, v]) => [k, String(v).trim()]).filter(
                ([, v]) => v,
              ),
            ),
          );
        }}
      >
        <Input
          label="Tìm dữ liệu"
          value={q}
          maxLength={100}
          onChange={(e) => setQ(e.target.value)}
        />
        {hasVersion && (
          <Input label="Mã phiên bản" name="versionId" maxLength={120} />
        )}{" "}
        {selects.map((f) => (
          <Select
            key={f.key}
            label={f.label}
            name={f.key}
            options={[
              { value: "", label: "Tất cả" },
              ...f.values.map((value) => ({ value, label: value })),
            ]}
          />
        ))}
        <Button type="submit">Tìm</Button>
      </form>
      {loading && <p>Đang tải...</p>}
      {err && (
        <Alert tone="danger" title="Không thể tải">
          {err}
        </Alert>
      )}
      {data && (
        <>
          <p>Tổng: {data.total} bản ghi</p>
          {data.items.map((r) => (
            <Card key={r.id} className="p-4">
              <h2 className="font-bold">
                {String(r.name ?? r.subject ?? r.title ?? r.version ?? r.id)}
              </h2>
              {resource === "feedback" && (
                <FeedbackEditor row={r} reload={reload} />
              )}
              <details>
                <summary className="cursor-pointer text-teal-700">
                  Chi tiết bản ghi
                </summary>
                <pre className="text-xs whitespace-pre-wrap break-all">
                  {JSON.stringify(r, null, 2)}
                </pre>
              </details>
            </Card>
          ))}
          <Pagination
            page={page}
            totalPages={Math.min(10000, Math.ceil(data.total / data.limit))}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
