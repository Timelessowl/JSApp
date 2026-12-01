const minute = 60_000;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} is required.`);
  return value;
}

export const env = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required("DATABASE_URL"),
  sessionSecret: required("SESSION_SECRET"),
  /** Signs access tokens (JWT, HS256). */
  jwtSecret: required("JWT_SECRET"),
  /** Public URL of the app. Used for same-origin checks, WebAuthn and recovery links. */
  appOrigin: process.env.APP_ORIGIN ?? "http://localhost:8088",
  /** WebAuthn relying party ID: the app's host name without port. */
  rpId: process.env.RP_ID ?? "localhost",
  cookieSecure: process.env.COOKIE_SECURE === "true",
  googleClientId: process.env.GOOGLE_CLIENT_ID ?? "",
  /** Fixed second-factor code (USER-13). */
  twoFactorCode: process.env.TWO_FACTOR_CODE || "000000",
  seedDemoUser: process.env.SEED_DEMO_USER === "true",
};

export const validity = {
  registration: 15 * minute,
  googleNonce: 15 * minute,
  passwordReset: 60 * minute,
  challenge: 5 * minute,
  captcha: 5 * minute,
  twoFactor: 5 * minute,
  /** Access token (JWT) lifetime. */
  accessToken: 15 * minute,
  /** Refresh token with "remember me": the cookie is kept for 30 days. */
  refreshToken: 30 * 24 * 60 * minute,
  /** Refresh token without "remember me": a browser-session cookie, capped at one day on the server. */
  sessionRefreshToken: 24 * 60 * minute,
};

export const limits = {
  usernameMax: 30,
  nameMax: 100,
  phoneMax: 32,
  emailMax: 254,
  loginMax: 254,
  twoFactorAttempts: 5,
};

export const registrationCode = "000000";
export const rpName = "jsapp";
/** Short-lived pre-login state (captcha, registration, 2FA step, Google nonce, passkey challenge). */
export const sessionCookieName = "jsapp.sid";
export const refreshCookieName = "jsapp.refresh";
/** The refresh cookie is sent only to the API. */
export const refreshCookiePath = "/api";

export const demoUser = {
  username: "user",
  password: "user",
  firstName: "user",
  lastName: "user",
  phone: "123456789",
  email: "user@user.demo",
};
