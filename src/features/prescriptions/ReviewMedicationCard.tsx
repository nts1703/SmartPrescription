"use client";

import { useId, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  FileText,
  PenLine,
  Search,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import {
  dedupeCandidates,
  type Candidate,
  type Item,
  type OcrSuggestion,
  type Usage,
} from "@/services/frontend/rx-live";
import type { DrugSummary } from "@/services/frontend/types";

export interface ReviewMedicationCardProps {
  item: Item;
  index: number;
  isGuest: boolean;
  locked: boolean;
  isManualOrigin: boolean;
  suggestion?: OcrSuggestion;
  searchResults?: DrugSummary[];
  searching?: boolean;
  onEdit: (id: string, part: Partial<Item>) => void;
  onRemove: (id: string) => void;
  onSearchCatalog: (item: Item) => void;
  onClearSearch: (id: string) => void;
  onChooseCandidate: (
    item: Item,
    candidate: Pick<Candidate, "id" | "name">,
  ) => void;
}

function isEmptyValue(val: string | number | null | undefined): boolean {
  return val === null || val === undefined || String(val).trim() === "";
}

export function ReviewMedicationCard({
  item,
  index,
  isGuest,
  locked,
  isManualOrigin,
  suggestion,
  searchResults,
  searching = false,
  onEdit,
  onRemove,
  onSearchCatalog,
  onClearSearch,
  onChooseCandidate,
}: ReviewMedicationCardProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [changeOcrOpen, setChangeOcrOpen] = useState(false);
  const detailsId = useId();

  const candidates = suggestion
    ? dedupeCandidates(suggestion.candidates ?? [], 3)
    : [];

  const secondaryValues = [
    item.dosageForm,
    item.route,
    item.durationDays,
    item.quantity,
    item.quantityUnit,
    ...(!isGuest && item.usageStatus !== "UNKNOWN" ? [item.usageStatus] : []),
  ];
  const filledSecondaryCount = secondaryValues.filter(
    (v) => !isEmptyValue(v),
  ).length;
  const totalSecondaryCount = isGuest ? 5 : 6;

  const strengthText = item.strengthText ?? "";
  const showWrappedStrengthPreview =
    strengthText.trim().length > 18 || strengthText.includes("+");

  return (
    <Card
      className={`overflow-hidden border transition-colors ${
        item.drugId
          ? "border-emerald-200/90 border-l-4 border-l-teal-700"
          : "border-slate-200 border-l-4 border-l-slate-300"
      }`}
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Card header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-teal-700 px-2 text-xs font-bold text-white">
              #{index + 1}
            </span>
            <h3 className="text-base font-bold text-slate-900 truncate max-w-[220px] sm:max-w-xs">
              {item.drugName.trim() || `Thuốc #${index + 1}`}
            </h3>
            {item.drugId ? (
              <Badge tone="success">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Đã đối sánh danh mục
              </Badge>
            ) : (
              <Badge tone="neutral">
                <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
                Chưa đối sánh
              </Badge>
            )}
            <Badge tone={isManualOrigin ? "info" : "neutral"}>
              {isManualOrigin ? (
                <>
                  <PenLine className="h-3 w-3" aria-hidden="true" />
                  Thêm thủ công
                </>
              ) : (
                <>
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  Từ OCR
                </>
              )}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={locked}
            aria-label={`Xóa dòng thuốc #${index + 1}`}
            className="min-h-[44px] text-red-700 hover:bg-red-50 hover:text-red-800"
            onClick={() => onRemove(item.id)}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            Xóa dòng
          </Button>
        </div>

        {/* Always-visible raw OCR evidence */}
        {item.drugNameRaw && (
          <div className="flex min-w-0 items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
            <span className="shrink-0 font-semibold text-slate-700">OCR gốc:</span>
            <span className="min-w-0 truncate" title={item.drugNameRaw}>
              {item.drugNameRaw}
            </span>
          </div>
        )}

        {!isGuest && (
          <div className="max-w-sm rounded-lg bg-teal-50/70 px-3 py-2">
            <Select
              label="Trạng thái sử dụng"
              disabled={locked}
              value={item.usageStatus}
              onChange={(e) => onEdit(item.id, { usageStatus: e.target.value as Usage })}
              options={[
                { value: "UNKNOWN", label: "Chưa rõ" },
                { value: "ACTIVE", label: "Đang dùng" },
                { value: "STOPPED", label: "Đã ngừng" },
                { value: "COMPLETED", label: "Đã hoàn thành" },
              ]}
            />
          </div>
        )}

        {/* Primary clinical fields: Name + Strength */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
          <div className="md:col-span-7 space-y-2 min-w-0">
            <Input
              label="Tên thuốc / tên tìm kiếm"
              placeholder="Chưa ghi nhận"
              value={item.drugName}
              disabled={locked}
              neutralEmpty={isEmptyValue(item.drugName)}
              onChange={(e) =>
                onEdit(item.id, {
                  drugName: e.target.value,
                  drugId: null,
                  matchStatus: "UNMATCHED",
                })
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={locked || !item.drugName.trim() || searching}
                isLoading={searching}
                className="min-h-9 px-3"
                onClick={() => onSearchCatalog(item)}
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                Tìm trong danh mục
              </Button>
            </div>
            {item.drugId && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-900">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Đã chọn thuốc trong danh mục
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={locked}
                  className="min-h-8 px-2 text-xs text-teal-900"
                  onClick={() => setChangeOcrOpen((open) => !open)}
                >
                  {changeOcrOpen ? "Đóng lựa chọn" : "Đổi thuốc khác"}
                </Button>
              </div>
            )}
          </div>

          <div className="md:col-span-5 space-y-1.5 min-w-0">
            <Input
              label="Hàm lượng"
              placeholder="Chưa ghi nhận"
              value={strengthText}
              disabled={locked}
              neutralEmpty={isEmptyValue(item.strengthText)}
              onChange={(e) =>
                onEdit(item.id, { strengthText: e.target.value || null })
              }
            />
            {showWrappedStrengthPreview && (
              <div className="rounded-lg bg-teal-50/70 border border-teal-200/80 px-2.5 py-1.5 text-xs text-teal-950 break-words whitespace-normal leading-relaxed">
                <span className="font-semibold">Hàm lượng đầy đủ: </span>
                {strengthText}
              </div>
            )}
          </div>
        </div>

        {/* OCR Candidates (max 3, deduped) & Catalog Search Results */}
        {((candidates.length > 0 && (!item.drugId || changeOcrOpen)) || searchResults !== undefined) && (
          <div className="space-y-2 rounded-xl bg-slate-50/80 border border-slate-200/80 p-3">
            {candidates.length > 0 && (!item.drugId || changeOcrOpen) && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-700">
                  Ứng viên gợi ý từ OCR (tối đa 3 — bấm để đối sánh):
                </p>
                <div className="grid grid-cols-1 gap-1.5">
                  {candidates.map((c, j) => {
                    const selected = item.drugId === c.id;
                    return (
                      <button
                        type="button"
                        key={`${c.id}-${c.registrationNumber ?? "none"}-${j}`}
                        disabled={locked}
                        onClick={() => { onChooseCandidate(item, c); setChangeOcrOpen(false); }}
                        className={`w-full min-h-[44px] text-left rounded-lg border px-3 py-2 text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50 ${
                          selected
                            ? "bg-teal-50 border-teal-600 text-teal-950 ring-1 ring-teal-600"
                            : "bg-white border-slate-200 text-slate-800 hover:border-teal-400 hover:bg-teal-50/40"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold break-words">
                            {c.name}
                          </span>
                          {selected && (
                            <Badge tone="success">Đang chọn</Badge>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 break-words whitespace-normal">
                          Hàm lượng: {c.strengthText ?? "Chưa ghi nhận"} · SĐK:{" "}
                          {c.registrationNumber ?? "Chưa ghi nhận"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {searchResults !== undefined && (
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Kết quả tìm kiếm danh mục ({searchResults.length}):
                  </p>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => onClearSearch(item.id)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                  >
                    Ẩn kết quả
                  </button>
                </div>
                {searchResults.length === 0 ? (
                  <p className="text-xs text-slate-600 bg-white border border-dashed border-slate-300 rounded-lg px-3 py-2">
                    Không tìm thấy kết quả phù hợp.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
                    {searchResults.map((c) => {
                      const selected = item.drugId === c.id;
                      return (
                        <button
                          type="button"
                          key={c.id}
                          disabled={locked}
                          onClick={() => { onChooseCandidate(item, c); setChangeOcrOpen(false); }}
                          className={`w-full min-h-[44px] text-left rounded-lg border px-3 py-2 text-xs sm:text-sm transition-colors cursor-pointer disabled:opacity-50 ${
                            selected
                              ? "bg-teal-50 border-teal-600 text-teal-950 ring-1 ring-teal-600"
                              : "bg-white border-slate-200 text-slate-800 hover:border-teal-400 hover:bg-teal-50/40"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold break-words">
                              {c.name}
                            </span>
                            {selected && (
                              <Badge tone="success">Đang chọn</Badge>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-600 break-words whitespace-normal">
                            {c.strength || "Chưa rõ hàm lượng"} · SĐK:{" "}
                            {c.registrationNumber || "Chưa rõ"} ·{" "}
                            {c.manufacturer || "Chưa rõ NSX"}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Primary dosage & usage row */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Input
            label="Liều mỗi lần (số)"
            placeholder="Chưa ghi nhận"
            disabled={locked}
            value={item.dosePerIntake ?? ""}
            neutralEmpty={isEmptyValue(item.dosePerIntake)}
            onChange={(e) =>
              onEdit(item.id, { dosePerIntake: e.target.value || null })
            }
          />
          <Input
            label="Đơn vị liều"
            placeholder="Chưa ghi nhận"
            disabled={locked}
            value={item.doseUnit ?? ""}
            neutralEmpty={isEmptyValue(item.doseUnit)}
            onChange={(e) =>
              onEdit(item.id, { doseUnit: e.target.value || null })
            }
          />
          <Input
            label="Số lần/ngày (số)"
            placeholder="Chưa ghi nhận"
            disabled={locked}
            value={item.frequencyPerDay ?? ""}
            neutralEmpty={isEmptyValue(item.frequencyPerDay)}
            onChange={(e) =>
              onEdit(item.id, { frequencyPerDay: e.target.value || null })
            }
          />
        </div>

        <Input
          label="Cách dùng / Liều dùng"
          placeholder="Chưa ghi nhận"
          disabled={locked}
          value={item.usageText ?? ""}
          neutralEmpty={isEmptyValue(item.usageText)}
          onChange={(e) =>
            onEdit(item.id, { usageText: e.target.value || null })
          }
        />

        {/* Secondary details accordion */}
        <div className="pt-1 border-t border-slate-100">
          <button
            type="button"
            aria-expanded={detailsOpen}
            aria-controls={detailsId}
            onClick={() => setDetailsOpen((prev) => !prev)}
            className="w-full min-h-[44px] flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 transition-colors cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              {detailsOpen ? (
                <ChevronUp className="h-4 w-4 text-teal-700" aria-hidden="true" />
              ) : (
                <ChevronDown
                  className="h-4 w-4 text-teal-700"
                  aria-hidden="true"
                />
              )}
              {detailsOpen ? "Thu gọn chi tiết" : "Xem thêm chi tiết"}
            </span>
            <Badge tone={filledSecondaryCount > 0 ? "info" : "neutral"}>
              {filledSecondaryCount > 0
                ? `${filledSecondaryCount}/${totalSecondaryCount} trường có dữ liệu`
                : "Chưa ghi nhận thêm"}
            </Badge>
          </button>

          {detailsOpen && (
            <div
              id={detailsId}
              className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1"
            >
              <Input
                label="Dạng bào chế"
                placeholder="Chưa ghi nhận"
                disabled={locked}
                value={item.dosageForm ?? ""}
                neutralEmpty={isEmptyValue(item.dosageForm)}
                onChange={(e) =>
                  onEdit(item.id, { dosageForm: e.target.value || null })
                }
              />
              <Input
                label="Đường dùng"
                placeholder="Chưa ghi nhận"
                disabled={locked}
                value={item.route ?? ""}
                neutralEmpty={isEmptyValue(item.route)}
                onChange={(e) =>
                  onEdit(item.id, { route: e.target.value || null })
                }
              />
              <Input
                label="Số ngày dùng"
                type="number"
                min={1}
                max={3650}
                step={1}
                placeholder="Chưa ghi nhận"
                value={item.durationDays ?? ""}
                disabled={locked}
                neutralEmpty={isEmptyValue(item.durationDays)}
                onChange={(e) =>
                  onEdit(item.id, {
                    durationDays: e.target.value
                      ? Number(e.target.value)
                      : null,
                  })
                }
              />
              <Input
                label="Số lượng cấp (số)"
                placeholder="Chưa ghi nhận"
                disabled={locked}
                value={item.quantity ?? ""}
                neutralEmpty={isEmptyValue(item.quantity)}
                onChange={(e) =>
                  onEdit(item.id, { quantity: e.target.value || null })
                }
              />
              <Input
                label="Đơn vị số lượng"
                placeholder="Chưa ghi nhận"
                disabled={locked}
                value={item.quantityUnit ?? ""}
                neutralEmpty={isEmptyValue(item.quantityUnit)}
                onChange={(e) =>
                  onEdit(item.id, { quantityUnit: e.target.value || null })
                }
              />
              {!isGuest && (
                <Select
                  label="Trạng thái sử dụng do người dùng xác nhận"
                  disabled={locked}
                  value={item.usageStatus}
                  className={
                    item.usageStatus === "UNKNOWN"
                      ? "bg-slate-50 border-dashed border-slate-300"
                      : "bg-white border-solid border-slate-300"
                  }
                  onChange={(e) =>
                    onEdit(item.id, { usageStatus: e.target.value as Usage })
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
          )}
        </div>
      </div>
    </Card>
  );
}
