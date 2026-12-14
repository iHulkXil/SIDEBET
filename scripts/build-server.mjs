import path from "node:path";
import { build as esbuild } from "esbuild";

const rootDir = process.cwd();

async function buildServer() {
  await esbuild({
    entryPoints: [path.resolve(rootDir, "server.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    sourcemap: true,
    outfile: path.resolve(rootDir, "dist/server.cjs"),
    external: [
      "vite",
      "esbuild",
      "fsevents",
      "*.node",
      "pg-native",
      "bufferutil",
      "utf-8-validate",
      "pino-pretty",
      "lightningcss",
      "@tailwindcss/*",
      "tsx",
    ],
  });
}

buildServer().catch((err) => {
  console.error("Failed to build server.cjs:", err);
  process.exit(1);
});
