import { NextResponse } from "next/server";

const COOKIE_NAME = "gms-session";

// Same secret rule as lib/auth.js. Keep the two in step.
function sessionSecret() {
  return process.env.SESSION_SECRET || ("gms-session:" + (process.env.UPSTASH_REDIS_REST_TOKEN || ""));
}
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function validSession(token) {
  if (!token || token.indexOf(".") < 0) return false;
  const [payload, sig] = token.split(".");
  try {
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(sessionSecret()),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"]
    );
    const ok = await crypto.subtle.verify("HMAC", key, b64urlToBytes(sig), new TextEncoder().encode(payload));
    if (!ok) return false;
    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(payload)));
    return !!p.u && !!p.exp && p.exp > Date.now();
  } catch (e) {
    return false;
  }
}

export async function middleware(req) {
  const { pathname } = req.nextUrl;

  // Always allowed. The API routes check the session themselves.
  if (
    pathname === "/login" ||
    pathname.startsWith("/api/") ||
    pathname === "/procurement" ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/icon-")
  ) {
    return NextResponse.next();
  }

  const cookie = req.cookies.get(COOKIE_NAME);
  if (cookie && (await validSession(cookie.value))) {
    return NextResponse.next();
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.search = "";
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
