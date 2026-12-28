import { useState } from "react";
import { isStatus, json, live, message } from "@/services/frontend/live-api";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
export const feedbackStatuses = ["OPEN", "IN_PROGRESS", "RESOLVED", "REJECTED"];
export function FeedbackEditor({
  row,
  reload,
}: {
  row: Record<string, unknown> & { id: string };
  reload: () => void;
}) {
  const [status, setStatus] = useState(String(row.status)),
    [response, setResponse] = useState(String(row.response ?? "")),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [stale, setStale] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await live(
        "/api/admin/feedback/" + encodeURIComponent(row.id),
        json("PATCH", { status, response, expectedUpdatedAt: row.updatedAt }),
      );
      reload();
    } catch (e) {
      if (isStatus(e, 409)) {
        setStale(true);
        setError(
          "Phản hồi đã được cập nhật ở nơi khác. Tải lại để đối chiếu trước khi lưu.",
        );
      } else setError(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className="space-y-2">
      <p className="whitespace-pre-wrap">{String(row.content)}</p>
      <Select
        label="Trạng thái phản hồi"
        value={status}
        options={feedbackStatuses.map((value) => ({ value, label: value }))}
        onChange={(e) => setStatus(e.target.value)}
      />
      <label className="block">
        Nội dung trả lời
        <textarea
          value={response}
          maxLength={2000}
          className="block w-full border rounded p-2"
          onChange={(e) => setResponse(e.target.value)}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {stale ? (
        <Button onClick={reload}>Tải bản mới nhất</Button>
      ) : (
        <Button type="submit" isLoading={busy}>
          Lưu phản hồi
        </Button>
      )}
    </form>
  );
}
