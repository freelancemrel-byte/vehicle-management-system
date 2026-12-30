import { getDb } from "@/lib/db";
import { getSessionUser, unauthorized, forbidden, badRequest, isAdmin, passwordChangeRequired } from "@/lib/auth";
import { numIn, str } from "@/lib/validate";
import { uid, today } from "@/lib/types";

/**
 * Approval workflow (server-enforced, atomic state transitions):
 * Driver/Secretary raises -> Department Manager -> Maintenance Incharge
 * (garage select) -> CEO Office final -> Start -> Complete.
 *
 * Security properties:
 * - Stage skipping is impossible: each action requires the exact current status.
 * - Only the correct role (and, for managers, the correct department) can act.
 * - Segregation of duties: the person who raised a request cannot approve it
 *   (Admin excepted, for small teams).
 * - Rejection requires a reason (audit trail).
 * - Transitions are atomic (UPDATE ... WHERE status = expected) inside an
 *   IMMEDIATE transaction, so double-clicks / concurrent requests cannot
 *   double-approve, double-deduct stock, or double-record expenses.
 */
export async function POST(req: Request) {
  const me = await getSessionUser(); if (!me) return unauthorized();
  const pw = passwordChangeRequired(me); if (pw) return pw;
  const { id, action, garageId, note, actualCost } = await req.json().catch(() => ({}));
  if (!id || !["approve", "reject", "start", "complete"].includes(action))
    return badRequest("Invalid action.");
  if (str(note ?? "", 1000) === null) return badRequest("Note is too long.");
  if (actualCost !== undefined && numIn(actualCost, 0, 10000000) === null)
    return badRequest("Invalid actual cost.");
  if (action === "reject" && !String(note || "").trim())
    return badRequest("Rejection reason (note) is required.");

  const db = getDb();

  const run = db.transaction((): { status: number; body: any } => {
    const r = db.prepare("SELECT * FROM service_requests WHERE id = ?").get(id) as any;
    if (!r) return { status: 400, body: { error: "Service request not found." } };
    const history = JSON.parse(r.history);
    const step = (stage: string, act: string) =>
      history.push({ stage, actorName: me.name, role: me.role, action: act, note: note || undefined, at: today() });

    // Atomic transition: only succeeds if status is still what we expect.
    const transition = (from: string, to: string, extra: Record<string, unknown> = {}): boolean => {
      const cols = Object.keys(extra);
      const res = db.prepare(
        `UPDATE service_requests SET status = ?, history = ?${cols.map((c) => `, ${c} = ?`).join("")}
         WHERE id = ? AND status = ?`
      ).run(to, JSON.stringify(history), ...cols.map((c) => extra[c] as any), id, from);
      return res.changes === 1;
    };
    const conflict = { status: 409, body: { error: "This request was just updated by someone else. Please refresh." } };
    const deny = (msg: string) => ({ status: 403, body: { error: msg } });
    const bad = (msg: string) => ({ status: 400, body: { error: msg } });
    const ok = { status: 200, body: { ok: true } };

    const isDeptManager = me.role === "Department Manager" && me.departmentId === r.departmentId;
    const isMaint = me.role === "Maintenance Incharge";
    const isCeo = me.role === "CEO Office";
    const selfApproval = me.id === r.raisedById && !isAdmin(me);

    if (action === "reject") {
      const allowed =
        (r.status === "Pending Department Manager" && (isDeptManager || isAdmin(me))) ||
        (r.status === "Pending Maintenance Incharge" && (isMaint || isAdmin(me))) ||
        (r.status === "Pending CEO Office" && (isCeo || isAdmin(me)));
      if (!allowed) return deny("You cannot reject this request at its current stage.");
      step(r.status, "Rejected");
      return transition(r.status, "Rejected") ? ok : conflict;
    }

    if (action === "approve") {
      if (selfApproval) return deny("You cannot approve a request you raised yourself.");
      if (r.status === "Pending Department Manager") {
        if (!isDeptManager && !isAdmin(me))
          return deny("Only the department manager of this department can approve at this stage.");
        step("Department Manager Approval", "Approved");
        return transition(r.status, "Pending Maintenance Incharge") ? ok : conflict;
      }
      if (r.status === "Pending Maintenance Incharge") {
        if (!isMaint && !isAdmin(me)) return deny("Only Maintenance Incharge can approve at this stage.");
        if (!garageId) return bad("Please select a garage/workshop.");
        const garage = db.prepare("SELECT id FROM garages WHERE id = ? AND active = 1").get(garageId);
        if (!garage) return bad("Selected garage not found or inactive.");
        step("Garage Selection", "Garage Selected");
        step("Maintenance Incharge Approval", "Approved");
        return transition(r.status, "Pending CEO Office", { garageId }) ? ok : conflict;
      }
      if (r.status === "Pending CEO Office") {
        if (!isCeo && !isAdmin(me)) return deny("Only CEO Office can give final approval.");
        step("CEO Office Final Approval", "Approved");
        if (!transition(r.status, "Approved")) return conflict;
        db.prepare("UPDATE vehicles SET status = 'In Maintenance' WHERE id = ?").run(r.vehicleId);
        return ok;
      }
      return bad(`Cannot approve when status is '${r.status}'.`);
    }

    if (action === "start") {
      if (r.status !== "Approved") return bad(`Work can only start after final approval (current: '${r.status}').`);
      if (!isMaint && !isAdmin(me)) return deny("Only Maintenance Incharge can start work.");
      step("Work Started", "Started");
      return transition(r.status, "In Progress") ? ok : conflict;
    }

    // complete
    if (r.status !== "In Progress")
      return bad(`Work must be started before completion (current: '${r.status}').`);
    if (!isMaint && !isAdmin(me)) return deny("Only Maintenance Incharge can complete work.");
    const items = db.prepare("SELECT * FROM request_items WHERE requestId = ?").all(r.id) as any[];
    const itemsTotal = items.reduce((s, i) => s + i.total, 0);
    const cost = Number(actualCost ?? (items.length ? itemsTotal : r.estimatedCost));
    if (items.length && Math.abs(cost - itemsTotal) > 0.005 && !String(note || "").trim())
      return bad("Actual cost differs from the products/services total — please add a note explaining why.");
    for (const it of items.filter((i) => i.itemType === "Product")) {
      const prod = db.prepare("SELECT name, stockQty FROM products WHERE id = ?").get(it.refId) as any;
      if (!prod || prod.stockQty < it.qty)
        return bad(`Insufficient stock for ${prod?.name || it.name}: available ${prod?.stockQty ?? 0}, required ${it.qty}. Add stock first.`);
    }
    step("Work Completed", "Completed");
    if (!transition(r.status, "Completed", { actualCost: cost })) return conflict;
    for (const it of items.filter((i) => i.itemType === "Product")) {
      const res = db.prepare("UPDATE products SET stockQty = stockQty - ? WHERE id = ? AND stockQty >= ?")
        .run(it.qty, it.refId, it.qty);
      if (res.changes !== 1) throw new Error("STOCK_RACE");
      db.prepare("INSERT INTO stock_movements (id,productId,type,qty,reason,refId,createdBy,createdAt) VALUES (?,?,?,?,?,?,?,?)")
        .run(uid(), it.refId, "OUT", it.qty, `Used in ${r.requestNumber}`, r.id, me.name, today());
    }
    const veh = db.prepare("SELECT * FROM vehicles WHERE id = ?").get(r.vehicleId) as any;
    db.prepare(`UPDATE vehicles SET status = ?, lastServiceDate = ?, lastServiceOdometer = ?, odometer = MAX(odometer, ?) WHERE id = ?`)
      .run(veh.driverId ? "Assigned" : "Available", today(), r.odometer, r.odometer, r.vehicleId);
    db.prepare(`INSERT INTO expenses (id,vehicleId,departmentId,date,category,description,amount,garageId,odometer,recordedBy,serviceRequestId)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(uid(), r.vehicleId, r.departmentId, today(), "Maintenance", `${r.requestNumber}: ${r.title}`, cost,
        r.garageId, r.odometer, me.name, r.id);
    return ok;
  });

  try {
    const result = run.immediate();
    return Response.json(result.body, { status: result.status });
  } catch (e: any) {
    if (e?.message === "STOCK_RACE")
      return Response.json({ error: "Stock changed concurrently. Please refresh and retry." }, { status: 409 });
    throw e;
  }
}
