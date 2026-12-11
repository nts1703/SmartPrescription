export type BadgeTone = "info" | "warning" | "success" | "danger" | "neutral";

export function formatRelationshipLabel(value?: string | null): string {
  if (!value) return "Chưa xác định mối quan hệ";
  const normalized = value.trim().toUpperCase();
  if (normalized === "SELF") return "Bản thân";
  if (normalized === "RELATIVE" || normalized === "FAMILY") return "Người thân";
  return value;
}

export function formatMatchStatus(status?: string | null): {
  label: string;
  tone: BadgeTone;
} {
  const normalized = (status ?? "").trim().toUpperCase();
  if (normalized === "MATCHED" || normalized === "VERIFIED") {
    return { label: "Đã đối sánh", tone: "success" };
  }
  if (normalized === "CANDIDATE") {
    return { label: "Ứng viên cần kiểm tra", tone: "warning" };
  }
  if (normalized === "UNMATCHED" || normalized === "UNKNOWN") {
    return { label: "Chưa đối sánh", tone: "warning" };
  }
  return { label: "Chưa đủ dữ liệu để đánh giá", tone: "neutral" };
}

export function formatVerificationLabel(status?: string | null): {
  label: string;
  tone: BadgeTone;
} {
  const normalized = (status ?? "").trim().toUpperCase();
  if (normalized === "VERIFIED") {
    return { label: "Đã xác minh tham chiếu", tone: "success" };
  }
  if (normalized === "CANDIDATE") {
    return { label: "Mức ứng viên (cần đối chiếu)", tone: "warning" };
  }
  if (normalized === "UNKNOWN") {
    return { label: "Chưa đủ dữ liệu để đánh giá", tone: "neutral" };
  }
  return { label: "Đang cập nhật trạng thái", tone: "neutral" };
}

export function formatDraftStatus(params: {
  isConfirmed?: boolean;
  revision?: number;
  status?: string | null;
}): {
  label: string;
  versionText: string;
  tone: BadgeTone;
} {
  const rev = typeof params.revision === "number" && params.revision > 0 ? params.revision : 1;
  const versionText = "Phiên bản #" + String(rev);
  if (params.isConfirmed) {
    return {
      label: "Đã xác nhận — Sẵn sàng phân tích",
      versionText,
      tone: "success",
    };
  }
  const normalized = (params.status ?? "").trim().toUpperCase();
  if (normalized === "DRAFT" || !params.isConfirmed) {
    return {
      label: rev > 1 ? "Bản nháp đã chỉnh sửa — Cần xác nhận lại" : "Bản nháp — Chưa xác nhận",
      versionText,
      tone: "warning",
    };
  }
  return {
    label: "Bản nháp — Chưa xác nhận",
    versionText,
    tone: "warning",
  };
}

export function formatSessionModeLabel(mode?: string | null): string {
  const normalized = (mode ?? "").trim().toUpperCase();
  if (!normalized || normalized.includes("MOCK") || normalized.includes("GUEST")) {
    return "Phiên mô phỏng / Chưa đăng nhập";
  }
  return "Phiên đã đăng nhập";
}

export function toFriendlyVietnameseError(
  error: unknown,
  fallback = "Không thể xử lý yêu cầu lúc này. Vui lòng thử lại."
): string {
  if (!error) return fallback;
  const rawMessage =
    typeof error === "string"
      ? error
      : error instanceof Error
        ? error.message
        : typeof (error as { message?: unknown }).message === "string"
          ? String((error as { message?: unknown }).message)
          : "";

  const lower = rawMessage.toLowerCase();
  if (lower.includes("409") || lower.includes("conflict") || lower.includes("revision")) {
    return "Thông tin đơn thuốc đã thay đổi phiên bản. Vui lòng rà soát và xác nhận lại trước khi phân tích.";
  }
  if (lower.includes("network") || lower.includes("fetch") || lower.includes("failed to fetch")) {
    return "Không thể kết nối tới máy chủ. Vui lòng kiểm tra đường truyền mạng và thử lại.";
  }
  if (lower.includes("401") || lower.includes("unauthorized")) {
    return "Phiên làm việc chưa được xác thực hoặc đã hết hạn. Vui lòng đăng nhập lại.";
  }
  if (lower.includes("403") || lower.includes("forbidden")) {
    return "Tài khoản hiện tại không có quyền thực hiện thao tác này.";
  }
  if (lower.includes("404") || lower.includes("not found")) {
    return "Không tìm thấy dữ liệu yêu cầu hoặc bản ghi đã được cập nhật.";
  }
  if (lower.includes("500") || lower.includes("502") || lower.includes("503") || lower.includes("service")) {
    return "Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau ít phút.";
  }

  const cleaned = rawMessage
    .replace(/error\s*[#:]?\s*\d+/gi, "")
    .replace(/status\s*code\s*\d+/gi, "")
    .trim();

  const hasVietnamese = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(
    cleaned
  );
  return hasVietnamese && cleaned.length <= 180 ? cleaned : fallback;
}