"use client";
import { useEffect, useRef, useState } from "react";
import type { AppData, User } from "@/lib/types";
import { today } from "@/lib/types";
import { money, fmtDate } from "@/lib/format";

export function PosStore({ data, me, cur, api, onReceipt }: {
  data: AppData; me: User; cur: string;
  api: (url: string, method: string, body?: unknown, successMsg?: string) => Promise<any>;
  onReceipt: (sale: AppData["posSales"][number]) => void;
}) {
  const [cart, setCart] = useState<{ productId: string; qty: number }[]>([]);
  const [scan, setScan] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [discount, setDiscount] = useState("0");
  const [taxPercent, setTaxPercent] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [amountPaid, setAmountPaid] = useState("");
  const scanRef = useRef<HTMLInputElement>(null);
  useEffect(() => { scanRef.current?.focus(); }, []);

  const lines = cart.map((c) => {
    const prod = data.products.find((x) => x.id === c.productId)!;
    return { ...c, prod, total: prod.salePrice * c.qty };
  }).filter((l) => l.prod);
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  const disc = Number(discount || 0), taxP = Number(taxPercent || 0);
  const taxAmount = Math.round((subtotal - disc) * taxP) / 100;
  const total = subtotal - disc + taxAmount;
  const paid = amountPaid === "" ? total : Number(amountPaid);
  const change = paid - total;

  function addProduct(productId: string) {
    const prod = data.products.find((x) => x.id === productId);
    if (!prod) return;
    const inCart = cart.find((c) => c.productId === productId)?.qty || 0;
    if (inCart + 1 > prod.stockQty) { alert(`Out of stock: only ${prod.stockQty} left of ${prod.name}.`); return; }
    setCart((prev) => {
      const ex = prev.find((c) => c.productId === productId);
      return ex ? prev.map((c) => c.productId === productId ? { ...c, qty: c.qty + 1 } : c)
                : [...prev, { productId, qty: 1 }];
    });
  }
  function onScan(e: React.FormEvent) {
    e.preventDefault();
    const code = scan.trim();
    if (!code) return;
    const prod = data.products.find((x) => x.active &&
      (x.barcode === code || x.sku.toLowerCase() === code.toLowerCase()));
    if (!prod) { alert(`No product found for barcode/SKU "${code}".`); }
    else addProduct(prod.id);
    setScan(""); scanRef.current?.focus();
  }
  async function checkout() {
    if (!lines.length) { alert("Cart is empty."); return; }
    try {
      const res = await api("/api/pos/sales", "POST", {
        items: cart, customerName, customerPhone, discount: disc, taxPercent: taxP,
        paymentMethod, amountPaid: paid,
        idempotencyKey: (crypto as any).randomUUID ? crypto.randomUUID() : String(Date.now()),
      }, "Sale completed.");
      const freshSale = res._fresh?.posSales?.find((s: any) => s.id === res.saleId);
      if (freshSale) onReceipt(freshSale);
      setCart([]); setCustomerName(""); setCustomerPhone(""); setDiscount(""); setAmountPaid("");
      setTimeout(() => scanRef.current?.focus(), 50);
    } catch { /* alert shown */ }
  }

  if (me.role === "Driver")
    return <div className="card empty"><span className="empty-icon">🔒</span>
      The POS Store is only for Secretary and above roles.</div>;

  return (
    <>
      <div className="page-head"><div><h1>🛒 POS Store</h1>
        <p>Scan a barcode to sell products — stock is deducted automatically and a receipt is printed.</p></div></div>
      <div className="grid cols2 mt-section" style={{ alignItems: "start" }}>
        <div style={{ display: "grid", gap: 16 }}>
          <div className="card">
            <form onSubmit={onScan} className="row">
              <input ref={scanRef} className="input" style={{ flex: 1, fontSize: 18, padding: "14px 16px" }}
                placeholder="📷 Scan a barcode or type the SKU and press Enter…"
                value={scan} onChange={(e) => setScan(e.target.value)} />
              <button className="btn" type="submit" style={{ padding: "14px 22px" }}>Add</button>
            </form>
            <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
              A USB barcode scanner works directly — scanning adds the product to the cart.</p>
          </div>
          <div className="card">
            <h2>Products (tap to add)</h2>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))" }}>
              {data.products.filter((x) => x.active).map((x) => (
                <button key={x.id} onClick={() => addProduct(x.id)} disabled={x.stockQty <= 0}
                  className="text-left bg-[#f0f2f5] hover:bg-[#e7f0fe] rounded-xl p-3 border-0 cursor-pointer transition disabled:opacity-50">
                  <div className="font-bold text-sm">{x.name}</div>
                  <div className="text-[#1877f2] font-extrabold">{money(x.salePrice, cur)}</div>
                  <div className="text-xs text-[#65676b]">Stock: {x.stockQty} {x.unit} · {x.barcode}</div>
                </button>
              ))}
            </div>
          </div>
          <div className="card">
            <h2>Recent POS Sales</h2>
            {data.posSales.length === 0 ? <p className="muted">No POS sales yet.</p> : (
              <table><thead><tr><th>Sale</th><th>Customer</th><th>Items</th><th>Total</th><th>Payment</th><th>Sold By</th><th></th></tr></thead>
              <tbody>{data.posSales.slice(0, 10).map((s) => (
                <tr key={s.id}><td><b>{s.saleNumber}</b><br /><span className="muted">{fmtDate(s.createdAt)}</span></td>
                  <td>{s.customerName}</td><td>{(s.items || []).reduce((a, i) => a + i.qty, 0)}</td>
                  <td><b>{money(s.total, cur)}</b></td><td>{s.paymentMethod}</td><td>{s.soldBy}</td>
                  <td><div className="row" style={{ flexWrap: "nowrap" }}>
                    <button className="btn small secondary" onClick={() => onReceipt(s)}>🧾 Receipt</button>
                    {s.status === "Voided"
                      ? <span className="badge red">Voided</span>
                      : ["Admin", "Department Manager", "CEO Office"].includes(me.role) && (
                        <button className="btn small danger" onClick={async () => {
                          const reason = prompt(`Void sale ${s.saleNumber} — reason (stock will be restored):`);
                          if (reason) { try { await api("/api/pos/void", "POST", { saleId: s.id, reason }, "Sale voided, stock restored."); } catch { /* toast shown by api() */ } }
                        }}>Void</button>)}
                  </div></td></tr>
              ))}</tbody></table>
            )}
          </div>
        </div>

        <div className="card" style={{ position: "sticky", top: 16 }}>
          <h2>🧺 Cart {lines.length > 0 && <span className="badge blue">{lines.reduce((s, l) => s + l.qty, 0)} items</span>}</h2>
          {lines.length === 0 ? <div className="empty"><span className="empty-icon">🛒</span>Cart is empty — scan a barcode.</div> : (
            <table><tbody>
              {lines.map((l) => (
                <tr key={l.productId}>
                  <td><b>{l.prod.name}</b><br /><span className="muted" style={{ fontSize: 12 }}>{l.prod.barcode} · {money(l.prod.salePrice, cur)}</span></td>
                  <td><div className="row" style={{ flexWrap: "nowrap" }}>
                    <button className="btn small secondary" onClick={() => setCart(cart.map((c) =>
                      c.productId === l.productId ? { ...c, qty: Math.max(0, c.qty - 1) } : c).filter((c) => c.qty > 0))}>−</button>
                    <b style={{ minWidth: 28, textAlign: "center" }}>{l.qty}</b>
                    <button className="btn small secondary" onClick={() => addProduct(l.productId)}>+</button>
                  </div></td>
                  <td><b>{money(l.total, cur)}</b></td>
                  <td><button className="btn small danger" onClick={() => setCart(cart.filter((c) => c.productId !== l.productId))}>✕</button></td>
                </tr>
              ))}
            </tbody></table>
          )}
          <div className="grid form" style={{ marginTop: 14 }}>
            <label className="field">Customer Name<input className="input" value={customerName}
              placeholder="Walk-in Customer" onChange={(e) => setCustomerName(e.target.value)} /></label>
            <label className="field">Customer Phone<input className="input" value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)} /></label>
            <label className="field">Discount ({cur}) — {me.role === "Secretary" ? "max 10%" : me.role === "Department Manager" ? "max 25%" : me.role === "Maintenance Incharge" ? "max 15%" : "no limit"}
              <input className="input" type="number" min="0" value={discount}
              onChange={(e) => setDiscount(e.target.value)} /></label>
            <label className="field">Tax %<input className="input" type="number" min="0" max="100" value={taxPercent}
              onChange={(e) => setTaxPercent(e.target.value)} /></label>
            <label className="field">Payment Method<select className="input" value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}>
              <option>Cash</option><option>Card</option><option>Transfer</option></select></label>
            <label className="field">Amount Paid ({cur})<input className="input" type="number" min="0" value={amountPaid}
              placeholder={total.toFixed(2)} onChange={(e) => setAmountPaid(e.target.value)} /></label>
          </div>
          <table><tbody>
            <tr><th>Subtotal</th><td className="text-right-cell">{money(subtotal, cur)}</td></tr>
            <tr><th>Discount</th><td className="text-right-cell">- {money(disc, cur)}</td></tr>
            <tr><th>Tax ({taxP}%)</th><td className="text-right-cell">{money(taxAmount, cur)}</td></tr>
            <tr><th style={{ fontSize: 18 }}>Total</th>
              <td className="text-right-cell" style={{ fontSize: 18 }}><b>{money(total, cur)}</b></td></tr>
            {paymentMethod === "Cash" && amountPaid !== "" && (
              <tr><th>Change (baaki)</th>
                <td className="text-right-cell"><b style={{ color: change < 0 ? "#c91836" : "#1e7d32" }}>{money(change, cur)}</b></td></tr>
            )}
          </tbody></table>
          <button className="btn success w-full" style={{ padding: 14, fontSize: 17, marginTop: 12 }}
            disabled={!lines.length || change < 0} onClick={checkout}>
            ✅ Checkout — {money(total, cur)}</button>
        </div>
      </div>
    </>
  );
}

