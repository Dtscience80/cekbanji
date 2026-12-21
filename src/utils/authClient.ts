/**
 * Holds the session Bearer token strictly in JavaScript memory
 * (never persisted to localStorage or sessionStorage).
 */
let inMemoryToken: string | null = null;
let unauthorizedListener: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedListener(listener: (() => void) | null): void {
  unauthorizedListener = listener;
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }
  return headers;
}

export async function authFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const mergedHeaders = new Headers(init.headers ?? {});
  if (inMemoryToken && !mergedHeaders.has("Authorization")) {
    mergedHeaders.set("Authorization", `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(input, {
    ...init,
    headers: mergedHeaders,
  });

  if (response.status === 401 && inMemoryToken && unauthorizedListener) {
    unauthorizedListener();
  }

  return response;
}
