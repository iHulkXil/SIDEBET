import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import apiApp from "./artifacts/api-server/src/app";
import { attachChatWebSocket } from "./artifacts/api-server/src/routes/chat";

const currentDir =
  typeof __dirname !== "undefined"
    ? __dirname
    : process.cwd();

function resolveDistPath(): string {
  const candidates = [
    path.resolve(process.cwd(), "artifacts/katika-bet/dist/public"),
    path.resolve(currentDir, "../artifacts/katika-bet/dist/public"),
    path.resolve(currentDir, "artifacts/katika-bet/dist/public"),
    path.resolve(currentDir, "public"),
    path.resolve(process.cwd(), "dist/public"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.existsSync(path.join(candidate, "index.html"))) {
      return candidate;
    }
  }
  return path.resolve(process.cwd(), "artifacts/katika-bet/dist/public");
}

async function startServer() {
  const app = express();
  const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  // Mount the Express API app
  app.use(apiApp);

  // Vite integration
  if (process.env.NODE_ENV !== "production") {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        configFile: path.resolve(currentDir, "artifacts/katika-bet/vite.config.ts"),
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      });
      viteMiddleware = vite.middlewares;
      return vite.middlewares;
    })().catch((err) => {
      console.error("Failed to initialize Vite dev middleware:", err);
      throw err;
    });

    app.use(async (req, res, next) => {
      try {
        const mw = viteMiddleware ?? (await viteReadyPromise);
        mw(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distPath = resolveDistPath();
    console.log(`Serving static files from ${distPath}`);
    app.use(
      "/assets",
      express.static(path.resolve(distPath, "assets"), {
        immutable: true,
        maxAge: "1y",
        fallthrough: true,
      }),
    );
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
            res.setHeader("Pragma", "no-cache");
          }
        },
      }),
    );
    app.get("*all", (req, res) => {
      if (
        req.path.startsWith("/assets/") ||
        req.path.startsWith("/models/") ||
        /\.[a-zA-Z0-9]{1,8}$/.test(req.path)
      ) {
        res.status(404).end();
        return;
      }
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      res.setHeader("Pragma", "no-cache");
      res.sendFile(path.resolve(distPath, "index.html"));
    });
  }

  const httpServer = http.createServer(app);
  attachChatWebSocket(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Katika.Bet server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start Katika.Bet server:", err);
  process.exit(1);
});
