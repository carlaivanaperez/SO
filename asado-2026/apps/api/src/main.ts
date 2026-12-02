import "./load-env"; // Debe ir primero: carga el .env antes que el resto.
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";
import { json } from "express";
import { AppModule } from "./app.module";

async function bootstrap() {
  if (process.env.NODE_ENV === "production" && !process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET es obligatorio en producción");
  }

  const app = await NestFactory.create(AppModule, { logger: ["error", "warn", "log"] });
  app.use(json({ limit: "200kb" }));

  // Cabeceras de seguridad básicas (la API solo devuelve JSON).
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.removeHeader("X-Powered-By");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  // CORS cerrado: solo los orígenes listados en WEB_ORIGIN (nunca "*").
  const origins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({ origin: origins, methods: ["GET", "POST", "PATCH", "DELETE"] });
  app.setGlobalPrefix("api");

  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001);
  await app.listen(port, "0.0.0.0");
  // eslint-disable-next-line no-console
  console.log(`API escuchando en el puerto ${port} (prefijo /api)`);
}

void bootstrap();
