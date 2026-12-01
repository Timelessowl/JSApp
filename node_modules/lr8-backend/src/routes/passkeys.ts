import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { Router } from "express";
import { env, rpName, validity } from "../constants.ts";
import { findUser, query, queryOne, type PasskeyRow } from "../db.ts";
import { fail } from "../errors.ts";
import {
  assertOtherMethod, body, requireUser, securityData, signIn, take, timed,
} from "../session.ts";

export const passkeyRouter = Router();

const failedCheck = (): never => fail(400, "Не удалось проверить ключ доступа. Попробуйте ещё раз.");

// API-09: link a passkey, step 1.
passkeyRouter.post("/passkey/register/options", async (req, res) => {
  const user = await requireUser(req);
  if (await queryOne("SELECT 1 FROM passkeys WHERE user_id = $1", [user.id])) {
    fail(409, "Ключ доступа уже добавлен.");
  }
  const options = await generateRegistrationOptions({
    rpName,
    rpID: env.rpId,
    userName: user.username,
    userDisplayName: `${user.first_name} ${user.last_name}`.trim(),
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  req.session.challenge = timed(options.challenge, validity.challenge);
  res.json(options);
});

// API-09: link a passkey, step 2.
passkeyRouter.post("/passkey/register", async (req, res) => {
  const user = await requireUser(req);
  const challenge = take(req, "challenge") ?? failedCheck();
  const verification = await verifyRegistrationResponse({
    response: body(req).response as never,
    expectedChallenge: challenge,
    expectedOrigin: env.appOrigin,
    expectedRPID: env.rpId,
    requireUserVerification: true,
  }).catch(failedCheck);
  if (!verification.verified) failedCheck();
  const { credential } = verification.registrationInfo!;
  await query(
    "INSERT INTO passkeys (id, user_id, public_key, counter, transports) VALUES ($1, $2, $3, $4, $5)",
    [credential.id, user.id, Buffer.from(credential.publicKey), credential.counter, credential.transports ?? []],
  );
  res.json(await securityData(user));
});

passkeyRouter.delete("/passkey", async (req, res) => {
  const user = await requireUser(req);
  await assertOtherMethod(user, "passkey");
  await query("DELETE FROM passkeys WHERE user_id = $1", [user.id]);
  res.json(await securityData(user));
});

// API-06: login with a passkey, step 1. No username: the browser offers its discoverable passkeys.
passkeyRouter.post("/passkey/login/options", async (req, res) => {
  const options = await generateAuthenticationOptions({ rpID: env.rpId, userVerification: "required" });
  req.session.challenge = timed(options.challenge, validity.challenge);
  res.json(options);
});

// API-06: login with a passkey, step 2.
passkeyRouter.post("/passkey/login", async (req, res) => {
  const data = body(req);
  const challenge = take(req, "challenge") ?? failedCheck();
  const response = data.response as { id?: unknown } | undefined;
  const passkey = typeof response?.id === "string"
    ? await queryOne<PasskeyRow>("SELECT * FROM passkeys WHERE id = $1", [response.id])
    : undefined;
  if (!passkey) fail(401, "Этот ключ доступа не привязан ни к одному аккаунту.");
  const verification = await verifyAuthenticationResponse({
    response: response as never,
    expectedChallenge: challenge,
    expectedOrigin: env.appOrigin,
    expectedRPID: env.rpId,
    credential: {
      id: passkey!.id,
      publicKey: new Uint8Array(passkey!.public_key),
      counter: Number(passkey!.counter),
      transports: passkey!.transports,
    },
    requireUserVerification: true,
  }).catch(failedCheck);
  if (!verification.verified) failedCheck();
  await query("UPDATE passkeys SET counter = $2 WHERE id = $1",
    [passkey!.id, verification.authenticationInfo.newCounter]);
  const user = await findUser(passkey!.user_id) ?? failedCheck();
  res.json(await signIn(req, res, user, data.remember === true, "passkey"));
});
