"use client";
import { useState } from "react";
import Link from "next/link";
import { useEndpoint } from "@/services/frontend/use-resource";
import { json, live, message } from "@/services/frontend/live-api";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Pagination } from "@/components/ui/Pagination";
type Feedback = {
  id: string;
  category: string;
  subject: string | null;
  content: string;
  status: string;
  response: string | null;
  createdAt: string;
};
export default function FeedbackPage() {
  const [page, setPage] = useState(1),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const { data, error, loading, reload } = useEndpoint<{
    items: Feedback[];
    total: number;
  }>(`/api/feedback?page=${page}&limit=20`);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setNotice("");
    try {
      await live("/api/feedback", json("POST", Object.fromEntries(fields)));
      form.reset();
      setPage(1);
      reload();
      setNotice("Đã gửi phản hồi.");
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">Phản hồi của tôi</h1>
      <form onSubmit={submit} className="space-y-3 rounded border bg-white p-5">
        <Input
          label="Chủ đề phản hồi"
          name="category"
          required
          maxLength={60}
        />
        <Input label="Tiêu đề (tùy chọn)" name="subject" maxLength={150} />
        <label className="block">
          Nội dung
          <textarea
            className="block w-full border rounded p-2"
            name="content"
            required
            maxLength={2000}
          />
        </label>
        <Button type="submit" disabled={busy || !data}>
          Gửi phản hồi
        </Button>
      </form>
      <p role="status">{notice}</p>
      <h2 className="font-bold">Lịch sử phản hồi</h2>
      {error && (
        <p role="alert">
          {error} <Link href="/login">Đăng nhập</Link>{" "}
          <Button onClick={reload}>Tải lại</Button>
        </p>
      )}
      {loading && <p>Đang tải...</p>}
      {data?.total === 0 && <p>Bạn chưa gửi phản hồi nào.</p>}
      {data?.items.map((f) => (
        <article className="space-y-2 rounded border bg-white p-4" key={f.id}>
          <h3 className="font-bold">{f.subject || f.category}</h3>
          <p>
            {new Date(f.createdAt).toLocaleDateString("vi-VN")} · {f.status}
          </p>
          <p className="whitespace-pre-wrap">{f.content}</p>
          <p>Trả lời: {f.response || "Chưa có"}</p>
        </article>
      ))}
      {data && (
        <Pagination
          page={page}
          totalPages={Math.ceil(data.total / 20)}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
