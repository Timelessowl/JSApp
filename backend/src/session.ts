import type { Request, Response } from "express";
import "express-session";
import { validity } from "./constants.ts";
import { findUser, queryOne, type UserRow } from "./db.ts";
import { fail } from "./errors.ts";
import { bearerToken, issueTokens, verifyAccessToken } from "./tokens.ts";
import { toAccount, type Account, type Profile } from "./validation.ts";

interface Timed<T> {
  value: T;
  expiresAt: number;
}

// The server session holds only short-lived pre-login state; signed-in requests use the access token.
declare module "express-session" {
  interface SessionData {
    started: true;
    registration: Timed<{ profile: Profile; passwordHash: string }>;
    googleNonce: Timed<string>;
    challenge: Timed<string>;
    captcha: Timed<string>;
    pendingTwoFactor: Timed<{ userId: string; remember: boolean; attempts: number }>;
  }
}

type TimedKey = "registration" | "googleNonce" | "challenge" | "captcha" | "pendingTwoFactor";

export type LoginMethod = "password" | "google" | "passkey";
export type SignInResult = (Account & { accessToken: string }) | { twoFactorRequired: true };

export function timed<T>(value: T, ms: number): Timed<T> {
  return { value, expiresAt: Date.now() + ms };
}

/** Reads a short-lived session value; returns undefined when missing or expired. */
export function peek<K extends TimedKey>(req: Request, key: K) {
  const item = req.session[key];
  if (item && item.expiresAt > Date.now()) return item.value as NonNullable<typeof item>["value"];
  delete req.session[key];
  return undefined;
}

/** Reads and removes a single-use session value. */
export function take<K extends TimedKey>(req: Request, key: K) {
  const value = peek(req, key);
  delete req.session[key];
  return value;
}

export const body = (req: Request) => (req.body ?? {}) as Record<string, unknown>;

export function checkCaptcha(req: Request, answer: unknown) {
  const expected = take(req, "captcha");
  if (!expected || typeof answer !== "string" || answer.trim().toLowerCase() !== expected.toLowerCase()) {
    fail(400, "Неверный код с картинки.");
  }
}

/** The signed-in user from the "Authorization: Bearer" access token. */
export async function requireUser(req: Request): Promise<UserRow> {
  const token = bearerToken(req);
  const userId = token ? verifyAccessToken(token) : undefined;
  const user = userId ? await findUser(userId) : undefined;
  if (!user) {
    // Tells the frontend to get a new access token with the refresh token and retry.
    req.res?.set("WWW-Authenticate", "Bearer");
    fail(401, "Войдите в аккаунт.");
  }
  return user!;
}

function regenerate(req: Request) {
  return new Promise<void>((resolve, reject) =>
    req.session.regenerate((error) => (error ? reject(error) : resolve())));
}

/** Final step of every login: drops the pre-login session state and issues the token pair. */
export async function completeSignIn(req: Request, res: Response, user: UserRow, remember: boolean) {
  await regenerate(req);
  return { ...toAccount(user), accessToken: await issueTokens(res, user.id, remember) };
}

/** Password and Google logins go through the second factor when it is on; passkeys already verify the user. */
export async function signIn(
  req: Request, res: Response, user: UserRow, remember: boolean, method: LoginMethod | "registration",
): Promise<SignInResult> {
  if (user.two_factor && method !== "passkey" && method !== "registration") {
    await regenerate(req);
    req.session.pendingTwoFactor = timed({ userId: user.id, remember, attempts: 0 }, validity.twoFactor);
    return { twoFactorRequired: true };
  }
  return completeSignIn(req, res, user, remember);
}

export async function loginMethods(user: UserRow): Promise<LoginMethod[]> {
  const methods: LoginMethod[] = [];
  if (user.password_hash) methods.push("password");
  if (await queryOne("SELECT 1 FROM passkeys WHERE user_id = $1", [user.id])) methods.push("passkey");
  if (user.google_sub) methods.push("google");
  return methods;
}

export async function securityData(user: UserRow) {
  return { loginMethods: await loginMethods(user), twoFactor: user.two_factor };
}

/** A user must always keep at least one way to sign in. */
export async function assertOtherMethod(user: UserRow, removing: LoginMethod) {
  if ((await loginMethods(user)).every((method) => method === removing)) {
    fail(409, "Нельзя удалить последний способ входа.");
  }
}
