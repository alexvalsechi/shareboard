export const storage = {
  get<T>(key: string, fallback: T): T {
    try {
      return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};
export function uid() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export interface RecentBoard {
  code: string;
  title: string;
  visited: number;
}
export function rememberBoard(code: string, title: string) {
  const recent = storage.get<RecentBoard[]>("shareboard:recent", []);
  storage.set(
    "shareboard:recent",
    [
      { code, title, visited: Date.now() },
      ...recent.filter((b) => b.code !== code),
    ].slice(0, 6),
  );
}
export const serverUrl = (import.meta.env.VITE_SERVER_URL || "").replace(
  /\/$/,
  "",
);
export function boardUrl(code: string, viewer = false) {
  const url = new URL(location.href);
  url.hash = `${code}${viewer ? "?view" : ""}`;
  return url.href;
}
