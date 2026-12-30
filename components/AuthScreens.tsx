"use client";
import { useState } from "react";

export function LoginScreen({ onLogin }: { onLogin: () => Promise<unknown> }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const res = await fetch("/api/auth/login", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(json.error || "Login failed."); return; }
    await onLogin();
  }
  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-[#f0f2f5]">
      <div className="hidden lg:flex flex-col justify-center p-14 text-white"
        style={{ background: "linear-gradient(150deg,#0e1e3a,#1877f2)" }}>
        <div className="text-7xl mb-4">🚗</div>
        <div className="text-5xl font-extrabold leading-tight">Vehicle<br />Management<br />System</div>
        <p className="mt-5 text-lg opacity-90 max-w-md">
          Multi-role, multi-department fleet, workshop, inventory, POS store,
          approvals, billing and reports — all in one place.</p>
        <div className="mt-8 grid gap-3 text-[15px]">
          {["🛠️ 4-stage approval workflow — Manager → Maintenance → CEO",
            "📦 Product inventory + barcode POS store",
            "🧾 Invoices, job cards and reports — with organization branding",
            "🔔 Maintenance, insurance aur licence reminders"].map((f) => (
            <div key={f} className="bg-white/10 rounded-xl px-4 py-3">{f}</div>
          ))}
        </div>
      </div>
      <div className="grid place-items-center p-5">
        <form onSubmit={submit} className="card" style={{ width: "min(420px,100%)", padding: 30 }}>
          <div className="text-center text-5xl mb-1">🚗</div>
          <h1 className="text-center text-[#1877f2]">Welcome Back</h1>
          <p className="muted text-center">Log in to open your dashboard</p>
          <label className="field">Email<input className="input" type="email" required autoComplete="username" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" /></label>
          <label className="field">Password<input className="input" type="password" required autoComplete="current-password" value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="Your password" /></label>
          {error && <p style={{ color: "#b3261e", fontWeight: 600 }}>{error}</p>}
          <button className="btn w-full !py-3 !text-lg" type="submit" disabled={busy}>
            {busy ? "Logging in…" : "Login"}</button>
          <p className="muted" style={{ fontSize: 12, textAlign: "center", marginTop: 14 }}>
            Demo accounts are listed in the README. Change the default password after first login.</p>
        </form>
      </div>
    </div>
  );
}



export function ForcePasswordChange({ name, onDone }: { name: string; onDone: () => Promise<unknown> }) {
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/change-password", { method: "POST",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword, newPassword }) });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) { setError(json.error || "Failed."); return; }
    await onDone();
  }
  return (
    <div className="min-h-screen grid place-items-center p-5 bg-[#f0f2f5]">
      <form onSubmit={submit} className="card" style={{ width: "min(420px,100%)", padding: 30 }}>
        <div className="text-center text-5xl mb-1">🔐</div>
        <h1 className="text-center text-[#1877f2]">Change Password</h1>
        <p className="muted text-center">Welcome {name}. For security, please change your default password before using the app.</p>
        <label className="field">Current (default) Password<input className="input" type="password" required
          value={currentPassword} onChange={(e) => setCurrent(e.target.value)} /></label>
        <label className="field">New Password (min 8 characters)<input className="input" type="password" required minLength={8}
          value={newPassword} onChange={(e) => setNew(e.target.value)} /></label>
        {error && <p style={{ color: "#b3261e", fontWeight: 600 }}>{error}</p>}
        <button className="btn w-full !py-3" type="submit">Set New Password</button>
      </form>
    </div>
  );
}


