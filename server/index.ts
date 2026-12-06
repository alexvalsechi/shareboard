import { mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "./app.js";

if (existsSync(".env")) process.loadEnvFile();
const dataDir = resolve(process.env.DATA_DIR || "data");
mkdirSync(dataDir, { recursive: true });
const port = Number(process.env.PORT || 3001);
const origins = (
  process.env.ALLOWED_ORIGINS ||
  "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001,http://127.0.0.1:3001"
)
  .split(",")
  .map((s) => s.trim());
const server = createApp({
  database: resolve(dataDir, "shareboard.sqlite"),
  origins,
  staticDir: existsSync("dist") ? resolve("dist") : undefined,
});
server.http.listen(port, process.env.HOST || "0.0.0.0", () =>
  console.log(`Shareboard server: http://localhost:${port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    void server.close().then(() => process.exit(0));
  });
