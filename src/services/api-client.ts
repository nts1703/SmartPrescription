﻿export class ApiClientError extends Error {
  status: number;
  code: string;
  requiresReconfirmation?: boolean;
  requiresReload?: boolean;

  constructor(options: {
    status: number;
    code: string;
    message: string;
    requiresReconfirmation?: boolean;
    requiresReload?: boolean;
  }) {
    super(options.message);
    this.name = "ApiClientError";
    this.status = options.status;
    this.code = options.code;
    this.requiresReconfirmation = options.requiresReconfirmation;
    this.requiresReload = options.requiresReload;
  }
}

export function isMockApiEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_USE_MOCK_API;
  // Mac dinh true khi Backend API routes chua hop nhat tren nhanh frontend
  if (flag === undefined || flag === "") return true;
  return flag.toLowerCase() === "true";
}

export function mapHttpStatusToError(status: number, serverMessage?: string): ApiClientError {
  switch (status) {
    case 400:
      return new ApiClientError({
        status,
        code: "BAD_REQUEST",
        message: serverMessage || "Dữ liệu gửi lên chưa hợp lệ. Vui lòng kiểm tra lại các trường thông tin.",
      });
    case 401:
      return new ApiClientError({
        status,
        code: "UNAUTHORIZED",
        message: serverMessage || "Phiên đăng nhập hoặc phiên khách đã hết hạn. Vui lòng đăng nhập lại hoặc bắt đầu phiên mới.",
      });
    case 403:
      return new ApiClientError({
        status,
        code: "FORBIDDEN",
        message: serverMessage || "Bạn không có quyền truy cập chức năng hoặc tài nguyên này.",
      });
    case 404:
      return new ApiClientError({
        status,
        code: "NOT_FOUND",
        message: serverMessage || "Không tìm thấy dữ liệu yêu cầu.",
      });
    case 409:
      return new ApiClientError({
        status,
        code: "REVISION_CONFLICT",
        message:
          serverMessage ||
          "Phiên bản đơn thuốc đã thay đổi hoặc cần xác nhận lại trước khi phân tích. Vui lòng tải lại dữ liệu và xác nhận đơn.",
        requiresReconfirmation: true,
        requiresReload: true,
      });
    case 413:
      return new ApiClientError({
        status,
        code: "PAYLOAD_TOO_LARGE",
        message: serverMessage || "Dung lượng ảnh vượt quá giới hạn cho phép.",
      });
    case 415:
      return new ApiClientError({
        status,
        code: "UNSUPPORTED_MEDIA_TYPE",
        message: serverMessage || "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận JPG, PNG hoặc WEBP.",
      });

      case 422:
        return new ApiClientError({
        status,
        code: "UNPROCESSABLE_ENTITY",
        message:
          serverMessage ||
          "Ảnh hoặc dữ liệu chưa đáp ứng yêu cầu xử lý. Vui lòng kiểm tra và thử lại.",
   });

    case 429:
      return new ApiClientError({
        status,
        code: "TOO_MANY_REQUESTS",
        message: serverMessage || "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít phút.",
      });
    case 503:
      return new ApiClientError({
        status,
        code: "SERVICE_UNAVAILABLE",
        message: serverMessage || "Dịch vụ tạm thời bảo trì hoặc quá tải. Vui lòng thử lại sau.",
      });
    default:
      return new ApiClientError({
        status: status || 500,
        code: "INTERNAL_SERVER_ERROR",
        message: serverMessage || "Đã xảy ra lỗi hệ thống phía máy chủ. Vui lòng thử lại sau.",
      });
  }
}

export async function apiRequest<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });

  if (!response.ok) {
    let serverMessage: string | undefined;
    try {
      const body = await response.json();
      serverMessage = body?.message || body?.error;
    } catch {
      // bo qua neu response khong phai JSON
    }
    throw mapHttpStatusToError(response.status, serverMessage);
  }

  return (await response.json()) as T;
}
