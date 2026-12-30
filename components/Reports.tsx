"use client";
import { useState } from "react";
import type { AppData, Expense } from "@/lib/types";
import { today } from "@/lib/types";
import { money, fmtDate } from "@/lib/format";
import { PrintHeader } from "./print";
import { ConsistencyCheck } from "./ConsistencyCheck";

export function Reports({ data, cur, vehicleLabel, deptName, garageName, onPrint }: {
  data: AppData; cur: string; vehicleLabel: (id: string) => string;
  deptName: (id?: string) => string; garageName: (id?: string) => string;
  onPrint: (node: React.ReactNode) => void;
}) {
  const [from, setFrom] = useState(today().slice(0, 8) + "01");
  const [to, setTo] = useState(today());
  const expenses = data.expenses.filter((e) => e.date >= from && e.date <= to);
  const total = expenses.reduce((s, e) => s + e.amount, 0);
  const group = (key: (e: Expense) => string) => {
    const map = new Map<string, number>();
    expenses.forEach((e) => map.set(key(e), (map.get(key(e)) || 0) + e.amount));
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byVehicle = group((e) => vehicleLabel(e.vehicleId));
  const byDept = group((e) => deptName(e.departmentId));
  const byCategory = group((e) => e.category);
  const byGarage = group((e) => garageName(e.garageId));

  const reportNode = (
    <div>
      <PrintHeader org={data.organization} title={`Vehicle Expense Report (${from} to ${to})`} />
      <p><b>Total expenses: {money(total, cur)}</b> · {expenses.length} records</p>
      {([["Expenses by Vehicle", byVehicle], ["Expenses by Department", byDept],
         ["Expenses by Category", byCategory], ["Expenses by Garage / Workshop", byGarage]] as const).map(([title, rows]) => (
        <div key={title}><h2 style={{ marginTop: 18 }}>{title}</h2>
          <table><thead><tr><th>{title.replace("Expenses by ", "")}</th><th>Amount</th><th>% of Total</th></tr></thead>
          <tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{money(v, cur)}</td><td>{total ? ((v / total) * 100).toFixed(1) : 0}%</td></tr>)}</tbody></table></div>
      ))}
      <h2 style={{ marginTop: 18 }}>All Expense Records</h2>
      <table><thead><tr><th>Date</th><th>Vehicle</th><th>Department</th><th>Category</th><th>Description</th><th>Amount</th></tr></thead>
        <tbody>{expenses.map((e) => <tr key={e.id}><td>{fmtDate(e.date)}</td><td>{vehicleLabel(e.vehicleId)}</td><td>{deptName(e.departmentId)}</td>
          <td>{e.category}</td><td>{e.description}</td><td>{money(e.amount, cur)}</td></tr>)}</tbody></table>
      <h2 style={{ marginTop: 18 }}>Product Consumption (from service requests)</h2>
      <table><thead><tr><th>Product</th><th>Qty Used</th><th>Amount</th><th>Current Stock</th></tr></thead>
        <tbody>{data.products.map((prod) => {
          const used = data.requestItems.filter((i) => i.itemType === "Product" && i.refId === prod.id);
          if (!used.length) return null;
          return <tr key={prod.id}><td>{prod.name}</td><td>{used.reduce((s, i) => s + i.qty, 0)} {prod.unit}</td>
            <td>{money(used.reduce((s, i) => s + i.total, 0), cur)}</td><td>{prod.stockQty} {prod.unit}</td></tr>;
        })}</tbody></table>
      <h2 style={{ marginTop: 18 }}>Service Revenue</h2>
      <table><thead><tr><th>Service</th><th>Times</th><th>Amount</th></tr></thead>
        <tbody>{data.services.map((svc) => {
          const used = data.requestItems.filter((i) => i.itemType === "Service" && i.refId === svc.id);
          if (!used.length) return null;
          return <tr key={svc.id}><td>{svc.name}</td><td>{used.reduce((s, i) => s + i.qty, 0)}</td>
            <td>{money(used.reduce((s, i) => s + i.total, 0), cur)}</td></tr>;
        })}</tbody></table>
      <h2 style={{ marginTop: 18 }}>Billing Summary</h2>
      <table><tbody>
        <tr><th>Invoices Issued</th><td>{data.invoices.filter((i) => i.status !== "Cancelled").length}</td></tr>
        <tr><th>Total Billed</th><td>{money(data.invoices.filter((i) => i.status !== "Cancelled").reduce((s, i) => s + i.total, 0), cur)}</td></tr>
        <tr><th>Total Paid</th><td>{money(data.invoices.filter((i) => i.status === "Paid").reduce((s, i) => s + i.total, 0), cur)}</td></tr>
        <tr><th>Outstanding</th><td>{money(data.invoices.filter((i) => i.status === "Issued").reduce((s, i) => s + i.total, 0), cur)}</td></tr>
        <tr><th>Inventory Value (purchase)</th><td>{money(data.products.reduce((s, x) => s + x.stockQty * x.purchasePrice, 0), cur)}</td></tr>
        <tr><th>POS Sales Count</th><td>{data.posSales.filter((x) => x.status !== "Voided").length} completed, {data.posSales.filter((x) => x.status === "Voided").length} voided</td></tr>
        <tr><th>POS Sales Total</th><td>{money(data.posSales.filter((x) => x.status !== "Voided").reduce((s, x) => s + x.total, 0), cur)}</td></tr>
        <tr><th>Low Stock Products</th><td>{data.products.filter((x) => x.stockQty <= x.minStock).map((x) => `${x.name} (${x.stockQty})`).join(", ") || "None"}</td></tr>
      </tbody></table>
      <h2 style={{ marginTop: 18 }}>Service Requests Summary</h2>
      <table><thead><tr><th>Request</th><th>Vehicle</th><th>Title</th><th>Status</th><th>Garage</th><th>Cost</th></tr></thead>
        <tbody>{data.requests.map((r) => <tr key={r.id}><td>{r.requestNumber}</td><td>{vehicleLabel(r.vehicleId)}</td><td>{r.title}</td>
          <td>{r.status}</td><td>{garageName(r.garageId)}</td><td>{money(r.actualCost ?? r.estimatedCost, cur)}</td></tr>)}</tbody></table>
    </div>
  );
  return (
    <>
      <div className="row spread"><div><h1>📊 Reports</h1><p className="muted">Expense reports by vehicle, department, category and garage. Print or save as PDF.</p></div>
        <button className="btn" onClick={() => onPrint(reportNode)}>🖨 Print Report</button></div>
      <div className="card" style={{ margin: "16px 0" }}>
        <div className="row">
          <label className="field" style={{ margin: 0 }}>From<input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field" style={{ margin: 0 }}>To<input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <div><div className="muted">Total in period</div><div className="stat">{money(total, cur)}</div></div>
        </div>
      </div>
      <ConsistencyCheck data={data} deptName={deptName} vehicleLabel={vehicleLabel} />
      <div className="grid cols2">
        {([["By Vehicle", byVehicle], ["By Department", byDept], ["By Category", byCategory], ["By Garage / Workshop", byGarage]] as const).map(([title, rows]) => (
          <div className="card" key={title}><h2>Expenses {title}</h2>
            <table><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td><b>{money(v, cur)}</b></td></tr>)}
              {rows.length === 0 && <tr><td className="muted">No expenses in this period.</td></tr>}</tbody></table></div>
        ))}
      </div>
    </>
  );
}

