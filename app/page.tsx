"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AppData, Expense, Garage, Role, ServiceRequest, User, Vehicle } from "@/lib/types";
import { today, uid } from "@/lib/types";

type View = "Dashboard" | "POS Store" | "Vehicles" | "Service Requests" | "Inventory" | "Services" | "Billing" | "Expenses" | "Reminders" | "Drivers" | "Departments" | "Workshops" | "Users & Roles" | "Reports" | "Organization";
const VIEWS: { name: View; icon: string }[] = [
  { name: "Dashboard", icon: "🏠" }, { name: "POS Store", icon: "🛒" }, { name: "Vehicles", icon: "🚗" },
  { name: "Service Requests", icon: "🛠️" }, { name: "Inventory", icon: "📦" },
  { name: "Services", icon: "🧰" }, { name: "Billing", icon: "🧾" },
  { name: "Expenses", icon: "💰" }, { name: "Reminders", icon: "🔔" },
  { name: "Drivers", icon: "👨‍✈️" }, { name: "Departments", icon: "🏢" },
  { name: "Workshops", icon: "🏭" }, { name: "Users & Roles", icon: "👥" },
  { name: "Reports", icon: "📊" }, { name: "Organization", icon: "⚙️" },
];
const ROLES: Role[] = ["Admin", "Driver", "Secretary", "Department Manager", "Maintenance Incharge", "CEO Office"];

import { money, fmtDate, serviceDue, badgeClass } from "@/lib/format";
import { RequestCard } from "@/components/RequestCard";
import { PrintRequest, PrintInvoice, PrintReceipt, PrintBarcodeLabels } from "@/components/print";
import { Reports } from "@/components/Reports";
import { OrganizationForm } from "@/components/OrganizationForm";
import { ModalForm } from "@/components/ModalForm";
import { LoginScreen, ForcePasswordChange } from "@/components/AuthScreens";
import { PosStore } from "@/components/PosStore";
import { Barcode } from "@/components/Barcode";

export default function Home() {
  const [data, setData] = useState<AppData | null>(null);
  const [me, setMe] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [view, setView] = useState<View>("Dashboard");
  const [modal, setModal] = useState<string | null>(null);
  const [printDoc, setPrintDoc] = useState<React.ReactNode | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [mobileNav, setMobileNav] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: "ok" | "err" } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  function notify(msg: string, kind: "ok" | "err" = "ok") {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 4200);
  }
  const q = search.trim().toLowerCase();
  const match = (...fields: (string | undefined)[]) =>
    !q || fields.some((f) => (f || "").toLowerCase().includes(q));

  async function reload(): Promise<AppData | null> {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const res = await fetch("/api/bootstrap", { cache: "no-store", signal: ctrl.signal })
        .finally(() => clearTimeout(timer));
      if (res.status === 401) { setMe(null); setData(null); setAuthChecked(true); return null; }
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) throw new Error(json.error || "No data received from server.");
      setMe(json.user); setData(json.data); setAuthChecked(true); setLoadError("");
      return json.data as AppData;
    } catch (e: any) {
      setAuthChecked(true);
      setLoadError(e?.name === "AbortError"
        ? "Server is taking too long to respond. Make sure the app is running with: npm run build, then npm start — and open http://localhost:3000 (not the HTML file directly)."
        : (e?.message || "Network error — please check that the server is running."));
      return null;
    }
  }
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setModal(null); setMobileNav(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (data) document.documentElement.style.setProperty("--brand", data.organization.primaryColor || "#0b5cad");
  }, [data]);

  // Single UI <-> API connection point. Every mutation goes through here:
  // server response -> fresh bootstrap reload -> UI re-renders from server data.
  // The UI never invents data locally, so screen and database stay consistent.
  async function api(url: string, method: string, body?: unknown, successMsg?: string) {
    setBusy(true);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (res.status === 401) { setMe(null); setData(null); notify("Session expired — please log in again.", "err"); throw new Error("unauthorized"); }
      if (!res.ok) { notify(json.error || "Request failed.", "err"); throw new Error(json.error || "failed"); }
      const fresh = await reload();
      setPrintDoc(null); // purana print document stale data na dikhaye
      if (successMsg) notify(successMsg);
      return { ...json, _fresh: fresh };
    } catch (e: any) {
      if (e?.message && !["failed", "unauthorized"].includes(e.message) && e.name === "TypeError")
        notify("Network error — could not connect to the server.", "err");
      throw e;
    } finally { setBusy(false); }
  }

  const reminders = useMemo(() => {
    const list: { id: string; vehicle: Vehicle; text: string; level: "red" | "amber" }[] = [];
    if (!data) return list;
    for (const v of data.vehicles) {
      const s = serviceDue(v);
      if (s.due) list.push({ id: v.id + "-svc", vehicle: v, level: s.overdue ? "red" : "amber",
        text: `Service ${s.overdue ? "OVERDUE" : "due soon"} — at ${s.byKm.toLocaleString()} km (${s.kmLeft.toLocaleString()} km left) or by ${fmtDate(s.byDate)} (${s.daysLeft} days)` });
      for (const [label, date] of [["Insurance", v.insuranceExpiry], ["Registration", v.registrationExpiry]] as const) {
        const days = Math.ceil((new Date(date).getTime() - Date.now()) / 86400000);
        if (days <= 45) list.push({ id: v.id + label, vehicle: v, level: days < 0 ? "red" : "amber",
          text: `${label} ${days < 0 ? "EXPIRED" : "expires"} ${fmtDate(date)} (${days} days)` });
      }
    }
    for (const d of data.drivers) {
      const days = Math.ceil((new Date(d.licenseExpiry).getTime() - Date.now()) / 86400000);
      if (days <= 45) {
        const v = data.vehicles.find((x) => x.driverId === d.id);
        if (v) list.push({ id: d.id + "-lic", vehicle: v, level: days < 0 ? "red" : "amber",
          text: `Driver ${d.name} licence ${days < 0 ? "EXPIRED" : "expires"} ${fmtDate(d.licenseExpiry)} (${days} days)` });
      }
    }
    return list;
  }, [data]);

  if (!authChecked) return (
    <div className="min-h-screen grid place-items-center bg-[#f0f2f5]">
      <div className="text-center"><div className="text-6xl mb-3">🚗</div>
      <div className="font-bold text-lg">Vehicle Management System</div>
      <div className="muted">Loading vehicles and data…</div></div>
    </div>);
  if (loadError && !data) return (
    <div className="min-h-screen grid place-items-center bg-[#f0f2f5] p-5">
      <div className="card text-center" style={{ width: "min(440px,100%)", padding: 30 }}>
        <div className="text-5xl mb-2">⚠️</div>
        <h1>Could not connect to the server</h1>
        <p className="muted">{loadError}</p>
        <button className="btn" onClick={() => reload()}>🔄 Try again</button>
      </div>
    </div>);
  if (!me || !data) return <LoginScreen onLogin={reload} />;
  if (me.mustChangePassword) return <ForcePasswordChange name={me.name} onDone={reload} />;
  const deptName = (id?: string) => data.departments.find((d) => d.id === id)?.name || "-";
  const driverName = (id?: string) => data.drivers.find((d) => d.id === id)?.name || "Unassigned";
  const vehicleLabel = (id: string) => { const v = data.vehicles.find((x) => x.id === id); return v ? `${v.plateNumber} · ${v.make} ${v.model}` : id; };
  const garageName = (id?: string) => data.garages.find((g) => g.id === id)?.name || "-";
  const cur = data.organization.currency;


  const pendingForMe = data.requests.filter((r) =>
    (me.role === "Department Manager" && r.status === "Pending Department Manager" && r.departmentId === me.departmentId) ||
    (me.role === "Maintenance Incharge" && r.status === "Pending Maintenance Incharge") ||
    (me.role === "CEO Office" && r.status === "Pending CEO Office") ||
    (me.role === "Admin" && r.status.startsWith("Pending")));

  function update(_fn: (d: AppData) => AppData) { /* server is source of truth; mutations use api() */ }

  // ---------- Service request workflow (server-enforced authorization) ----------
  async function actOnRequest(req: ServiceRequest, action: "approve" | "reject" | "start" | "complete", garageId?: string, note?: string, actualCost?: number) {
    try { await api("/api/requests/action", "POST", { id: req.id, action, garageId, note, actualCost }, `Request ${action} done.`); } catch { /* toast shown */ }
  }

  const totalExpenses = data.expenses.reduce((s, e) => s + e.amount, 0);
  const monthExpenses = data.expenses.filter((e) => e.date.startsWith(today().slice(0, 7))).reduce((s, e) => s + e.amount, 0);

  return (
    <div style={{ display: "flex", minHeight: "100vh" }}>
      {/* Sidebar */}
      <aside className={`no-print app-sidebar bg-white border-r border-[#e4e6eb] shadow-[0_1px_4px_rgba(0,0,0,.08)] ${mobileNav ? "open" : ""}`}>
        <div className="row" style={{ marginBottom: 6 }}>
          {data.organization.logoDataUrl
            ? <img src={data.organization.logoDataUrl} alt="logo" style={{ width: 44, height: 44, objectFit: "contain", background: "#fff", borderRadius: 8 }} />
            : <div style={{ width: 44, height: 44, borderRadius: 8, background: "var(--brand)", display: "grid", placeItems: "center", fontSize: 22 }}>🚗</div>}
          <div>
            <div className="font-extrabold text-[#1877f2] leading-tight">{data.organization.name}</div>
            <div className="text-xs text-[#65676b]">Vehicle Management</div>
          </div>
        </div>
        <div className="flex items-center gap-2.5 bg-[#f0f2f5] rounded-xl p-3 my-3">
          <div className="w-10 h-10 rounded-full bg-[#1877f2] text-white grid place-items-center font-bold text-lg shrink-0">{me.name.charAt(0)}</div>
          <div className="min-w-0">
            <div className="font-bold truncate">{me.name}</div>
            <div className="text-xs text-[#65676b] truncate">{me.email}</div>
          </div>
        </div>
        <div className="text-xs text-[#65676b] mb-3">
          {me.role}{me.departmentId ? ` · ${deptName(me.departmentId)}` : ""}
          {pendingForMe.length > 0 && <span className="badge amber" style={{ marginLeft: 8 }}>{pendingForMe.length} pending</span>}
        </div>
        <nav style={{ display: "grid", gap: 4 }}>
          {VIEWS.filter(({ name: v }) => v !== "POS Store" || me.role !== "Driver").map(({ name: v, icon }) => {
            const count = v === "Reminders" ? reminders.length
              : v === "Service Requests" ? pendingForMe.length
              : v === "Inventory" ? data.products.filter((x) => x.stockQty <= x.minStock).length : 0;
            return (
            <button key={v} onClick={() => { setView(v); setPrintDoc(null); setSearch(""); setStatusFilter("All"); setMobileNav(false); }}
              className={`flex items-center gap-3 text-left px-3 py-2.5 rounded-lg border-0 cursor-pointer transition hover:bg-[#f2f2f2] ${view === v ? "bg-[#e7f0fe] text-[#1877f2] font-bold" : "bg-transparent font-medium"}`}>
              <span className="text-xl w-7 text-center">{icon}</span><span className="flex-1">{v}</span>
              {count > 0 && <span className="bg-[#e41e3f] text-white text-xs font-bold rounded-full min-w-5 h-5 grid place-items-center px-1">{count}</span>}
            </button>); })}
        </nav>
        <div style={{ display: "grid", gap: 8, marginTop: 18 }}>
          <button className="btn secondary small" onClick={async () => {
            const currentPassword = prompt("Current password"); if (!currentPassword) return;
            const newPassword = prompt("New password (min 8 characters)"); if (!newPassword) return;
            try { await api("/api/auth/change-password", "POST", { currentPassword, newPassword }); notify("Password changed."); } catch { /* alert shown */ }
          }}>Change Password</button>
          <button className="btn secondary small" onClick={async () => {
            await fetch("/api/auth/logout", { method: "POST" }); setMe(null); setData(null);
          }}>Logout</button>
        </div>
      </aside>

      {/* Main */}
      <main className="app-main">
        {busy && <div className="no-print" style={{ position: "fixed", top: 0, left: 0, right: 0, height: 4, zIndex: 100,
          background: "linear-gradient(90deg,var(--brand),#42b883)", animation: "pulse 1s infinite" }} />}
        {toast && (
          <div className="no-print" style={{ position: "fixed", bottom: 22, right: 22, zIndex: 100, maxWidth: 380,
            background: toast.kind === "ok" ? "#1c7c43" : "#b3261e", color: "#fff", borderRadius: 12,
            padding: "13px 18px", fontWeight: 600, boxShadow: "0 12px 28px rgba(0,0,0,.28)" }}>
            {toast.kind === "ok" ? "✅ " : "⚠️ "}{toast.msg}
          </div>
        )}
        {/* Top bar */}
        <div className="no-print topbar">
          <button className="btn secondary small lg:hidden" onClick={() => setMobileNav(!mobileNav)}>☰ Menu</button>
          <div className="font-bold text-lg">{view}</div>
          <div className="flex-1" />
          <button className="btn secondary small" onClick={() => setView("Reminders")}>
            🔔 Reminders{reminders.length > 0 && <span className="badge red" style={{ marginLeft: 6 }}>{reminders.length}</span>}
          </button>
          <button className="btn secondary small" onClick={() => setView("Service Requests")}>
            🛠️ Approvals{pendingForMe.length > 0 && <span className="badge amber" style={{ marginLeft: 6 }}>{pendingForMe.length}</span>}
          </button>
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <div className="w-9 h-9 rounded-full text-white grid place-items-center font-bold"
              style={{ background: "var(--brand)" }}>{me.name.charAt(0)}</div>
            <div className="hidden sm:block leading-tight">
              <div className="font-bold text-sm">{me.name}</div>
              <div className="text-xs text-[#65676b]">{me.role}</div>
            </div>
          </div>
        </div>
        {printDoc ? (
          <div>
            <div className="row no-print" style={{ marginBottom: 14 }}>
              <button className="btn" onClick={() => window.print()}>🖨 Print / Save PDF</button>
              <button className="btn secondary" onClick={() => setPrintDoc(null)}>← Back</button>
            </div>
            <div className="card print-area">{printDoc}</div>
          </div>
        ) : (
          <>
            {view === "Dashboard" && (
              <>
                <div className="page-head"><div><h1>🏠 Dashboard</h1></div></div>
                <p className="muted">Welcome, {me.name} ({me.role})</p>
                <div className="grid cols4" style={{ margin: "16px 0" }}>
                  {[
                    ["Total Vehicles", data.vehicles.length],
                    ["Assigned", data.vehicles.filter((v) => v.status === "Assigned").length],
                    ["In Maintenance", data.vehicles.filter((v) => v.status === "In Maintenance").length],
                    ["Pending Approvals (you)", pendingForMe.length],
                    ["Open Requests", data.requests.filter((r) => !["Completed", "Rejected", "Cancelled"].includes(r.status)).length],
                    ["Reminders", reminders.length],
                    ["Expenses (this month)", money(monthExpenses, cur)],
                    ["Expenses (total)", money(totalExpenses, cur)],
                    ["Products in Inventory", data.products.length],
                    ["Low Stock Alerts", data.products.filter((x) => x.stockQty <= x.minStock).length],
                    ["Inventory Value", money(data.products.reduce((s, x) => s + x.stockQty * x.purchasePrice, 0), cur)],
                    ["Billed (Invoices)", money(data.invoices.filter((i) => i.status !== "Cancelled").reduce((s, i) => s + i.total, 0), cur)],
                    ...(me.role !== "Driver" ? [["POS Sales (total)", money(data.posSales.filter((x) => x.status !== "Voided").reduce((s, x) => s + x.total, 0), cur)] as [string, string]] : []),
                  ].map(([label, val]) => (
                    <div className="stat-card" key={String(label)}><div className="stat-label">{label}</div><div className="stat">{val}</div></div>
                  ))}
                </div>
                <DashboardCharts data={data} cur={cur} />
                <div className="grid cols2">
                  <div className="card">
                    <h2>⚠ Maintenance Reminders</h2>
                    {reminders.length === 0 ? <p className="muted">No reminders. All vehicles are within service limits.</p> :
                      reminders.slice(0, 6).map((r) => (
                        <p key={r.id}><span className={`badge ${r.level}`}>{vehicleLabel(r.vehicle.id)}</span>{" "}
                          {r.text}<br /><span className="muted">Driver: {driverName(r.vehicle.driverId)} · {deptName(r.vehicle.departmentId)}</span></p>
                      ))}
                    <button className="btn small secondary" onClick={() => setView("Reminders")}>View all reminders</button>
                  </div>
                  <div className="card">
                    <h2>Recent Service Requests</h2>
                    {data.requests.slice(0, 6).map((r) => (
                      <p key={r.id}><b>{r.requestNumber}</b> {r.title} — {vehicleLabel(r.vehicleId)} <span className={badgeClass(r.status)}>{r.status}</span></p>
                    ))}
                    <button className="btn small secondary" onClick={() => setView("Service Requests")}>Open requests</button>
                  </div>
                </div>
              </>
            )}

            {view === "POS Store" && (
              <PosStore data={data} me={me} cur={cur} api={api}
                onReceipt={(sale) => setPrintDoc(
                  <PrintReceipt org={data.organization} sale={sale} cur={cur} />)} />
            )}

            {view === "Vehicles" && (
              <>
                <div className="row spread"><div><h1>🚗 Vehicles</h1><p className="muted">Which vehicle is with which driver, service due status and assignment.</p></div>
                  <button className="btn" onClick={() => setModal("vehicle")}>+ Add Vehicle</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search plate, vehicle, driver, department…"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
                  <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    {["All", "Available", "Assigned", "In Maintenance", "Out of Service"].map((s) => <option key={s}>{s}</option>)}
                  </select></div>
                <div className="table-wrap">
                  <table><thead><tr><th>Plate</th><th>Vehicle</th><th>Department</th><th>Driver</th><th>Status</th><th>Odometer</th><th>Next Service</th><th>Insurance / Reg.</th><th></th></tr></thead>
                  <tbody>{data.vehicles.filter((v) => (statusFilter === "All" || v.status === statusFilter) &&
                    match(v.plateNumber, v.make, v.model, driverName(v.driverId), deptName(v.departmentId), v.status))
                    .map((v) => { const s = serviceDue(v); return (
                    <tr key={v.id}>
                      <td><b>{v.plateNumber}</b></td><td>{v.make} {v.model} ({v.year})<br /><span className="muted">{v.type} · {v.fuelType}</span></td>
                      <td>{deptName(v.departmentId)}</td><td>{driverName(v.driverId)}</td>
                      <td><span className={badgeClass(v.status)}>{v.status}</span></td>
                      <td>{v.odometer.toLocaleString()} km</td>
                      <td>{s.byKm.toLocaleString()} km / {s.byDate}<br /><span className={`badge ${s.overdue ? "red" : s.due ? "amber" : "green"}`}>{s.overdue ? "OVERDUE" : `${s.kmLeft.toLocaleString()} km left`}</span></td>
                      <td>{fmtDate(v.insuranceExpiry)}<br />{fmtDate(v.registrationExpiry)}</td>
                      <td><div className="row">
                        <select className="input" style={{ width: 150 }} value={v.driverId || ""} onChange={async (e) => {
                          try { await api("/api/vehicles", "PATCH", { id: v.id, driverId: e.target.value || null }); } catch { /* alert shown */ }
                        }}>
                          <option value="">Unassigned</option>
                          {data.drivers.filter((dr) => dr.departmentId === v.departmentId)
                            .map((dr) => <option key={dr.id} value={dr.id}>{dr.name}</option>)}
                        </select>
                        <select className="input" style={{ width: 140 }} value={v.status}
                          disabled={v.status === "In Maintenance"}
                          onChange={async (e) => { try { await api("/api/vehicles", "PATCH", { id: v.id, status: e.target.value }); } catch { /* toast shown by api() */ } }}>
                          {["Available", "Assigned", "In Maintenance", "Out of Service"].map((s) => <option key={s}>{s}</option>)}
                        </select>
                        <button className="btn small secondary" onClick={async () => {
                          const km = prompt("Update odometer (km)", String(v.odometer));
                          if (km) { try { await api("/api/vehicles", "PATCH", { id: v.id, odometer: Number(km) }); } catch { /* alert shown */ } }
                        }}>Odometer</button>
                      </div></td>
                    </tr>); })}
                  </tbody></table>
                </div>
              </>
            )}

            {view === "Service Requests" && (
              <>
                <div className="row spread"><div><h1>🛠️ Service Requests</h1>
                  <p className="muted">Driver/Secretary raises → Department Manager → Maintenance Incharge (garage selection) → CEO Office final approval.</p></div>
                  <button className="btn" onClick={() => setModal("request")}>+ Raise Request</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search request no, title, vehicle…"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
                  <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    {["All", "Pending Department Manager", "Pending Maintenance Incharge", "Pending CEO Office",
                      "Approved", "In Progress", "Completed", "Rejected"].map((s) => <option key={s}>{s}</option>)}
                  </select></div>
                <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
                  {data.requests.filter((r) => (statusFilter === "All" || r.status === statusFilter) &&
                    match(r.requestNumber, r.title, vehicleLabel(r.vehicleId), r.raisedByName, r.status)).map((r) => (
                    <RequestCard key={r.id} r={r} me={me} data={data} vehicleLabel={vehicleLabel} deptName={deptName}
                      garageName={garageName} cur={cur} onAct={actOnRequest}
                      onPrint={() => setPrintDoc(<PrintRequest org={data.organization} r={r} vehicleLabel={vehicleLabel(r.vehicleId)}
                        dept={deptName(r.departmentId)} garage={garageName(r.garageId)} cur={cur} />)} />
                  ))}
                  {data.requests.filter((r) => (statusFilter === "All" || r.status === statusFilter) &&
                    match(r.requestNumber, r.title, vehicleLabel(r.vehicleId))).length === 0 &&
                    <div className="card empty"><span className="empty-icon">🛠️</span>No service requests found.</div>}
                </div>
              </>
            )}


            {view === "Inventory" && (
              <>
                <div className="row spread"><div><h1>📦 Product Inventory</h1>
                  <p className="muted">Spare parts and product stock. Low stock shows a red alert. Stock is deducted automatically when a service is completed.</p></div>
                  <button className="btn" onClick={() => setModal("product")}>+ Add Product</button></div>
                <div className="grid cols4" style={{ margin: "16px 0" }}>
                  {[["Total Products", data.products.length],
                    ["Low Stock", data.products.filter((x) => x.stockQty <= x.minStock).length],
                    ["Stock Value (purchase)", money(data.products.reduce((s, x) => s + x.stockQty * x.purchasePrice, 0), cur)],
                    ["Stock Value (sale)", money(data.products.reduce((s, x) => s + x.stockQty * x.salePrice, 0), cur)],
                  ].map(([label, val]) => (
                    <div className="stat-card" key={String(label)}><div className="stat-label">{label}</div><div className="stat">{val}</div></div>
                  ))}
                </div>
                <div className="searchbar" style={{ marginBottom: 16 }}><input className="input" placeholder="🔍 Search SKU, product, category, supplier…"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
                  <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    {["All", "Low Stock", "In Stock"].map((s) => <option key={s}>{s}</option>)}
                  </select></div>
                <div className="table-wrap" style={{ marginTop: 0 }}>
                  <table><thead><tr><th>SKU / Barcode</th><th>Product</th><th>Category</th><th>Purchase</th><th>Sale Price</th><th>Stock</th><th>Supplier / Store</th><th>Actions</th></tr></thead>
                  <tbody>{data.products.filter((x) =>
                    (statusFilter === "All" || (statusFilter === "Low Stock" ? x.stockQty <= x.minStock : x.stockQty > x.minStock)) &&
                    match(x.sku, x.name, x.category, x.supplier)).map((x) => (
                    <tr key={x.id}><td>{x.sku}<div className="muted" style={{ fontSize: 12 }}>{x.barcode}</div>
                        <Barcode value={x.barcode} height={28} fontSize={10} /></td><td><b>{x.name}</b></td><td>{x.category}</td>
                      <td>{money(x.purchasePrice, cur)}</td><td>{money(x.salePrice, cur)}</td>
                      <td><span className={`badge ${x.stockQty <= 0 ? "red" : x.stockQty <= x.minStock ? "amber" : "green"}`}>
                        {x.stockQty} {x.unit}{x.stockQty <= x.minStock ? " · LOW" : ""}</span>
                        <div className="muted" style={{ fontSize: 12 }}>min {x.minStock}</div></td>
                      <td>{x.supplier || "-"}<br /><span className="muted">{garageName(x.garageId)}</span></td>
                      <td><div className="row">
                        <button className="btn small success" onClick={async () => { const q = prompt(`Stock IN — ${x.name} (qty)`); if (q) { try { await api("/api/products", "PATCH", { id: x.id, stockDelta: Number(q), reason: "Purchase / stock in" }); } catch { /* toast shown by api() */ } } }}>+ Stock In</button>
                        <button className="btn small secondary" onClick={() => setPrintDoc(
                          <PrintBarcodeLabels org={data.organization} product={x} cur={cur} />)}>🏷 Labels</button>
                        <button className="btn small secondary" onClick={async () => { const q = prompt(`Stock OUT — ${x.name} (qty)`); if (q) { try { await api("/api/products", "PATCH", { id: x.id, stockDelta: -Number(q), reason: "Manual stock out" }); } catch { /* toast shown by api() */ } } }}>− Out</button>
                      </div></td></tr>
                  ))}</tbody></table>
                </div>
                <div className="card" style={{ marginTop: 16 }}>
                  <h2>Recent Stock Movements</h2>
                  {data.stockMovements.length === 0 ? <p className="muted">No stock movements yet.</p> : (
                    <table><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Qty</th><th>Reason</th><th>By</th></tr></thead>
                    <tbody>{data.stockMovements.slice(0, 15).map((m) => (
                      <tr key={m.id}><td>{fmtDate(m.createdAt)}</td>
                        <td>{data.products.find((x) => x.id === m.productId)?.name || m.productId}</td>
                        <td><span className={`badge ${m.type === "IN" ? "green" : "red"}`}>{m.type}</span></td>
                        <td>{m.qty}</td><td>{m.reason}</td><td>{m.createdBy}</td></tr>
                    ))}</tbody></table>
                  )}
                </div>
              </>
            )}

            {view === "Services" && (
              <>
                <div className="row spread"><div><h1>🧰 Services Catalog</h1>
                  <p className="muted">Labour services with fixed price — service request mein select karke add hote hain.</p></div>
                  <button className="btn" onClick={() => setModal("service")}>+ Add Service</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search service, code, category…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="grid cols2" style={{ marginTop: 16 }}>
                  {data.services.filter((s) => match(s.name, s.code, s.category)).map((s) => (
                    <div className="card" key={s.id}>
                      <div className="row spread"><h2 style={{ margin: 0 }}>{s.name}</h2><span className="badge blue">{money(s.price, cur)}</span></div>
                      <p className="muted">{s.code} · {s.category} · ~{s.durationMinutes} min<br />{s.description || ""}</p>
                      <button className="btn small secondary" onClick={async () => { const pr = prompt("New price", String(s.price)); if (pr) { try { await api("/api/services", "PATCH", { id: s.id, price: Number(pr) }); } catch { /* toast shown by api() */ } } }}>Edit Price</button>
                    </div>
                  ))}
                </div>
              </>
            )}

            {view === "Billing" && (
              <>
                <div className="page-head"><div><h1>🧾 Billing / Invoices</h1><p>Generate invoices from completed service requests, with product and service line items.</p></div></div>
                <div className="card" style={{ marginTop: 16 }}>
                  <h2>Ready to Bill (Completed, no invoice)</h2>
                  {data.requests.filter((r) => r.status === "Completed" && !data.invoices.some((i) => i.requestId === r.id && i.status !== "Cancelled")).map((r) => (
                    <div className="row spread" key={r.id} style={{ padding: "8px 0", borderBottom: "1px solid #e4e6eb" }}>
                      <span><b>{r.requestNumber}</b> {r.title} — {vehicleLabel(r.vehicleId)} · {money((r.items || []).reduce((s, i) => s + i.total, 0) || r.actualCost || 0, cur)}</span>
                      <button className="btn small" onClick={async () => {
                        const taxPercent = Number(prompt("Tax % (0 if none)", "0") || 0);
                        const discount = Number(prompt("Discount amount (0 if none)", "0") || 0);
                        try { await api("/api/invoices", "POST", { requestId: r.id, taxPercent, discount }); } catch { /* toast shown by api() */ }
                      }}>Generate Invoice</button>
                    </div>
                  ))}
                  {data.requests.filter((r) => r.status === "Completed" && !data.invoices.some((i) => i.requestId === r.id && i.status !== "Cancelled")).length === 0 &&
                    <p className="muted">No pending billing.</p>}
                </div>
                <div className="card" style={{ marginTop: 16, overflowX: "auto" }}>
                  <h2>Invoices</h2>
                  <table><thead><tr><th>Invoice</th><th>Request</th><th>Vehicle</th><th>Department</th><th>Subtotal</th><th>Discount</th><th>Tax</th><th>Total</th><th>Status</th><th></th></tr></thead>
                  <tbody>{data.invoices.map((inv) => { const r = data.requests.find((x) => x.id === inv.requestId); return (
                    <tr key={inv.id}><td><b>{inv.invoiceNumber}</b><br /><span className="muted">{fmtDate(inv.issuedAt)}</span></td>
                      <td>{r?.requestNumber || "-"}</td><td>{r ? vehicleLabel(r.vehicleId) : "-"}</td><td>{deptName(inv.departmentId)}</td>
                      <td>{money(inv.subtotal, cur)}</td><td>{money(inv.discount, cur)}</td>
                      <td>{money(inv.taxAmount, cur)} ({inv.taxPercent}%)</td><td><b>{money(inv.total, cur)}</b></td>
                      <td><span className={badgeClass(inv.status === "Paid" ? "Approved" : inv.status === "Cancelled" ? "Rejected" : "Pending")}>{inv.status}</span></td>
                      <td><div className="row">
                        <button className="btn small secondary" onClick={() => r && setPrintDoc(
                          <PrintInvoice org={data.organization} inv={inv} r={r} vehicleLabel={vehicleLabel(r.vehicleId)} dept={deptName(inv.departmentId)} cur={cur} />)}>🖨 Print</button>
                        {inv.status === "Issued" && <button className="btn small success" onClick={async () => { try { await api("/api/invoices", "PATCH", { id: inv.id, status: "Paid" }); } catch { /* toast shown by api() */ } }}>Mark Paid</button>}
                      </div></td></tr>); })}
                    {data.invoices.length === 0 && <tr><td className="muted">No invoices yet.</td></tr>}
                  </tbody></table>
                </div>
              </>
            )}

            {view === "Expenses" && (
              <>
                <div className="row spread"><div><h1>💰 Vehicle Expenses</h1><p className="muted">Fuel, maintenance, repair and all vehicle costs. Total: <b>{money(totalExpenses, cur)}</b></p></div>
                  <button className="btn" onClick={() => setModal("expense")}>+ Record Expense</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search vehicle, category, description, vendor…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="table-wrap">
                  <table><thead><tr><th>Date</th><th>Vehicle</th><th>Department</th><th>Category</th><th>Description</th><th>Vendor / Garage</th><th>Amount</th><th>Recorded By</th></tr></thead>
                  <tbody>{data.expenses.filter((e) => match(vehicleLabel(e.vehicleId), e.category, e.description, e.vendor, deptName(e.departmentId))).map((e) => (
                    <tr key={e.id}><td>{fmtDate(e.date)}</td><td>{vehicleLabel(e.vehicleId)}</td><td>{deptName(e.departmentId)}</td>
                      <td><span className="badge blue">{e.category}</span></td><td>{e.description}</td>
                      <td>{e.vendor || garageName(e.garageId)}</td><td><b>{money(e.amount, cur)}</b></td><td>{e.recordedBy}</td></tr>
                  ))}</tbody></table>
                </div>
              </>
            )}

            {view === "Reminders" && (
              <>
                <div className="page-head"><div><h1>🔔 Maintenance Reminders</h1><p>Service due by km/date, insurance, registration and driver licence expiry. Drivers see reminders for their assigned vehicle.</p></div></div>
                <div className="card" style={{ marginTop: 16 }}>
                  {reminders.length === 0 ? <p className="muted">No reminders.</p> : (
                    <table><thead><tr><th>Vehicle</th><th>Driver</th><th>Department</th><th>Reminder</th></tr></thead>
                    <tbody>{reminders.map((r) => (
                      <tr key={r.id}><td><b>{vehicleLabel(r.vehicle.id)}</b></td><td>{driverName(r.vehicle.driverId)}</td>
                        <td>{deptName(r.vehicle.departmentId)}</td><td><span className={`badge ${r.level}`}>{r.text}</span></td></tr>
                    ))}</tbody></table>
                  )}
                </div>
              </>
            )}

            {view === "Drivers" && (
              <>
                <div className="row spread"><h1>👨‍✈️ Drivers</h1><button className="btn" onClick={() => setModal("driver")}>+ Add Driver</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search driver, licence, department…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="table-wrap">
                  <table><thead><tr><th>Name</th><th>Department</th><th>Licence</th><th>Licence Expiry</th><th>Phone</th><th>Assigned Vehicle</th></tr></thead>
                  <tbody>{data.drivers.filter((d) => match(d.name, d.licenseNumber, deptName(d.departmentId))).map((d) => (
                    <tr key={d.id}><td><b>{d.name}</b></td><td>{deptName(d.departmentId)}</td><td>{d.licenseNumber}</td><td>{fmtDate(d.licenseExpiry)}</td><td>{d.phone}</td>
                      <td>{data.vehicles.filter((v) => v.driverId === d.id).map((v) => v.plateNumber).join(", ") || "-"}</td></tr>
                  ))}</tbody></table>
                </div>
              </>
            )}

            {view === "Departments" && (
              <>
                <div className="row spread"><h1>🏢 Departments</h1><button className="btn" onClick={() => setModal("department")}>+ Add Department</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search department…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="grid cols4" style={{ marginTop: 16 }}>
                  {data.departments.filter((d) => match(d.name, d.code)).map((d) => (
                    <div className="card" key={d.id}><h2>{d.name}</h2>
                      <p className="muted">Code: {d.code}<br />Manager: {data.users.find((u) => u.role === "Department Manager" && u.departmentId === d.id)?.name || "Not assigned"}<br />
                      Vehicles: {data.vehicles.filter((v) => v.departmentId === d.id).length}<br />
                      Expenses: {money(data.expenses.filter((e) => e.departmentId === d.id).reduce((s, e) => s + e.amount, 0), cur)}</p></div>
                  ))}
                </div>
              </>
            )}

            {view === "Workshops" && (
              <>
                <div className="row spread"><div><h1>🏭 Workshops & Garages</h1><p className="muted">In-house workshop and external garages for maintenance.</p></div>
                  <button className="btn" onClick={() => setModal("garage")}>+ Add Workshop / Garage</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search workshop, garage, specialty…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="grid cols2" style={{ marginTop: 16 }}>
                  {data.garages.filter((g) => match(g.name, g.type, g.specialties, g.contactPerson)).map((g) => (
                    <div className="card" key={g.id}>
                      <div className="row spread"><h2>{g.name}</h2><span className={`badge ${g.type === "In-House Workshop" ? "green" : "blue"}`}>{g.type}</span></div>
                      <p className="muted">{g.address}<br />Contact: {g.contactPerson} · {g.phone}{g.email ? ` · ${g.email}` : ""}<br />Specialties: {g.specialties}<br />
                      Jobs done: {data.requests.filter((r) => r.garageId === g.id && r.status === "Completed").length} ·
                      Spend: {money(data.expenses.filter((e) => e.garageId === g.id).reduce((s, e) => s + e.amount, 0), cur)}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {view === "Users & Roles" && (
              <>
                <div className="row spread"><div><h1>👥 Users & Roles</h1><p className="muted">Multi-role access: Admin, Driver, Secretary, Department Manager, Maintenance Incharge, CEO Office.</p></div>
                  <button className="btn" onClick={() => setModal("user")}>+ Add User</button></div>
                <div className="searchbar"><input className="input" placeholder="🔍 Search user, email, role, department…"
                  value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                <div className="table-wrap">
                  <table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Active</th></tr></thead>
                  <tbody>{data.users.filter((u) => match(u.name, u.email, u.role, deptName(u.departmentId))).map((u) => (
                    <tr key={u.id}><td><b>{u.name}</b></td><td>{u.email}</td><td><span className="badge blue">{u.role}</span></td>
                      <td>{deptName(u.departmentId)}</td><td>{u.active ? "Yes" : "No"}</td></tr>
                  ))}</tbody></table>
                </div>
              </>
            )}

            {view === "Reports" && (
              <Reports data={data} cur={cur} vehicleLabel={vehicleLabel} deptName={deptName} garageName={garageName}
                onPrint={(node) => setPrintDoc(node)} />
            )}

            {view === "Organization" && (
              <OrganizationForm data={data} me={me} onSave={async (org) => { try { await api("/api/organization", "PUT", org, "Organization settings saved — invoices and reports updated."); /* toast via api */ } catch { /* alert shown */ } }} />
            )}
          </>
        )}
      </main>

      {modal && (
        <div className="modal-backdrop no-print" onClick={() => setModal(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="row spread"><h2 style={{ margin: 0 }}>{modalTitle(modal)}</h2>
              <button className="btn secondary small" onClick={() => setModal(null)}>✕ Close</button></div>
            <div style={{ marginTop: 16 }}>
              <ModalForm kind={modal} data={data} me={me} deptName={deptName} vehicleLabel={vehicleLabel}
                onCreate={async (url, body) => { try { await api(url, "POST", body, "Saved."); setModal(null); } catch { /* alert shown */ } }} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function modalTitle(kind: string) {
  return ({ vehicle: "Add Vehicle", request: "Raise Service Request", expense: "Record Expense", driver: "Add Driver",
    department: "Add Department", garage: "Add Workshop / Garage", user: "Add User", product: "Add Product to Inventory", service: "Add Service to Catalog" } as Record<string, string>)[kind] || kind;
}



function DashboardCharts({ data, cur }: { data: AppData; cur: string }) {
  const months: { label: string; key: string; total: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setMonth(d.getMonth() - i);
    const key = d.toISOString().slice(0, 7);
    months.push({ key, label: d.toLocaleDateString("en-GB", { month: "short" }),
      total: data.expenses.filter((e) => e.date.startsWith(key)).reduce((s, e) => s + e.amount, 0) });
  }
  const maxMonth = Math.max(...months.map((m) => m.total), 1);
  const statuses = ["Pending Department Manager", "Pending Maintenance Incharge", "Pending CEO Office",
    "Approved", "In Progress", "Completed", "Rejected"];
  const statusCounts = statuses.map((s) => ({ s, n: data.requests.filter((r) => r.status === s).length }))
    .filter((x) => x.n > 0);
  const maxStatus = Math.max(...statusCounts.map((x) => x.n), 1);
  const topProducts = [...data.products].sort((a, b) => b.stockQty * b.salePrice - a.stockQty * a.salePrice).slice(0, 5);
  const maxProd = Math.max(...topProducts.map((x) => x.stockQty * x.salePrice), 1);
  return (
    <div className="grid cols2" style={{ marginBottom: 16 }}>
      <div className="card">
        <h2>📈 Expenses — Last 6 Months</h2>
        <div className="flex items-end gap-3" style={{ height: 160 }}>
          {months.map((m) => (
            <div key={m.key} className="flex-1 text-center">
              <div className="text-xs font-bold mb-1">{m.total ? Math.round(m.total) : ""}</div>
              <div className="rounded-t-lg mx-auto transition-all" title={`${m.label}: ${money(m.total, cur)}`}
                style={{ height: `${Math.max(4, (m.total / maxMonth) * 110)}px`, maxWidth: 44,
                  background: "var(--brand)" }} />
              <div className="text-xs text-[#65676b] mt-1">{m.label}</div>
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>🛠️ Service Requests by Status</h2>
        {statusCounts.length === 0 ? <p className="muted">No requests yet.</p> : statusCounts.map(({ s, n }) => (
          <div key={s} className="row" style={{ flexWrap: "nowrap", marginBottom: 8 }}>
            <span style={{ width: 190, fontSize: 13 }}>{s}</span>
            <div className="flex-1 bg-[#f0f2f5] rounded-full" style={{ height: 16 }}>
              <div className="rounded-full" style={{ height: 16, width: `${(n / maxStatus) * 100}%`,
                background: s === "Completed" ? "#42b883" : s === "Rejected" ? "#e41e3f" : "var(--brand)" }} />
            </div>
            <b style={{ width: 28, textAlign: "right" }}>{n}</b>
          </div>
        ))}
        <h2 style={{ marginTop: 18 }}>📦 Top Inventory Value</h2>
        {topProducts.map((x) => (
          <div key={x.id} className="row" style={{ flexWrap: "nowrap", marginBottom: 8 }}>
            <span style={{ width: 190, fontSize: 13 }}>{x.name}</span>
            <div className="flex-1 bg-[#f0f2f5] rounded-full" style={{ height: 16 }}>
              <div className="rounded-full" style={{ height: 16, background: "#f5a623",
                width: `${((x.stockQty * x.salePrice) / maxProd) * 100}%` }} />
            </div>
            <b style={{ width: 90, textAlign: "right", fontSize: 13 }}>{money(x.stockQty * x.salePrice, cur)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
