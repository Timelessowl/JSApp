import { limits } from "./constants.ts";
import type { UserRow } from "./db.ts";
import { fail } from "./errors.ts";

export interface Profile {
  username: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
}

export interface Account extends Profile {
  id: string;
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

export function validEmail(value: unknown) {
  const email = text(value).toLowerCase();
  if (email.length > limits.emailMax || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(400, "Введите корректную электронную почту.");
  }
  return email;
}

export function validUsername(value: unknown) {
  const username = text(value);
  if (!/^[\p{L}\p{N}_.-]{3,30}$/u.test(username)) fail(400, "Проверьте логин.");
  return username;
}

export function validProfile(body: Record<string, unknown>): Profile {
  const profile = {
    username: validUsername(body.username),
    firstName: text(body.firstName),
    lastName: text(body.lastName),
    phone: text(body.phone),
    email: validEmail(body.email),
  };
  if (!profile.firstName || profile.firstName.length > limits.nameMax) fail(400, "Проверьте поле «Имя».");
  if (profile.lastName.length > limits.nameMax) fail(400, "Проверьте поле «Фамилия».");
  if (profile.phone.length > limits.phoneMax || (profile.phone && !/^[+\d\s().-]+$/.test(profile.phone))) {
    fail(400, "Введите корректный телефон.");
  }
  return profile;
}

/** SHA-256 hex digest computed by the browser (PASS-01). */
export function validPasswordHash(value: unknown) {
  if (typeof value !== "string" || !/^[0-9a-f]{64}$/.test(value)) fail(400, "Введите пароль.");
  return value as string;
}

export function validCode(value: unknown) {
  const code = text(value);
  if (!/^\d{6}$/.test(code)) fail(400, "Введите шестизначный код.");
  return code;
}

export function toAccount(user: UserRow): Account {
  return {
    id: user.id,
    username: user.username,
    firstName: user.first_name,
    lastName: user.last_name,
    phone: user.phone,
    email: user.email,
  };
}
