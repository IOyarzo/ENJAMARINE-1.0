const ACCESS = "enjamarine.access";
const REFRESH = "enjamarine.refresh";

export function getAccess() {
  return localStorage.getItem(ACCESS);
}

export function setTokens(access: string, refresh: string) {
  localStorage.setItem(ACCESS, access);
  localStorage.setItem(REFRESH, refresh);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
}

async function refreshAccess() {
  const refresh = localStorage.getItem(REFRESH);
  if (!refresh) return null;
  const response = await fetch("/api/auth/refresh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
  });
  if (!response.ok) {
    clearTokens();
    return null;
  }
  const data = await response.json();
  localStorage.setItem(ACCESS, data.access);
  if (data.refresh) localStorage.setItem(REFRESH, data.refresh);
  return data.access as string;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getAccess();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let response = await fetch(path, { ...options, headers });
  if (response.status === 401 && localStorage.getItem(REFRESH)) {
    const next = await refreshAccess();
    if (next) {
      headers.set("Authorization", `Bearer ${next}`);
      response = await fetch(path, { ...options, headers });
    }
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const detail = payload.detail || payload.non_field_errors?.[0] || Object.values(payload).flat?.()?.[0];
    throw new Error(typeof detail === "string" ? detail : "No se pudo completar la operación.");
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function listResults<T>(payload: T[] | { results: T[] }) {
  return Array.isArray(payload) ? payload : payload.results;
}

export async function apiList<T>(path: string) {
  const join = path.includes("?") ? "&" : "?";
  const payload = await api<T[] | { results: T[] }>(`${path}${join}page_size=200`);
  return listResults(payload);
}
