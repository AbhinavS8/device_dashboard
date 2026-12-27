import { SignJWT, jwtVerify } from "jose";

export function createToken(userId: string, secret: string): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT()
    .setProtectedHeader({ alg: "HS256" }) // how it's signed
    .setSubject(userId) // who it's about
    .setIssuedAt()
    .setExpirationTime("1d")
    .sign(key);
}

export async function verifyToken(token: string, secret: string): Promise<string> {
    const key = new TextEncoder().encode(secret);

    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    
    if (!payload.sub) {
        throw new Error("token has no user id");
    }
    return payload.sub;
}