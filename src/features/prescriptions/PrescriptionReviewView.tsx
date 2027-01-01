"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Maximize2,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Checkbox } from "@/components/ui/Checkbox";
import { Modal } from "@/components/ui/Modal";
import { PageSkeleton } from "@/components/ui/Skeleton";
import { useResource } from "@/services/frontend/use-resource";
import { drugService } from "@/services/frontend/drug.service";
import {
  activeMeds,
  analyzeRx,
  createItemFromSuggestion,
  emptyItem,
  getRx,
  isRevisionConflictError,
  mapSuggestionsToItems,
  patchRx,
  saveAndConfirmRx,
  uploadOcr,
  type Candidate,
  type Item,
  type OcrSuggestion,
  type Rx,
} from "@/services/frontend/rx-live";
import { consents, message, rxLink } from "@/services/frontend/live-api";
import type { DrugSummary } from "@/services/frontend/types";
import { ReviewMedicationCard } from "./ReviewMedicationCard";

export function PrescriptionReviewView({
  prescriptionId,
  isGuest,
}: {
  prescriptionId: string;
  isGuest: boolean;
}) {
  const searchParams = useSearchParams();
  const requestedUsageStatus = searchParams.get("defaultUsageStatus");
  const selectedUsageStatus = requestedUsageStatus === "STOPPED" || requestedUsageStatus === "COMPLETED" ? requestedUsageStatus : "ACTIVE";
  const { data, error, loading, reload } = useResource(
    useCallback(
      () => getRx(prescriptionId, isGuest),
      [prescriptionId, isGuest],
    ),
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <p className="text-sm font-medium text-slate-600">
          Đang tải đơn thuốc...
        </p>
        <PageSkeleton />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Alert tone="danger" title="Không thể tải đơn">
          {error}
        </Alert>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={reload} className="min-h-[44px]">
            Thử lại
          </Button>
          <Link
            href="/guest"
            className="text-sm font-medium text-teal-700 underline"
          >
            Phiên khách
          </Link>
          <Link
            href="/login"
            className="text-sm font-medium text-teal-700 underline"
          >
            Đăng nhập
          </Link>
        </div>
      </div>
    );
  }

  return <ReviewForm initial={data} isGuest={isGuest} load={reload} defaultUsageStatus={selectedUsageStatus} />;
}

function ReviewForm({
  initial,
  isGuest,
  load,
  defaultUsageStatus,
}: {
  initial: Rx;
  isGuest: boolean;
  load: () => void;
  defaultUsageStatus: "ACTIVE" | "STOPPED" | "COMPLETED";
}) {
  const router = useRouter();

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

  const [rx, setRx] = useState<Rx>(initial);
  const [items, setItems] = useState<Item[]>(initial.items);
  const [dirty, setDirty] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [ack, setAck] = useState(false);
  const [err, setErr] = useState("");
  const [conflictErr, setConflictErr] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<
    "save" | "confirm" | "analyze" | "ocr" | null
  >(null);
  const [searchingId, setSearchingId] = useState<string | null>(null);
  const [search, setSearch] = useState<Record<string, DrugSummary[]>>({});
  const [context, setContext] = useState<string[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [demo, setDemo] = useState(false);
  const [showRerunOcr, setShowRerunOcr] = useState(!initial.ocr);
  const [showMobileEvidence, setShowMobileEvidence] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [evidenceTab, setEvidenceTab] = useState<"all" | "image" | "text">(
    "all",
  );
  const [itemSuggestionMap, setItemSuggestionMap] = useState<
    Record<string, string>
  >({});

  const inFlightRef = useRef(false);
  const addingKeysRef = useRef<Set<string>>(new Set());

  function accept(nextRx: Rx) {
    setRx(nextRx);
    setItems(nextRx.items);
    setDirty(false);
    setReviewed(false);
    setAck(false);
    setSearch({});
    setConflictErr("");
    setItemSuggestionMap({});
    addingKeysRef.current.clear();
  }

  function applyDraftSaved(patchedRx: Rx) {
    setRx(patchedRx);
    setItems(patchedRx.items);
    setDirty(false);
    setReviewed(false);
    setAck(false);
    setConflictErr("");
    setItemSuggestionMap({});
    addingKeysRef.current.clear();
  }

  const suggestions: OcrSuggestion[] = useMemo(() => {
    const extracted = rx.ocr?.extractedFields;
    if (!extracted?.suggestions) return [];
    if (
      typeof extracted.prescriptionRevision === "number" &&
      rx.revision < extracted.prescriptionRevision
    ) {
      return [];
    }
    return extracted.suggestions;
  }, [rx.ocr, rx.revision]);

  const { itemToSuggestion, unaddedSuggestions } = useMemo(
    () => mapSuggestionsToItems(items, suggestions, itemSuggestionMap),
    [items, suggestions, itemSuggestionMap],
  );

  const ocrDraftTotalCount = useMemo(
    () => suggestions.filter((s) => s.includedAsDraft).length,
    [suggestions],
  );

  const manualCount = useMemo(
    () => items.filter((item) => !itemToSuggestion[item.id]).length,
    [items, itemToSuggestion],
  );

  function edit(id: string, part: Partial<Item>) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, ...part } : i)));
    setDirty(true);
    setReviewed(false);
    setAck(false);
    setNotice("");
    setConflictErr("");
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
    setItemSuggestionMap((prev) => {
      if (!(id in prev)) return prev;
      addingKeysRef.current.delete(prev[id]);
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDirty(true);
    setReviewed(false);
    setAck(false);
    setNotice("");
    setConflictErr("");
  }

  function addManualItem() {
    if (busy || items.length >= 100) return;
    setItems((prev) => [...prev, { ...emptyItem(), usageStatus: isGuest ? "UNKNOWN" : defaultUsageStatus }]);
    setDirty(true);
    setReviewed(false);
    setAck(false);
    setNotice("");
    setConflictErr("");
  }

  function addSuggestionToOrder(entry: {
    key: string;
    suggestion: OcrSuggestion;
  }) {
    if (busy || items.length >= 100) return;
    if (addingKeysRef.current.has(entry.key)) return;
    addingKeysRef.current.add(entry.key);

    const newItem = createItemFromSuggestion(entry.suggestion);
    setItems((prev) => [...prev, newItem]);
    setItemSuggestionMap((prev) => ({ ...prev, [newItem.id]: entry.key }));
    setDirty(true);
    setReviewed(false);
    setAck(false);
    setErr("");
    setConflictErr("");
    setNotice(
      `Đã thêm "${newItem.drugName}" vào đơn. Hãy kiểm tra hàm lượng, liều dùng và đối sánh danh mục.`,
    );
  }

  async function runOcr() {
    if (!file || !demo || busy || inFlightRef.current || dirty || rx.status !== "DRAFT") {
      return;
    }
    const replace = rx.items.length > 0;
    if (
      replace &&
      !window.confirm(
        "OCR sẽ thay thế toàn bộ dòng thuốc trong bản nháp này. Tiếp tục?",
      )
    ) {
      return;
    }
    inFlightRef.current = true;
    setBusy(true);
    setBusyAction("ocr");
    setErr("");
    setConflictErr("");
    setNotice("");
    try {
      accept(await uploadOcr(rx, file, isGuest, replace, defaultUsageStatus));
      setShowRerunOcr(false);
      setFile(null);
      setDemo(false);
      setNotice(
        "Đã nhận kết quả OCR. Hãy rà soát từng dòng trước khi xác nhận.",
      );
    } catch (e) {
      if (isRevisionConflictError(e)) {
        setConflictErr(
          "Đơn thuốc đã thay đổi ở phiên khác (409 REVISION_CONFLICT). Vui lòng tải lại bản mới nhất trước khi tiếp tục.",
        );
      } else {
        setErr(message(e));
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function run(action: "save" | "confirm" | "analyze") {
    if (!rx || busy || inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(true);
    setBusyAction(action);
    setErr("");
    setConflictErr("");
    setNotice("");
    try {
      if (action === "save") {
        const patched = await patchRx(rx, items, isGuest, {
          title: rx.title,
          hospitalName: rx.hospitalName,
          doctorName: rx.doctorName,
          prescriptionDate: rx.prescriptionDate?.slice(0, 10) || null,
        });
        accept(patched);
        setNotice(
          `Đã lưu bản nháp (Revision #${patched.revision}). Hãy tích xác nhận đã đối chiếu để hoàn tất.`,
        );
      } else if (action === "confirm") {
        const outcome = await saveAndConfirmRx({
          rx,
          items,
          isDirty: dirty,
          isGuest,
          metadata: {
            title: rx.title,
            hospitalName: rx.hospitalName,
            doctorName: rx.doctorName,
            prescriptionDate: rx.prescriptionDate?.slice(0, 10) || null,
          },
          reviewed,
          onDraftSaved: applyDraftSaved,
        });

        if (outcome.status === "CONFIRMED") {
          accept(outcome.rx);
          setNotice(
            `Đã lưu và xác nhận đơn thuốc thành công (Revision #${outcome.rx.revision}).`,
          );
        } else {
          const detail = message(outcome.error);
          if (isRevisionConflictError(outcome.error)) {
            setConflictErr(
              `Đã lưu bản nháp (Revision #${outcome.patchedRx.revision}), nhưng bước xác nhận gặp xung đột phiên bản (409 REVISION_CONFLICT). Vui lòng tải lại bản mới nhất.`,
            );
          } else {
            setErr(`Đã lưu bản nháp, chưa xác nhận (${detail})`);
          }
        }
      } else {
        if (
          dirty ||
          !ack ||
          rx.status === "DRAFT" ||
          rx.confirmedRevision !== rx.revision
        ) {
          throw new Error(
            "Đơn chưa được xác nhận ở revision hiện tại hoặc chưa đồng ý phạm vi phân tích.",
          );
        }
        await analyzeRx(rx, context, isGuest);
        router.push(rxLink(rx.id, "analysis", isGuest));
      }
    } catch (e) {
      if (isRevisionConflictError(e)) {
        setConflictErr(
          "Đơn thuốc đã được cập nhật ở nơi khác (409 REVISION_CONFLICT). Không tự ghi đè — các thay đổi hiện tại của bạn vẫn được giữ trên màn hình để kiểm tra; hãy tải lại phiên bản mới nhất.",
        );
      } else {
        setErr(message(e));
      }
    } finally {
      inFlightRef.current = false;
      setBusy(false);
      setBusyAction(null);
    }
  }

  async function findCatalog(item: Item) {
    if (!item.drugName.trim() || busy) return;
    setErr("");
    setSearchingId(item.id);
    try {
      const r = await drugService.searchDrugs({
        query: item.drugName.trim(),
        pageSize: 20,
      });
      setSearch((p) => ({ ...p, [item.id]: r.data.items }));
    } catch (e) {
      setErr(message(e));
    } finally {
      setSearchingId(null);
    }
  }

  function clearSearch(id: string) {
    setSearch((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }

  function chooseCandidate(item: Item, c: Pick<Candidate, "id" | "name">) {
    edit(item.id, { drugId: c.id, drugName: c.name, matchStatus: "MANUAL" });
  }

  function handleReloadWithGuard() {
    if (
      dirty &&
      !window.confirm(
        "Bạn có thay đổi chưa lưu. Bỏ sửa đổi hiện tại và tải lại bản mới nhất từ máy chủ?",
      )
    ) {
      return;
    }
    void load();
  }

  const locked = busy;
  const confirmed =
    !dirty && rx.status !== "DRAFT" && rx.confirmedRevision === rx.revision;
  const canConfirm =
    !locked &&
    reviewed &&
    items.length > 0 &&
    (dirty || rx.status === "DRAFT");

  const evidenceBody = (
    <div className="space-y-3">
      {rx.imageUrl === null && (
        <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-3 text-xs sm:text-sm text-slate-600">
          {isGuest ? (
            "Đơn phiên khách không lưu ảnh trên máy chủ."
          ) : storage === false ? (
            <>
              Bạn chưa bật quyền lưu ảnh đơn thuốc trong{" "}
              <Link
                className="font-semibold text-teal-700 underline"
                href="/profile"
              >
                Tài khoản
              </Link>
              . Bạn vẫn có thể đối chiếu văn bản OCR bên dưới.
            </>
          ) : (
            "Đơn này chưa có ảnh được lưu."
          )}
        </div>
      )}

      {(rx.imageUrl || rx.ocr?.rawText) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Chế độ xem bằng chứng đơn"
            className="inline-flex rounded-lg bg-slate-100 p-1 text-xs font-semibold"
          >
            {(
              [
                ["all", "Cả hai"],
                ["image", "Ảnh đơn"],
                ["text", "Văn bản OCR"],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={evidenceTab === tab}
                onClick={() => setEvidenceTab(tab)}
                className={`px-2.5 py-1.5 rounded-md transition-colors cursor-pointer ${
                  evidenceTab === tab
                    ? "bg-white text-teal-800 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {rx.imageUrl && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setImageModalOpen(true)}
              className="min-h-[38px]"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Phóng to ảnh
            </Button>
          )}
        </div>
      )}

      {rx.imageUrl && evidenceTab !== "text" && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
          <Image
            width={640}
            height={480}
            unoptimized
            src={rx.imageUrl}
            alt="Ảnh đơn thuốc gốc để đối chiếu"
            className="w-full max-h-[340px] object-contain rounded-lg cursor-zoom-in"
            onClick={() => setImageModalOpen(true)}
          />
        </div>
      )}

      {evidenceTab !== "image" && (
        <div className="space-y-1.5">
          <p className="text-xs text-slate-600">
            Độ tin cậy tổng thể OCR:{" "}
            <span className="font-semibold text-slate-800">
              {rx.ocr?.confidence == null
                ? "Chưa có"
                : `${rx.ocr.confidence.toFixed(1)}%`}
            </span>{" "}
            (chỉ phản ánh chất lượng nhận dạng ký tự tổng thể).
          </p>
          <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-3 max-h-64 overflow-y-auto text-slate-800">
            {rx.ocr?.rawText ?? "Không có văn bản OCR"}
          </pre>
        </div>
      )}

      {rx.status === "DRAFT" && (
        <div className="pt-2 border-t border-slate-100 space-y-2.5">
          <button
            type="button"
            aria-expanded={showRerunOcr}
            onClick={() => setShowRerunOcr((v) => !v)}
            className="w-full min-h-[40px] flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-teal-800 cursor-pointer"
          >
            <span>Chạy lại OCR từ ảnh mới</span>
            {showRerunOcr ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          {showRerunOcr && (
            <div className="space-y-3 rounded-xl bg-slate-50 p-3 border border-slate-200/80">
              <Input
                label="Ảnh để chạy lại OCR (JPG, PNG, WEBP; tối đa 8 MB)"
                type="file"
                accept="image/*"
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
                isLoading={busyAction === "ocr"}
                onClick={runOcr}
                className="min-h-[44px] w-full"
              >
                Chạy lại OCR
              </Button>
              {dirty && (
                <p className="text-xs text-amber-800">
                  Vui lòng lưu thay đổi trước khi chạy lại OCR.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
            <Link
              href={isGuest ? "/guest" : "/prescriptions"}
              className="text-teal-700 hover:underline"
            >
              {isGuest ? "← Phiên khách" : "← Lịch sử đơn thuốc"}
            </Link>
            <span aria-hidden="true">/</span>
            <span>Rà soát đơn thuốc</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 break-words">
            {rx.title ?? "Đơn thuốc"}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">Revision #{rx.revision}</Badge>
            <Badge tone={confirmed ? "success" : "warning"}>
              {confirmed ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Đã xác nhận
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Chưa xác nhận
                </>
              )}
            </Badge>
            {dirty && (
              <Badge tone="warning">Có thay đổi chưa lưu</Badge>
            )}
          </div>
        </div>
        <Button
          variant="outline"
          disabled={locked}
          onClick={handleReloadWithGuard}
          className="min-h-[44px]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          Tải lại
        </Button>
      </div>

      {/* Feedback & Conflict Alerts */}
      {conflictErr && (
        <Alert tone="danger" title="Xung đột phiên bản (409 REVISION_CONFLICT)">
          <p>{conflictErr}</p>
          <div className="mt-3">
            <Button
              size="sm"
              variant="outline"
              disabled={locked}
              onClick={handleReloadWithGuard}
              className="min-h-[40px]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tải lại phiên bản mới nhất
            </Button>
          </div>
        </Alert>
      )}
      {err && (
        <Alert tone="danger" title="Không thể hoàn tất thao tác">
          {err}
        </Alert>
      )}
      {notice && (
        <Alert tone="success" title="Đã cập nhật">
          {notice}
        </Alert>
      )}

      <Alert tone="warning" title="Bắt buộc rà soát trước khi xác nhận">
        Không tự chọn thuốc từ OCR. Đối chiếu tên, hàm lượng và liều dùng với
        đơn gốc; mọi thay đổi sau xác nhận sẽ tạo revision mới và cần xác nhận
        lại.
      </Alert>

      {/* Compact Prescription Metadata */}
      <Card className="p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              ["title", "Tên đơn thuốc", 200],
              ["hospitalName", "Cơ sở khám chữa bệnh", 200],
              ["doctorName", "Bác sĩ kê đơn", 150],
              ["prescriptionDate", "Ngày kê đơn", 10],
            ] as const
          ).map(([key, label, max]) => {
            const val =
              (key === "prescriptionDate" ? rx[key]?.slice(0, 10) : rx[key]) ??
              "";
            return (
              <Input
                key={key}
                label={label}
                type={key === "prescriptionDate" ? "date" : "text"}
                placeholder={key === "prescriptionDate" ? undefined : "Chưa ghi nhận"}
                maxLength={max}
                value={val}
                neutralEmpty={!val}
                disabled={locked}
                onChange={(e) => {
                  setRx({ ...rx, [key]: e.target.value || null });
                  setDirty(true);
                  setReviewed(false);
                  setAck(false);
                  setNotice("");
                  setConflictErr("");
                }}
              />
            );
          })}
        </div>
      </Card>

      {/* Mobile Sticky Quick-Peek Evidence Drawer */}
      <div className="lg:hidden">
        <Card className="p-3 border-teal-200/80">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={showMobileEvidence}
              onClick={() => setShowMobileEvidence((v) => !v)}
              className="flex-1 min-h-[44px] flex items-center justify-between gap-2 text-sm font-bold text-slate-900 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Eye className="h-4 w-4 text-teal-700" aria-hidden="true" />
                Đối chiếu ảnh &amp; văn bản OCR gốc
              </span>
              {showMobileEvidence ? (
                <ChevronUp className="h-4 w-4 text-slate-600" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-600" aria-hidden="true" />
              )}
            </button>
            {rx.imageUrl && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setImageModalOpen(true)}
                className="min-h-[44px]"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                Mở ảnh
              </Button>
            )}
          </div>
          {showMobileEvidence && <div className="mt-3 pt-3 border-t border-slate-100">{evidenceBody}</div>}
        </Card>
      </div>

      {/* Main Two-Column Review Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (Desktop Sticky Evidence Panel) */}
        <Card className="hidden lg:block lg:col-span-5 lg:sticky lg:top-28 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileText className="h-4 w-4 text-teal-700" aria-hidden="true" />
              Ảnh &amp; bằng chứng OCR gốc
            </h2>
          </div>
          {evidenceBody}
        </Card>

        {/* Right Column: Full Medication List + Unadded OCR Lines */}
        <div className="lg:col-span-7 space-y-4 min-w-0">
          {/* Summary Bar */}
          <Card className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1.5">
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  Danh sách thuốc cần rà soát
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge tone="info">
                    Trong đơn: {items.length} thuốc
                  </Badge>
                  {rx.ocr && (
                    <Badge tone="neutral">
                      OCR nhận diện: {suggestions.length} dòng
                      {suggestions.length > 0
                        ? ` (${ocrDraftTotalCount} vào nháp)`
                        : ""}
                    </Badge>
                  )}
                  {unaddedSuggestions.length > 0 && (
                    <Badge tone="warning">
                      {unaddedSuggestions.length} dòng chưa thêm
                    </Badge>
                  )}
                  {manualCount > 0 && (
                    <Badge tone="neutral">
                      {manualCount} dòng thêm thủ công
                    </Badge>
                  )}
                </div>
              </div>
              <Button
                disabled={locked || items.length >= 100}
                onClick={addManualItem}
                className="min-h-[44px]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm dòng thuốc
              </Button>
            </div>
          </Card>

          {/* C1: Unadded OCR Suggestions Alert Block */}
          {unaddedSuggestions.length > 0 && (
            <Alert
              tone="warning"
              title={`Dòng chưa thêm vào đơn (${unaddedSuggestions.length} dòng từ OCR)`}
            >
              <p className="mb-3 text-xs sm:text-sm">
                Các dòng sau được OCR nhận diện nhưng chưa tự động đưa vào danh
                sách nháp. Hãy đối chiếu với ảnh đơn thuốc và bấm{" "}
                <strong>Thêm dòng này vào đơn</strong> nếu đây là thuốc cần kiểm
                tra (hệ thống không tự chọn sản phẩm danh mục).
              </p>
              <ul className="space-y-2">
                {unaddedSuggestions.map((entry) => {
                  const s = entry.suggestion;
                  return (
                    <li
                      key={entry.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl bg-white border border-amber-200 p-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {s.lineNumber != null && (
                            <Badge tone="warning">Dòng {s.lineNumber}</Badge>
                          )}
                          <span className="font-semibold text-sm text-slate-900 break-words">
                            {s.raw}
                          </span>
                        </div>
                        {s.continuationLines && s.continuationLines.length > 0 && (
                          <p className="text-xs text-slate-600 break-words">
                            Dòng tiếp theo: {s.continuationLines.join(" · ")}
                          </p>
                        )}
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={locked || items.length >= 100}
                        onClick={() => addSuggestionToOrder(entry)}
                        className="min-h-[44px] shrink-0 border-teal-700 text-teal-800 hover:bg-teal-50"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Thêm dòng này vào đơn
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Alert>
          )}

          {/* Empty state when prescription has 0 items */}
          {items.length === 0 && (
            <Card className="p-6 text-center space-y-3 border-dashed border-slate-300">
              <p className="text-sm font-medium text-slate-700">
                Đơn thuốc chưa có dòng thuốc nào.
              </p>
              <p className="text-xs text-slate-500">
                Hãy bấm &ldquo;Thêm dòng thuốc&rdquo; hoặc thêm từ danh sách dòng
                OCR chưa thêm ở trên.
              </p>
            </Card>
          )}

          {/* C1 + C2: Render 100% of items without slicing or hidden overflow */}
          <div className="space-y-4">
            {items.map((item, idx) => (
              <ReviewMedicationCard
                key={item.id}
                item={item}
                index={idx}
                isGuest={isGuest}
                locked={locked}
                isManualOrigin={!itemToSuggestion[item.id]}
                suggestion={itemToSuggestion[item.id]}
                searchResults={search[item.id]}
                searching={searchingId === item.id}
                onEdit={edit}
                onRemove={removeItem}
                onSearchCatalog={findCatalog}
                onClearSearch={clearSearch}
                onChooseCandidate={chooseCandidate}
              />
            ))}
          </div>

          {/* C2: Save Draft + Save & Confirm + Analyze Panel */}
          <Card className="p-5 space-y-4 border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck
                    className="h-5 w-5 text-teal-700"
                    aria-hidden="true"
                  />
                  Lưu và xác nhận đơn thuốc
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  Bước 1: Rà soát thuốc → Bước 2: Lưu &amp; Xác nhận đơn → Bước
                  3: Phân tích tương tác.
                </p>
              </div>
              <Badge tone={confirmed ? "success" : "warning"}>
                {confirmed
                  ? `Sẵn sàng phân tích (Rev #${rx.revision})`
                  : dirty
                    ? "Có chỉnh sửa chưa lưu"
                    : "Chờ xác nhận"}
              </Badge>
            </div>

            <Checkbox
              label="Tôi đã đối chiếu toàn bộ dòng thuốc với đơn gốc."
              description="Bắt buộc tích trước khi Lưu & Xác nhận đơn. Nếu vừa chỉnh sửa, hệ thống sẽ tự động lưu bản nháp mới rồi xác nhận ngay."
              checked={reviewed}
              disabled={locked || items.length === 0 || confirmed}
              onChange={(e) => setReviewed(e.target.checked)}
            />

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                disabled={locked || !dirty}
                isLoading={busyAction === "save"}
                onClick={() => run("save")}
                className="min-h-[44px]"
              >
                Lưu bản nháp
              </Button>
              <Button
                variant="primary"
                disabled={!canConfirm}
                isLoading={busyAction === "confirm"}
                onClick={() => run("confirm")}
                className="min-h-[44px]"
              >
                Lưu &amp; Xác nhận đơn
              </Button>
            </div>

            {!isGuest && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Thuốc đang dùng từ hồ sơ này (tùy chọn)
                </h3>
                {medNote && (
                  <p className="text-xs text-amber-800">{medNote}</p>
                )}
                {meds.length > 0 ? (
                  <div className="space-y-2">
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
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Không có thuốc đang dùng được trả về.
                  </p>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 space-y-3">
              <Checkbox
                label="Tôi hiểu đây là sàng lọc ứng viên chưa xác minh lâm sàng, không thay đổi điều trị dựa trên kết quả."
                checked={ack}
                disabled={locked}
                onChange={(e) => setAck(e.target.checked)}
              />
              <Button
                variant="secondary"
                isLoading={busyAction === "analyze"}
                disabled={!confirmed || !ack || locked}
                onClick={() => run("analyze")}
                className="min-h-[44px]"
              >
                Phân tích đơn thuốc
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* Image Lightbox Modal for clear visual inspection */}
      {rx.imageUrl && (
        <Modal
          open={imageModalOpen}
          title="Ảnh đơn thuốc gốc"
          onClose={() => setImageModalOpen(false)}
          maxWidthClass="max-w-4xl"
        >
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-2 max-h-[75vh] overflow-auto">
            <Image
              width={1200}
              height={900}
              unoptimized
              src={rx.imageUrl}
              alt="Ảnh đơn thuốc phóng to"
              className="w-full h-auto object-contain rounded-lg"
            />
          </div>
        </Modal>
      )}
    </div>
  );
}
