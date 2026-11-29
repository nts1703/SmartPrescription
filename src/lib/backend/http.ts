import { ZodError } from 'zod';
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const headers = { 'Cache-Control': 'no-store' };
export function ok<T>(data: T, status = 200) { return Response.json({ ok: true, data }, { status, headers }); }
export async function endpoint(action: () => Promise<Response>) {
  try { return await action(); } catch (error) {
    if (error instanceof ApiError) return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status, headers });
    if (error instanceof ZodError) return Response.json({ ok: false, error: { code: 'VALIDATION_ERROR', message: 'Dữ liệu không hợp lệ', fields: error.issues.map(i => ({ path: i.path.join('.'), message: i.message })) } }, { status: 400, headers });
    // Do not log credentials, raw request, query parameters or driver connection details.
    console.error('[backend] request failed', error instanceof Error ? error.name : 'UnknownError');
    return Response.json({ ok: false, error: { code: 'INTERNAL_ERROR', message: 'Không thể xử lý yêu cầu' } }, { status: 500, headers });
  }
}
export async function readJson(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new ApiError(415, 'UNSUPPORTED_TYPE', 'Yêu cầu JSON');
  const origin = request.headers.get('origin');
  if (origin && origin !== expectedRequestOrigin(request)) throw new ApiError(403, 'ORIGIN_DENIED', 'Nguồn yêu cầu không hợp lệ');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'INVALID_JSON', 'Thiếu nội dung');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let length = 0, text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 8192) { await reader.cancel(); throw new ApiError(413, 'BODY_TOO_LARGE', 'Nội dung quá lớn'); }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (e) { if (e instanceof ApiError) throw e; throw new ApiError(400, 'INVALID_JSON', 'JSON không hợp lệ'); }
  finally { reader.releaseLock(); }
}


export function expectedRequestOrigin(request: Request): string {
  const configured = process.env.AUTH_URL;

  if (configured) {
    try {
      const url = new URL(configured);

      if (
        url.protocol !== 'http:' &&
        url.protocol !== 'https:'
      ) {
        throw new Error('Invalid protocol');
      }

      return url.origin;

    } catch {
      throw new ApiError(
        503,
        'ORIGIN_CONFIG_ERROR',
        'Invalid server origin configuration'
      );
    }
  }

  return new URL(request.url).origin;
}
