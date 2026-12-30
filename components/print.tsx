"use client";
import type { AppData, ServiceRequest } from "@/lib/types";
import { today } from "@/lib/types";
import { money, fmtDate } from "@/lib/format";
import { Barcode } from "./Barcode";

export function PrintHeader({ org, title }: { org: AppData["organization"]; title: string }) {
  const contact = [org.address, org.city, org.country].filter(Boolean).join(", ");
  const lines = [
    contact,
    [org.phone, org.email, org.website].filter(Boolean).join(" · "),
    [org.licenseNumber && `License: ${org.licenseNumber}`,
     org.registrationNumber && `Registration: ${org.registrationNumber}`,
     org.taxNumber && `Tax/VAT: ${org.taxNumber}`].filter(Boolean).join(" · "),
  ].filter(Boolean);
  return (
    <div style={{ borderBottom: `3px solid ${org.primaryColor}`, paddingBottom: 12, marginBottom: 16 }}>
      <div className="row">
        {org.logoDataUrl && <img src={org.logoDataUrl} alt="logo" style={{ width: 72, height: 72, objectFit: "contain" }} />}
        <div>
          <div style={{ fontSize: 24, fontWeight: 800, color: org.primaryColor }}>{org.name}</div>
          {org.tagline && <div style={{ fontSize: 13, fontWeight: 600 }}>{org.tagline}</div>}
          <div className="muted" style={{ fontSize: 13 }}>
            {lines.map((l, i) => <div key={i}>{l}</div>)}
          </div>
        </div>
      </div>
      <h2 style={{ marginTop: 14 }}>{title}</h2>
      <div className="muted" style={{ fontSize: 13 }}>Generated on {fmtDate(today())}</div>
    </div>
  );
}

export function PrintFooter({ org }: { org: AppData["organization"] }) {
  if (!org.invoiceFooter && !org.bankDetails) return null;
  return (
    <div style={{ borderTop: `2px solid ${org.primaryColor}`, marginTop: 28, paddingTop: 10, fontSize: 13 }}>
      {org.bankDetails && <div style={{ whiteSpace: "pre-line" }}><b>Bank Details:</b>\n{org.bankDetails}</div>}
      {org.invoiceFooter && <div className="muted" style={{ marginTop: 6, whiteSpace: "pre-line" }}>{org.invoiceFooter}</div>}
      <div className="muted" style={{ marginTop: 6 }}>{org.name}{org.phone ? ` · ${org.phone}` : ""}{org.email ? ` · ${org.email}` : ""}</div>
    </div>
  );
}

export function PrintRequest({ org, r, vehicleLabel, dept, garage, cur }: {
  org: AppData["organization"]; r: ServiceRequest; vehicleLabel: string; dept: string; garage: string; cur: string;
}) {
  return (
    <div>
      <PrintHeader org={org} title={`Service Request / Job Card — ${r.requestNumber}`} />
      <table><tbody>
        {[["Vehicle", vehicleLabel], ["Department", dept], ["Title", r.title], ["Description", r.description],
          ["Category / Priority", `${r.category} / ${r.priority}`], ["Odometer", `${r.odometer.toLocaleString()} km`],
          ["Estimated Cost", money(r.estimatedCost, cur)], ["Actual Cost", r.actualCost != null ? money(r.actualCost, cur) : "-"],
          ["Garage / Workshop", garage], ["Status", r.status], ["Raised By", `${r.raisedByName} on ${fmtDate(r.createdAt)}`],
        ].map(([k, v]) => <tr key={k}><th style={{ width: 200 }}>{k}</th><td>{v}</td></tr>)}
      </tbody></table>
      {(r.items && r.items.length > 0) && (<>
        <h2 style={{ marginTop: 20 }}>Products & Services</h2>
        <table><thead><tr><th>Type</th><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{r.items.map((it) => <tr key={it.id}><td>{it.itemType}</td><td>{it.name}</td><td>{it.qty}</td>
          <td>{money(it.unitPrice, cur)}</td><td>{money(it.total, cur)}</td></tr>)}
          <tr><td colSpan={4} style={{ textAlign: "right" }}><b>Total</b></td>
            <td><b>{money(r.items.reduce((s, i) => s + i.total, 0), cur)}</b></td></tr>
        </tbody></table></>)}
      <h2 style={{ marginTop: 20 }}>Approval History</h2>
      <table><thead><tr><th>Stage</th><th>Action</th><th>By</th><th>Role</th><th>Date</th><th>Note</th></tr></thead>
        <tbody>{r.history.map((h, i) => <tr key={i}><td>{h.stage}</td><td>{h.action}</td><td>{h.actorName}</td><td>{h.role}</td><td>{fmtDate(h.at)}</td><td>{h.note || ""}</td></tr>)}</tbody></table>
      <PrintFooter org={org} />
      <div className="row spread" style={{ marginTop: 48 }}>
        {["Department Manager", "Maintenance Incharge", "CEO Office"].map((s) => (
          <div key={s} style={{ textAlign: "center" }}><div style={{ borderTop: "1px solid #333", width: 180, paddingTop: 6 }}>{s}<br /><span className="muted">Signature & Date</span></div></div>
        ))}
      </div>
    </div>
  );
}


export function PrintInvoice({ org, inv, r, vehicleLabel, dept, cur }: {
  org: AppData["organization"]; inv: AppData["invoices"][number]; r: ServiceRequest;
  vehicleLabel: string; dept: string; cur: string;
}) {
  const items = r.items || [];
  return (
    <div>
      <PrintHeader org={org} title={`Invoice — ${inv.invoiceNumber}`} />
      <table><tbody>
        {[["Service Request", r.requestNumber], ["Vehicle", vehicleLabel], ["Department", dept],
          ["Work", r.title], ["Invoice Date", fmtDate(inv.issuedAt)], ["Status", inv.status],
        ].map(([k, v]) => <tr key={k}><th style={{ width: 200 }}>{k}</th><td>{v}</td></tr>)}
      </tbody></table>
      <h2 style={{ marginTop: 20 }}>Products & Services</h2>
      <table><thead><tr><th>#</th><th>Type</th><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>
          {items.map((it, idx) => <tr key={it.id}><td>{idx + 1}</td><td>{it.itemType}</td><td>{it.name}</td>
            <td>{it.qty}</td><td>{money(it.unitPrice, cur)}</td><td>{money(it.total, cur)}</td></tr>)}
          {items.length === 0 && <tr><td colSpan={5}>{r.title}</td><td>{money(inv.subtotal, cur)}</td></tr>}
        </tbody></table>
      <table style={{ marginTop: 14 }}><tbody>
        <tr><th style={{ textAlign: "right" }}>Subtotal</th><td style={{ width: 160 }}>{money(inv.subtotal, cur)}</td></tr>
        <tr><th style={{ textAlign: "right" }}>Discount</th><td>- {money(inv.discount, cur)}</td></tr>
        <tr><th style={{ textAlign: "right" }}>Tax ({inv.taxPercent}%)</th><td>{money(inv.taxAmount, cur)}</td></tr>
        <tr><th style={{ textAlign: "right", fontSize: 16 }}>Grand Total</th>
          <td style={{ fontSize: 16 }}><b>{money(inv.total, cur)}</b></td></tr>
      </tbody></table>
      <PrintFooter org={org} />
      <div className="row spread" style={{ marginTop: 48 }}>
        {["Prepared By", "Maintenance Incharge", "CEO Office"].map((s) => (
          <div key={s} style={{ textAlign: "center" }}>
            <div style={{ borderTop: "1px solid #333", width: 180, paddingTop: 6 }}>{s}<br />
              <span className="muted">Signature & Date</span></div></div>
        ))}
      </div>
    </div>
  );
}



export function PrintReceipt({ org, sale, cur }: { org: AppData["organization"]; sale: AppData["posSales"][number]; cur: string }) {
  return (
    <div style={{ maxWidth: 520, margin: "0 auto" }}>
      <PrintHeader org={org} title={`POS Receipt — ${sale.saleNumber}`} />
      <table><tbody>
        {[["Customer", sale.customerName + (sale.customerPhone ? ` · ${sale.customerPhone}` : "")],
          ["Date", fmtDate(sale.createdAt)], ["Sold By", sale.soldBy],
          ["Payment", sale.paymentMethod]].map(([k, v]) => (
          <tr key={k}><th style={{ width: 140 }}>{k}</th><td>{v}</td></tr>))}
      </tbody></table>
      <table style={{ marginTop: 12 }}><thead><tr><th>Item</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
        <tbody>{(sale.items || []).map((it) => (
          <tr key={it.id}><td>{it.name}<br /><span className="muted" style={{ fontSize: 11 }}>{it.barcode}</span></td>
            <td>{it.qty}</td><td>{money(it.unitPrice, cur)}</td><td>{money(it.total, cur)}</td></tr>))}
        </tbody></table>
      <table style={{ marginTop: 10 }}><tbody>
        <tr><th className="text-right-cell">Subtotal</th><td style={{ width: 140 }}>{money(sale.subtotal, cur)}</td></tr>
        <tr><th className="text-right-cell">Discount</th><td>- {money(sale.discount, cur)}</td></tr>
        <tr><th className="text-right-cell">Tax ({sale.taxPercent}%)</th><td>{money(sale.taxAmount, cur)}</td></tr>
        <tr><th className="text-right-cell" style={{ fontSize: 16 }}>Total</th>
          <td style={{ fontSize: 16 }}><b>{money(sale.total, cur)}</b></td></tr>
        <tr><th className="text-right-cell">Paid</th><td>{money(sale.amountPaid, cur)}</td></tr>
        <tr><th className="text-right-cell">Change</th><td>{money(sale.changeAmount, cur)}</td></tr>
      </tbody></table>
      <div style={{ textAlign: "center", marginTop: 16 }}><Barcode value={sale.saleNumber} height={44} /></div>
      <PrintFooter org={org} />
    </div>
  );
}

export function PrintBarcodeLabels({ org, product, cur }: {
  org: AppData["organization"]; product: AppData["products"][number]; cur: string;
}) {
  return (
    <div>
      <PrintHeader org={org} title={`Barcode Labels — ${product.name}`} />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(200px,1fr))" }}>
        {Array.from({ length: 12 }).map((_, i) => (
          <div key={i} className="border border-[#e4e6eb] rounded-lg p-3 text-center">
            <div className="font-bold text-sm">{org.name}</div>
            <div className="text-sm">{product.name}</div>
            <Barcode value={product.barcode} height={44} />
            <div className="font-extrabold">{money(product.salePrice, cur)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
