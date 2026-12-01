import { createHash } from "node:crypto";
import argon2 from "argon2";
import pg from "pg";
import { demoUser, env } from "./constants.ts";

export const pool = new pg.Pool({ connectionString: env.databaseUrl });

export interface UserRow {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  phone: string;
  email: string;
  password_hash: string | null;
  google_sub: string | null;
  two_factor: boolean;
  reset_token_hash: string | null;
  reset_expires_at: Date | null;
}

export interface PasskeyRow {
  id: string;
  user_id: string;
  public_key: Buffer;
  counter: string;
  transports: string[];
}

const schema = `
CREATE TABLE IF NOT EXISTS users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username         text NOT NULL,
  first_name       text NOT NULL,
  last_name        text NOT NULL DEFAULT '',
  phone            text NOT NULL DEFAULT '',
  email            text NOT NULL UNIQUE,
  password_hash    text,
  google_sub       text UNIQUE,
  two_factor       boolean NOT NULL DEFAULT false,
  reset_token_hash text,
  reset_expires_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (lower(username));

CREATE TABLE IF NOT EXISTS passkeys (
  id          text PRIMARY KEY,
  user_id     uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  public_key  bytea NOT NULL,
  counter     bigint NOT NULL DEFAULT 0,
  transports  text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_hash  text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  persistent  boolean NOT NULL,
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS refresh_tokens_user ON refresh_tokens (user_id);
`;

export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  return (await pool.query<T>(sql, params)).rows;
}

export async function queryOne<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  return (await query<T>(sql, params))[0] as T | undefined;
}

export const findUser = (id: string) =>
  queryOne<UserRow>("SELECT * FROM users WHERE id = $1", [id]);

export async function initDb() {
  await pool.query(schema);
  if (env.seedDemoUser) {
    // The browser sends SHA-256(password) as hex (PASS-01), so the demo user is stored the same way.
    const digest = createHash("sha256").update(demoUser.password).digest("hex");
    await pool.query(
      `INSERT INTO users (username, first_name, last_name, phone, email, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [demoUser.username, demoUser.firstName, demoUser.lastName, demoUser.phone, demoUser.email,
        await argon2.hash(digest)],
    );
  }
}
