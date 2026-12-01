import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import { Router } from "express";
import svgCaptcha from "svg-captcha";
import { env, limits, registrationCode, sessionCookieName, validity } from "../constants.ts";
import { query, queryOne, type UserRow } from "../db.ts";
import { fail } from "../errors.ts";
import {
  clearRefreshCookie, revokeRefreshToken, revokeUserRefreshTokens, rotateTokens,
} from "../tokens.ts";
import {
  body, checkCaptcha, peek, requireUser, securityData, signIn, timed,
} from "../session.ts";
import {
  toAccount, validCode, validEmail, validPasswordHash, validProfile, type Profile,
} from "../validation.ts";

export const accountRouter = Router();

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function ensureUnique(profile: Profile, exceptUserId: string | null = null) {
  const taken = await query(
    `SELECT 1 FROM users WHERE (lower(username) = lower($1) OR email = $2)
     AND id IS DISTINCT FROM $3::uuid`,
    [profile.username, profile.email, exceptUserId],
  );
  if (taken.length) fail(409, "Почта или логин уже заняты.");
}

// Guest pages call this first: it creates the session up front, so parallel requests that store
// pre-login state (captcha, Google nonce) share one session instead of each starting their own.
accountRouter.post("/session", (req, res) => {
  req.session.started = true;
  res.sendStatus(204);
});

// AUTH-09: CAPTCHA image for registration and password recovery (USER-14); the answer stays in the session.
accountRouter.get("/captcha", (req, res) => {
  const captcha = svgCaptcha.create({ size: 5, noise: 2, ignoreChars: "0oO1lI", background: "#f1f4f8" });
  req.session.captcha = timed(captcha.text, validity.captcha);
  res.type("svg").set("Cache-Control", "no-store").send(captcha.data);
});

// API-01: registration form with CAPTCHA. The account is created only after confirmation.
accountRouter.post("/register", async (req, res) => {
  const data = body(req);
  checkCaptcha(req, data.captcha);
  const profile = validProfile(data);
  const passwordHash = validPasswordHash(data.passwordHash);
  await ensureUnique(profile);
  req.session.registration = timed(
    { profile, passwordHash: await argon2.hash(passwordHash) },
    validity.registration,
  );
  res.sendStatus(204);
});

// API-02: registration confirmation with the fixed code 000000.
accountRouter.post("/register/confirm", async (req, res) => {
  const pending = peek(req, "registration") ?? fail(400, "Начните регистрацию заново.");
  if (validCode(body(req).code) !== registrationCode) fail(400, "Неверный код подтверждения.");
  const { profile, passwordHash } = pending;
  await ensureUnique(profile);
  const user = await queryOne<UserRow>(
    `INSERT INTO users (username, first_name, last_name, phone, email, password_hash)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [profile.username, profile.firstName, profile.lastName, profile.phone, profile.email, passwordHash],
  );
  res.json(await signIn(req, res, user!, false, "registration"));
});

// API-04: login form (username + password hash + remember).
accountRouter.post("/login", async (req, res) => {
  const data = body(req);
  const login = typeof data.login === "string" ? data.login.trim().slice(0, limits.loginMax) : "";
  const passwordHash = validPasswordHash(data.passwordHash);
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE lower(username) = lower($1)", [login]);
  if (!user?.password_hash || !(await argon2.verify(user.password_hash, passwordHash))) {
    fail(401, "Неверный логин или пароль.");
  }
  res.json(await signIn(req, res, user!, data.remember === true, "password"));
});

// New access token (and a new refresh token) from the refresh cookie.
accountRouter.post("/token/refresh", async (req, res) => {
  const tokens = await rotateTokens(req, res);
  if (!tokens) {
    clearRefreshCookie(res);
    fail(401, "Сеанс истёк. Войдите заново.");
  }
  res.json({ accessToken: tokens!.accessToken });
});

accountRouter.post("/logout", async (req, res) => {
  await revokeRefreshToken(req, res);
  req.session.destroy(() => res.clearCookie(sessionCookieName).sendStatus(204));
});

// API-10: general user data.
accountRouter.get("/profile", async (req, res) => {
  res.json(toAccount(await requireUser(req)));
});

// PROFILE-02..05: one form updates username, names, phone and email.
accountRouter.put("/profile", async (req, res) => {
  const user = await requireUser(req);
  const profile = validProfile(body(req));
  await ensureUnique(profile, user.id);
  const updated = await queryOne<UserRow>(
    `UPDATE users SET username = $2, first_name = $3, last_name = $4, phone = $5, email = $6,
       reset_token_hash = NULL, reset_expires_at = NULL
     WHERE id = $1 RETURNING *`,
    [user.id, profile.username, profile.firstName, profile.lastName, profile.phone, profile.email],
  );
  res.json(toAccount(updated!));
});

// API-11: security data.
accountRouter.get("/security", async (req, res) => {
  res.json(await securityData(await requireUser(req)));
});

// SECURITY-01: change the password, or set the first one for Google/passkey-only accounts.
accountRouter.put("/password", async (req, res) => {
  const user = await requireUser(req);
  const data = body(req);
  const passwordHash = validPasswordHash(data.passwordHash);
  if (user.password_hash) {
    const current = validPasswordHash(data.currentPasswordHash);
    if (!(await argon2.verify(user.password_hash, current))) fail(400, "Неверный текущий пароль.");
  }
  await query(
    `UPDATE users SET password_hash = $2, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = $1`,
    [user.id, await argon2.hash(passwordHash)],
  );
  await revokeUserRefreshTokens(user.id, req);
  res.sendStatus(204);
});

// API-07: password recovery, step 1. Email delivery is out of scope, so the link is returned to the page.
accountRouter.post("/password/forgot", async (req, res) => {
  const data = body(req);
  checkCaptcha(req, data.captcha);
  const email = validEmail(data.email);
  const user = await queryOne<UserRow>(
    "SELECT * FROM users WHERE email = $1 AND password_hash IS NOT NULL", [email]);
  if (!user) fail(404, "Аккаунт с паролем для этого адреса не найден.");
  const token = randomBytes(32).toString("base64url");
  await query(
    "UPDATE users SET reset_token_hash = $2, reset_expires_at = $3 WHERE id = $1",
    [user!.id, sha256(token), new Date(Date.now() + validity.passwordReset)],
  );
  const link = new URL(`/reset-password?token=${token}`, env.appOrigin).href;
  res.json({ link });
});

// API-07: password recovery, step 2 (single-use link).
accountRouter.post("/password/reset", async (req, res) => {
  const data = body(req);
  const passwordHash = validPasswordHash(data.passwordHash);
  const token = typeof data.token === "string" ? data.token : "";
  const user = await queryOne<UserRow>(
    "SELECT * FROM users WHERE reset_token_hash = $1 AND reset_expires_at > now()", [sha256(token)]);
  if (!user) fail(400, "Ссылка недействительна или срок её действия истёк.");
  await query(
    `UPDATE users SET password_hash = $2, reset_token_hash = NULL, reset_expires_at = NULL WHERE id = $1`,
    [user!.id, await argon2.hash(passwordHash)],
  );
  await revokeUserRefreshTokens(user!.id);
  res.sendStatus(204);
});
