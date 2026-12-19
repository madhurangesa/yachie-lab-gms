/**
 * Lab GMS — accounts and sessions
 * lib/auth.js  (server side only: used by the API routes)
 *
 * Users live in Upstash under "lab-gms-users". Passwords are never stored:
 * only a salted scrypt hash. Sessions are a signed cookie, so there is no
 * session table to keep in sync.
 */
import crypto from "crypto";

export const USERS_KEY   = "lab-gms-users";
export const COOKIE_NAME = "gms-session";
const SESSION_DAYS  = 7;    // signed out after this many days without using the app
const SESSION_MAX_DAYS = 30; // and always after this many days since the password was typed
const RENEW_AFTER_HOURS = 12; // an active session is renewed at most this often
const INVITE_DAYS   = 7;
const MAX_FAILS     = 8;
const LOCK_MINUTES  = 15;
export const MIN_PASSWORD = 10;
export const RATE_KEY = "lab-gms-ratelimit";
const IP_MAX_FAILS  = 20;   // failed sign-in tries from one network address...
const IP_WINDOW_MIN = 15;   // ...within this many minutes
const IP_BLOCK_MIN  = 15;   // then that address waits this long

// ── Upstash helpers ──────────────────────────────────────────────────────────
function upstash() {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Missing UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN");
  return { url, token };
}
export async function kvGet(key) {
  const { url, token } = upstash();
  const res = await fetch(url + "/get/" + encodeURIComponent(key), {
    headers: { Authorization: "Bearer " + token },
  });
  const json = await res.json();
  if (json.result === null || json.result === undefined) return null;
  try { return JSON.parse(json.result); } catch (e) { return null; }
}
export async function kvSet(key, value) {
  const { url, token } = upstash();
  const res = await fetch(url + "/set/" + encodeURIComponent(key), {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "text/plain" },
    body: JSON.stringify(value),
  });
  if (!res.ok) throw new Error("Upstash SET failed: " + res.status);
}

// ── Users ────────────────────────────────────────────────────────────────────
export async function loadUsers() {
  const u = await kvGet(USERS_KEY);
  return u && typeof u === "object" ? u : {};
}
export async function saveUsers(users) {
  await kvSet(USERS_KEY, users);
}
export function cleanUsername(raw) {
  const u = String(raw || "").trim().toLowerCase();
  return /^[a-z0-9._-]{3,32}$/.test(u) ? u : null;
}
export function publicUser(username, rec) {
  return {
    username,
    name: rec.name || username,
    role: rec.role || "member",
    hasPassword: !!rec.hash,
    invitePending: !!rec.inviteHash && (rec.inviteExp || 0) > Date.now(),
  };
}

// ── Passwords ────────────────────────────────────────────────────────────────
export function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), s, 64).toString("hex");
  return { salt: s, hash };
}
export function checkPassword(password, rec) {
  if (!rec || !rec.hash || !rec.salt) return false;
  const got = Buffer.from(hashPassword(password, rec.salt).hash, "hex");
  const want = Buffer.from(rec.hash, "hex");
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
export function passwordProblem(password) {
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    return "Password must be at least " + MIN_PASSWORD + " characters.";
  }
  return null;
}
export function safeEqual(a, b) {
  const x = crypto.createHash("sha256").update(String(a)).digest();
  const y = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

// ── Login lockout ────────────────────────────────────────────────────────────
export function isLocked(rec) {
  return !!rec && (rec.lockUntil || 0) > Date.now();
}
export function noteFailure(rec) {
  rec.fails = (rec.fails || 0) + 1;
  if (rec.fails >= MAX_FAILS) {
    rec.lockUntil = Date.now() + LOCK_MINUTES * 60 * 1000;
    rec.fails = 0;
  }
}
export function clearFailures(rec) {
  rec.fails = 0;
  rec.lockUntil = 0;
}

// ── Limit on failed tries from one network address ───────────────────────────
// The per-account lockout above stops guessing at one account. This one stops a
// single computer from trying a few guesses on each of many usernames.
// Addresses are stored only as a keyed hash, and old entries are dropped.
export function clientKey(req) {
  const fwd = String((req.headers && (req.headers["x-forwarded-for"] || req.headers["x-real-ip"])) || "");
  const ip = fwd.split(",")[0].trim() || (req.socket && req.socket.remoteAddress) || "unknown";
  return crypto.createHmac("sha256", sessionSecret()).update("ip:" + ip).digest("hex").slice(0, 24);
}
async function loadRates() {
  const r = await kvGet(RATE_KEY);
  const now = Date.now(), out = {};
  if (r && typeof r === "object") {
    Object.keys(r).forEach(function (k) {
      const e = r[k];
      if (e && ((e.until || 0) > now || (e.first || 0) + IP_WINDOW_MIN * 60000 > now)) out[k] = e;
    });
  }
  return out;
}
/** True when this address has failed too often and must wait. */
export async function addressBlocked(req) {
  try { const e = (await loadRates())[clientKey(req)]; return !!e && (e.until || 0) > Date.now(); } catch (err) { return false; }
}
/** Counts one failed try from this address. */
export async function noteAddressFailure(req) {
  try {
    const rates = await loadRates(), k = clientKey(req), now = Date.now();
    const e = rates[k] && (rates[k].first || 0) + IP_WINDOW_MIN * 60000 > now ? rates[k] : { n: 0, first: now, until: 0 };
    e.n += 1;
    if (e.n >= IP_MAX_FAILS) { e.until = now + IP_BLOCK_MIN * 60000; e.n = 0; e.first = now; }
    rates[k] = e;
    await kvSet(RATE_KEY, rates);
  } catch (err) { /* never let the counter itself break sign-in */ }
}

// ── Invites (one-time link to set a password) ────────────────────────────────
export function newInvite(rec) {
  const token = crypto.randomBytes(24).toString("hex");
  rec.inviteHash = crypto.createHash("sha256").update(token).digest("hex");
  rec.inviteExp = Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000;
  return token;
}
export function inviteMatches(rec, token) {
  if (!rec || !rec.inviteHash || !token) return false;
  if ((rec.inviteExp || 0) < Date.now()) return false;
  const got = crypto.createHash("sha256").update(String(token)).digest("hex");
  return safeEqual(got, rec.inviteHash);
}

// ── Sessions ─────────────────────────────────────────────────────────────────
// The same secret rule is used in middleware.js. Keep the two in step.
function sessionSecret() {
  const s = process.env.SESSION_SECRET || ("gms-session:" + (process.env.UPSTASH_REDIS_REST_TOKEN || ""));
  if (s === "gms-session:") throw new Error("No session secret available");
  return s;
}
function b64url(buf) {
  return Buffer.from(buf).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function makeSession(username, rec, since) {
  const now = Date.now();
  const li = since || now; // when the password was last typed
  const payload = b64url(JSON.stringify({
    u: username,
    v: rec.sessionVersion || 1,
    li: li,
    iat: now,
    exp: Math.min(now + SESSION_DAYS * 24 * 60 * 60 * 1000, li + SESSION_MAX_DAYS * 24 * 60 * 60 * 1000),
  }));
  const sig = b64url(crypto.createHmac("sha256", sessionSecret()).update(payload).digest());
  return payload + "." + sig;
}
export function readSession(token) {
  if (!token || typeof token !== "string" || token.indexOf(".") < 0) return null;
  const [payload, sig] = token.split(".");
  const want = b64url(crypto.createHmac("sha256", sessionSecret()).update(payload).digest());
  if (!safeEqual(sig, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
    if (!p.u || !p.exp || p.exp < Date.now()) return null;
    return p;
  } catch (e) { return null; }
}
export function sessionCookie(token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return COOKIE_NAME + "=" + token + "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" + (SESSION_DAYS * 24 * 60 * 60) + secure;
}
export function clearCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return COOKIE_NAME + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0" + secure;
}
/**
 * A fresh cookie for someone who is using the app, or null when none is due.
 * This is what makes the 7 days count from the last use, not from sign-in.
 */
export async function renewedCookie(req) {
  const sess = readSession(cookieValue(req, COOKIE_NAME));
  if (!sess) return null;
  const now = Date.now();
  if (now - (sess.iat || 0) < RENEW_AFTER_HOURS * 60 * 60 * 1000) return null;
  const li = sess.li || sess.iat || now;
  if (now - li >= SESSION_MAX_DAYS * 24 * 60 * 60 * 1000) return null;
  const users = await loadUsers();
  const rec = users[sess.u];
  if (!rec || !rec.hash || (rec.sessionVersion || 1) !== sess.v) return null;
  return sessionCookie(makeSession(sess.u, rec, li));
}
function cookieValue(req, name) {
  const raw = req.headers.cookie || "";
  const parts = raw.split(";");
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i].trim();
    if (p.indexOf(name + "=") === 0) return p.slice(name.length + 1);
  }
  return null;
}

/**
 * Who is making this request? Returns { username, name, role } or null.
 * Checks the signature, the expiry, that the account still exists, and that
 * the password has not been changed since the cookie was issued.
 */
export async function currentUser(req) {
  const sess = readSession(cookieValue(req, COOKIE_NAME));
  if (!sess) return null;
  const users = await loadUsers();
  const rec = users[sess.u];
  if (!rec || !rec.hash) return null;
  if ((rec.sessionVersion || 1) !== sess.v) return null;
  return { username: sess.u, name: rec.name || sess.u, role: rec.role || "member" };
}
