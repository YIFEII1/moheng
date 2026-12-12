import * as jose from "jose";
import { env } from "./lib/env";

const JWT_ALG = "HS256";

export type SessionPayload = {
  unionId: string;
  clientId: string;
};

export async function signSessionToken(
  payload: SessionPayload
): Promise<string> {
  const secret = new TextEncoder().encode(env.appSecret);
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime("1 year")
    .sign(secret);
}

export async function verifySessionToken(
  token: string
): Promise<SessionPayload | null> {
  if (!token) return null;
  try {
    const secret = new TextEncoder().encode(env.appSecret);
    const { payload } = await jose.jwtVerify(token, secret, {
      algorithms: [JWT_ALG],
    });
    const { unionId, clientId } = payload;
    if (
      typeof unionId !== "string" ||
      typeof clientId !== "string" ||
      !unionId ||
      !clientId
    )
      return null;
    return { unionId, clientId };
  } catch {
    return null;
  }
}
