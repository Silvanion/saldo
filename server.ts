import express, { Request, Response, NextFunction } from "express";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";
import { getCspDirectives } from "./src/server/csp";
import helmet from "helmet";
import cors from "cors";
import compression from "compression";
import rateLimit from "express-rate-limit";

// Aplikacja desktopowa nie czyta .env: katalog roboczy bywa dowolny, np. folder pobranych plików.
if (process.env.IS_ELECTRON !== "true") dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);

export async function startServer(customPort?: number) {
  const app = express();
  const actualPort = customPort || PORT;

  // Security Middleware
  app.set("trust proxy", 1); // For express-rate-limit to work correctly behind proxy
  if (process.env.NODE_ENV === "production" && !process.env.ALLOWED_ORIGINS && process.env.IS_ELECTRON !== "true") {
    console.error("ALLOWED_ORIGINS environment variable missing in production");
    process.exit(1);
  }

  // Health check endpoint
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Helmet z CSP tylko dla własnych zasobów (Saldo nie ładuje skryptów ani ramek z zewnątrz)
  app.use(helmet({
    contentSecurityPolicy: process.env.NODE_ENV === "production" ? {
      directives: getCspDirectives(process.env.IS_ELECTRON === "true")
    } : false,
    crossOriginOpenerPolicy: { policy: "same-origin" },
    crossOriginEmbedderPolicy: false
  }));

  // CORS configuration
  const allowedOrigins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  const electronAllowedOrigins = new Set([
    `http://localhost:${actualPort}`,
    `http://127.0.0.1:${actualPort}`,
  ]);

  app.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like health checks, same-origin, curl)
      if (!origin) {
        return callback(null, true);
      }
      if (process.env.IS_ELECTRON === "true") {
        if (electronAllowedOrigins.has(origin)) {
          return callback(null, true);
        }
        console.warn(`CORS blocked request from origin: ${origin}`);
        return callback(null, false);
      }
      if (process.env.NODE_ENV === "production" && allowedOrigins.length > 0) {
        if (allowedOrigins.includes(origin) || allowedOrigins.includes("*")) {
          return callback(null, true);
        }
        console.warn(`CORS blocked request from origin: ${origin}`);
        return callback(null, false);
      }
      return callback(null, true);
    }
  }));

  // Global Rate Limiting (API routes only)
  const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // Limit each IP to 1000 requests per windowMs
    message: "Too many requests from this IP, please try again later",
    standardHeaders: true,
    legacyHeaders: false,
    validate: { xForwardedForHeader: false, trustProxy: false }
  });
  app.use("/api", globalLimiter);

  app.use(express.json({ limit: "2mb" }));
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Production static files: in bundled CJS dist/server.cjs, __dirname is the dist directory.
    // Fall back to process.cwd()/dist if running outside the dist directory.
    const distPath = fs.existsSync(path.join(__dirname, "index.html"))
      ? __dirname
      : path.join(process.cwd(), "dist");
    // Kompresja odpowiedzi (gzip/deflate) dla samodzielnego hostingu — hosting statyczny zwykle robi to sam (PERF-04).
    app.use(compression());
    app.use(express.static(distPath));
    app.get(/.*/, (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  // Global Error Handler
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    console.error("Unhandled Server Error:", process.env.NODE_ENV === "production" ? err.message : err.stack);
    const statusCode = err.status || 500;
    const message = process.env.NODE_ENV === "production" 
      ? "Wewnętrzny błąd serwera. Spróbuj ponownie później." 
      : err.message || "Błąd wewnętrzny.";
    
    res.status(statusCode).json({
      error: message
    });
  });

  return new Promise((resolve, reject) => {
    // Desktop: loopback only — binding 0.0.0.0 exposed the local API to the
    // LAN and triggered the macOS firewall "accept incoming connections?"
    // prompt on every launch of an unsigned build.
    const host = process.env.IS_ELECTRON === "true" ? "127.0.0.1" : "0.0.0.0";
    const server = app.listen(actualPort, host, () => {
      console.log(`Server running on http://${host}:${actualPort}`);
      resolve(server);
    });
    server.on('error', reject);
  });
}

if (process.env.IS_ELECTRON !== "true") {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
  });
}
