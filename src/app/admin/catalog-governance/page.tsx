"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Pagination } from "@/components/ui/Pagination";
import { useEndpoint } from "@/services/frontend/use-resource";
import { live, json, message, isStatus } from "@/services/frontend/live-api";
type Version = {
  id: string;
  version: string;
  status: string;
  updatedAt: string;
};
type Readiness = {
  version: Version;
  counts: Record<string, number>;
  blockers: string[];
  readyForReview: boolean;
  readyForPublication: boolean;
  dosageAvailable: boolean;
};
const endpoint = "/api/admin/catalog-governance";
function VersionReadiness({
  id,
  onChange,
}: {
  id: string;
  onChange: () => void;
}) {
  const { data, error, reload } = useEndpoint<Readiness>(
    endpoint + "?versionId=" + encodeURIComponent(id),
  );
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  async function transition(status: string) {
    if (
      !data ||
      !window.confirm(
        "Chuyển phiên bản " + data.version.version + " sang " + status + "?",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      await live(
        endpoint,
        json("POST", {
          action: "CHANGE_VERSION_STATUS",
          versionId: id,
          status,
          expectedUpdatedAt: data.version.updatedAt,
        }),
      );
      onChange();
      setNotice("Đã cập nhật trạng thái.");
    } catch (e) {
      setNotice(
        isStatus(e, 409)
          ? "Dữ liệu đã thay đổi hoặc chưa đủ điều kiện. Hãy kiểm tra trạng thái mới."
          : message(e),
      );
    } finally {
      reload();
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded border bg-white p-4">
      <h2 className="font-bold">Điều kiện rà soát</h2>
      {notice && <p role="status">{notice}</p>}
      {error ? (
        <p role="alert">
          {error} <Button onClick={reload}>Tải lại</Button>
        </p>
      ) : data ? (
        <>
          <p>
            {data.version.version} · {data.version.status}
          </p>
          <p>
            {data.readyForReview
              ? "Đủ điều kiện gửi rà soát"
              : "Chưa đủ điều kiện gửi rà soát"}{" "}
            ·{" "}
            {data.readyForPublication
              ? "Đủ điều kiện xuất bản"
              : "Chưa đủ điều kiện xuất bản"}
          </p>
          <dl className="grid sm:grid-cols-2 gap-2">
            {Object.entries(data.counts).map(([key, value]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          {data.blockers.length > 0 && (
            <div>
              <h3>Điều kiện còn thiếu</h3>
              <ul>
                {data.blockers.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          )}
          {data.version.status === "DRAFT" && (
            <Button
              disabled={busy || !data.readyForReview}
              onClick={() => transition("IN_REVIEW")}
            >
              Gửi rà soát
            </Button>
          )}
          {data.version.status === "IN_REVIEW" && (
            <Button disabled={busy} onClick={() => transition("DRAFT")}>
              Trả về bản nháp
            </Button>
          )}
        </>
      ) : (
        <p>Đang kiểm tra...</p>
      )}
    </section>
  );
}
export default function GovernancePage() {
  const [page, setPage] = useState(1),
    [id, setId] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const versions = useEndpoint<{ items: Version[]; total: number }>(
    "/api/admin/data-versions?limit=20&page=" + page,
  );
  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    setNotice("");
    try {
      const v = await live<Version>(
        endpoint,
        json("POST", {
          action: "CREATE_VERSION",
          ...Object.fromEntries(new FormData(form)),
        }),
      );
      form.reset();
      setId(v.id);
      versions.reload();
      setNotice("Đã tạo phiên bản " + v.version);
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Vòng đời danh mục</h1>
      <form className="space-y-2" onSubmit={create}>
        <Input
          label="Tên phiên bản mới"
          name="version"
          required
          minLength={3}
          maxLength={120}
        />
        <Input label="Mô tả" name="description" required maxLength={500} />
        <Button type="submit" isLoading={busy}>
          Tạo bản nháp
        </Button>
      </form>
      {notice && <p role="status">{notice}</p>}
      <h2 className="font-bold">Chọn phiên bản để kiểm tra</h2>
      {versions.error && (
        <p role="alert">
          {versions.error} <Button onClick={versions.reload}>Tải lại</Button>
        </p>
      )}
      {versions.loading && <p>Đang tải...</p>}
      {versions.data?.total === 0 && <p>Chưa có phiên bản.</p>}
      <div className="flex flex-wrap gap-2">
        {versions.data?.items.map((v) => (
          <Button
            key={v.id}
            variant={v.id === id ? "primary" : "outline"}
            onClick={() => setId(v.id)}
          >
            {v.version} · {v.status}
          </Button>
        ))}
      </div>
      {versions.data && (
        <Pagination
          page={page}
          totalPages={Math.ceil(versions.data.total / 20)}
          onPageChange={setPage}
        />
      )}
      {id && <VersionReadiness key={id} id={id} onChange={versions.reload} />}
    </div>
  );
}
