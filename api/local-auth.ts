import {
  createHash,
  randomBytes,
  scrypt as nodeScrypt,
  timingSafeEqual,
} from "node:crypto";
import * as cookie from "cookie";
import { Session } from "@contracts/constants";
import { env } from "./lib/env";
import { findUserByUnionId } from "./queries/users";
import { verifySessionToken } from "./session";

const HASH_ALGORITHM = "scrypt";
const HASH_KEY_LENGTH = 64;
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024;

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    nodeScrypt(
      password,
      salt,
      keyLength,
      { ...options, maxmem: SCRYPT_MAX_MEMORY },
      (error, derived) => {
        if (error) reject(error);
        else resolve(derived);
      }
    );
  });
}

export const LOCAL_USER_UNION_ID = "moheng-local-owner";

export type LocalCredentialConfig = {
  username: string;
  passwordHash: string;
};

function equalText(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

export async function hashLocalPassword(
  password: string,
  salt = randomBytes(16)
): Promise<string> {
  if (!password) throw new Error("Password must not be empty");
  const N = 16_384;
  const r = 8;
  const p = 1;
  const derived = await deriveKey(password, salt, HASH_KEY_LENGTH, { N, r, p });
  return [
    HASH_ALGORITHM,
    N,
    r,
    p,
    salt.toString("base64url"),
    derived.toString("base64url"),
  ].join("$");
}

export async function verifyLocalPassword(
  password: string,
  encoded: string
): Promise<boolean> {
  const [algorithm, nText, rText, pText, saltText, hashText, ...extra] =
    encoded.split("$");
  const N = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  if (
    algorithm !== HASH_ALGORITHM ||
    extra.length > 0 ||
    !Number.isSafeInteger(N) ||
    N < 2 ||
    N > 1_048_576 ||
    (N & (N - 1)) !== 0 ||
    !Number.isSafeInteger(r) ||
    r < 1 ||
    r > 32 ||
    !Number.isSafeInteger(p) ||
    p < 1 ||
    p > 16
  )
    return false;

  let salt: Buffer;
  let expected: Buffer;
  try {
    salt = Buffer.from(saltText, "base64url");
    expected = Buffer.from(hashText, "base64url");
  } catch {
    return false;
  }
  if (
    salt.length < 16 ||
    salt.length > 64 ||
    expected.length !== HASH_KEY_LENGTH
  )
    return false;
  const derived = await deriveKey(password, salt, expected.length, { N, r, p });
  return timingSafeEqual(derived, expected);
}

export async function verifyLocalCredentials(
  username: string,
  password: string,
  config: LocalCredentialConfig = {
    username: env.localAuthUsername,
    passwordHash: env.localAuthPasswordHash,
  }
): Promise<boolean> {
  // Always perform the password derivation so an unknown username does not skip
  // the expensive step and become a useful timing signal.
  const passwordMatches = await verifyLocalPassword(
    password,
    config.passwordHash
  );
  return equalText(username, config.username) && passwordMatches;
}

export class LoginAttemptLimiter {
  private readonly attempts = new Map<
    string,
    { failures: number; resetAt: number }
  >();
  private readonly maxFailures: number;
  private readonly windowMs: number;
  private readonly now: () => number;

  constructor(
    maxFailures = 5,
    windowMs = 15 * 60 * 1000,
    now: () => number = Date.now
  ) {
    this.maxFailures = maxFailures;
    this.windowMs = windowMs;
    this.now = now;
  }

  retryAfterSeconds(key: string): number {
    const entry = this.attempts.get(key);
    if (!entry) return 0;
    if (entry.resetAt <= this.now()) {
      this.attempts.delete(key);
      return 0;
    }
    return entry.failures >= this.maxFailures
      ? Math.ceil((entry.resetAt - this.now()) / 1000)
      : 0;
  }

  recordFailure(key: string): void {
    const current = this.attempts.get(key);
    const now = this.now();
    const entry =
      current && current.resetAt > now
        ? current
        : { failures: 0, resetAt: now + this.windowMs };
    entry.failures += 1;
    this.attempts.set(key, entry);
    if (this.attempts.size > 5000) {
      for (const [candidate, value] of this.attempts) {
        if (value.resetAt <= now) this.attempts.delete(candidate);
      }
    }
  }

  recordSuccess(key: string): void {
    this.attempts.delete(key);
  }
}

export async function authenticateRequest(headers: Headers) {
  const cookies = cookie.parse(headers.get("cookie") || "");
  const token = cookies[Session.cookieName];
  if (!token) throw new Error("Authentication required");
  const claim = await verifySessionToken(token);
  if (
    !claim ||
    claim.unionId !== LOCAL_USER_UNION_ID ||
    claim.clientId !== env.appId
  ) {
    throw new Error("Invalid local session");
  }
  const user = await findUserByUnionId(LOCAL_USER_UNION_ID);
  if (!user) throw new Error("Local owner not provisioned");
  return user;
}
