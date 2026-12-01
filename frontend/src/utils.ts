import type { ProfileData } from "./types";

/** PASS-01: the browser sends only a SHA-256 hash of the password. */
export async function digestPassword(value: FormDataEntryValue | null) {
  if (typeof value !== "string" || !value.length) {
    throw new Error("Введите пароль.");
  }
  const buffer = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function profileValues(values: FormData): ProfileData {
  return {
    username: String(values.get("username") ?? ""),
    firstName: String(values.get("firstName") ?? ""),
    lastName: String(values.get("lastName") ?? ""),
    phone: String(values.get("phone") ?? ""),
    email: String(values.get("email") ?? ""),
  };
}
