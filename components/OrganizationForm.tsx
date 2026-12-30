"use client";
import { useState } from "react";
import type { AppData, User } from "@/lib/types";
import { money } from "@/lib/format";
import { PrintHeader, PrintFooter } from "./print";

export function OrganizationForm({ data, me, onSave }: { data: AppData; me: User; onSave: (org: AppData["organization"]) => void }) {
  const [org, setOrg] = useState(data.organization);
  const isAdminUser = me.role === "Admin";
  const set = (k: keyof typeof org, v: string) => setOrg((o) => ({ ...o, [k]: v }));
  const presets = ["#1877f2", "#0b5cad", "#1e7d32", "#6a1b9a", "#c62828", "#ef6c00", "#00838f", "#263238"];
  const F = ({ label, k, type = "text", placeholder = "" }: { label: string; k: keyof typeof org; type?: string; placeholder?: string }) => (
    <label className="field">{label}
      <input className="input" type={type} placeholder={placeholder} disabled={!isAdminUser}
        value={org[k]} onChange={(e) => set(k, e.target.value)} /></label>
  );
  return (
    <>
      <h1>🏢 Organization / Company Profile</h1>
      <p className="muted">The admin enters the company logo, brand color and all details here.
        This data appears automatically and consistently on every <b>invoice, job card and report</b> — change it in one place, it updates everywhere.</p>
      {!isAdminUser && <div className="card" style={{ marginTop: 12, background: "#fef3d8" }}>
        🔒 Only the <b>Admin</b> can change organization data. You have read-only access.</div>}

      <div className="grid cols2" style={{ marginTop: 16, alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <h2>Logo & Brand Color</h2>
            <div className="row" style={{ marginBottom: 12 }}>
              {org.logoDataUrl
                ? <img src={org.logoDataUrl} alt="Company logo" className="rounded-xl border border-[#e4e6eb] bg-white"
                    style={{ width: 96, height: 96, objectFit: "contain", padding: 6 }} />
                : <div className="rounded-xl grid place-items-center text-4xl" style={{ width: 96, height: 96, background: org.primaryColor, color: "#fff" }}>🏢</div>}
              <div style={{ flex: 1, minWidth: 220 }}>
                <label className="field">Company Logo (PNG/JPG/WebP, max ~500 KB)
                  <input className="input" type="file" accept="image/png,image/jpeg,image/webp" disabled={!isAdminUser}
                    onChange={(e) => {
                      const f = e.target.files?.[0]; if (!f) return;
                      if (f.size > 500000) { alert("Logo 500 KB se chhota rakhein."); return; }
                      const reader = new FileReader();
                      reader.onload = () => set("logoDataUrl", String(reader.result));
                      reader.readAsDataURL(f);
                    }} /></label>
                {org.logoDataUrl && isAdminUser &&
                  <button className="btn small danger" onClick={() => set("logoDataUrl", "")}>Remove Logo</button>}
              </div>
            </div>
            <label className="field">Brand Color (invoice header, sidebar aur buttons ka rang)</label>
            <div className="row">
              {presets.map((c) => (
                <button key={c} type="button" disabled={!isAdminUser} onClick={() => set("primaryColor", c)}
                  className="rounded-full cursor-pointer border-2"
                  style={{ width: 36, height: 36, background: c, borderColor: org.primaryColor === c ? "#050505" : "#e4e6eb" }}
                  title={c} />
              ))}
              <input type="color" disabled={!isAdminUser} value={org.primaryColor}
                onChange={(e) => set("primaryColor", e.target.value)}
                style={{ width: 48, height: 36, border: 0, background: "none", cursor: "pointer" }} />
              <span className="badge blue">{org.primaryColor}</span>
            </div>
          </div>

          <div className="card">
            <h2>Company Details</h2>
            <div className="grid form">
              <F label="Company / Organization Name *" k="name" placeholder="e.g. DASCO K.S.C.C." />
              <F label="Tagline" k="tagline" placeholder="e.g. Vehicle Maintenance & Fleet Services" />
              <F label="License Number" k="licenseNumber" />
              <F label="Registration Number" k="registrationNumber" />
              <F label="Tax / VAT Number" k="taxNumber" />
              <F label="Currency" k="currency" placeholder="KWD / INR / USD" />
            </div>
          </div>

          <div className="card">
            <h2>Contact & Address</h2>
            <div className="grid form">
              <F label="Phone" k="phone" placeholder="+965 ..." />
              <F label="Email" k="email" type="email" />
              <F label="Website" k="website" placeholder="www.company.com" />
              <F label="City" k="city" />
              <F label="Country" k="country" />
            </div>
            <label className="field">Full Address
              <textarea className="input" rows={2} disabled={!isAdminUser} value={org.address}
                onChange={(e) => set("address", e.target.value)} /></label>
          </div>

          <div className="card">
            <h2>Invoice Footer</h2>
            <label className="field">Bank Details (invoice ke neeche dikhega)
              <textarea className="input" rows={3} disabled={!isAdminUser} value={org.bankDetails}
                placeholder={"Bank: ...\nAccount Name: ...\nIBAN / Account No: ..."}
                onChange={(e) => set("bankDetails", e.target.value)} /></label>
            <label className="field">Footer Note / Terms
              <textarea className="input" rows={2} disabled={!isAdminUser} value={org.invoiceFooter}
                placeholder="Thank you for your business. Payment due within 30 days."
                onChange={(e) => set("invoiceFooter", e.target.value)} /></label>
          </div>

          {isAdminUser && (
            <button className="btn" style={{ padding: "12px 28px", fontSize: 16 }} onClick={() => onSave(org)}>
              💾 Save Organization Data</button>
          )}
        </div>

        <div className="card" style={{ position: "sticky", top: 16 }}>
          <h2>🧾 Live Invoice Preview</h2>
          <p className="muted" style={{ fontSize: 13 }}>After saving, every invoice will look exactly like this:</p>
          <div className="border border-[#e4e6eb] rounded-xl p-4 bg-white">
            <PrintHeader org={org} title="Invoice — INV-2026-0001" />
            <table><thead><tr><th>Item</th><th>Qty</th><th>Amount</th></tr></thead>
              <tbody>
                <tr><td>Engine Oil 5W-30 (Product)</td><td>6</td><td>{org.currency} 21.00</td></tr>
                <tr><td>Oil Change Service</td><td>1</td><td>{org.currency} 10.00</td></tr>
                <tr><td colSpan={2} style={{ textAlign: "right" }}><b>Grand Total</b></td>
                  <td><b>{org.currency} 31.00</b></td></tr>
              </tbody></table>
            <PrintFooter org={org} />
          </div>
          <p className="muted" style={{ fontSize: 13, marginTop: 10 }}>
            ✔ Logo, color, license, tax number and bank details are controlled from one place,
            so every invoice stays consistent.</p>
        </div>
      </div>
    </>
  );
}

