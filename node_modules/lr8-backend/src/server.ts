import connectPgSimple from "connect-pg-simple";
import express, { type ErrorRequestHandler } from "express";
import session from "express-session";
import { env, sessionCookieName } from "./constants.ts";
import { initDb, pool } from "./db.ts";
import { HttpError } from "./errors.ts";
import { accountRouter } from "./routes/account.ts";
import { googleRouter } from "./routes/google.ts";
import { passkeyRouter } from "./routes/passkeys.ts";
import { twoFactorRouter } from "./routes/twoFactor.ts";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // Nginx in front; needed for secure cookies over HTTPS.
app.use(express.json({ limit: "100kb" }));

// Same-origin protection for state-changing requests (together with SameSite=Lax cookies).
app.use((req, _res, next) => {
  const origin = req.get("origin");
  if (req.method !== "GET" && req.method !== "HEAD" && origin && origin !== env.appOrigin) {
    return next(new HttpError(403, `Откройте приложение по адресу ${env.appOrigin}.`));
  }
  next();
});

const PgStore = connectPgSimple(session);
app.use(session({
  name: sessionCookieName,
  secret: env.sessionSecret,
  store: new PgStore({ pool, createTableIfMissing: true }),
  resave: false,
  saveUninitialized: false,
  // Only short-lived pre-login state lives here; sign-in uses access and refresh tokens (tokens.ts).
  cookie: { httpOnly: true, sameSite: "lax", secure: env.cookieSecure },
}));

app.use("/api", accountRouter, googleRouter, passkeyRouter, twoFactorRouter);
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Не найдено." });
});

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
  } else if (error?.code === "23505") {
    res.status(409).json({ error: "Эти данные уже используются другим аккаунтом." });
  } else if (error?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Некорректный запрос." });
  } else {
    console.error(error);
    res.status(500).json({ error: "Внутренняя ошибка сервера." });
  }
};
app.use(errorHandler);

await initDb();
app.listen(env.port, () => console.info(`Backend listening on port ${env.port}`));
