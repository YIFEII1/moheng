import { describe, expect, it } from "vitest";
import {
  hashLocalPassword,
  LoginAttemptLimiter,
  verifyLocalCredentials,
  verifyLocalPassword,
} from "./local-auth";

describe("single-owner password authentication", () => {
  it("stores only a salted scrypt hash and accepts the matching password", async () => {
    const encoded = await hashLocalPassword(
      "correct horse battery staple",
      Buffer.alloc(16, 7)
    );
    expect(encoded.startsWith("scrypt$16384$8$1$")).toBe(true);
    expect(encoded).not.toContain("correct horse battery staple");
    expect(
      await verifyLocalPassword("correct horse battery staple", encoded)
    ).toBe(true);
    expect(await verifyLocalPassword("wrong password", encoded)).toBe(false);
  });

  it("uses a different hash for a different salt", async () => {
    const first = await hashLocalPassword("same password", Buffer.alloc(16, 1));
    const second = await hashLocalPassword(
      "same password",
      Buffer.alloc(16, 2)
    );
    expect(first).not.toBe(second);
    expect(await verifyLocalPassword("same password", first)).toBe(true);
    expect(await verifyLocalPassword("same password", second)).toBe(true);
  });

  it("rejects malformed or plaintext credential configuration", async () => {
    for (const encoded of [
      "",
      "plaintext-password",
      "scrypt$bad",
      "scrypt$3$8$1$c2FsdA$aGFzaA",
    ]) {
      expect(await verifyLocalPassword("password", encoded)).toBe(false);
    }
  });

  it("rejects an unknown username or wrong password with the same credential result", async () => {
    const config = {
      username: "owner",
      passwordHash: await hashLocalPassword("secret", Buffer.alloc(16, 9)),
    };
    expect(await verifyLocalCredentials("owner", "secret", config)).toBe(true);
    expect(await verifyLocalCredentials("other", "secret", config)).toBe(false);
    expect(await verifyLocalCredentials("owner", "incorrect", config)).toBe(
      false
    );
    expect(await verifyLocalCredentials("other", "incorrect", config)).toBe(
      false
    );
  });
});

describe("login attempt limiting", () => {
  it("blocks repeated failures for the same source and account", () => {
    let now = 1_000;
    const limiter = new LoginAttemptLimiter(3, 60_000, () => now);
    limiter.recordFailure("127.0.0.1:owner");
    limiter.recordFailure("127.0.0.1:owner");
    expect(limiter.retryAfterSeconds("127.0.0.1:owner")).toBe(0);
    limiter.recordFailure("127.0.0.1:owner");
    expect(limiter.retryAfterSeconds("127.0.0.1:owner")).toBe(60);
    expect(limiter.retryAfterSeconds("127.0.0.2:owner")).toBe(0);
    now += 30_000;
    expect(limiter.retryAfterSeconds("127.0.0.1:owner")).toBe(30);
  });

  it("clears failures after a successful login", () => {
    const limiter = new LoginAttemptLimiter(2, 60_000, () => 1_000);
    limiter.recordFailure("source");
    limiter.recordSuccess("source");
    expect(limiter.retryAfterSeconds("source")).toBe(0);
    limiter.recordFailure("source");
    expect(limiter.retryAfterSeconds("source")).toBe(0);
  });

  it("allows a new attempt after the lockout window expires", () => {
    let now = 1_000;
    const limiter = new LoginAttemptLimiter(1, 60_000, () => now);
    limiter.recordFailure("source");
    expect(limiter.retryAfterSeconds("source")).toBe(60);
    now += 60_001;
    expect(limiter.retryAfterSeconds("source")).toBe(0);
    limiter.recordFailure("source");
    expect(limiter.retryAfterSeconds("source")).toBe(60);
  });
});
