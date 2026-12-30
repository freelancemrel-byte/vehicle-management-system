"use client";
import { useState } from "react";
import type { AppData, Role, User } from "@/lib/types";
import { today } from "@/lib/types";

const ROLES: Role[] = ["Admin", "Driver", "Secretary", "Department Manager", "Maintenance Incharge", "CEO Office"];

export function ModalForm({ kind, data, me, deptName, vehicleLabel, onCreate }: {
  kind: string; data: AppData; me: User;
  deptName: (id?: string) => string; vehicleLabel: (id: string) => string;
  onCreate: (url: string, body: unknown) => Promise<void>;
}) {
  const [f, setF] = useState<Record<string, string>>({
    date: today(), priority: "Normal", category: "Periodic Maintenance",
    departmentId: me.departmentId || data.departments[0]?.id || "",
    vehicleId: data.vehicles[0]?.id || "", type: "In-House Workshop", role: "Driver",
    expenseCategory: "Fuel", year: String(new Date().getFullYear()),
    serviceIntervalKm: "5000", serviceIntervalMonths: "6",
  });
  const set = (k: string, v: string) => setF((p) => ({ ...p, [k]: v }));
  const [saving, setSaving] = useState(false);
  const [lineItems, setLineItems] = useState<{ itemType: string; refId: string; qty: number }[]>([]);
  const lineTotal = lineItems.reduce((s, li) => {
    const price = li.itemType === "Product"
      ? data.products.find((x) => x.id === li.refId)?.salePrice || 0
      : data.services.find((x) => x.id === li.refId)?.price || 0;
    return s + price * li.qty;
  }, 0);
  const Field = ({ label, k, type = "text", required = false }: { label: string; k: string; type?: string; required?: boolean }) => (
    <label className="field">{label}<input className="input" type={type} required={required} value={f[k] || ""} onChange={(e) => set(k, e.target.value)} /></label>
  );
  const DeptSelect = () => (
    <label className="field">Department<select className="input" value={f.departmentId} onChange={(e) => set("departmentId", e.target.value)}>
      {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
  );
  const VehicleSelect = () => (
    <label className="field">Vehicle<select className="input" value={f.vehicleId} onChange={(e) => {
      const v = data.vehicles.find((x) => x.id === e.target.value);
      setF((p) => ({ ...p, vehicleId: e.target.value, departmentId: v?.departmentId || p.departmentId, odometer: String(v?.odometer || "") }));
    }}>{data.vehicles.map((v) => <option key={v.id} value={v.id}>{vehicleLabel(v.id)} · {deptName(v.departmentId)}</option>)}</select></label>
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try { await submitInner(); } finally { setSaving(false); }
  }
  async function submitInner() {
    if (kind === "vehicle") await onCreate("/api/vehicles", {
      plateNumber: f.plateNumber, make: f.make, model: f.model, year: Number(f.year), type: f.vehicleType || "Car",
      departmentId: f.departmentId, driverId: f.driverId || null, status: f.driverId ? "Assigned" : "Available",
      odometer: Number(f.odometer || 0), fuelType: f.fuelType || "Petrol",
      insuranceExpiry: f.insuranceExpiry || today(), registrationExpiry: f.registrationExpiry || today(),
      lastServiceDate: f.lastServiceDate || today(), lastServiceOdometer: Number(f.lastServiceOdometer || f.odometer || 0),
      serviceIntervalKm: Number(f.serviceIntervalKm || 5000), serviceIntervalMonths: Number(f.serviceIntervalMonths || 6) });
    else if (kind === "request") await onCreate("/api/requests", {
      vehicleId: f.vehicleId, title: f.title, description: f.description || "", category: f.category,
      priority: f.priority, estimatedCost: Number(f.estimatedCost || 0),
      odometer: f.odometer ? Number(f.odometer) : undefined, items: lineItems });
    else if (kind === "product") await onCreate("/api/products", {
      sku: f.sku, barcode: f.barcode || undefined, name: f.name, category: f.productCategory || "General", unit: f.unit || "Piece",
      purchasePrice: Number(f.purchasePrice || 0), salePrice: Number(f.salePrice || 0),
      stockQty: Number(f.stockQty || 0), minStock: Number(f.minStock || 0),
      supplier: f.supplier || undefined, garageId: f.garageId || undefined });
    else if (kind === "service") await onCreate("/api/services", {
      code: f.code, name: f.name, category: f.serviceCategory || "General",
      price: Number(f.price || 0), durationMinutes: Number(f.durationMinutes || 60),
      description: f.description || undefined });
    else if (kind === "expense") await onCreate("/api/expenses", {
      vehicleId: f.vehicleId, date: f.date, category: f.expenseCategory, description: f.description || "",
      amount: Number(f.amount || 0), vendor: f.vendor || undefined, garageId: f.garageId || undefined,
      odometer: f.odometer ? Number(f.odometer) : undefined });
    else if (kind === "driver") await onCreate("/api/drivers", {
      name: f.name, licenseNumber: f.licenseNumber, licenseExpiry: f.licenseExpiry || today(),
      phone: f.phone || "", departmentId: f.departmentId });
    else if (kind === "department") await onCreate("/api/departments", { name: f.name, code: f.code });
    else if (kind === "garage") await onCreate("/api/garages", {
      name: f.name, type: f.type, address: f.address || "", contactPerson: f.contactPerson || "",
      phone: f.phone || "", email: f.email || undefined, specialties: f.specialties || "" });
    else if (kind === "user") await onCreate("/api/users", {
      name: f.name, email: f.email, role: f.role, departmentId: f.departmentId || undefined,
      phone: f.phone || undefined, password: f.password || undefined });
  }

  return (
    <form onSubmit={submit}>
      <div className="grid form">
        {kind === "vehicle" && <>
          <Field label="Plate Number" k="plateNumber" required /><Field label="Make" k="make" required />
          <Field label="Model" k="model" required /><Field label="Year" k="year" type="number" />
          <Field label="Vehicle Type (Sedan/Pickup/SUV...)" k="vehicleType" /><Field label="Fuel Type" k="fuelType" />
          <DeptSelect />
          <label className="field">Assign Driver<select className="input" value={f.driverId || ""} onChange={(e) => set("driverId", e.target.value)}>
            <option value="">Unassigned</option>{data.drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
          <Field label="Odometer (km)" k="odometer" type="number" />
          <Field label="Last Service Date" k="lastServiceDate" type="date" />
          <Field label="Last Service Odometer" k="lastServiceOdometer" type="number" />
          <Field label="Service Interval (km)" k="serviceIntervalKm" type="number" />
          <Field label="Service Interval (months)" k="serviceIntervalMonths" type="number" />
          <Field label="Insurance Expiry" k="insuranceExpiry" type="date" />
          <Field label="Registration Expiry" k="registrationExpiry" type="date" />
        </>}
        {kind === "request" && <>
          <VehicleSelect />
          <Field label="Title" k="title" required />
          <label className="field">Category<select className="input" value={f.category} onChange={(e) => set("category", e.target.value)}>
            {["Periodic Maintenance", "Repair", "Tyres", "AC", "Electrical", "Body Work", "Inspection", "Other"].map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className="field">Priority<select className="input" value={f.priority} onChange={(e) => set("priority", e.target.value)}>
            {["Low", "Normal", "High", "Urgent"].map((c) => <option key={c}>{c}</option>)}</select></label>
          <Field label="Estimated Cost" k="estimatedCost" type="number" />
          <Field label="Current Odometer (km)" k="odometer" type="number" />
        </>}
        {kind === "expense" && <>
          <VehicleSelect /><DeptSelect />
          <Field label="Date" k="date" type="date" />
          <label className="field">Category<select className="input" value={f.expenseCategory} onChange={(e) => set("expenseCategory", e.target.value)}>
            {["Fuel", "Maintenance", "Repair", "Tyres", "Insurance", "Registration", "Toll", "Washing", "Other"].map((c) => <option key={c}>{c}</option>)}</select></label>
          <Field label="Amount" k="amount" type="number" required />
          <Field label="Vendor" k="vendor" />
          <label className="field">Garage / Workshop (if any)<select className="input" value={f.garageId || ""} onChange={(e) => set("garageId", e.target.value)}>
            <option value="">None</option>{data.garages.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.type})</option>)}</select></label>
          <Field label="Odometer (km)" k="odometer" type="number" />
        </>}
        {kind === "product" && <>
          <Field label="SKU / Part Number" k="sku" required /><Field label="Product Name" k="name" required />
          <Field label="Barcode (blank = auto-generate EAN-13)" k="barcode" />
          <Field label="Category (Filters/Brakes/Tyres...)" k="productCategory" />
          <Field label="Unit (Piece/Litre/Set)" k="unit" />
          <Field label="Purchase Price" k="purchasePrice" type="number" />
          <Field label="Sale Price" k="salePrice" type="number" />
          <Field label="Opening Stock Qty" k="stockQty" type="number" />
          <Field label="Minimum Stock (alert level)" k="minStock" type="number" />
          <Field label="Supplier" k="supplier" />
          <label className="field">Store / Workshop<select className="input" value={f.garageId || ""} onChange={(e) => set("garageId", e.target.value)}>
            <option value="">None</option>{data.garages.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
        </>}
        {kind === "service" && <>
          <Field label="Service Code" k="code" required /><Field label="Service Name" k="name" required />
          <Field label="Category" k="serviceCategory" />
          <Field label="Price" k="price" type="number" required />
          <Field label="Duration (minutes)" k="durationMinutes" type="number" />
        </>}
        {kind === "driver" && <>
          <Field label="Driver Name" k="name" required /><DeptSelect />
          <Field label="Licence Number" k="licenseNumber" required />
          <Field label="Licence Expiry" k="licenseExpiry" type="date" /><Field label="Phone" k="phone" />
        </>}
        {kind === "department" && <><Field label="Department Name" k="name" required /><Field label="Code" k="code" /></>}
        {kind === "garage" && <>
          <Field label="Workshop / Garage Name" k="name" required />
          <label className="field">Type<select className="input" value={f.type} onChange={(e) => set("type", e.target.value)}>
            <option>In-House Workshop</option><option>External Garage</option></select></label>
          <Field label="Address" k="address" /><Field label="Contact Person" k="contactPerson" />
          <Field label="Phone" k="phone" /><Field label="Email" k="email" type="email" />
          <Field label="Specialties" k="specialties" />
        </>}
        {kind === "user" && <>
          <Field label="Name" k="name" required /><Field label="Email" k="email" type="email" required />
          <label className="field">Role<select className="input" value={f.role} onChange={(e) => set("role", e.target.value)}>
            {ROLES.map((r) => <option key={r}>{r}</option>)}</select></label>
          <DeptSelect /><Field label="Phone" k="phone" />
          <Field label="Initial Password (min 8 chars)" k="password" type="password" />
        </>}
      </div>
      {(kind === "request" || kind === "expense" || kind === "service") && (
        <label className="field">Description<textarea className="input" rows={3} value={f.description || ""} onChange={(e) => set("description", e.target.value)} /></label>
      )}
      {kind === "request" && (
        <div className="bg-[#f0f2f5] rounded-xl p-4 my-3">
          <div className="font-bold mb-2">Add products & services</div>
          {lineItems.map((li, idx) => {
            const price = li.itemType === "Product"
              ? data.products.find((x) => x.id === li.refId)?.salePrice || 0
              : data.services.find((x) => x.id === li.refId)?.price || 0;
            const stock = li.itemType === "Product" ? data.products.find((x) => x.id === li.refId)?.stockQty : undefined;
            return (
              <div className="row" key={idx} style={{ marginBottom: 8 }}>
                <select className="input" style={{ width: 130 }} value={li.itemType} onChange={(e) => {
                  const next = [...lineItems]; next[idx] = { itemType: e.target.value, refId: "", qty: 1 }; setLineItems(next);
                }}><option>Product</option><option>Service</option></select>
                <select className="input" style={{ flex: 1, minWidth: 220 }} value={li.refId} required onChange={(e) => {
                  const next = [...lineItems]; next[idx] = { ...next[idx], refId: e.target.value }; setLineItems(next);
                }}>
                  <option value="">Select {li.itemType.toLowerCase()}…</option>
                  {li.itemType === "Product"
                    ? data.products.filter((x) => x.active).map((x) => (
                        <option key={x.id} value={x.id}>{x.name} — {x.salePrice.toFixed(2)} (stock {x.stockQty} {x.unit})</option>))
                    : data.services.filter((x) => x.active).map((x) => (
                        <option key={x.id} value={x.id}>{x.name} — {x.price.toFixed(2)}</option>))}
                </select>
                <input className="input" style={{ width: 90 }} type="number" min="0.01" step="any" value={li.qty}
                  onChange={(e) => { const next = [...lineItems]; next[idx] = { ...next[idx], qty: Number(e.target.value) }; setLineItems(next); }} />
                <span className="font-bold" style={{ minWidth: 90 }}>{(price * li.qty).toFixed(2)}</span>
                {stock !== undefined && li.qty > stock && <span className="badge red">Stock kam hai ({stock})</span>}
                <button type="button" className="btn small danger" onClick={() => setLineItems(lineItems.filter((_, i) => i !== idx))}>✕</button>
              </div>); })}
          <div className="row spread">
            <div className="row">
              <button type="button" className="btn small secondary" onClick={() => setLineItems([...lineItems, { itemType: "Product", refId: "", qty: 1 }])}>+ Product</button>
              <button type="button" className="btn small secondary" onClick={() => setLineItems([...lineItems, { itemType: "Service", refId: "", qty: 1 }])}>+ Service</button>
            </div>
            <div className="font-extrabold text-lg">Total: {lineTotal.toFixed(2)}</div>
          </div>
          <p className="muted text-xs mt-2">Estimated cost is set automatically from this total. Billing and reporting use these items.</p>
        </div>
      )}
      <button className="btn" type="submit" style={{ marginTop: 8 }}>
        {kind === "request" ? "Raise Request → Department Manager" : "Save"}
      </button>
    </form>
  );
}


