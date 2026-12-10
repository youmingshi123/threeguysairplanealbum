const cookieName = "__Host-aircraft_session";
export const rememberedSeconds = 30 * 24 * 60 * 60;

export function sessionCookie(token, maxAge) {
  return `${cookieName}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function sessionToken(request) {
  const authorization = request.headers.get("Authorization");
  if (authorization) return /^Bearer ([0-9a-f]{64})$/.exec(authorization)?.[1];
  if (request.method !== "GET" && request.headers.get("Origin") !== new URL(request.url).origin) return;
  const cookies = (request.headers.get("Cookie") || "").split(";");
  const cookie = cookies.map(value => value.trim()).find(value => value.startsWith(cookieName + "="));
  const token = cookie?.slice(cookieName.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? token : undefined;
}
