/**
 * Lab GMS — account actions
 * pages/api/account.js
 *
 * GET                      -> the signed-in user (and the user list for admins)
 * POST { action: ... }     -> setup | logout | setPassword | changePassword
 *                             | addUser | resetUser | removeUser | setRole
 */
import {
  loadUsers, saveUsers, cleanUsername, hashPassword, checkPassword, passwordProblem,
  makeSession, sessionCookie, clearCookie, currentUser, publicUser,
  newInvite, inviteMatches, safeEqual, addressBlocked, noteAddressFailure, renewedCookie,
} from "../../lib/auth";

function listUsers(users) {
  return Object.keys(users).sort().map((u) => publicUser(u, users[u]));
}
function adminCount(users) {
  return Object.values(users).filter((u) => u && u.role === "admin" && u.hash).length;
}

export default async function handler(req, res) {
  try {
    const me = await currentUser(req);

    if (req.method === "GET") {
      if (!me) return res.status(401).json({ error: "Not signed in" });
      const fresh = await renewedCookie(req);
      if (fresh) res.setHeader("Set-Cookie", fresh);
      const out = { user: me };
      if (me.role === "admin") out.users = listUsers(await loadUsers());
      return res.status(200).json(out);
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

    const body = req.body || {};
    const action = body.action;

    // ── No sign-in needed ────────────────────────────────────────────────
    if (action === "logout") {
      res.setHeader("Set-Cookie", clearCookie());
      return res.status(200).json({ ok: true });
    }

    if (action === "setup") {
      // Create the very first account. Allowed only while no account exists,
      // and only with the old shared lab password as proof.
      const users = await loadUsers();
      if (Object.values(users).some((u) => u && u.hash)) {
        return res.status(403).json({ error: "Setup is already done. Ask an admin for an invite." });
      }
      const labPw = process.env.LAB_PASSWORD;
      if (!labPw) return res.status(500).json({ error: "LAB_PASSWORD is not set in Vercel, so setup cannot be verified." });
      if (await addressBlocked(req)) return res.status(429).json({ error: "Too many failed attempts from this network. Try again in 15 minutes." });
      if (!safeEqual(body.setupCode || "", labPw)) { await noteAddressFailure(req); return res.status(401).json({ error: "The lab password is incorrect." }); }
      const username = cleanUsername(body.username);
      if (!username) return res.status(400).json({ error: "Username must be 3 to 32 characters: letters, numbers, dot, dash or underscore." });
      const problem = passwordProblem(body.password);
      if (problem) return res.status(400).json({ error: problem });
      const h = hashPassword(body.password);
      const rec = {
        name: String(body.name || username).trim().slice(0, 60),
        role: "admin", hash: h.hash, salt: h.salt, sessionVersion: 1,
        createdAt: new Date().toISOString(),
      };
      users[username] = rec;
      await saveUsers(users);
      res.setHeader("Set-Cookie", sessionCookie(makeSession(username, rec)));
      return res.status(200).json({ ok: true, user: publicUser(username, rec) });
    }

    if (action === "setPassword") {
      // Invited user picks a password with the one-time link.
      const username = cleanUsername(body.username);
      const users = await loadUsers();
      const rec = username ? users[username] : null;
      if (await addressBlocked(req)) return res.status(429).json({ error: "Too many failed attempts from this network. Try again in 15 minutes." });
      if (!inviteMatches(rec, body.invite)) {
        await noteAddressFailure(req);
        return res.status(401).json({ error: "This invite link is not valid or has expired. Ask an admin for a new one." });
      }
      const problem = passwordProblem(body.password);
      if (problem) return res.status(400).json({ error: problem });
      const h = hashPassword(body.password);
      rec.hash = h.hash; rec.salt = h.salt;
      rec.sessionVersion = (rec.sessionVersion || 1) + 1;
      rec.inviteHash = null; rec.inviteExp = 0; rec.fails = 0; rec.lockUntil = 0;
      await saveUsers(users);
      res.setHeader("Set-Cookie", sessionCookie(makeSession(username, rec)));
      return res.status(200).json({ ok: true, user: publicUser(username, rec) });
    }

    // ── Signed-in users ──────────────────────────────────────────────────
    if (!me) return res.status(401).json({ error: "Not signed in" });

    if (action === "changePassword") {
      const users = await loadUsers();
      const rec = users[me.username];
      if (!checkPassword(body.current, rec)) return res.status(401).json({ error: "Your current password is incorrect." });
      const problem = passwordProblem(body.password);
      if (problem) return res.status(400).json({ error: problem });
      const h = hashPassword(body.password);
      rec.hash = h.hash; rec.salt = h.salt;
      rec.sessionVersion = (rec.sessionVersion || 1) + 1; // signs out other devices
      await saveUsers(users);
      res.setHeader("Set-Cookie", sessionCookie(makeSession(me.username, rec)));
      return res.status(200).json({ ok: true });
    }

    if (action === "setName") {
      const users = await loadUsers();
      const name = String(body.name || "").trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: "Name cannot be empty." });
      users[me.username].name = name;
      await saveUsers(users);
      return res.status(200).json({ ok: true });
    }

    // ── Admins only ──────────────────────────────────────────────────────
    if (me.role !== "admin") return res.status(403).json({ error: "Only an admin can manage accounts." });
    const users = await loadUsers();

    if (action === "addUser") {
      const username = cleanUsername(body.username);
      if (!username) return res.status(400).json({ error: "Username must be 3 to 32 characters: letters, numbers, dot, dash or underscore." });
      if (users[username]) return res.status(409).json({ error: "That username already exists." });
      const rec = {
        name: String(body.name || username).trim().slice(0, 60),
        role: body.role === "admin" ? "admin" : "member",
        sessionVersion: 1, createdAt: new Date().toISOString(),
      };
      const token = newInvite(rec);
      users[username] = rec;
      await saveUsers(users);
      return res.status(200).json({ ok: true, invite: token, username, users: listUsers(users) });
    }

    const target = cleanUsername(body.username);
    const rec = target ? users[target] : null;
    if (!rec) return res.status(404).json({ error: "No such user." });

    if (action === "resetUser") {
      // Wipes the password and issues a fresh one-time link.
      rec.hash = null; rec.salt = null;
      rec.sessionVersion = (rec.sessionVersion || 1) + 1;
      const token = newInvite(rec);
      await saveUsers(users);
      return res.status(200).json({ ok: true, invite: token, username: target, users: listUsers(users) });
    }

    if (action === "removeUser") {
      if (target === me.username) return res.status(400).json({ error: "You cannot remove your own account." });
      delete users[target];
      await saveUsers(users);
      return res.status(200).json({ ok: true, users: listUsers(users) });
    }

    if (action === "setRole") {
      const role = body.role === "admin" ? "admin" : "member";
      if (rec.role === "admin" && role !== "admin" && adminCount(users) <= 1) {
        return res.status(400).json({ error: "There must be at least one admin." });
      }
      rec.role = role;
      await saveUsers(users);
      return res.status(200).json({ ok: true, users: listUsers(users) });
    }

    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    console.error("account error:", e.message);
    return res.status(500).json({ error: "Account action failed", detail: e.message });
  }
}
