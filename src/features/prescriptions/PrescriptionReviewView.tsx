"use client";
import { useResource } from "@/services/frontend/use-resource";
import Image from "next/image";
import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { drugService } from "@/services/frontend/drug.service";
import {
  getRx,
  uploadOcr,
  patchRx,
  confirmRx,
  analyzeRx,
  activeMeds,
  emptyItem,
  type Rx,
  type Item,
  type Candidate,
  type Usage,
} from "@/services/frontend/rx-live";
import { consents, rxLink, message } from "@/services/frontend/live-api";
import type { DrugSummary } from "@/services/frontend/types";
export function PrescriptionReviewView({
  prescriptionId,
  isGuest,
}: {
  prescriptionId: string;
  isGuest: boolean;
}) {
  const { data, error, loading, reload } = useResource(
    useCallback(
      () => getRx(prescriptionId, isGuest),
      [prescriptionId, isGuest],
    ),
  );
  if (loading) return <p>Đang tải đơn thuốc...</p>;
  if (!data)
    return (
      <div>
        <Alert tone="danger" title="Không thể tải đơn">
          {error}
        </Alert>
        <Button onClick={reload}>Thử lại</Button>{" "}
        <Link href="/guest">Phiên khách</Link>{" "}
        <Link href="/login">Đăng nhập</Link>
      </div>
    );
  return <ReviewForm initial={data} isGuest={isGuest} load={reload} />;
}
function ReviewForm({
  initial,
  isGuest,
  load,
}: {
  initial: Rx;
  isGuest: boolean;
  load: () => void;
}) {
  const [file, setFile] = useState<File | null>(null),
    [demo, setDemo] = useState(false);
  const { data: storage } = useResource(
    useCallback(
      async () => (isGuest ? null : (await consents()).imageStorageAccepted),
      [isGuest],
    ),
  );
  const { data: active, error: medError } = useResource(
    useCallback(
      async () =>
        !isGuest && initial.profileId ? activeMeds(initial.profileId) : null,
      [initial.profileId, isGuest],
    ),
  );
  const meds =
    active?.items.filter((i) => i.prescriptionId !== initial.id) ?? [];
  const medNote =
    medError ||
    (active?.truncated
      ? "Danh sách thuốc đang dùng được giới hạn 100 dòng."
      : "");

  const router = useRouter();
  const [rx, setRx] = useState<Rx>(initial),
    [items, setItems] = useState<Item[]>(initial.items),
    [dirty, setDirty] = useState(false),
    [reviewed, setReviewed] = useState(false),
    [ack, setAck] = useState(false),
    [err, setErr] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState<Record<string, DrugSummary[]>>({}),
    [context, setContext] = useState<string[]>([]);
  function accept(r: Rx) {
    setRx(r);
    setItems(r.items);
    setDirty(false);
    setReviewed(false);
    setAck(false);
    setSearch({});
  }
  async function runOcr() {
    if (!file || !demo || busy || dirty || rx.status !== "DRAFT") return;
    const replace = rx.items.length > 0;
    if (
      replace &&
      !window.confirm(
        "OCR sẽ thay thế toàn bộ dòng thuốc trong bản nháp này. Tiếp tục?",
      )
    )
      return;
    setBusy(true);
    setErr("");
    setNotice("");
    try {
      accept(await uploadOcr(rx, file, isGuest, replace));
      setNotice(
        "Đã nhận kết quả OCR. Hãy rà soát từng dòng trước khi xác nhận.",
      );
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  function edit(id: string, part: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...part } : i)));
    setDirty(true);
    setReviewed(false);
    setNotice("");
  }
  function add() {
    setItems((prev) => [...prev, emptyItem()]);
    setDirty(true);
    setReviewed(false);
  }
  async function run(action: "save" | "confirm" | "analyze") {
    if (!rx || busy) return;
    setBusy(true);
    setErr("");
    setNotice("");
    try {
      if (action === "save") {
        accept(
          await patchRx(rx, items, isGuest, {
            title: rx.title,
            hospitalName: rx.hospitalName,
            doctorName: rx.doctorName,
            prescriptionDate: rx.prescriptionDate?.slice(0, 10) || null,
          }),
        );
        setNotice(
          "Đã lưu bản nháp. Hãy kiểm tra lại và xác nhận revision mới.",
        );
      } else if (action === "confirm") {
        if (dirty || !reviewed || rx.status !== "DRAFT")
          throw new Error(
            "Lưu bản nháp trước, rồi xác nhận đã rà soát toàn bộ dòng thuốc.",
          );
        accept(await confirmRx(rx, isGuest));
        setNotice("Đã xác nhận đơn thuốc.");
      } else {
        if (
          dirty ||
          !ack ||
          rx.status === "DRAFT" ||
          rx.confirmedRevision !== rx.revision
        )
          throw new Error(
            "Đơn chưa được xác nhận ở revision hiện tại hoặc chưa đồng ý phạm vi phân tích.",
          );
        await analyzeRx(rx, context, isGuest);
        router.push(rxLink(rx.id, "analysis", isGuest));
      }
    } catch (e) {
      setErr(message(e));
    } finally {
      setBusy(false);
    }
  }
  async function find(i: Item) {
    if (!i.drugName.trim()) return;
    setErr("");
    try {
      const r = await drugService.searchDrugs({
        query: i.drugName.trim(),
        pageSize: 20,
      });
      setSearch((p) => ({ ...p, [i.id]: r.data.items }));
    } catch (e) {
      setErr(message(e));
    }
  }
  function choose(i: Item, c: Pick<Candidate, "id" | "name">) {
    edit(i.id, { drugId: c.id, drugName: c.name, matchStatus: "MANUAL" });
  }
  const locked = busy;
  const confirmed =
    !dirty && rx.status !== "DRAFT" && rx.confirmedRevision === rx.revision;
  const suggestions =
    rx.ocr?.extractedFields?.prescriptionRevision === rx.revision
      ? (rx.ocr.extractedFields.suggestions ?? [])
      : [];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{rx.title ?? "Đơn thuốc"}</h1>
          <div className="flex gap-2 mt-2">
            <Badge tone="info">Revision #{rx.revision}</Badge>
            <Badge tone={confirmed ? "success" : "warning"}>
              {confirmed ? "Đã xác nhận" : "Chưa xác nhận"}
            </Badge>
          </div>
        </div>
        <Button
          variant="outline"
          disabled={locked}
          onClick={() => {
            if (!dirty || window.confirm("Bỏ thay đổi chưa lưu và tải lại?"))
              void load();
          }}
        >
          Tải lại
        </Button>
      </div>
      {err && (
        <Alert tone="danger" title="Lỗi">
          {err}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" title="Thông báo">
          {notice}
        </Alert>
      )}
      <Alert tone="warning" title="Bắt buộc rà soát">
        Không tự chọn thuốc từ OCR. Đối chiếu tên, hàm lượng và liều trên đơn
        gốc; mọi lần lưu thay đổi đều tạo revision mới và hủy xác nhận cũ.
      </Alert>
      <Card className="p-4 grid sm:grid-cols-2 gap-3">
        {(
          [
            ["title", "Tên đơn thuốc", 200],
            ["hospitalName", "Cơ sở khám chữa bệnh", 200],
            ["doctorName", "Bác sĩ kê đơn", 150],
            ["prescriptionDate", "Ngày kê đơn", 10],
          ] as const
        ).map(([key, label, max]) => (
          <Input
            key={key}
            label={label}
            type={key === "prescriptionDate" ? "date" : "text"}
            maxLength={max}
            value={
              (key === "prescriptionDate" ? rx[key]?.slice(0, 10) : rx[key]) ??
              ""
            }
            disabled={locked}
            onChange={(e) => {
              setRx({ ...rx, [key]: e.target.value || null });
              setDirty(true);
              setReviewed(false);
              setNotice("");
            }}
          />
        ))}
      </Card>
      <div className="grid lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-4 p-4 space-y-3 h-fit">
          <h2 className="font-bold">Ảnh & văn bản OCR</h2>
          {rx.imageUrl === null && (
            <p>
              {isGuest ? (
                "Đơn khách không có ảnh được lưu."
              ) : storage === false ? (
                <>
                  Bạn chưa bật quyền lưu ảnh đơn thuốc trong{" "}
                  <Link className="underline" href="/profile">
                    Tài khoản
                  </Link>
                  . Có thể tiếp tục rà soát văn bản OCR.
                </>
              ) : (
                "Đơn này chưa có ảnh được lưu."
              )}
            </p>
          )}
          {rx.status === "DRAFT" && (
            <>
              <Input
                label="Ảnh để chạy lại OCR (JPG, PNG, WEBP; tối đa 8 MB)"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={locked}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  setErr("");
                  if (
                    f &&
                    (!["image/jpeg", "image/png", "image/webp"].includes(
                      f.type,
                    ) ||
                      !f.size ||
                      f.size > 8 * 1024 * 1024)
                  ) {
                    setFile(null);
                    setErr("Ảnh sai định dạng hoặc kích thước.");
                    return;
                  }
                  setFile(f ?? null);
                  setDemo(false);
                }}
              />
              <Checkbox
                label="Ảnh thử nghiệm đã loại bỏ thông tin cá nhân."
                checked={demo}
                disabled={locked}
                onChange={(e) => setDemo(e.target.checked)}
              />
              <Button
                disabled={locked || !file || !demo || dirty}
                onClick={runOcr}
              >
                Chạy lại OCR
              </Button>
              {dirty && <p>Lưu thay đổi trước khi chạy lại OCR.</p>}
            </>
          )}
          {rx.imageUrl && (
            <Image
              width={640}
              height={480}
              unoptimized
              src={rx.imageUrl}
              alt="Ảnh đơn thuốc"
              className="w-full max-h-72 object-contain"
            />
          )}
          <p className="text-xs">
            Độ tin cậy tổng thể OCR:{" "}
            {rx.ocr?.confidence == null
              ? "Chưa có"
              : `${rx.ocr.confidence.toFixed(1)}%`}
            . Không phải độ chính xác từng trường.
          </p>
          <pre className="whitespace-pre-wrap break-words text-xs bg-slate-50 p-3">
            {rx.ocr?.rawText ?? "Không có văn bản OCR"}
          </pre>
        </Card>
        <div className="lg:col-span-8 space-y-4">
          <Button disabled={locked || items.length >= 100} onClick={add}>
            + Thêm dòng thuốc
          </Button>
          {items.map((i, n) => (
            <Card key={i.id} className="p-5 space-y-3">
              <div className="flex justify-between gap-2">
                <h3 className="font-bold">
                  Thuốc #{n + 1} ·{" "}
                  {i.drugId ? "Đã chọn từ danh mục" : "Chưa đối sánh"}
                </h3>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={locked}
                  onClick={() => {
                    setItems((x) => x.filter((a) => a.id !== i.id));
                    setDirty(true);
                    setReviewed(false);
                  }}
                >
                  Xóa dòng
                </Button>
              </div>
              {i.drugNameRaw && (
                <p className="text-xs text-slate-500">
                  OCR gốc: {i.drugNameRaw}
                </p>
              )}
              <Input
                label="Tên thuốc / tên tìm kiếm"
                value={i.drugName}
                disabled={locked}
                onChange={(e) =>
                  edit(i.id, {
                    drugName: e.target.value,
                    drugId: null,
                    matchStatus: "UNMATCHED",
                  })
                }
              />
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={locked}
                  onClick={() => find(i)}
                >
                  Tìm trong danh mục thật
                </Button>
                {i.drugId && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={locked}
                    onClick={() =>
                      edit(i.id, { drugId: null, matchStatus: "UNMATCHED" })
                    }
                  >
                    Bỏ đối sánh
                  </Button>
                )}
              </div>
              {suggestions
                .filter((s) => s.includedAsDraft && s.raw === i.drugNameRaw)
                .flatMap((s) => s.candidates)
                .map((c, j) => (
                  <button
                    type="button"
                    key={`${c.id}-${j}`}
                    disabled={locked}
                    className="block text-left text-sm border rounded p-2 w-full"
                    onClick={() => choose(i, c)}
                  >
                    OCR ứng viên: {c.name} ·{" "}
                    {c.strengthText ?? "Chưa rõ hàm lượng"} ·{" "}
                    {c.registrationNumber ?? "Chưa rõ SĐK"}
                  </button>
                ))}
              {search[i.id]?.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  disabled={locked}
                  className="block text-left text-sm border rounded p-2 w-full"
                  onClick={() => choose(i, c)}
                >
                  {c.name} · {c.strength} · {c.registrationNumber} ·{" "}
                  {c.manufacturer}
                </button>
              ))}
              {search[i.id]?.length === 0 && (
                <p>Không tìm thấy kết quả phù hợp.</p>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                {(
                  [
                    ["strengthText", "Hàm lượng"],
                    ["dosageForm", "Dạng bào chế"],
                    ["route", "Đường dùng"],
                    ["dosePerIntake", "Liều mỗi lần (số)"],
                    ["doseUnit", "Đơn vị liều"],
                    ["frequencyPerDay", "Số lần/ngày (số)"],
                    ["quantity", "Số lượng cấp (số)"],
                    ["quantityUnit", "Đơn vị số lượng"],
                    ["usageText", "Cách dùng / ghi chú"],
                  ] as const
                ).map(([key, label]) => (
                  <Input
                    key={key}
                    label={label}
                    disabled={locked}
                    value={i[key] ?? ""}
                    onChange={(e) =>
                      edit(i.id, { [key]: e.target.value || null })
                    }
                  />
                ))}
                <Input
                  label="Số ngày dùng"
                  type="number"
                  min={1}
                  max={3650}
                  step={1}
                  value={i.durationDays ?? ""}
                  disabled={locked}
                  onChange={(e) =>
                    edit(i.id, {
                      durationDays: e.target.value
                        ? Number(e.target.value)
                        : null,
                    })
                  }
                />
                {!isGuest && (
                  <Select
                    label="Trạng thái sử dụng do người dùng xác nhận"
                    disabled={locked}
                    value={i.usageStatus}
                    onChange={(e) =>
                      edit(i.id, { usageStatus: e.target.value as Usage })
                    }
                    options={[
                      { value: "UNKNOWN", label: "Chưa rõ" },
                      { value: "ACTIVE", label: "Đang dùng" },
                      { value: "STOPPED", label: "Đã ngừng" },
                      { value: "COMPLETED", label: "Đã hoàn thành" },
                    ]}
                  />
                )}
              </div>
            </Card>
          ))}
        </div>
      </div>
      <Card className="p-5 space-y-3">
        <h2 className="font-bold">Lưu và xác nhận</h2>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={locked || !dirty}
            onClick={() => run("save")}
          >
            Lưu bản nháp
          </Button>
          <Checkbox
            label="Tôi đã đối chiếu toàn bộ dòng thuốc với đơn gốc."
            checked={reviewed}
            disabled={locked || dirty || rx.status !== "DRAFT"}
            onChange={(e) => setReviewed(e.target.checked)}
          />
          <Button
            variant="secondary"
            disabled={
              locked ||
              dirty ||
              !reviewed ||
              !items.length ||
              rx.status !== "DRAFT"
            }
            onClick={() => run("confirm")}
          >
            Xác nhận thông tin đơn
          </Button>
        </div>
        {!isGuest && (
          <>
            <h3 className="font-bold">
              Thuốc đang dùng từ hồ sơ này (tùy chọn)
            </h3>
            {medNote && <p>{medNote}</p>}
            {meds.map((m) => (
              <Checkbox
                key={m.id}
                label={`${m.drugName} · ${m.strengthText ?? "Chưa rõ"} · ${m.prescription.title ?? m.prescriptionId}`}
                checked={context.includes(m.id)}
                disabled={locked}
                onChange={(e) =>
                  setContext((a) =>
                    e.target.checked
                      ? [...a, m.id]
                      : a.filter((x) => x !== m.id),
                  )
                }
              />
            ))}
            {!meds.length && (
              <p className="text-sm">Không có thuốc đang dùng được trả về.</p>
            )}
          </>
        )}
        <Checkbox
          label="Tôi hiểu đây là sàng lọc ứng viên chưa xác minh lâm sàng, không thay đổi điều trị dựa trên kết quả."
          checked={ack}
          disabled={locked}
          onChange={(e) => setAck(e.target.checked)}
        />
        <Button
          isLoading={busy}
          disabled={!confirmed || !ack || locked}
          onClick={() => run("analyze")}
        >
          Phân tích đơn thuốc
        </Button>
      </Card>
    </div>
  );
}
