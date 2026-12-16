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
const SESSION_DAYS  = 30;
const INVITE_DAYS   = 7;
const MAX_FAILS     = 8;
const LOCK_MINUTES  = 15;
export const MIN_PASSWORD = 10;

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
export function makeSession(username, rec) {
  const payload = b64url(JSON.stringify({
    u: username,
    v: rec.sessionVersion || 1,
    exp: Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000,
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
