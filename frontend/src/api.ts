import { apiBase, defaultError } from "./constants";
import { paths } from "./routes";
import type { SignInResult } from "./types";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Short-lived access token, kept only in memory. The refresh token is an httpOnly cookie. */
let accessToken: string | null = null;
let refreshing: Promise<boolean> | null = null;

/** Gets a new access token with the refresh cookie. Parallel callers share one request (tokens rotate). */
function refreshAccessToken() {
  refreshing ??= fetch(`${apiBase}/token/refresh`, { method: "POST", credentials: "same-origin" })
    .then(async (response) => {
      accessToken = response.ok ? (await response.json()).accessToken : null;
      return response.ok;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

function send(method: string, path: string, body?: unknown) {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(apiBase + path, {
    method,
    credentials: "same-origin",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

/** JSON request to the backend. Throws ApiError with the server's message on failure. */
export async function api<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  let response = await send(method, path, body);
  // Missing or expired access token: refresh once and retry.
  if (response.status === 401 && response.headers.has("WWW-Authenticate") && await refreshAccessToken()) {
    response = await send(method, path, body);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(response.status, data.error ?? defaultError);
  return data as T;
}

/** Every login ends here: either the profile or the second-factor step. */
export function afterSignIn(result: SignInResult) {
  if ("accessToken" in result) accessToken = result.accessToken;
  location.replace("twoFactorRequired" in result ? paths.twoFactor : paths.profile);
}

export function errorMessage(failure: unknown) {
  if (failure instanceof Error && failure.name === "NotAllowedError") return "Действие с ключом доступа отменено.";
  if (failure instanceof Error && failure.name === "SecurityError") {
    return "Ключи доступа работают только по адресу http://localhost:8088 или по HTTPS.";
  }
  if (failure instanceof Error && failure.name === "InvalidStateError") return "Этот ключ доступа уже зарегистрирован.";
  return failure instanceof Error ? failure.message : defaultError;
}
