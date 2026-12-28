"use client";
import { useResource } from "@/services/frontend/use-resource";
import { useCallback, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { history, listRx, type RxListRow } from "@/services/frontend/rx-live";
import { live, json, rxLink, message } from "@/services/frontend/live-api";
export function PrescriptionHistoryView() {
  const [page, setPage] = useState(1),
    [q, setQ] = useState(""),
    [query, setQuery] = useState(""),
    [drafts, setDrafts] = useState(false),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useResource(
    useCallback(
      () => (drafts ? listRx(page) : history(page, query)),
      [drafts, page, query],
    ),
  );
  async function remove(r: RxListRow) {
    if (!window.confirm("Xóa đơn thuốc và dữ liệu phân tích liên quan?"))
      return;
    setBusy(true);
    setErr("");
    try {
      await live(
        "/api/prescriptions/" + encodeURIComponent(r.id),
        json("DELETE", { revision: r.revision, confirm: true }),
      );
      reload();
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Lịch sử đơn thuốc</h1>
      <div className="flex gap-3 flex-wrap">
        <Button
          variant={!drafts ? "primary" : "outline"}
          onClick={() => {
            setDrafts(false);
            setPage(1);
          }}
        >
          Đơn đã xác nhận
        </Button>
        <Button
          variant={drafts ? "primary" : "outline"}
          onClick={() => {
            setDrafts(true);
            setPage(1);
          }}
        >
          Tất cả đơn / bản nháp
        </Button>
        <Link href="/prescriptions/new">
          <Button>+ Tạo đơn</Button>
        </Link>
      </div>
      {!drafts && (
        <form
          className="flex gap-2 items-end"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQuery(q.trim());
          }}
        >
          <Input
            label="Tìm lịch sử"
            value={q}
            maxLength={100}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit">Tìm</Button>
        </form>
      )}
      {(err || error) && (
        <Alert tone="danger" title="Thông báo">
          {err || error} <Link href="/login">Đăng nhập</Link>
        </Alert>
      )}
      {(busy || loading) && <p>Đang tải...</p>}
      {data?.items.length === 0 && <p>Chưa có đơn thuốc phù hợp.</p>}
      {data?.items.map((r) => (
        <Card key={r.id} className="p-5 space-y-2">
          <h2 className="font-bold">{r.title ?? "Đơn thuốc"}</h2>
          <p>
            {r.status} · Revision #{r.revision} · {r._count.items} dòng thuốc
          </p>
          <div className="flex flex-wrap gap-2">
            <Link href={rxLink(r.id, "review", false)}>
              <Button variant="outline">Rà soát</Button>
            </Link>
            {r.status === "ANALYZED" && (
              <Link href={rxLink(r.id, "analysis", false)}>
                <Button>Xem phân tích</Button>
              </Link>
            )}
            <Button variant="danger" disabled={busy} onClick={() => remove(r)}>
              Xóa đơn
            </Button>
          </div>
        </Card>
      ))}
      {data && (
        <>
          <p>Tổng: {data.pagination.total} đơn</p>
          <Pagination
            page={page}
            totalPages={Math.min(1000, data.pagination.totalPages)}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
