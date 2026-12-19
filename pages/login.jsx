import { useState, useEffect } from "react";
import Head from "next/head";
let LAB_CONFIG = {};
try { LAB_CONFIG = require("../config.js"); } catch (e) {}

const LAB_NAME = (LAB_CONFIG && LAB_CONFIG.labName) || "Lab";
const LAB_SUBTITLE = (LAB_CONFIG && LAB_CONFIG.labSubtitle) || "Grant Management System";
const MIN_PASSWORD = 10;

const box = {
  width: "100%", boxSizing: "border-box", border: "1px solid #d1d5db", borderRadius: 8,
  padding: "10px 12px", fontSize: 14, marginBottom: 12, outline: "none",
};
const label = { display: "block", fontSize: 13, color: "#4b5563", marginBottom: 6 };

function Field({ text, value, onChange, type, placeholder, autoFocus, autoComplete }) {
  return (
    <div>
      <label style={label}>{text}</label>
      <input aria-label={text} type={type || "text"} value={value} onChange={onChange} placeholder={placeholder || ""}
        autoFocus={!!autoFocus} autoComplete={autoComplete || "off"} required style={box} />
    </div>
  );
}

export default function Login() {
  // mode: loading | signin | setup | invite
  const [mode, setMode] = useState("loading");
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [setupCode, setSetupCode] = useState("");
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(function () {
    const q = new URLSearchParams(window.location.search);
    const inv = q.get("invite");
    const u = q.get("u");
    if (inv && u) {
      setInvite(inv);
      setUsername(u);
      setMode("invite");
      return;
    }
    fetch("/api/login")
      .then(function (r) { return r.json(); })
      .then(function (j) { setMode(j && j.needsSetup ? "setup" : "signin"); })
      .catch(function () { setMode("signin"); });
  }, []);

  async function post(url, body) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    let json = {};
    try { json = await res.json(); } catch (e) {}
    return { ok: res.ok, json: json };
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (mode !== "signin") {
      if (password.length < MIN_PASSWORD) { setError("Password must be at least " + MIN_PASSWORD + " characters."); return; }
      if (password !== password2) { setError("The two passwords do not match."); return; }
    }
    setBusy(true);
    try {
      let r;
      if (mode === "signin") {
        r = await post("/api/login", { username: username, password: password });
      } else if (mode === "setup") {
        r = await post("/api/account", { action: "setup", setupCode: setupCode, username: username, name: name, password: password });
      } else {
        r = await post("/api/account", { action: "setPassword", invite: invite, username: username, password: password });
      }
      if (r.ok) {
        window.location.href = "/";
        return;
      }
      setError(r.json.error || "Something went wrong. Try again.");
      if (mode === "signin") setPassword("");
    } catch (err) {
      setError("Something went wrong. Try again.");
    }
    setBusy(false);
  }

  const title = mode === "setup" ? "Create the first account"
    : mode === "invite" ? "Choose your password"
    : "Sign in";
  const button = busy ? "Please wait..." : mode === "signin" ? "Sign in" : mode === "setup" ? "Create account" : "Save password";

  return (
    <>
      <Head>
        <title>{LAB_NAME + ": sign in"}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>
      <div style={{ minHeight: "100vh", background: "#f3f4f6", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Arial, sans-serif", padding: 16 }}>
        <div style={{ background: "white", borderRadius: 12, padding: "36px 36px", width: "100%", maxWidth: 400, boxShadow: "0 1px 4px rgba(0,0,0,0.08)", border: "1px solid #e5e7eb" }}>
          <div style={{ marginBottom: 24 }}>
            <div style={{ fontSize: 18, fontWeight: 600, color: "#1e3a5f", marginBottom: 4 }}>{LAB_NAME}</div>
            <div style={{ fontSize: 13, color: "#4b5563" }}>{LAB_SUBTITLE}</div>
          </div>

          {mode === "loading" ? (
            <div style={{ fontSize: 13, color: "#4b5563" }}>Loading...</div>
          ) : (
            <form onSubmit={handleSubmit}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "#111827", marginBottom: 14 }}>{title}</div>

              {mode === "setup" && (
                <div style={{ fontSize: 13, color: "#4b5563", marginBottom: 14, lineHeight: 1.5 }}>
                  No accounts exist yet. Enter the current shared lab password once to prove it is you, then pick your own username and password. This account will be the admin.
                </div>
              )}
              {mode === "invite" && (
                <div style={{ fontSize: 13, color: "#4b5563", marginBottom: 14, lineHeight: 1.5 }}>
                  Setting the password for <b>{username}</b>. This link works once.
                </div>
              )}

              {mode === "setup" && (
                <Field text="Current shared lab password" type="password" value={setupCode}
                  onChange={function (e) { setSetupCode(e.target.value); }} autoFocus autoComplete="off" />
              )}
              {mode !== "invite" && (
                <Field text="Username" value={username} autoFocus={mode === "signin"} autoComplete="username"
                  onChange={function (e) { setUsername(e.target.value); }} placeholder={mode === "setup" ? "e.g. madhu" : ""} />
              )}
              {mode === "setup" && (
                <Field text="Your name (shown on saves)" value={name} autoComplete="name"
                  onChange={function (e) { setName(e.target.value); }} placeholder="e.g. Madhu" />
              )}
              <Field text={mode === "signin" ? "Password" : "New password (at least " + MIN_PASSWORD + " characters)"} type="password" value={password}
                autoFocus={mode === "invite"} autoComplete={mode === "signin" ? "current-password" : "new-password"}
                onChange={function (e) { setPassword(e.target.value); }} />
              {mode !== "signin" && (
                <Field text="Repeat new password" type="password" value={password2} autoComplete="new-password"
                  onChange={function (e) { setPassword2(e.target.value); }} />
              )}

              {error && <div style={{ fontSize: 13, color: "#ef4444", marginBottom: 12 }}>{error}</div>}

              <button type="submit" disabled={busy}
                style={{ width: "100%", background: busy ? "#93c5fd" : "#1d4ed8", color: "white", border: "none", borderRadius: 8, padding: "10px 0", fontSize: 14, fontWeight: 600, cursor: busy ? "not-allowed" : "pointer", marginTop: 4 }}>
                {button}
              </button>
            </form>
          )}

          <div style={{ marginTop: 20, fontSize: 13, color: "#4b5563", textAlign: "center" }}>
            Contact your lab manager if you need access.
          </div>
        </div>
      </div>
    </>
  );
}
