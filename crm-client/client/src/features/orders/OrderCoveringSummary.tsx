import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { API_URL, getAuthHeaders } from "@/shared/api/http";

type CoveringOrder = {
  _id: string;
  orderNumber: string;
  currency: string;
  customerTotal: number;
  netPaidToHotel?: number;
  coveringStatus?: "Requested" | "Paid by VCC" | "Invoiced to agency";
  items?: Array<{ _id?: string; description?: string; quantity?: number; salePrice?: number; supplierCost?: number }>;
};

const COVERING_STATUSES = ["Requested", "Paid by VCC", "Invoiced to agency"] as const;

/**
 * Covering for a case that has a sale. The sale owns the covering stage and what was paid to the
 * hotel, so this reads them from the sale and writes back to it; the case only displays them.
 */
export function OrderCoveringSummary({ orderId }: { orderId: string }) {
  const { user } = useAuth();
  const [order, setOrder] = useState<CoveringOrder | null>(null);
  const [amountDraft, setAmountDraft] = useState("0");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const canEdit = user?.role === "admin"
    || Boolean(user?.workflowRoles?.includes("sales"))
    || Boolean(user?.workflowRoles?.includes("operations"));

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`${API_URL}/api/orders/${orderId}`, { headers: getAuthHeaders() })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Could not load the sale"))))
      .then((data: CoveringOrder) => {
        if (!active) return;
        setOrder(data);
        setAmountDraft(String(Number(data.netPaidToHotel || 0)));
      })
      .catch(() => {
        if (active) setOrder(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [orderId]);

  const save = async (patch: Record<string, unknown>) => {
    setSaving(true);
    try {
      const response = await fetch(`${API_URL}/api/orders/${orderId}/covering`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify(patch),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(typeof body?.message === "string" ? body.message : "Could not update the covering");
      }
      const updated = (await response.json()) as CoveringOrder;
      setOrder(updated);
      setAmountDraft(String(Number(updated.netPaidToHotel || 0)));
      toast.success("Covering updated on the sale");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the covering");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/60 px-3 py-3 text-xs text-slate-500">
        Loading the covering from the sale…
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-900">
        The covering lives on the sale and this case's sale could not be loaded.
      </div>
    );
  }

  const sellToAgency = Number(order.customerTotal || 0);
  const netPaid = Number(order.netPaidToHotel || 0);
  const items = Array.isArray(order.items) ? order.items : [];

  return (
    <div className="mb-6 rounded-xl border border-slate-200 bg-slate-50/60">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold text-[#334155]">Covering Services</h3>
          <div className="text-[11px] text-[#64748B]">
            From the sale {order.orderNumber} · {items.length} line{items.length === 1 ? "" : "s"} · total {sellToAgency.toFixed(2)} {order.currency}
          </div>
        </div>
        <span className="rounded-full bg-white px-2 py-1 text-[11px] font-medium text-slate-600">{order.coveringStatus || "Requested"}</span>
      </div>

      <div className="grid gap-3 px-3 py-3 md:grid-cols-3">
        <div>
          <label className="text-[11px] font-semibold text-[#64748B]">Covering stage</label>
          <select
            value={order.coveringStatus || "Requested"}
            disabled={!canEdit || saving}
            onChange={(event) => void save({ coveringStatus: event.target.value })}
            className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm text-[#102A43] disabled:bg-slate-100 disabled:text-slate-500"
          >
            {COVERING_STATUSES.map((status) => (
              <option key={status} value={status}>{status}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[#64748B]">Sell to agency</label>
          <div className="mt-1 h-9 rounded-lg border border-slate-200 bg-white px-2 text-sm leading-9 text-[#102A43]">
            {sellToAgency.toFixed(2)} {order.currency}
          </div>
        </div>
        <div>
          <label className="text-[11px] font-semibold text-[#64748B]">Paid to hotel</label>
          <div className="mt-1 flex gap-2">
            <Input
              value={amountDraft}
              disabled={!canEdit || saving}
              onChange={(event) => setAmountDraft(event.target.value)}
              className="h-9"
              inputMode="decimal"
            />
            <Button
              size="sm"
              className="h-9"
              disabled={!canEdit || saving || Number(amountDraft || 0) === netPaid}
              onClick={() => void save({ netPaidToHotel: Number(amountDraft || 0) })}
            >
              Save
            </Button>
          </div>
        </div>
      </div>

      {items.length > 0 && (
        <div className="border-t border-slate-200 px-3 py-2">
          {items.map((item) => (
            <div key={item._id || item.description} className="flex items-center justify-between gap-3 py-1 text-[11px] text-slate-600">
              <span className="truncate">{item.description || "Travel service"}</span>
              <span className="whitespace-nowrap">
                {Number(item.quantity || 1)} × {Number(item.salePrice || 0).toFixed(2)} · cost {Number(item.supplierCost || 0).toFixed(2)} {order.currency}
              </span>
            </div>
          ))}
          <div className="mt-1 flex justify-between border-t border-slate-200 pt-1 text-[11px] font-medium text-slate-700">
            <span>Margin on covering</span>
            <span>{(sellToAgency - netPaid).toFixed(2)} {order.currency}</span>
          </div>
        </div>
      )}
      {!canEdit && <div className="px-3 pb-2 text-[11px] text-slate-500">Sales or Operations role required to change the covering.</div>}
    </div>
  );
}
