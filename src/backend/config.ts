export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || "").replace(
  /\/$/,
  "",
);
export const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";
export const useSupabase =
  import.meta.env.VITE_BACKEND !== "node" &&
  Boolean(supabaseUrl && supabaseKey);
export const serverUrl = (import.meta.env.VITE_SERVER_URL || "").replace(
  /\/$/,
  "",
);
// Queued edits belong to a particular backend, even when room codes coincide.
export const storagePrefix = useSupabase
  ? `shareboard:${new URL(supabaseUrl).hostname}`
  : "shareboard";
