/**
 * Lab GMS — sign in
 * pages/api/login.js
 *
 * GET  -> { needsSetup }  true while no account exists yet
 * POST -> { username, password }  sets the session cookie
 */
import {
  loadUsers, saveUsers, cleanUsername, checkPassword, makeSession, sessionCookie,
  isLocked, noteFailure, clearFailures, publicUser, addressBlocked, noteAddressFailure,
} from "../../lib/auth";

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const users = await loadUsers();
      const needsSetup = !Object.values(users).some((u) => u && u.hash);
      return res.status(200).json({ needsSetup });
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    if (await addressBlocked(req)) {
      return res.status(429).json({ error: "Too many failed attempts from this network. Try again in 15 minutes." });
    }
    const body = req.body || {};
    const username = cleanUsername(body.username);
    const users = await loadUsers();
    const rec = username ? users[username] : null;

    if (rec && isLocked(rec)) {
      return res.status(429).json({ error: "Too many attempts. Try again in 15 minutes." });
    }
    if (!rec || !checkPassword(body.password, rec)) {
      if (rec) { noteFailure(rec); await saveUsers(users); }
      await noteAddressFailure(req);
      return res.status(401).json({ error: "Incorrect username or password." });
    }

    clearFailures(rec);
    rec.lastLogin = new Date().toISOString();
    await saveUsers(users);
    res.setHeader("Set-Cookie", sessionCookie(makeSession(username, rec)));
    return res.status(200).json({ ok: true, user: publicUser(username, rec) });
  } catch (e) {
    console.error("login error:", e.message);
    return res.status(500).json({ error: "Sign in failed", detail: e.message });
  }
}
