import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomerProfile, customerApi, Quotation, QuotationLine, quotationApi } from "@/lib/api";

const emptyLine = (): QuotationLine => ({
  serviceType: "Flight", description: "", supplierName: "", quantity: 1, netRate: 0, sellingRate: 0,
});

export function QuotationEditor({ boardId, requestId, agencyName, customerEmail, customerPhone, existingNet, existingSelling, existingDescription, existingSupplier, existingCurrency, onClientAccepted }: { boardId: string; requestId: string; agencyName?: string; customerEmail?: string; customerPhone?: string; existingNet?: number; existingSelling?: number; existingDescription?: string; existingSupplier?: string; existingCurrency?: string; onClientAccepted?: (customerId: string, orderId: string) => Promise<void> }) {
  const [lines, setLines] = useState<QuotationLine[]>([emptyLine()]);
  const [currency, setCurrency] = useState("USD");
  const [version, setVersion] = useState<number | null>(null);
  const [activeQuotation, setActiveQuotation] = useState<Quotation | null>(null);
  const [generated, setGenerated] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [customersLoading, setCustomersLoading] = useState(true);

  const loadCustomers = async () => {
    setCustomersLoading(true);
    try {
      const profiles = await customerApi.getAll(boardId);
      setCustomers(profiles);
      const normalizedAgency = String(agencyName || "").trim().toLowerCase();
      const normalizedEmail = String(customerEmail || "").trim().toLowerCase();
      const normalizedPhone = String(customerPhone || "").replace(/\D/g, "");
      const matched = profiles.find((profile) => normalizedEmail && (profile.email || "").trim().toLowerCase() === normalizedEmail)
        || profiles.find((profile) => normalizedPhone && String(profile.phone || "").replace(/\D/g, "") === normalizedPhone)
        || profiles.find((profile) => normalizedAgency && (profile.customerName || profile.agencyName).trim().toLowerCase() === normalizedAgency);
      if (matched) setCustomerId(matched._id);
      else setCustomerId((current) => profiles.some((profile) => profile._id === current) ? current : "");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load customer profiles");
    } finally {
      setCustomersLoading(false);
    }
  };

  useEffect(() => {
    void loadCustomers();
    const reloadOnFocus = () => void loadCustomers();
    window.addEventListener("focus", reloadOnFocus);
    window.addEventListener("storage", reloadOnFocus);
    return () => {
      window.removeEventListener("focus", reloadOnFocus);
      window.removeEventListener("storage", reloadOnFocus);
    };
  }, [agencyName, boardId, customerEmail, customerPhone]);

  /** Loads the quote to edit. The server keeps a draft in step with the travel services. */
  const loadDraft = useCallback(async (fresh = false) => {
    try {
      const draft = await quotationApi.draft(boardId, requestId, fresh);
      setActiveQuotation(draft.quotation);
      setVersion(draft.quotation?.version ?? null);
      setCurrency(draft.currency || "USD");
      setGenerated(draft.generated);
      setFrozen(draft.frozen);
      if (draft.lines.length) {
        setLines(draft.lines);
        return;
      }
      // No services and no quote yet: fall back to the single price pair on the case, as before.
      if (!draft.quotation && (Number(existingNet || 0) > 0 || Number(existingSelling || 0) > 0)) {
        setCurrency((existingCurrency || "USD").toUpperCase());
        setLines([{
          ...emptyLine(),
          serviceType: existingDescription?.toLowerCase().includes("hotel") ? "Hotel" : "Other",
          description: existingDescription?.trim() || "Travel package",
          supplierName: existingSupplier || "",
          netRate: Number(existingNet || 0),
          sellingRate: Number(existingSelling || 0),
        }]);
        return;
      }
      setLines([emptyLine()]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the quotation");
    }
  }, [boardId, requestId, existingCurrency, existingDescription, existingNet, existingSelling, existingSupplier]);

  useEffect(() => {
    void loadDraft();
  }, [loadDraft]);

  // A service added, repriced or removed on this request rebuilds the draft quote.
  useEffect(() => {
    const reload = () => { if (!frozen) void loadDraft(); };
    window.addEventListener("travel-services-changed", reload);
    return () => window.removeEventListener("travel-services-changed", reload);
  }, [loadDraft, frozen]);

  const totals = useMemo(() => lines.reduce((sum, line) => {
    const quantity = Number(line.quantity || 0);
    return {
      net: sum.net + quantity * Number(line.netRate || 0),
      sale: sum.sale + quantity * Number(line.sellingRate || 0),
    };
  }, { net: 0, sale: 0 }), [lines]);
  const profit = totals.sale - totals.net;
  const margin = totals.sale ? (profit / totals.sale) * 100 : 0;
  const editing = !activeQuotation || activeQuotation.status === "Draft";
  const selectedCustomer = customers.find((customer) => customer._id === customerId);

  const updateLine = <K extends keyof QuotationLine>(index: number, key: K, value: QuotationLine[K]) =>
    setLines((current) => current.map((line, i) => i === index ? { ...line, [key]: value } : line));

  const saveVersion = async () => {
    if (!lines.some((line) => line.description.trim())) {
      toast.error("Add a description for at least one service");
      return;
    }
    setSaving(true);
    try {
      const quote = activeQuotation?.status === "Draft"
        ? await quotationApi.update(boardId, requestId, activeQuotation._id, { currency, lines })
        : await quotationApi.create(boardId, requestId, { currency, lines });
      setActiveQuotation(quote);
      setVersion(quote.version);
      toast.success(`Quotation v${quote.version} saved as draft`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save quotation");
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (status: "Sent" | "Accepted") => {
    if (!activeQuotation) return;
    setSaving(true);
    try {
      const updated = await quotationApi.update(boardId, requestId, activeQuotation._id, { status });
      setActiveQuotation(updated);
      if (status === "Sent") {
        toast.success("Quotation marked as sent. Send it to the client in your chat app.");
      } else {
        toast.success("Client confirmation recorded. Create the sale when you are ready.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update quotation status");
    } finally {
      setSaving(false);
    }
  };

  const createOrderFromAcceptedQuote = async () => {
    if (customerId.startsWith("local_")) {
      toast.error("This client is only saved in this browser. Refresh the customer list after the server connection is restored.");
      return;
    }
    setSaving(true);
    try {
      const result = await quotationApi.convertToOrder(boardId, requestId, activeQuotation?._id || "", customerId || undefined);
      const resolvedCustomerId = result.customerId || customerId;
      await onClientAccepted?.(resolvedCustomerId, result.order._id);
      toast.success(result.duplicate ? `Opened existing sale ${result.order.orderNumber}.` : `Sale ${result.order.orderNumber} created.`);
      for (const warning of result.itemWarnings || []) {
        toast.warning(warning, { duration: 12000 });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create order");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id={`quotation-${requestId}`} className="mb-6 scroll-mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-slate-900">Quote & client price {version ? `v${version}` : "draft"}</h3>
            {activeQuotation && <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-600">{activeQuotation.status}</span>}
          </div>
          <p className="mt-0.5 text-sm text-slate-500">{frozen ? "This version was sent to the client, so it stays as it was. Start a new version to quote the current services." : generated ? "Built from the travel services above: one line each, cost from the service. Change a sell price here and the total follows." : "Add each service and its supplier cost and client price. Booking Details above stores the client and trip request."}</p>
        </div>
        <div className="flex items-center gap-2">
          <Input disabled={!editing} value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value.toUpperCase())} className="h-9 w-16 bg-white px-2 text-xs" />
          <Button type="button" size="sm" variant="outline" className="h-9" disabled={!editing} onClick={() => setLines((current) => [...current, emptyLine()])}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Line
          </Button>
        </div>
      </div>
      <div className="space-y-3 bg-slate-50/70 p-5">
        <div className="text-xs font-medium text-slate-600">
          <div className="flex items-center justify-between">
            <label htmlFor={`customer-${requestId}`}>Client profile for this sale</label>
            <button type="button" onClick={() => void loadCustomers()} disabled={customersLoading || saving} className="inline-flex items-center gap-1 rounded px-2 py-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50" title="Refresh customers">
              {customersLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </button>
          </div>
          <select id={`customer-${requestId}`} value={customerId} onFocus={() => void loadCustomers()} onChange={(event) => setCustomerId(event.target.value)} disabled={customersLoading || saving} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800">
            <option value="">{customersLoading ? "Loading customers..." : "Automatic — built from the case name and phone"}</option>
            {customers.map((customer) => <option key={customer._id} value={customer._id}>{customer.customerName || customer.agencyName}{customer.phone ? ` · ${customer.phone}` : ""}{customer._id.startsWith("local_") ? " · browser only" : ""}</option>)}
          </select>
          {selectedCustomer && <span className="mt-1 block font-normal text-slate-500">Linked: {selectedCustomer.customerName || selectedCustomer.agencyName}{selectedCustomer.phone ? ` · ${selectedCustomer.phone}` : ""}. This uses the saved client record; enter their contact details once in Booking Details.</span>}
          {!customersLoading && customers.length === 0 && <span className="mt-1 block font-normal text-slate-500">No client profiles yet. The client is created automatically from the case name and phone when you create the sale.</span>}
          {!customersLoading && customers.some((customer) => customer._id.startsWith("local_")) && <span className="mt-1 block font-normal text-amber-700">A client marked “browser only” could not sync to the server and cannot be used for a sale yet.</span>}
        </div>
        {lines.map((line, index) => {
          const fromService = Boolean(line.serviceId);
          const locked = !editing || fromService;
          return (
          <div key={index} className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4">
            {fromService && <div className="col-span-2 -mb-1 text-[11px] font-medium text-slate-400">From travel service</div>}
            <label className="text-xs font-medium text-slate-600">Service
              <select disabled={locked} value={line.serviceType} onChange={(e) => updateLine(index, "serviceType", e.target.value as QuotationLine["serviceType"])} className="mt-1.5 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800">
                {["Flight", "Hotel", "Tour", "Transfer", "Other"].map((type) => <option key={type}>{type}</option>)}
              </select>
            </label>
            <label className="text-xs font-medium text-slate-600">Description
              <Input disabled={locked} value={line.description} onChange={(e) => updateLine(index, "description", e.target.value)} className="mt-1.5 h-10 bg-white px-3" placeholder="Service description" />
            </label>
            <label className="text-xs font-medium text-slate-600">Supplier
              <Input disabled={locked} value={line.supplierName || ""} onChange={(e) => updateLine(index, "supplierName", e.target.value)} className="mt-1.5 h-10 bg-white px-3" placeholder="Supplier name" />
            </label>
            <label className="text-xs font-medium text-slate-600">Quantity
              <Input disabled={locked} type="number" min="1" value={line.quantity} onChange={(e) => updateLine(index, "quantity", Math.max(1, Number(e.target.value || 1)))} className="mt-1.5 h-10 bg-white px-3" />
            </label>
            <label className="text-xs font-medium text-slate-600">{fromService ? "Cost (from the service)" : "Net rate"}
              <Input disabled={locked} type="number" min="0" step="0.01" value={line.netRate} onChange={(e) => updateLine(index, "netRate", Math.max(0, Number(e.target.value || 0)))} className="mt-1.5 h-10 bg-white px-3" />
            </label>
            <label className="text-xs font-medium text-slate-600">Sell rate
              <Input disabled={!editing} type="number" min="0" step="0.01" value={line.sellingRate} onChange={(e) => updateLine(index, "sellingRate", Math.max(0, Number(e.target.value || 0)))} className="mt-1.5 h-10 bg-white px-3" />
            </label>
            <Button type="button" size="icon" variant="ghost" disabled={locked || (!fromService && lines.length === 1)} onClick={() => setLines((current) => current.filter((_, i) => i !== index))} className="h-10 w-10 self-end text-slate-400 hover:text-red-600" title={fromService ? "This line follows a travel service. Remove the service to take it off the quote." : "Remove this line"}><Trash2 className="h-4 w-4" /></Button>
          </div>
          );
        })}
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <div><span className="block text-xs text-slate-500">Net total</span><strong>{totals.net.toFixed(2)} {currency}</strong></div>
          <div><span className="block text-xs text-slate-500">Client price</span><strong>{totals.sale.toFixed(2)} {currency}</strong></div>
          <div><span className="block text-xs text-slate-500">Profit</span><strong className={profit >= 0 ? "text-emerald-700" : "text-red-600"}>{profit.toFixed(2)} {currency}</strong></div>
          <div><span className="block text-xs text-slate-500">Profit margin</span><strong className={profit >= 0 ? "text-emerald-700" : "text-red-600"}>{margin.toFixed(1)}%</strong></div>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {activeQuotation && !editing && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void loadDraft(true)}>New version</Button>}
          {editing && <Button type="button" size="sm" disabled={saving} onClick={saveVersion}>{saving ? "Saving..." : activeQuotation ? "Save draft" : "Save quotation"}</Button>}
          {activeQuotation?.status === "Draft" && <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void updateStatus("Sent")}>Mark sent</Button>}
          {activeQuotation?.status === "Sent" && <Button type="button" size="sm" disabled={saving} onClick={() => void updateStatus("Accepted")}>Client confirmed</Button>}
          {activeQuotation?.status === "Accepted" && <Button type="button" size="sm" disabled={saving || customersLoading} onClick={() => void createOrderFromAcceptedQuote()}>{saving ? "Creating sale..." : "Create sale"}</Button>}
        </div>
        {activeQuotation?.status === "Accepted" && <div className="text-right text-xs text-slate-500">This creates the sale. If no client profile is chosen, one is created from the case name and phone (an existing profile with the same number is reused). Payment and supplier invoice details are completed in Orders.</div>}
      </div>
    </section>
  );
}
