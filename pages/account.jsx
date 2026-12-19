import { useState, useEffect } from "react";
import Head from "next/head";
let LAB_CONFIG = {};
try { LAB_CONFIG = require("../config.js"); } catch (e) {}

const LAB_NAME = (LAB_CONFIG && LAB_CONFIG.labName) || "Lab";
const HEADER_COLOR = (LAB_CONFIG && LAB_CONFIG.headerColor) || "#1e3a5f";
const MIN_PASSWORD = 10;

const card = { background: "white", border: "1px solid #e5e7eb", borderRadius: 10, padding: 20, marginBottom: 16 };
const h2 = { fontSize: 14, fontWeight: 600, color: "#111827", marginBottom: 12 };
const input = { border: "1px solid #d1d5db", borderRadius: 6, padding: "8px 10px", fontSize: 13, width: "100%", boxSizing: "border-box" };
const lab = { display: "block", fontSize: 13, color: "#4b5563", marginBottom: 4, marginTop: 10 };
const btn = { background: "#1d4ed8", color: "white", border: "none", borderRadius: 6, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer" };
const btnGrey = { background: "#f3f4f6", color: "#374151", border: "none", borderRadius: 6, padding: "6px 10px", fontSize: 13, cursor: "pointer" };
const btnRed = { background: "#fee2e2", color: "#b91c1c", border: "none", borderRadius: 6, padding: "6px 10px", fontSize: 13, cursor: "pointer" };

async function post(body) {
  const res = await fetch("/api/account", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  let json = {};
  try { json = await res.json(); } catch (e) {}
  return { ok: res.ok, status: res.status, json: json };
}

export default function Account() {
  const [me, setMe] = useState(null);
  const [users, setUsers] = useState(null);
  const [loaded, setLoaded] = useState(false);

  const [current, setCurrent] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [pwMsg, setPwMsg] = useState(null);

  const [newUser, setNewUser] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState("member");
  const [adminMsg, setAdminMsg] = useState(null);
  const [askUser, setAskUser] = useState(null); // { u, kind: "reset" | "remove" }
  const [inviteLink, setInviteLink] = useState(null);
  const [copied, setCopied] = useState(false);

  async function load() {
    const res = await fetch("/api/account");
    if (res.status === 401) { window.location.href = "/login"; return; }
    const json = await res.json();
    setMe(json.user);
    setUsers(json.users || null);
    setLoaded(true);
  }
  useEffect(function () { load(); }, []);

  async function handleSignOut() {
    await post({ action: "logout" });
    window.location.href = "/login";
  }

  async function handleChangePassword(e) {
    e.preventDefault();
    setPwMsg(null);
    if (pw.length < MIN_PASSWORD) { setPwMsg({ bad: true, text: "Password must be at least " + MIN_PASSWORD + " characters." }); return; }
    if (pw !== pw2) { setPwMsg({ bad: true, text: "The two new passwords do not match." }); return; }
    const r = await post({ action: "changePassword", current: current, password: pw });
    if (r.ok) {
      setCurrent(""); setPw(""); setPw2("");
      setPwMsg({ bad: false, text: "Password changed. Other devices have been signed out." });
    } else {
      setPwMsg({ bad: true, text: r.json.error || "Could not change the password." });
    }
  }

  function showInvite(username, token) {
    setCopied(false);
    setInviteLink({
      username: username,
      url: window.location.origin + "/login?invite=" + token + "&u=" + encodeURIComponent(username),
    });
  }

  async function handleAddUser(e) {
    e.preventDefault();
    setAdminMsg(null); setInviteLink(null);
    const r = await post({ action: "addUser", username: newUser, name: newName, role: newRole });
    if (r.ok) {
      setUsers(r.json.users);
      showInvite(r.json.username, r.json.invite);
      setNewUser(""); setNewName(""); setNewRole("member");
    } else {
      setAdminMsg({ bad: true, text: r.json.error || "Could not add the user." });
    }
  }

  async function handleReset(username) {
    setAskUser(null);
    setAdminMsg(null); setInviteLink(null);
    const r = await post({ action: "resetUser", username: username });
    if (r.ok) { setUsers(r.json.users); showInvite(r.json.username, r.json.invite); }
    else setAdminMsg({ bad: true, text: r.json.error || "Could not reset." });
  }

  async function handleRemove(username) {
    setAskUser(null);
    setAdminMsg(null); setInviteLink(null);
    const r = await post({ action: "removeUser", username: username });
    if (r.ok) setUsers(r.json.users);
    else setAdminMsg({ bad: true, text: r.json.error || "Could not remove." });
  }

  async function handleRole(username, role) {
    setAdminMsg(null);
    const r = await post({ action: "setRole", username: username, role: role });
    if (r.ok) setUsers(r.json.users);
    else setAdminMsg({ bad: true, text: r.json.error || "Could not change the role." });
  }

  async function handleCopy() {
    try { await navigator.clipboard.writeText(inviteLink.url); setCopied(true); } catch (e) {}
  }

  if (!loaded) {
    return <div style={{ padding: 40, fontFamily: "Arial, sans-serif", color: "#4b5563" }}>Loading...</div>;
  }

  return (
    <>
      <Head>
        <title>{LAB_NAME + ": account"}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div style={{ minHeight: "100vh", background: "#f9fafb", fontFamily: "Arial, sans-serif" }}>
        <div style={{ background: HEADER_COLOR, color: "white", padding: "14px 20px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ fontSize: 15, fontWeight: 500 }}>{LAB_NAME}: account</div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", fontSize: 13 }}>
            <a href="/" style={{ color: "rgba(255,255,255,0.85)" }}>← Back to dashboard</a>
            <button onClick={handleSignOut} style={{ background: "rgba(255,255,255,0.15)", color: "white", border: "none", borderRadius: 6, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}>Sign out</button>
          </div>
        </div>

        <div style={{ maxWidth: 720, margin: "0 auto", padding: 16 }}>
          <div style={card}>
            <div style={h2}>Signed in as</div>
            <div style={{ fontSize: 14, color: "#111827" }}>{me.name} <span style={{ color: "#4b5563" }}>({me.username})</span></div>
            <div style={{ fontSize: 13, color: "#4b5563", marginTop: 4 }}>Role: {me.role === "admin" ? "Admin (can manage accounts)" : "Member"}</div>
          </div>

          <div style={card}>
            <div style={h2}>Change your password</div>
            <form onSubmit={handleChangePassword} style={{ maxWidth: 340 }}>
              <label style={lab}>Current password</label>
              <input aria-label="Current password" type="password" autoComplete="current-password" value={current} onChange={function (e) { setCurrent(e.target.value); }} required style={input} />
              <label style={lab}>New password (at least {MIN_PASSWORD} characters)</label>
              <input aria-label="New password" type="password" autoComplete="new-password" value={pw} onChange={function (e) { setPw(e.target.value); }} required style={input} />
              <label style={lab}>Repeat new password</label>
              <input aria-label="Repeat new password" type="password" autoComplete="new-password" value={pw2} onChange={function (e) { setPw2(e.target.value); }} required style={input} />
              {pwMsg && <div style={{ fontSize: 13, marginTop: 10, color: pwMsg.bad ? "#dc2626" : "#047857" }}>{pwMsg.text}</div>}
              <div style={{ marginTop: 14 }}><button type="submit" style={btn}>Change password</button></div>
            </form>
          </div>

          {me.role === "admin" && users && (
            <div style={card}>
              <div style={h2}>Accounts</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ textAlign: "left", color: "#4b5563", fontSize: 13, textTransform: "uppercase" }}>
                    <th style={{ padding: "6px 4px" }}>Name</th>
                    <th style={{ padding: "6px 4px" }}>Username</th>
                    <th style={{ padding: "6px 4px" }}>Role</th>
                    <th style={{ padding: "6px 4px" }}>Status</th>
                    <th style={{ padding: "6px 4px" }}></th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(function (u) {
                    const isMe = u.username === me.username;
                    return (
                      <tr key={u.username} style={{ borderTop: "1px solid #f3f4f6" }}>
                        <td style={{ padding: "8px 4px" }}>{u.name}{isMe ? " (you)" : ""}</td>
                        <td style={{ padding: "8px 4px", color: "#4b5563" }}>{u.username}</td>
                        <td style={{ padding: "8px 4px" }}>
                          <select aria-label={"Role for " + u.username} value={u.role} onChange={function (e) { handleRole(u.username, e.target.value); }} style={{ fontSize: 13, padding: "3px 4px" }}>
                            <option value="admin">Admin</option>
                            <option value="member">Member</option>
                          </select>
                        </td>
                        <td style={{ padding: "8px 4px", color: u.hasPassword ? "#047857" : "#b45309", fontSize: 13 }}>
                          {u.hasPassword ? "Active" : u.invitePending ? "Invite sent" : "Invite expired"}
                        </td>
                        <td style={{ padding: "8px 4px", textAlign: "right", whiteSpace: "nowrap" }}>
                          {!isMe && <button onClick={function () { setAskUser({ u: u.username, kind: "reset" }); }} style={btnGrey}>Reset password</button>}
                          {!isMe && <span> </span>}
                          {!isMe && <button onClick={function () { setAskUser({ u: u.username, kind: "remove" }); }} style={btnRed}>Remove</button>}
                        {askUser && askUser.u === u.username && (
                          <div role="alert" style={{ marginTop: 8, whiteSpace: "normal", textAlign: "left", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 6, padding: "8px 10px", fontSize: 13, color: "#374151", maxWidth: 380, marginLeft: "auto" }}>
                            <div style={{ marginBottom: 6 }}>{askUser.kind === "reset"
                              ? "Reset the password for " + u.username + "? Their current password stops working and you get a new one-time link to send them."
                              : "Remove the account " + u.username + "? They will no longer be able to sign in."}</div>
                            <button onClick={function () { if (askUser.kind === "reset") handleReset(u.username); else handleRemove(u.username); }} style={askUser.kind === "reset" ? btnGrey : btnRed}>{askUser.kind === "reset" ? "Yes, reset" : "Yes, remove"}</button>
                            <span> </span>
                            <button onClick={function () { setAskUser(null); }} style={btnGrey}>Cancel</button>
                          </div>
                        )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div style={{ borderTop: "1px solid #e5e7eb", marginTop: 16, paddingTop: 14 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#111827" }}>Add a person</div>
                <form onSubmit={handleAddUser} style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 4 }}>
                  <div style={{ flex: "1 1 130px" }}>
                    <label style={lab}>Username</label>
                    <input aria-label="Username" value={newUser} onChange={function (e) { setNewUser(e.target.value); }} placeholder="e.g. nozomu" required style={input} />
                  </div>
                  <div style={{ flex: "1 1 130px" }}>
                    <label style={lab}>Name</label>
                    <input aria-label="Name" value={newName} onChange={function (e) { setNewName(e.target.value); }} placeholder="e.g. Nozomu" required style={input} />
                  </div>
                  <div>
                    <label style={lab}>Role</label>
                    <select aria-label="Role" value={newRole} onChange={function (e) { setNewRole(e.target.value); }} style={{ fontSize: 13, padding: "8px 6px", borderRadius: 6, border: "1px solid #d1d5db" }}>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <button type="submit" style={btn}>Create invite link</button>
                </form>
              </div>

              {adminMsg && <div style={{ fontSize: 13, marginTop: 12, color: adminMsg.bad ? "#dc2626" : "#047857" }}>{adminMsg.text}</div>}

              {inviteLink && (
                <div style={{ marginTop: 14, background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 8, padding: 12 }}>
                  <div style={{ fontSize: 13, color: "#1e40af", marginBottom: 6 }}>
                    One-time link for <b>{inviteLink.username}</b>. Send it to them privately. It works once and expires in 7 days. It is shown only now.
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input aria-label="One-time link" readOnly value={inviteLink.url} onFocus={function (e) { e.target.select(); }} style={{ ...input, fontSize: 13, background: "white" }} />
                    <button onClick={handleCopy} style={btn}>{copied ? "Copied" : "Copy"}</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
