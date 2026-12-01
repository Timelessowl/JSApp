import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";
import { env, refreshCookieName, refreshCookiePath, validity } from "./constants.ts";
import { query, queryOne } from "./db.ts";

/*
 * Two tokens:
 * - access token: a short-lived JWT (HS256) sent as "Authorization: Bearer"; the frontend keeps it in memory;
 * - refresh token: a random long-lived value in an httpOnly cookie, stored hashed in the database
 *   and replaced by a new one on every use (rotation).
 */

const base64url = (value: string | Buffer) => Buffer.from(value).toString("base64url");
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const sign = (data: string) => createHmac("sha256", env.jwtSecret).update(data).digest();
const jwtHeader = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));

export function createAccessToken(userId: string) {
  const now = Math.floor(Date.now() / 1000);
  const payload = base64url(JSON.stringify({ sub: userId, iat: now, exp: now + validity.accessToken / 1000 }));
  return `${jwtHeader}.${payload}.${base64url(sign(`${jwtHeader}.${payload}`))}`;
}

/** Returns the user id from a valid, unexpired access token. */
export function verifyAccessToken(token: string): string | undefined {
  const [header, payload, signature] = token.split(".");
  if (header !== jwtHeader || !payload || !signature) return undefined;
  // Compare the encoded strings: decoding would ignore the low bits of the last base64url character.
  const expected = Buffer.from(base64url(sign(`${header}.${payload}`)));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  try {
    const { sub, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof sub === "string" && typeof exp === "number" && exp * 1000 > Date.now() ? sub : undefined;
  } catch {
    return undefined;
  }
}

export function bearerToken(req: Request) {
  const header = req.get("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : undefined;
}

const refreshCookie = (req: Request): string | undefined =>
  req.get("cookie")?.split(";").map((part) => part.trim().split("="))
    .find(([name]) => name === refreshCookieName)?.[1];

/** "Remember me" makes the cookie last 30 days; otherwise it lives until the browser closes. */
async function setRefreshToken(res: Response, userId: string, persistent: boolean) {
  const token = randomBytes(32).toString("base64url");
  const lifetime = persistent ? validity.refreshToken : validity.sessionRefreshToken;
  await query("DELETE FROM refresh_tokens WHERE user_id = $1 AND expires_at <= now()", [userId]);
  await query(
    "INSERT INTO refresh_tokens (token_hash, user_id, persistent, expires_at) VALUES ($1, $2, $3, $4)",
    [sha256(token), userId, persistent, new Date(Date.now() + lifetime)],
  );
  res.cookie(refreshCookieName, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: env.cookieSecure,
    path: refreshCookiePath,
    ...(persistent ? { maxAge: lifetime } : {}),
  });
}

/** Starts a new login: a refresh cookie for this browser and an access token for the response. */
export async function issueTokens(res: Response, userId: string, persistent: boolean) {
  await setRefreshToken(res, userId, persistent);
  return createAccessToken(userId);
}

/** Uses up the refresh token from the cookie and issues a new pair. Returns undefined if it is invalid. */
export async function rotateTokens(req: Request, res: Response) {
  const token = refreshCookie(req);
  // DELETE ... RETURNING makes the token single-use even with concurrent requests.
  const row = token ? await queryOne<{ user_id: string; persistent: boolean }>(
    "DELETE FROM refresh_tokens WHERE token_hash = $1 AND expires_at > now() RETURNING user_id, persistent",
    [sha256(token)],
  ) : undefined;
  if (!row) return undefined;
  return { userId: row.user_id, accessToken: await issueTokens(res, row.user_id, row.persistent) };
}

/** Logout: revokes this browser's refresh token. */
export async function revokeRefreshToken(req: Request, res: Response) {
  const token = refreshCookie(req);
  if (token) await query("DELETE FROM refresh_tokens WHERE token_hash = $1", [sha256(token)]);
  clearRefreshCookie(res);
}

/** Password change or reset: signs the user out everywhere, except the browser of `keep` when given. */
export async function revokeUserRefreshTokens(userId: string, keep?: Request) {
  const token = keep && refreshCookie(keep);
  await query("DELETE FROM refresh_tokens WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2",
    [userId, token ? sha256(token) : null]);
}

export const clearRefreshCookie = (res: Response) =>
  res.clearCookie(refreshCookieName, { path: refreshCookiePath });
