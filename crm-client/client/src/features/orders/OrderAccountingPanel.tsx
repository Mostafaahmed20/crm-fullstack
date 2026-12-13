import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type OrderAmendment = {
  _id: string;
  reason: string;
  status: "requested" | "approved" | "rejected" | "completed";
  decisionNotes?: string;
  createdAt?: string;
};

type OrderAccountingPanelProps = {
  order: { _id: string; accountingStatus?: string; balance?: number; currency: string; accountingReference?: string };
  readiness?: { ready: boolean; blockers: string[] };
  amendments: OrderAmendment[];
  canWorkflow: (role: "sales" | "accounting" | "operations") => boolean;
  actionSaving: boolean;
  amendmentReasonDraft: string;
  setAmendmentReasonDraft: (value: string) => void;
  onAdvance: (step: "handoff" | "receive" | "close") => void;
  onOpenSupplierDetails: () => void;
  onRequestAmendment: () => void;
  onDecideAmendment: (amendment: OrderAmendment, action: "approve" | "reject") => void;
};

/** Accounting handoff for one sale: readiness, handoff, receive, close and amendments. */
export function OrderAccountingPanel({
  order,
  readiness,
  amendments,
  canWorkflow,
  actionSaving,
  amendmentReasonDraft,
  setAmendmentReasonDraft,
  onAdvance,
  onOpenSupplierDetails,
  onRequestAmendment,
  onDecideAmendment,
}: OrderAccountingPanelProps) {
  return (
    <>
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-sm font-semibold text-slate-800">Accounting handoff</div>
        <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
          {{ not_ready: "Not ready", sent: "Sent", received: "Received", closed: "Closed" }[order.accountingStatus || "not_ready"]}
        </span>
      </div>
      {amendments.some((amendment) => amendment.status === "approved") && order.accountingStatus === "not_ready" && (
        <div className="mt-2 rounded-lg border border-indigo-100 bg-indigo-50 p-2 text-xs text-indigo-800">Accounting approved an amendment. Update the sale details, then complete the checklist and send it back to accounting.</div>
      )}
    {readiness?.blockers.length ? (
        <>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-amber-800">
            {readiness.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}
          </ul>
          {readiness.blockers.some((blocker) => /supplier|invoice/i.test(blocker)) && (
            <Button type="button" size="sm" variant="outline" className="mt-3" disabled={actionSaving} onClick={() => void onOpenSupplierDetails()}>
              Complete supplier details
            </Button>
          )}
        </>
      ) : readiness?.ready ? (
        <div className="mt-2 text-xs text-emerald-700">The accounting checklist is complete.</div>
      ) : (
        <div className="mt-2 text-xs text-slate-500">Loading accounting checklist…</div>
      )}
      {(!order.accountingStatus || order.accountingStatus === "not_ready") && canWorkflow("sales") && (
        <Button type="button" size="sm" className="mt-3" disabled={actionSaving || !readiness?.ready} onClick={() => void onAdvance("handoff")}>
          Send to accounting
        </Button>
      )}
      {order.accountingStatus === "sent" && canWorkflow("accounting") && (
        <div className="mt-3">
          <Button type="button" size="sm" disabled={actionSaving} onClick={() => void onAdvance("receive")}>Receive from sales</Button>
          <div className="mt-1 text-xs text-slate-500">The accounting reference is generated automatically (ACC-&lt;order number&gt;).</div>
        </div>
      )}
      {order.accountingStatus === "received" && canWorkflow("accounting") && (
        <div className="mt-3">
          <Button type="button" size="sm" disabled={actionSaving} onClick={() => void onAdvance("close")}>Close sale</Button>
          {Number(order.balance || 0) > 0.009 && (
            <div className="mt-1 text-xs text-amber-700">Settle the {Number(order.balance || 0).toFixed(2)} {order.currency} balance before closing.</div>
          )}
        </div>
      )}
      {order.accountingReference && <div className="mt-2 text-xs text-slate-500">Reference: {order.accountingReference}</div>}
    </div>
    {order.accountingStatus === "closed" && (
      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
        <div className="text-sm font-semibold text-slate-800">Amend a closed sale</div>
        <div className="mt-1 text-xs text-slate-600">Sales requests a reason; Accounting must approve before the order can be edited.</div>
        <div className="mt-3 space-y-2">
          {amendments.map((amendment) => (
            <div key={amendment._id} className="rounded-lg border border-amber-100 bg-white p-3 text-xs">
              <div className="font-medium text-slate-700">{amendment.status.replaceAll("_", " ")}: {amendment.reason}</div>
              {amendment.decisionNotes && <div className="mt-1 text-slate-500">{amendment.decisionNotes}</div>}
              {amendment.status === "requested" && canWorkflow("accounting") && (
                <div className="mt-2 flex gap-2">
                  <Button size="sm" disabled={actionSaving} onClick={() => void onDecideAmendment(amendment, "approve")}>Approve and reopen</Button>
                  <Button size="sm" variant="outline" disabled={actionSaving} onClick={() => void onDecideAmendment(amendment, "reject")}>Reject</Button>
                </div>
              )}
            </div>
          ))}
          {canWorkflow("sales") && !amendments.some((amendment) => ["requested", "approved"].includes(amendment.status)) && (
            <div className="flex flex-wrap gap-2">
              <Input value={amendmentReasonDraft} onChange={(event) => setAmendmentReasonDraft(event.target.value)} placeholder="Why does this sale need a change?" className="h-9 min-w-0 flex-1" />
              <Button size="sm" disabled={actionSaving || amendmentReasonDraft.trim().length < 8} onClick={() => void onRequestAmendment()}>Request amendment</Button>
            </div>
          )}
        </div>
      </div>
    )}
    </>
  );
}
