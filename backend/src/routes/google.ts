import { randomBytes } from "node:crypto";
import { Router, type Request } from "express";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { env, limits, validity } from "../constants.ts";
import { query, queryOne, type UserRow } from "../db.ts";
import { fail } from "../errors.ts";
import {
  assertOtherMethod, body, requireUser, securityData, signIn, take, timed,
} from "../session.ts";
import { validEmail } from "../validation.ts";

export const googleRouter = Router();
const client = new OAuth2Client(env.googleClientId);

/** Verifies a Google Identity Services ID token: signature, audience, issuer, expiry and our nonce. */
async function verifyCredential(req: Request, credential: unknown): Promise<TokenPayload & { sub: string }> {
  const nonce = take(req, "googleNonce");
  if (!nonce || typeof credential !== "string") fail(400, "Повторите вход через Google.");
  let payload: TokenPayload | undefined;
  try {
    const ticket = await client.verifyIdToken({ idToken: credential as string, audience: env.googleClientId });
    payload = ticket.getPayload();
  } catch {
    fail(401, "Не удалось подтвердить вход через Google.");
  }
  if (!payload?.sub || payload.nonce !== nonce) fail(401, "Не удалось подтвердить вход через Google.");
  return payload as TokenPayload & { sub: string };
}

async function availableUsername(email: string) {
  let base = email.split("@")[0].replace(/[^\p{L}\p{N}_.-]/gu, "").slice(0, limits.usernameMax);
  if (base.length < 3) base = "user";
  for (let suffix = 0; ; suffix++) {
    const ending = suffix ? String(suffix) : "";
    const username = base.slice(0, limits.usernameMax - ending.length) + ending;
    if (!(await queryOne("SELECT 1 FROM users WHERE lower(username) = lower($1)", [username]))) return username;
  }
}

/** USER-11: the first Google sign-in creates the account from the Google profile, with no extra form. */
async function createUser(payload: TokenPayload & { sub: string }) {
  if (!payload.email || !payload.email_verified) fail(400, "В аккаунте Google нет подтверждённой почты.");
  const email = validEmail(payload.email);
  if (await queryOne("SELECT 1 FROM users WHERE email = $1", [email])) {
    fail(409, "Эта почта уже используется. Войдите в аккаунт и привяжите Google в разделе «Безопасность».");
  }
  const username = await availableUsername(email);
  const firstName = (payload.given_name || payload.name || username).slice(0, limits.nameMax);
  const lastName = (payload.family_name ?? "").slice(0, limits.nameMax);
  return (await queryOne<UserRow>(
    `INSERT INTO users (username, first_name, last_name, email, google_sub)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [username, firstName, lastName, email, payload.sub],
  ))!;
}

googleRouter.get("/google/config", (req, res) => {
  if (!env.googleClientId) fail(503, "Вход через Google не настроен.");
  const nonce = randomBytes(16).toString("base64url");
  req.session.googleNonce = timed(nonce, validity.googleNonce);
  res.json({ clientId: env.googleClientId, nonce });
});

// API-03 + API-05: registration and login through Google.
googleRouter.post("/google", async (req, res) => {
  const data = body(req);
  const payload = await verifyCredential(req, data.credential);
  const user = await queryOne<UserRow>("SELECT * FROM users WHERE google_sub = $1", [payload.sub])
    ?? await createUser(payload);
  res.json(await signIn(req, res, user, data.remember === true, "google"));
});

// API-08: link Google to the signed-in account.
googleRouter.post("/google/link", async (req, res) => {
  const user = await requireUser(req);
  const payload = await verifyCredential(req, body(req).credential);
  const owner = await queryOne<UserRow>("SELECT * FROM users WHERE google_sub = $1", [payload.sub]);
  if (owner && owner.id !== user.id) fail(409, "Этот аккаунт Google уже привязан к другому пользователю.");
  const updated = await queryOne<UserRow>(
    "UPDATE users SET google_sub = $2 WHERE id = $1 RETURNING *", [user.id, payload.sub]);
  res.json(await securityData(updated!));
});

googleRouter.delete("/google/link", async (req, res) => {
  const user = await requireUser(req);
  await assertOtherMethod(user, "google");
  await query("UPDATE users SET google_sub = NULL WHERE id = $1", [user.id]);
  res.json(await securityData({ ...user, google_sub: null }));
});
