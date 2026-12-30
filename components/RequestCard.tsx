"use client";
import { useState } from "react";
import type { AppData, ServiceRequest, User } from "@/lib/types";
import { money, fmtDate, badgeClass } from "@/lib/format";

export function RequestCard({ r, me, data, vehicleLabel, deptName, garageName, cur, onAct, onPrint }: {
  r: ServiceRequest; me: User; data: AppData; cur: string;
  vehicleLabel: (id: string) => string; deptName: (id?: string) => string; garageName: (id?: string) => string;
  onAct: (r: ServiceRequest, a: "approve" | "reject" | "start" | "complete", garageId?: string, note?: string, actualCost?: number) => void;
  onPrint: () => void;
}) {
  const [garageId, setGarageId] = useState(r.garageId || data.garages[0]?.id || "");
  const [note, setNote] = useState("");
  const [actualCost, setActualCost] = useState(String(r.estimatedCost));
  const canDept = r.status === "Pending Department Manager" && (me.role === "Admin" || (me.role === "Department Manager" && me.departmentId === r.departmentId));
  const canMaint = r.status === "Pending Maintenance Incharge" && (me.role === "Admin" || me.role === "Maintenance Incharge");
  const canCeo = r.status === "Pending CEO Office" && (me.role === "Admin" || me.role === "CEO Office");
  const canWork = (r.status === "Approved" || r.status === "In Progress") && ["Admin", "Maintenance Incharge"].includes(me.role);
  const waitingFor = r.status === "Pending Department Manager" ? "Department Manager"
    : r.status === "Pending Maintenance Incharge" ? "Maintenance Incharge"
    : r.status === "Pending CEO Office" ? "CEO Office (final approval)" : null;
  return (
    <div className="card">
      <div className="row spread">
        <div><b>{r.requestNumber}</b> · {r.title} <span className={badgeClass(r.status)}>{r.status}</span>
          <span className="badge" style={{ marginLeft: 6 }}>{r.priority}</span></div>
        <button className="btn small secondary" onClick={onPrint}>🖨 Print Job Card</button>
      </div>
      <p className="muted" style={{ margin: "8px 0" }}>
        Vehicle: <b>{vehicleLabel(r.vehicleId)}</b> · Department: {deptName(r.departmentId)} · Raised by {r.raisedByName} on {fmtDate(r.createdAt)}<br />
        Category: {r.category} · Odometer: {r.odometer.toLocaleString()} km · Estimated: {money(r.estimatedCost, cur)}
        {r.actualCost != null ? ` · Actual: ${money(r.actualCost, cur)}` : ""} · Garage: {garageName(r.garageId)}<br />{r.description}
      </p>
      {(r.items && r.items.length > 0) && (
        <table style={{ margin: "8px 0" }}><thead><tr><th>Type</th><th>Product / Service</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{r.items.map((it) => (
          <tr key={it.id}><td><span className={`badge ${it.itemType === "Product" ? "blue" : "green"}`}>{it.itemType}</span></td>
            <td>{it.name}</td><td>{it.qty}</td><td>{money(it.unitPrice, cur)}</td><td><b>{money(it.total, cur)}</b></td></tr>
        ))}
        <tr><td colSpan={4} style={{ textAlign: "right" }}><b>Total</b></td>
          <td><b>{money(r.items.reduce((s, i) => s + i.total, 0), cur)}</b></td></tr>
        </tbody></table>
      )}
      <div style={{ fontSize: 13, borderLeft: "3px solid #e4e6eb", paddingLeft: 12, margin: "10px 0" }}>
        {r.history.map((h, i) => (
          <div key={i}>• <b>{h.action}</b> — {h.stage} by {h.actorName} ({h.role}) on {fmtDate(h.at)}{h.note ? `: ${h.note}` : ""}</div>
        ))}
        {waitingFor && <div className="muted">⏳ Waiting for: <b>{waitingFor}</b></div>}
      </div>
      {(canDept || canMaint || canCeo || canWork) && (
        <div className="row" style={{ alignItems: "flex-end" }}>
          {canMaint && (
            <label className="field" style={{ minWidth: 240, margin: 0 }}>Select garage / workshop
              <select className="input" value={garageId} onChange={(e) => setGarageId(e.target.value)}>
                {data.garages.filter((g) => g.active).map((g) => <option key={g.id} value={g.id}>{g.name} ({g.type})</option>)}
              </select></label>
          )}
          {canWork && r.status === "In Progress" && (
            <label className="field" style={{ width: 170, margin: 0 }}>Actual cost ({cur})
              <input className="input" type="number" step="0.01" value={actualCost} onChange={(e) => setActualCost(e.target.value)} /></label>
          )}
          <label className="field" style={{ flex: 1, minWidth: 200, margin: 0 }}>Note (optional)
            <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Approval / rejection note" /></label>
          {(canDept || canMaint || canCeo) && <>
            <button className="btn success" onClick={() => onAct(r, "approve", canMaint ? garageId : undefined, note)}>
              {canCeo ? "Final Approve" : canMaint ? "Select Garage & Approve" : "Approve"}</button>
            <button className="btn danger" onClick={() => onAct(r, "reject", undefined, note)}>Reject</button>
          </>}
          {canWork && r.status === "Approved" && <button className="btn" onClick={() => onAct(r, "start", undefined, note)}>Start Work</button>}
          {canWork && r.status === "In Progress" && <button className="btn success" onClick={() => onAct(r, "complete", undefined, note, Number(actualCost))}>Complete & Record Expense</button>}
        </div>
      )}
    </div>
  );
}

