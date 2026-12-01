import { Router } from "express";
import { env, limits } from "../constants.ts";
import { findUser, queryOne, type UserRow } from "../db.ts";
import { fail } from "../errors.ts";
import { body, completeSignIn, peek, requireUser, securityData } from "../session.ts";
import { validCode } from "../validation.ts";

// SECURITY-03 + USER-13: second factor with a fixed code taken from TWO_FACTOR_CODE (default 000000).
export const twoFactorRouter = Router();

const checkCode = (value: unknown) => {
  if (validCode(value) !== env.twoFactorCode) fail(400, "Неверный код.");
};

async function setTwoFactor(userId: string, enabled: boolean) {
  return (await queryOne<UserRow>(
    "UPDATE users SET two_factor = $2 WHERE id = $1 RETURNING *", [userId, enabled]))!;
}

twoFactorRouter.post("/2fa", async (req, res) => {
  const user = await requireUser(req);
  checkCode(body(req).code);
  res.json(await securityData(await setTwoFactor(user.id, true)));
});

twoFactorRouter.delete("/2fa", async (req, res) => {
  const user = await requireUser(req);
  checkCode(body(req).code);
  res.json(await securityData(await setTwoFactor(user.id, false)));
});

// Second login step after a correct password or Google sign-in.
twoFactorRouter.post("/login/2fa", async (req, res) => {
  const pending = peek(req, "pendingTwoFactor") ?? fail(401, "Время на ввод кода истекло. Войдите заново.");
  if (validCode(body(req).code) !== env.twoFactorCode) {
    pending.attempts += 1;
    if (pending.attempts >= limits.twoFactorAttempts) {
      delete req.session.pendingTwoFactor;
      fail(429, "Слишком много попыток. Войдите заново.");
    }
    fail(400, "Неверный код.");
  }
  const user = await findUser(pending.userId) ?? fail(401, "Войдите заново.");
  res.json(await completeSignIn(req, res, user, pending.remember));
});
