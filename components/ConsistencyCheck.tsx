"use client";
import type { AppData } from "@/lib/types";

export function ConsistencyCheck({ data, deptName, vehicleLabel }: {
  data: AppData; deptName: (id?: string) => string; vehicleLabel: (id: string) => string;
}) {
  const issues: string[] = [];
  for (const v of data.vehicles) {
    const drv = data.drivers.find((d) => d.id === v.driverId);
    if (v.driverId && !drv) issues.push(`${vehicleLabel(v.id)}: assigned driver record missing.`);
    if (drv && drv.departmentId !== v.departmentId)
      issues.push(`${vehicleLabel(v.id)}: driver ${drv.name} is from ${deptName(drv.departmentId)} but vehicle is in ${deptName(v.departmentId)}.`);
    if (v.status === "Assigned" && !v.driverId) issues.push(`${vehicleLabel(v.id)}: status Assigned but no driver.`);
    if (v.status === "Available" && v.driverId) issues.push(`${vehicleLabel(v.id)}: status Available but driver assigned.`);
    if (v.status === "In Maintenance" && !data.requests.some((r) => r.vehicleId === v.id && ["Approved", "In Progress"].includes(r.status)))
      issues.push(`${vehicleLabel(v.id)}: In Maintenance but no approved/in-progress request.`);
    if (v.lastServiceOdometer > v.odometer) issues.push(`${vehicleLabel(v.id)}: last service odometer is greater than current odometer.`);
  }
  for (const r of data.requests) {
    const veh = data.vehicles.find((v) => v.id === r.vehicleId);
    if (veh && veh.departmentId !== r.departmentId)
      issues.push(`${r.requestNumber}: request department does not match vehicle department.`);
    const itemsTotal = (r.items || []).reduce((s, i) => s + i.total, 0);
    if ((r.items || []).length && Math.abs(itemsTotal - r.estimatedCost) > 0.005)
      issues.push(`${r.requestNumber}: items total (${itemsTotal.toFixed(2)}) != estimated cost (${r.estimatedCost.toFixed(2)}).`);
    for (const it of r.items || [])
      if (Math.abs(it.qty * it.unitPrice - it.total) > 0.005)
        issues.push(`${r.requestNumber}: line "${it.name}" qty x rate != amount.`);
  }
  for (const e of data.expenses) {
    const veh = data.vehicles.find((v) => v.id === e.vehicleId);
    if (veh && veh.departmentId !== e.departmentId)
      issues.push(`Expense "${e.description}": department does not match vehicle department.`);
    if (e.amount <= 0) issues.push(`Expense "${e.description}": amount is not positive.`);
  }
  for (const inv of data.invoices) {
    const expected = inv.subtotal - inv.discount + inv.taxAmount;
    if (Math.abs(expected - inv.total) > 0.01)
      issues.push(`${inv.invoiceNumber}: subtotal - discount + tax != total.`);
  }
  for (const prod of data.products) {
    if (prod.stockQty < 0) issues.push(`${prod.name}: stock is negative.`);
    if (prod.salePrice < prod.purchasePrice)
      issues.push(`${prod.name}: sale price is below purchase price.`);
  }
  const barcodes = new Map<string, number>();
  for (const prod of data.products) {
    if (!prod.barcode) issues.push(`${prod.name}: barcode missing.`);
    barcodes.set(prod.barcode, (barcodes.get(prod.barcode) || 0) + 1);
  }
  for (const [bc, n] of barcodes) if (bc && n > 1) issues.push(`Barcode ${bc} is used by ${n} products.`);
  for (const r of data.requests) {
    if (["Approved", "In Progress", "Completed"].includes(r.status) && !r.garageId)
      issues.push(`${r.requestNumber}: ${r.status} but no garage selected.`);
    if (r.status === "Completed" && r.actualCost == null)
      issues.push(`${r.requestNumber}: completed but actual cost missing.`);
  }
  for (const inv of data.invoices) {
    const r = data.requests.find((x) => x.id === inv.requestId);
    if (r && r.status !== "Completed" && inv.status !== "Cancelled")
      issues.push(`${inv.invoiceNumber}: invoice exists but request is ${r.status}.`);
  }
  for (const s of data.posSales) {
    const expected = s.subtotal - s.discount + s.taxAmount;
    if (Math.abs(expected - s.total) > 0.01)
      issues.push(`${s.saleNumber}: POS subtotal - discount + tax != total.`);
    const itemsTotal = (s.items || []).reduce((a, i) => a + i.total, 0);
    if ((s.items || []).length && Math.abs(itemsTotal - s.subtotal) > 0.01)
      issues.push(`${s.saleNumber}: POS items total != subtotal.`);
  }
  for (const u of data.users) {
    if (["Driver", "Secretary", "Department Manager"].includes(u.role) && !u.departmentId)
      issues.push(`User ${u.name} (${u.role}) has no department assigned.`);
  }
  return (
    <div className="section-card">
      <h2>✅ Data Consistency Check</h2>
      {issues.length === 0
        ? <p><span className="badge green">All consistent</span> <span className="muted">
            Vehicles, drivers, departments, requests, items, expenses, invoices and inventory — everything matches.</span></p>
        : <>{issues.map((i, idx) => <p key={idx}><span className="badge amber">Check</span> {i}</p>)}</>}
    </div>
  );
}

