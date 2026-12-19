/**
 * Lab GMS — grant data
 * pages/api/data.js
 *
 * Reading or saving the grant data needs a signed-in user.
 * The one exception is ?view=names, which returns only the list of active
 * lab member names for the procurement sign-in screen.
 */
import { kvGet, kvSet, currentUser } from "../../lib/auth";

const DATA_KEY = "lab-gms-data";
const META_KEY = "lab-gms-meta";

export default async function handler(req, res) {
  // Names only, for the procurement page. No salaries or grant figures.
  if (req.method === "GET" && req.query.view === "names") {
    const secret = req.headers["x-lab-secret"] || req.query.secret;
    const expected = process.env.LAB_SECRET || process.env.NEXT_PUBLIC_LAB_SECRET;
    if (expected && secret !== expected) return res.status(401).json({ error: "Unauthorized" });
    try {
      const data = await kvGet(DATA_KEY);
      const names = ((data && data.people) || []).filter((p) => p && p.active && p.name).map((p) => p.name);
      return res.status(200).json({ names });
    } catch (e) {
      return res.status(500).json({ error: "Failed to read", detail: e.message });
    }
  }

  let user = null;
  try { user = await currentUser(req); } catch (e) {
    return res.status(500).json({ error: "Failed to check sign-in", detail: e.message });
  }
  if (!user) return res.status(401).json({ error: "Not signed in" });

  if (req.method === "GET") {
    try {
      const data = await kvGet(DATA_KEY);
      const meta = await kvGet(META_KEY);
      return res.status(200).json({ data: data || null, meta: meta || null });
    } catch (e) {
      console.error("GET error:", e.message);
      return res.status(500).json({ error: "Failed to read", detail: e.message });
    }
  }

  if (req.method === "POST") {
    try {
      const { data, base, force } = req.body || {};
      if (!data || typeof data !== "object" || !Array.isArray(data.grants)) {
        return res.status(400).json({ error: "Refusing to save: no grant data in the request." });
      }
      // Two people editing: a browser that says which saved version it started from is refused if someone has
      // saved since, unless the person has chosen to keep their own version. Older pages send no "base" and save as before.
      if (base !== undefined && !force) {
        const cur = await kvGet(META_KEY);
        if (cur && cur.savedAt && cur.savedAt !== base) {
          return res.status(409).json({ error: "Someone saved a newer version.", conflict: true, meta: cur });
        }
      }
      await kvSet(DATA_KEY, data);
      const meta = {
        savedAt: new Date().toISOString(),
        savedBy: user.name, // taken from the session, not from the browser
      };
      await kvSet(META_KEY, meta);
      return res.status(200).json({ ok: true, meta });
    } catch (e) {
      console.error("POST error:", e.message);
      return res.status(500).json({ error: "Failed to save", detail: e.message });
    }
  }

  res.status(405).json({ error: "Method not allowed" });
}
