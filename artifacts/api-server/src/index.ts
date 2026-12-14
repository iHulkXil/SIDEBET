import express from "express";
import fs from "fs";
import http from "http";
import path from "path";
import app from "./app";
import { logger } from "./lib/logger";
import { attachChatWebSocket } from "./routes/chat";
import { ensureSportsbookAutoSettlerStarted } from "./lib/sportsbook-engine";

ensureSportsbookAutoSettlerStarted();

function resolveFrontendDist(): string | null {
  const candidates = [
    path.resolve(process.cwd(), "artifacts/katika-bet/dist/public"),
    path.resolve(process.cwd(), "../katika-bet/dist/public"),
    path.resolve(process.cwd(), "dist/public"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }
  return null;
}

if (process.env.NODE_ENV === "production") {
  const distDir = resolveFrontendDist();
  if (distDir) {
    logger.info({ distDir }, "Serving static frontend assets from api-server");
    app.use(express.static(distDir));
    app.get("*all", (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }
}

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const httpServer = http.createServer(app);
attachChatWebSocket(httpServer);

httpServer.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
