import { ApiClientError, mapHttpStatusToError } from "../api-client";
export async function live<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (typeof init.body === "string" && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const res = await fetch(url, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });
  const body = await res.json().catch(() => null);
  if (
    !res.ok ||
    body?.ok !== true ||
    !Object.prototype.hasOwnProperty.call(body, "data")
  ) {
    const error = mapHttpStatusToError(
      res.ok ? 502 : res.status,
      typeof body?.error?.message === "string" ? body.error.message : undefined,
    );
    if (typeof body?.error?.code === "string") error.code = body.error.code;
    throw error;
  }
  return body.data as T;
}
export const json = (method: string, data: unknown): RequestInit => ({
  method,
  body: JSON.stringify(data),
});
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "Không thể xử lý yêu cầu.";
export const isStatus = (e: unknown, n: number) =>
  e instanceof ApiClientError && e.status === n;
export const api = <T>(data: T) => ({ sourceMode: "API" as const, data });
export type User = {
  id: string;
  name: string | null;
  email: string;
  role: "USER" | "ADMIN";
};
export type Profile = {
  id: string;
  name: string;
  relation: string | null;
  birthDate: string | null;
  prescriptionCount?: number;
  activeMedicationCount?: number;
  recentRiskLevel?: string | null;
};
export type Consent = {
  version: string;
  termsAccepted: boolean;
  imageStorageAccepted: boolean;
};
export type Guest = {
  status: string;
  expiresAt: string | null;
  idleExpiresAt: string | null;
  requiredConsentVersion: string;
  consentAccepted: boolean;
};
export const me = () => live<User>("/api/me");
export const profiles = () => live<Profile[]>("/api/profiles");
export const consents = () => live<Consent>("/api/me/consents");
export const consent = (
  c: Consent,
  type: "TERMS" | "IMAGE_STORAGE",
  accepted: boolean,
) =>
  live<Consent>(
    "/api/me/consents",
    json("POST", { consentType: type, version: c.version, accepted }),
  );
export const guest = () => live<Guest>("/api/guest/session");
export function guestMode() {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("guest") === "1"
  );
}
export function rxLink(id: string, section = "review", isGuest = guestMode()) {
  return `/prescriptions/${encodeURIComponent(id)}/${section}${isGuest ? "?guest=1" : ""}`;
}
export function rxApi(id: string = "", isGuest = guestMode()) {
  return `/api/${isGuest ? "guest/" : ""}prescriptions${id ? "/" + encodeURIComponent(id) : ""}`;
}
