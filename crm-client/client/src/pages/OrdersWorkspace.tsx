import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import SidebarRail from "@/components/SidebarRail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/contexts/AuthContext";
import { canAccessAccounting } from "@/lib/authz";
import { OrderAccountingPanel, type OrderAmendment } from "@/features/orders/OrderAccountingPanel";
import { DirectoryUser, userDirectoryApi } from "@/lib/api";
import { toast } from "sonner";

const API_URL = import.meta.env.VITE_API_URL || "";

function orderAttachmentUrl(url: string) {
  return /^https?:\/\//i.test(url) ? url : `${API_URL}${url}`;
}

const PAYMENT_LABELS: Record<string, string> = {
  unpaid: "Unpaid",
  pending_verification: "Pending verification",
  partially_paid: "Partially paid",
  paid: "Paid",
};

function paymentLabel(status?: string): string {
  return PAYMENT_LABELS[String(status || "unpaid")] || "Unpaid";
}

function paymentBadgeClass(status?: string): string {
  if (status === "paid") return "bg-emerald-50 text-emerald-700";
  if (status === "partially_paid") return "bg-amber-50 text-amber-700";
  if (status === "pending_verification") return "bg-sky-50 text-sky-700";
  return "bg-slate-100 text-slate-600";
}

async function getApiError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return new Error(typeof body?.message === "string" ? body.message : fallback);
}

type Order = {
  _id: string;
  orderNumber: string;
  reservationRef?: string;
  status: string;
  accountingStatus?: "not_ready" | "sent" | "received" | "closed";
  /** Derived from the payments on every read; the order status stays the workflow. */
  payment?: {
    paymentStatus: "unpaid" | "pending_verification" | "partially_paid" | "paid";
    verifiedPaid: number;
    pendingPaid: number;
    refunded: number;
    verifiedOutstanding: number;
    outstandingAfterPending: number;
    customerTotal: number;
    currency: string;
  };
  accountingReference?: string;
  sourceCardId?: string;
  sourceBoardId?: string;
  customerId: string | { _id: string; customerName?: string; agencyName?: string; email?: string };
  currency: string;
  saleSubtotal: number;
  customerTotal: number;
  totalCost: number;
  grossMargin: number;
  amountPaid: number;
  balance: number;
  paymentSummary?: { paid: number; refunded: number; pending: number; hasPayments: boolean };
  createdAt?: string;
  updatedAt?: string;
  items?: Array<Record<string, unknown>>;
};

type OrderPackageSummary = {
  packageId: string;
  packageName: string;
  status: string;
  travelerCount: number;
  itemCount: number;
  totalServices: number;
  hasSchedule: boolean;
};

type PackageDraft = {
  packageName: string;
  status: string;
  travelerIds: string[];
  items: PackageItem[];
};

type PackageItem = {
  title: string;
  serviceType: string;
  startDate?: string;
  endDate?: string;
};

type Traveler = {
  _id: string;
  travelerId?: string;
  firstName: string;
  lastName: string;
  displayNameArabic?: string;
  nationality?: string;
};

type Fulfillment = {
  _id: string;
  orderItemId?: string;
  supplierName?: string;
  supplierReference?: string;
  hotelConfirmationNumber?: string;
  supplierInvoiceReference?: string;
  supplierInvoiceAmount?: number;
  supplierInvoiceCurrency?: string;
  supplierInvoiceExchangeRateToOrderCurrency?: number;
  supplierInvoiceDueAt?: string;
  supplierInvoiceAttachments?: Array<{ _id?: string; name: string; url: string; type?: string; size?: number; uploadedAt?: string }>;
  supplierInvoiceSettlement?: { paid: number; outstanding: number; status: string } | null;
  supplierPayments?: Array<{ _id: string; amount: number; paymentReference?: string; paymentMethod: string; paidAt: string; recordedBy: string }>;
  serviceType?: string;
  notes?: string;
  status: string;
  history?: Array<{ field: string; from: string; to: string; changedBy: string; changedAt: string }>;
  tasks?: Array<{ taskId?: string; title: string; status: string }>;
};

type FulfillmentDraft = Pick<Fulfillment, "supplierName" | "supplierReference" | "hotelConfirmationNumber" | "serviceType" | "notes"> & {
  orderItemId: string;
  supplierInvoiceReference: string;
  supplierInvoiceAmount: string;
  supplierInvoiceCurrency: string;
  supplierInvoiceExchangeRateToOrderCurrency: string;
  supplierInvoiceDueAt: string;
};

type SupplierPaymentDraft = { amount: string; paymentReference: string; requestKey?: string };

type Payment = {
  _id: string;
  amount: number;
  currency: string;
  status: string;
  paymentMethod?: string;
  paymentType?: "deposit" | "balance" | "full" | "other";
  paidAt?: string;
  paymentReference?: string;
  accountantConfirmation?: { channel: "WhatsApp"; confirmedBy: string; confirmedAt: string; notes?: string };
  createdAt?: string;
  attachments?: Array<{ _id?: string; name: string; url: string; type?: string; size?: number; uploadedAt?: string }>;
};

const PAYMENT_TYPE_LABELS: Record<string, string> = { deposit: "Deposit", balance: "Balance", full: "Full payment", other: "Other" };

function paymentTypeLabel(value: string): string {
  return PAYMENT_TYPE_LABELS[String(value).toLowerCase()] || value;
}

function paymentDateLabel(payment: Payment): string {
  const value = payment.paidAt || payment.createdAt;
  if (!value) return "";
  return ` · ${new Date(value).toLocaleDateString()}`;
}

type ServiceDraft = { description: string; quantity: number; salePrice: number };

type SupplierPayable = {
  fulfillmentId: string;
  orderId: string;
  orderNumber: string;
  customer: Order["customerId"];
  currency: string;
  supplierName: string;
  invoiceReference: string;
  invoiceAmount: number;
  dueAt?: string;
  serviceDescription: string;
  settlement: { paid: number; outstanding: number; status: string };
  fulfillmentStatus: string;
};

export default function OrdersWorkspace() {
  const [location, setLocation] = useLocation();
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [packageSummaries, setPackageSummaries] = useState<Record<string, OrderPackageSummary[]>>({});
  const [packageDrafts, setPackageDrafts] = useState<Record<string, PackageDraft>>({});
  const [travelers, setTravelers] = useState<Record<string, Traveler[]>>({});
  const [newTravelerDrafts, setNewTravelerDrafts] = useState<Record<string, { firstName: string; lastName: string }>>({});
  const [showTravelerFormByOrder, setShowTravelerFormByOrder] = useState<Record<string, boolean>>({});
  const [accountingReadiness, setAccountingReadiness] = useState<Record<string, { ready: boolean; blockers: string[] }>>({});
  const [packageFormOpen, setPackageFormOpen] = useState<Record<string, boolean>>({});
  const [savingPackageId, setSavingPackageId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentFile, setPaymentFile] = useState<File | null>(null);
  const [paymentRequestKey, setPaymentRequestKey] = useState("");
  const [paymentConfirmations, setPaymentConfirmations] = useState<Record<string, { accountantId: string; note: string }>>({});
  const [paymentChangeReasons, setPaymentChangeReasons] = useState<Record<string, string>>({});
  const [paymentMethod, setPaymentMethod] = useState("bank_transfer");
  const [paymentType, setPaymentType] = useState<"deposit" | "balance" | "full" | "other">("deposit");
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountants, setAccountants] = useState<DirectoryUser[]>([]);
  const [amendmentsByOrder, setAmendmentsByOrder] = useState<Record<string, OrderAmendment[]>>({});
  const [amendmentReasonDraft, setAmendmentReasonDraft] = useState("");
  const [serviceDrafts, setServiceDrafts] = useState<Record<string, ServiceDraft[]>>({});
  const [editingServices, setEditingServices] = useState<Record<string, boolean>>({});
  const [actionSaving, setActionSaving] = useState(false);
  const [fulfillmentByOrder, setFulfillmentByOrder] = useState<Record<string, Fulfillment[]>>({});
  const [fulfillmentDrafts, setFulfillmentDrafts] = useState<Record<string, FulfillmentDraft>>({});
  const [supplierPaymentDrafts, setSupplierPaymentDrafts] = useState<Record<string, SupplierPaymentDraft>>({});
  const [supplierPayables, setSupplierPayables] = useState<SupplierPayable[]>([]);
  const [supplierPayablesLoading, setSupplierPayablesLoading] = useState(false);
  const [supplierPayablesFilter, setSupplierPayablesFilter] = useState("open");
  const [editingFulfillmentId, setEditingFulfillmentId] = useState<string | null>(null);
  const [paymentsByOrder, setPaymentsByOrder] = useState<Record<string, Payment[]>>({});

  const canWorkflow = (role: "sales" | "operations" | "accounting") => user?.role === "admin" || Boolean(user?.workflowRoles?.includes(role));
  const canManageTravelers = canWorkflow("sales") || canWorkflow("operations");
  const canEditSupplierRecords = (order: Order) => {
    const handedOff = order.accountingStatus === "sent" || order.accountingStatus === "received";
    const isClosed = order.accountingStatus === "closed";
    const hasSupplierRole = canWorkflow("sales") || canWorkflow("operations") || canWorkflow("accounting");
    return hasSupplierRole && !isClosed && (!handedOff || canWorkflow("accounting"));
  };

  const viewSearch = useSearch();
  const activeView = new URLSearchParams(viewSearch).get("view") || "all";
  const hasAccountingAccess = canAccessAccounting(user);
  const viewLabels: Record<string, string> = {
    all: "Unified orders",
    flight: "Flight orders",
    hotel: "Hotel orders",
    packages: "Packages",
    payments: "Payments",
    accounting: "Accountant queue",
    "supplier-payables": "Supplier invoices",
  };
  const visibleViews = Object.keys(viewLabels).filter((viewKey) => viewKey !== "accounting" || hasAccountingAccess);
  const orderViewBasePath = "/orders";

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      setLocation("/login");
      return;
    }

    if (isAuthenticated) {
      loadOrders();
    }
  }, [authLoading, isAuthenticated, setLocation]);

  const loadOrderPackageSummaries = async (orderId: string) => {
    const token = localStorage.getItem("token");
    const response = await fetch(`${API_URL}/api/orders/${orderId}/packages`, {
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });

    if (!response.ok) {
      return;
    }

    const data = await response.json();
    const summaries = Array.isArray(data?.summaries) ? data.summaries : [];
    setPackageSummaries((previous) => ({
      ...previous,
      [orderId]: summaries,
    }));
  };

  const loadOrders = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/api/orders`, {
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!response.ok) {
        throw new Error("Failed to load orders");
      }

      const data = await response.json();
      setOrders(data);

      await Promise.allSettled(
        data.map((order: Order) => loadOrderPackageSummaries(order._id))
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load orders");
    } finally {
      setLoading(false);
    }
  };

  const loadSupplierPayables = async () => {
    try {
      setSupplierPayablesLoading(true);
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/api/orders/supplier-payables?status=${supplierPayablesFilter}`, {
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!response.ok) throw await getApiError(response, "Could not load supplier invoices");
      const data = await response.json();
      setSupplierPayables(Array.isArray(data?.items) ? data.items : []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load supplier invoices");
    } finally {
      setSupplierPayablesLoading(false);
    }
  };

  const openOrderDetails = async (orderId: string) => {
    setSelectedOrderId(orderId);
    if (orders.some((order) => order._id === orderId)) return;

    try {
      const response = await fetch(`${API_URL}/api/orders/${orderId}`, { headers: orderHeaders() });
      if (!response.ok) throw await getApiError(response, "Could not load order details");
      const order = await response.json();
      setOrders((current) => [order, ...current.filter((entry) => entry._id !== order._id)]);
      void loadOrderPackageSummaries(orderId);
    } catch (error) {
      setSelectedOrderId(null);
      toast.error(error instanceof Error ? error.message : "Could not load order details");
    }
  };

  useEffect(() => {
    const requestedOrderId = new URLSearchParams(viewSearch).get("orderId");
    if (requestedOrderId && isAuthenticated) {
      void openOrderDetails(requestedOrderId);
    }
  }, [location, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    userDirectoryApi.list()
      .then((users) => {
        // Only an accountant can verify a transfer, so only an accountant is offered.
        if (active) setAccountants(users.filter((entry) => entry.role === "admin" || entry.workflowRoles?.includes("accounting")));
      })
      .catch(() => {
        if (active) setAccountants([]);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (isAuthenticated && activeView === "supplier-payables") {
      void loadSupplierPayables();
    }
  }, [activeView, isAuthenticated, supplierPayablesFilter]);

  const filteredOrders = orders.filter((order) => {
    const items = Array.isArray(order.items) ? order.items : [];
    const hasProduct = (productType: string) => items.some((item) => item.productType === productType);
    const hasPayment = order.amountPaid > 0 || order.balance < order.customerTotal || Boolean(order.paymentSummary?.hasPayments);
    const matchesView = activeView === "all"
      || (activeView === "flight" && hasProduct("flight"))
      || (activeView === "hotel" && hasProduct("hotel"))
      || activeView === "packages"
      || (activeView === "payments" && hasPayment)
      || (activeView === "accounting" && ["sent", "received"].includes(String(order.accountingStatus || "not_ready")));

    if (!matchesView) return false;

    const term = search.toLowerCase();
    if (!term) return true;

    const summary = packageSummaries[order._id]?.[0];
    return [
      order.orderNumber,
      order.status,
      order.currency,
      String(order.balance),
      summary?.packageName || "",
      summary?.status || "",
      typeof order.customerId === "string" ? order.customerId : (order.customerId.customerName || order.customerId.agencyName || order.customerId.email || ""),
    ].some((value) => value.toLowerCase().includes(term));
  });

  const filteredSupplierPayables = supplierPayables.filter((payable) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    const customer = typeof payable.customer === "string"
      ? payable.customer
      : payable.customer.customerName || payable.customer.agencyName || payable.customer.email || payable.customer._id;
    return [
      payable.orderNumber,
      payable.supplierName,
      payable.invoiceReference,
      payable.serviceDescription,
      payable.settlement.status,
      customer,
    ].some((value) => value.toLowerCase().includes(term));
  });

  const selectedOrder = orders.find((order) => order._id === selectedOrderId) || null;
  const selectedFulfillment = selectedOrder ? fulfillmentByOrder[selectedOrder._id] || [] : [];
  const selectedPayments = selectedOrder ? paymentsByOrder[selectedOrder._id] || [] : [];
  const selectedAmendments = selectedOrder ? amendmentsByOrder[selectedOrder._id] || [] : [];
  const customerLabel = (customerId: Order["customerId"]) => typeof customerId === "string"
    ? customerId
    : customerId.customerName || customerId.agencyName || customerId.email || customerId._id;

  const orderHeaders = () => {
    const token = localStorage.getItem("token");
    return {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  };

  const recordPayment = async () => {
    if (!selectedOrder || Number(paymentAmount) <= 0) {
      toast.error("Enter a payment amount greater than zero");
      return;
    }
    try {
      setActionSaving(true);
      const idempotencyKey = paymentRequestKey || (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
      setPaymentRequestKey(idempotencyKey);
      const response = await fetch(`${API_URL}/api/orders/${selectedOrder._id}/payments`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({ amount: Number(paymentAmount), currency: selectedOrder.currency, status: "pending", paymentMethod, paymentType, paidAt: paymentDate || undefined, paymentReference: paymentReference.trim(), idempotencyKey }),
      });
      if (!response.ok) throw await getApiError(response, "Could not record payment");
      const result = await response.json().catch(() => ({}));
      const savedPayment = result?.payment || result;
      if (paymentFile && savedPayment?._id) {
        const formData = new FormData();
        formData.append("file", paymentFile);
        const token = localStorage.getItem("token");
        const attachmentResponse = await fetch(`${API_URL}/api/orders/${selectedOrder._id}/payments/${savedPayment._id}/attachments`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });
        if (!attachmentResponse.ok) {
          await Promise.all([loadPayments(selectedOrder._id), loadOrders(), loadAccountingReadiness(selectedOrder._id)]);
          throw new Error(`Payment was recorded, but its attachment could not be uploaded: ${(await getApiError(attachmentResponse, "Upload failed")).message}`);
        }
      } else if (paymentFile) {
        throw new Error("Payment was recorded, but no payment record was returned for the attachment. Retry with the same amount and reference.");
      }
      setPaymentAmount("");
      setPaymentReference("");
      setPaymentFile(null);
      setPaymentType("deposit");
      setPaymentDate(new Date().toISOString().slice(0, 10));
      setPaymentRequestKey("");
      await Promise.all([loadPayments(selectedOrder._id), loadOrders(), loadAccountingReadiness(selectedOrder._id)]);
      toast.success(result?.duplicate ? "Existing payment refreshed" : "Transfer recorded and waiting for accountant verification");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record payment. Retry safely to check the same payment.");
    } finally {
      setActionSaving(false);
    }
  };

  const confirmPaymentViaWhatsApp = async (paymentId: string) => {
    const confirmation = paymentConfirmations[paymentId];
    if (!selectedOrder || !confirmation?.accountantId) {
      toast.error("Choose the accountant who confirmed the transfer on WhatsApp");
      return;
    }
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${selectedOrder._id}/payments/${paymentId}/confirm-transfer`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({ accountantId: confirmation.accountantId, notes: confirmation.note.trim() }),
      });
      if (!response.ok) throw await getApiError(response, "Could not record transfer confirmation");
      await Promise.all([loadPayments(selectedOrder._id), loadOrders(), loadAccountingReadiness(selectedOrder._id)]);
      setPaymentConfirmations((current) => {
        const next = { ...current };
        delete next[paymentId];
        return next;
      });
      toast.success("Accountant confirmation saved; the supplier booking step is now unlocked when fully paid");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record transfer confirmation");
    } finally {
      setActionSaving(false);
    }
  };

  /** Accounting rejects a transfer nobody could verify, or refunds one that was already posted. */
  const changePaymentStatus = async (paymentId: string, status: "failed" | "cancelled" | "refunded") => {
    if (!selectedOrder) return;
    const reason = (paymentChangeReasons[paymentId] || "").trim();
    if (!reason) {
      toast.error("Say why before changing the payment");
      return;
    }
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${selectedOrder._id}/payments/${paymentId}/status`, {
        method: "PATCH",
        headers: orderHeaders(),
        body: JSON.stringify({ status, reason }),
      });
      if (!response.ok) throw await getApiError(response, "Could not change the payment");
      await Promise.all([loadPayments(selectedOrder._id), loadOrders(), loadAccountingReadiness(selectedOrder._id)]);
      setPaymentChangeReasons((current) => {
        const next = { ...current };
        delete next[paymentId];
        return next;
      });
      toast.success(status === "refunded" ? "Refund recorded" : "Transfer rejected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the payment");
    } finally {
      setActionSaving(false);
    }
  };

  const uploadPaymentProof = async (paymentId: string, file: File) => {
    if (!selectedOrder) return;
    try {
      setActionSaving(true);
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/api/orders/${selectedOrder._id}/payments/${paymentId}/attachments`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!response.ok) throw await getApiError(response, "Could not attach transfer proof");
      await loadPayments(selectedOrder._id);
      toast.success("Transfer proof attached");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not attach transfer proof");
    } finally {
      setActionSaving(false);
    }
  };

  const uploadSupplierInvoice = async (orderId: string, fulfillmentId: string, file: File) => {
    try {
      setActionSaving(true);
      const formData = new FormData();
      formData.append("file", file);
      const token = localStorage.getItem("token");
      const response = await fetch(`${API_URL}/api/orders/${orderId}/fulfillment/${fulfillmentId}/invoice-attachments`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      if (!response.ok) throw await getApiError(response, "Could not upload supplier invoice");
      await loadFulfillment(orderId);
      toast.success("Supplier invoice attached");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not upload supplier invoice");
    } finally {
      setActionSaving(false);
    }
  };

  const loadFulfillment = async (orderId: string): Promise<Fulfillment[]> => {
    const response = await fetch(`${API_URL}/api/orders/${orderId}/fulfillment`, { headers: orderHeaders() });
    if (!response.ok) return [];
    const data = await response.json();
    const items: Fulfillment[] = Array.isArray(data?.items) ? data.items : [];
    setFulfillmentByOrder((current) => ({
      ...current,
      [orderId]: items,
    }));
    return items;
  };

  const addSupplierDetails = async (order: Order, orderItem: Record<string, unknown>) => {
    const orderItemId = String(orderItem._id || "");
    if (!orderItemId) return;
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${order._id}/fulfillment`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({
          orderItemId,
          serviceType: String(orderItem.serviceType || orderItem.type || "other"),
        }),
      });
      if (!response.ok) throw await getApiError(response, "Could not add supplier details");
      const created = await response.json();
      await Promise.all([loadFulfillment(order._id), loadAccountingReadiness(order._id)]);
      beginFulfillmentEdit(created);
      toast.success("Supplier booking added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add supplier details");
    } finally {
      setActionSaving(false);
    }
  };

  const loadPayments = async (orderId: string) => {
    const response = await fetch(`${API_URL}/api/orders/${orderId}/payments`, { headers: orderHeaders() });
    if (!response.ok) return;
    const data = await response.json();
    setPaymentsByOrder((current) => ({
      ...current,
      [orderId]: Array.isArray(data?.payments) ? data.payments : [],
    }));
  };

  const loadTravelers = async (orderId: string) => {
    const response = await fetch(`${API_URL}/api/orders/${orderId}/travelers`, { headers: orderHeaders() });
    if (response.ok) {
      const data = await response.json();
      setTravelers((current) => ({ ...current, [orderId]: Array.isArray(data) ? data : [] }));
    }
    await loadAccountingReadiness(orderId);
  };

  const updateFulfillmentStatus = async (orderId: string, fulfillmentId: string, status: string) => {
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${orderId}/fulfillment/${fulfillmentId}`, {
        method: "PATCH",
        headers: orderHeaders(),
        body: JSON.stringify({ status }),
      });
      if (!response.ok) throw await getApiError(response, "Could not update fulfillment status");
      const updated = await response.json();
      setFulfillmentByOrder((current) => ({
        ...current,
        [orderId]: (current[orderId] || []).map((item) => item._id === updated._id ? updated : item),
      }));
      await loadOrders();
      await loadAccountingReadiness(orderId);
      toast.success("Fulfillment status updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update fulfillment status");
    } finally {
      setActionSaving(false);
    }
  };

  const saveFulfillmentDetails = async (orderId: string, fulfillmentId: string) => {
    const draft = fulfillmentDrafts[fulfillmentId];
    if (!draft?.supplierName?.trim()) {
      toast.error("Enter a supplier name");
      return;
    }
    const invoiceAmount = draft.supplierInvoiceAmount.trim();
    if (invoiceAmount && (!Number.isFinite(Number(invoiceAmount)) || Number(invoiceAmount) < 0)) {
      toast.error("Supplier invoice amount must be zero or greater");
      return;
    }
    if (invoiceAmount && !draft.orderItemId) {
      toast.error("Link an order service before entering an invoice amount");
      return;
    }
    if (draft.supplierInvoiceDueAt && !invoiceAmount) {
      toast.error("Enter an invoice amount before setting a due date");
      return;
    }
    const orderCurrency = (orders.find((order) => order._id === orderId)?.currency || "USD").toUpperCase();
    const invoiceCurrency = (draft.supplierInvoiceCurrency || orderCurrency).trim().toUpperCase();
    const exchangeRate = Number(draft.supplierInvoiceExchangeRateToOrderCurrency);
    if (invoiceAmount && invoiceCurrency !== orderCurrency && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
      toast.error(`Enter the ${invoiceCurrency} to order currency exchange rate`);
      return;
    }
    if (!draft.orderItemId && draft.supplierInvoiceReference.trim()) {
      toast.error("Link an order service before entering an invoice reference");
      return;
    }
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${orderId}/fulfillment/${fulfillmentId}`, {
        method: "PATCH",
        headers: orderHeaders(),
        body: JSON.stringify({
          supplierName: draft.supplierName.trim(),
          supplierReference: draft.supplierReference?.trim() || "",
          hotelConfirmationNumber: draft.hotelConfirmationNumber?.trim() || "",
          serviceType: draft.serviceType || "other",
          notes: draft.notes?.trim() || "",
          orderItemId: draft.orderItemId || null,
          supplierInvoiceReference: draft.supplierInvoiceReference.trim(),
          supplierInvoiceAmount: invoiceAmount ? Number(invoiceAmount) : null,
          supplierInvoiceCurrency: invoiceCurrency || orders.find((order) => order._id === orderId)?.currency || "USD",
          supplierInvoiceExchangeRateToOrderCurrency: invoiceCurrency === orderCurrency ? 1 : exchangeRate,
          supplierInvoiceDueAt: draft.supplierInvoiceDueAt || null,
        }),
      });
      if (!response.ok) throw await getApiError(response, "Could not save supplier details");
      const updated = await response.json();
      setFulfillmentByOrder((current) => ({
        ...current,
        [orderId]: (current[orderId] || []).map((item) => item._id === updated._id ? updated : item),
      }));
      await loadFulfillment(orderId);
      await loadOrders();
      await loadAccountingReadiness(orderId);
      if (activeView === "supplier-payables") void loadSupplierPayables();
      setEditingFulfillmentId(null);
      toast.success("Supplier details saved");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save supplier details");
    } finally {
      setActionSaving(false);
    }
  };

  const beginFulfillmentEdit = (item: Fulfillment) => {
    const linkedOrderItem = selectedOrder?.items?.find((orderItem) => String(orderItem._id || "") === String(item.orderItemId || ""));
    const itemMetadata = linkedOrderItem?.metadata && typeof linkedOrderItem.metadata === "object"
      ? linkedOrderItem.metadata as Record<string, unknown>
      : {};
    const cardSupplierName = String(linkedOrderItem?.supplierName || itemMetadata.supplierName || "");
    setFulfillmentDrafts((drafts) => ({
      ...drafts,
      [item._id]: {
        orderItemId: item.orderItemId || "",
        supplierName: item.supplierName || cardSupplierName,
        supplierReference: item.supplierReference || String(linkedOrderItem?.supplierReference || ""),
        hotelConfirmationNumber: item.hotelConfirmationNumber || "",
        supplierInvoiceReference: item.supplierInvoiceReference || "",
        supplierInvoiceAmount: item.supplierInvoiceAmount === undefined ? "" : String(item.supplierInvoiceAmount),
        supplierInvoiceCurrency: item.supplierInvoiceCurrency || "",
        supplierInvoiceExchangeRateToOrderCurrency: item.supplierInvoiceExchangeRateToOrderCurrency === undefined ? "" : String(item.supplierInvoiceExchangeRateToOrderCurrency),
        supplierInvoiceDueAt: item.supplierInvoiceDueAt ? item.supplierInvoiceDueAt.slice(0, 10) : "",
        serviceType: item.serviceType || "other",
        notes: item.notes || "",
      },
    }));
    setEditingFulfillmentId(item._id);
    window.requestAnimationFrame(() => {
      document.getElementById(`fulfillment-${item._id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const recordSupplierPayment = async (orderId: string, fulfillment: Fulfillment) => {
    const draft = supplierPaymentDrafts[fulfillment._id];
    const amount = Number(draft?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a supplier payment greater than zero");
      return;
    }
    const storageKey = `supplier-payment-idempotency:${fulfillment._id}`;
    const idempotencyKey = draft?.requestKey || sessionStorage.getItem(storageKey) || crypto.randomUUID();
    sessionStorage.setItem(storageKey, idempotencyKey);
    setSupplierPaymentDrafts((current) => ({
      ...current,
      [fulfillment._id]: { ...current[fulfillment._id], amount: String(amount), requestKey: idempotencyKey },
    }));
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${orderId}/fulfillment/${fulfillment._id}/supplier-payments`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({ amount, idempotencyKey, paymentReference: draft?.paymentReference.trim() || "", paymentMethod: "manual" }),
      });
      if (!response.ok) throw await getApiError(response, "Could not record supplier payment");
      const result = await response.json();
      setFulfillmentByOrder((current) => ({
        ...current,
        [orderId]: (current[orderId] || []).map((item) => item._id === fulfillment._id
          ? { ...result.fulfillment, supplierInvoiceSettlement: result.settlement }
          : item),
      }));
      sessionStorage.removeItem(storageKey);
      setSupplierPaymentDrafts((current) => ({ ...current, [fulfillment._id]: { amount: "", paymentReference: "" } }));
      if (activeView === "supplier-payables") void loadSupplierPayables();
      toast.success("Supplier payment recorded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not record supplier payment");
    } finally {
      setActionSaving(false);
    }
  };

  useEffect(() => {
    if (selectedOrderId) {
      void loadFulfillment(selectedOrderId);
      void loadPayments(selectedOrderId);
      void loadTravelers(selectedOrderId);
      void loadAmendments(selectedOrderId);
    }
  }, [selectedOrderId]);

  const openSupplierDetails = async (order: Order) => {
    const activeFulfillments = await loadFulfillment(order._id);
    const firstUnlinkedItem = (order.items || []).find((orderItem) => !activeFulfillments.some((fulfillment) =>
      fulfillment.status !== "cancelled" && String(fulfillment.orderItemId || "") === String(orderItem._id || "")
    ));
    if (firstUnlinkedItem) {
      await addSupplierDetails(order, firstUnlinkedItem);
      return;
    }
    const fulfillmentNeedingDetails = activeFulfillments.find((fulfillment) => fulfillment.status !== "cancelled" && (
      !fulfillment.supplierName?.trim() || !fulfillment.supplierReference?.trim() ||
      !fulfillment.supplierInvoiceReference?.trim() || fulfillment.supplierInvoiceAmount === undefined ||
      !fulfillment.supplierInvoiceAttachments?.some((attachment) => Boolean(attachment.url)) ||
      !["booked", "completed"].includes(fulfillment.status.toLowerCase())
    ));
    if (fulfillmentNeedingDetails) {
      beginFulfillmentEdit(fulfillmentNeedingDetails);
      return;
    }
    document.getElementById(`supplier-bookings-${order._id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const ensurePackageDraft = (orderId: string, existingSummary?: OrderPackageSummary) => {
    setPackageDrafts((previous) => ({
      ...previous,
      [orderId]: {
        packageName: previous[orderId]?.packageName || existingSummary?.packageName || `${orderId.slice(0, 6).toUpperCase()} package`,
        status: previous[orderId]?.status || existingSummary?.status || "draft",
        travelerIds: previous[orderId]?.travelerIds || [],
        items: previous[orderId]?.items || [],
      },
    }));
  };

  const loadPackageEditorData = async (order: Order, summary?: OrderPackageSummary) => {
    const token = localStorage.getItem("token");
    const headers = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const travelerResponse = await fetch(`${API_URL}/api/orders/${order._id}/travelers`, { headers });
    if (travelerResponse.ok) {
      const travelerData = await travelerResponse.json();
      setTravelers((previous) => ({
        ...previous,
        [order._id]: Array.isArray(travelerData) ? travelerData : [],
      }));
    }

    if (summary?.packageId) {
      const packageResponse = await fetch(`${API_URL}/api/orders/${order._id}/packages/${summary.packageId}`, { headers });
      if (packageResponse.ok) {
        const packageData = await packageResponse.json();
        const packageRecord = packageData?.package;
        setPackageDrafts((previous) => ({
          ...previous,
          [order._id]: {
            packageName: packageRecord?.packageName || summary.packageName,
            status: packageRecord?.status || summary.status,
            travelerIds: Array.isArray(packageRecord?.travelerIds) ? packageRecord.travelerIds.map(String) : [],
            items: Array.isArray(packageRecord?.items) ? packageRecord.items.map((item: PackageItem) => ({
              title: item.title || "",
              serviceType: item.serviceType || "other",
              startDate: item.startDate ? String(item.startDate).slice(0, 10) : "",
              endDate: item.endDate ? String(item.endDate).slice(0, 10) : "",
            })) : [],
          },
        }));
      }
    }
  };

  useEffect(() => {
    if (!selectedOrder || activeView !== "packages") return;
    void loadPackageEditorData(selectedOrder, packageSummaries[selectedOrder._id]?.[0]);
  }, [activeView, selectedOrderId, selectedOrder?._id, packageSummaries[selectedOrder?._id || ""]?.[0]?.packageId]);

  const loadAmendments = async (orderId: string) => {
    const response = await fetch(`${API_URL}/api/orders/${orderId}/amendments`, { headers: orderHeaders() });
    if (!response.ok) return;
    const data = await response.json();
    setAmendmentsByOrder((current) => ({ ...current, [orderId]: Array.isArray(data?.amendments) ? data.amendments : [] }));
  };

  const requestAmendment = async (order: Order) => {
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${order._id}/amendments`, { method: "POST", headers: orderHeaders(), body: JSON.stringify({ reason: amendmentReasonDraft }) });
      if (!response.ok) throw await getApiError(response, "Could not request amendment");
      setAmendmentReasonDraft("");
      await loadAmendments(order._id);
      toast.success("Amendment request sent to accounting");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not request amendment");
    } finally { setActionSaving(false); }
  };

  const decideAmendment = async (order: Order, amendment: OrderAmendment, decision: "approve" | "reject") => {
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${order._id}/amendments/${amendment._id}/decision`, { method: "POST", headers: orderHeaders(), body: JSON.stringify({ decision }) });
      if (!response.ok) throw await getApiError(response, "Could not update amendment");
      await Promise.all([loadAmendments(order._id), loadOrders(), loadAccountingReadiness(order._id)]);
      toast.success(decision === "approve" ? "Sale reopened for an approved amendment. Record the corrected sale, then send it back to accounting." : "Amendment request rejected");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update amendment");
    } finally { setActionSaving(false); }
  };

  const saveServiceChanges = async (order: Order) => {
    const drafts = serviceDrafts[order._id] || [];
    const items = (order.items || []).map((item, index) => ({
      ...item,
      description: drafts[index]?.description ?? String(item.description || "Travel service"),
      quantity: Number(drafts[index]?.quantity ?? item.quantity ?? 1),
      salePrice: Number(drafts[index]?.salePrice ?? item.salePrice ?? 0),
    }));
    const saleSubtotal = items.reduce((sum, item) => sum + Number(item.quantity || 1) * Number(item.salePrice || 0), 0);
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${order._id}`, { method: "PATCH", headers: orderHeaders(), body: JSON.stringify({ items, saleSubtotal }) });
      if (!response.ok) throw await getApiError(response, "Could not update sale services");
      const updated = await response.json();
      setOrders((current) => current.map((entry) => entry._id === updated._id ? updated : entry));
      setEditingServices((current) => ({ ...current, [order._id]: false }));
      toast.success("Sale services updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update sale services");
    } finally { setActionSaving(false); }
  };

  const loadAccountingReadiness = async (orderId: string) => {
    try {
      const response = await fetch(`${API_URL}/api/orders/${orderId}/accounting/readiness`, { headers: orderHeaders() });
      if (!response.ok) throw await getApiError(response, "Could not load accounting checklist");
      const result = await response.json();
      setAccountingReadiness((previous) => ({ ...previous, [orderId]: { ready: Boolean(result.ready), blockers: result.blockers || [] } }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load accounting checklist");
    }
  };

  const advanceAccounting = async (order: Order, step: "handoff" | "receive" | "close") => {
    try {
      setActionSaving(true);
      const response = await fetch(`${API_URL}/api/orders/${order._id}/accounting/${step}`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.code === "ACCOUNTING_NOT_READY" && Array.isArray(body.blockers)) {
          setAccountingReadiness((previous) => ({ ...previous, [order._id]: { ready: false, blockers: body.blockers } }));
        }
        throw new Error(typeof body?.message === "string" ? body.message : "Could not update accounting status");
      }
      const result = await response.json();
      setOrders((current) => current.map((item) => item._id === order._id ? {
        ...item,
        status: result.order.status ?? item.status,
        accountingStatus: result.order.accountingStatus,
        accountingReference: result.order.accountingReference,
        amountPaid: result.order.amountPaid ?? item.amountPaid,
        balance: result.order.balance ?? item.balance,
      } : item));
      await loadAccountingReadiness(order._id);
      if (step === "receive" || step === "close") await loadOrders();
      toast.success(step === "handoff" ? "Sale handed to accounting" : step === "receive" ? "Accounting receipt recorded" : "Sale closed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update accounting status");
    } finally {
      setActionSaving(false);
    }
  };

  const saveCustomerTraveler = async (order: Order) => {
    const draft = newTravelerDrafts[order._id] || { firstName: "", lastName: "" };
    if (!draft.firstName.trim()) {
      toast.error("Enter the traveler's name");
      return;
    }
    try {
      const response = await fetch(`${API_URL}/api/orders/${order._id}/travelers`, {
        method: "POST",
        headers: orderHeaders(),
        body: JSON.stringify({ firstName: draft.firstName.trim(), lastName: draft.lastName.trim() }),
      });
      if (!response.ok) throw await getApiError(response, "Could not add traveler to this sale");
      const snapshot = await response.json();
      setTravelers((previous) => ({ ...previous, [order._id]: [snapshot, ...(previous[order._id] || [])] }));
      await loadOrderPackageSummaries(order._id);
      await loadAccountingReadiness(order._id);
      setNewTravelerDrafts((previous) => ({ ...previous, [order._id]: { firstName: "", lastName: "" } }));
      setShowTravelerFormByOrder((previous) => ({ ...previous, [order._id]: false }));
      toast.success("Traveler added to this sale");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save customer traveler");
    }
  };

  const handlePackageSubmit = async (order: Order) => {
    const draft = packageDrafts[order._id] || {
      packageName: `${order.orderNumber} package`,
      status: "draft",
      travelerIds: [],
      items: [],
    };

    const token = localStorage.getItem("token");
    const existingSummary = packageSummaries[order._id]?.[0];
    if (!existingSummary && !draft.packageName.trim()) {
      toast.error("Package name is required");
      return;
    }

    try {
      setSavingPackageId(order._id);

      const response = existingSummary
        ? await fetch(`${API_URL}/api/orders/${order._id}/packages/${existingSummary.packageId}`, {
            method: "PATCH",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              packageName: draft.packageName,
              status: draft.status,
              travelerIds: draft.travelerIds,
            }),
          })
        : await fetch(`${API_URL}/api/orders/${order._id}/packages`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
              packageName: draft.packageName,
              status: draft.status,
              travelerIds: draft.travelerIds,
            }),
          });

      if (!response.ok) {
        throw new Error("Failed to save package");
      }

      await loadOrderPackageSummaries(order._id);
      await loadAccountingReadiness(order._id);
      setPackageFormOpen((previous) => ({ ...previous, [order._id]: false }));
      toast.success(existingSummary ? "Package updated" : "Package created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save package");
    } finally {
      setSavingPackageId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex">
      <SidebarRail />
      <div className="flex-1 p-6">
        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="text-sm text-slate-500">Booking desk</div>
            <h1 className="text-2xl font-semibold text-slate-900">{viewLabels[activeView] || viewLabels.all}</h1>
          </div>
          <div className="flex items-center gap-3">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={activeView === "supplier-payables" ? "Search supplier, invoice, or order" : "Search order number or customer"}
              className="w-full md:w-72"
            />
            <Button onClick={() => setLocation("/dashboard")}>Back to boards</Button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Order views">
          {visibleViews.map((viewKey) => {
            const isActive = activeView === viewKey;
            return (
              <button
                key={viewKey}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setLocation(`${orderViewBasePath}?view=${viewKey}`)}
                className={isActive
                  ? "rounded-full bg-[#2063E9] px-3 py-1.5 text-xs font-semibold text-white shadow-sm"
                  : "rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"}
              >
                {viewLabels[viewKey]}
                {viewKey === "all" ? ` · ${orders.length}` : ""}
              </button>
            );
          })}
        </div>

        {activeView === "accounting" && !hasAccountingAccess && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            The accountant queue belongs to the accounting role. Ask an admin to add Accounting to your departments.
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm font-medium text-slate-600">{activeView === "supplier-payables" ? "Supplier invoices" : activeView === "accounting" ? "Sales handed to accounting" : activeView === "all" ? "Current orders" : "Matching orders"}</div>
            <div className="flex items-center gap-3">
              {activeView === "supplier-payables" && (
                <select
                  value={supplierPayablesFilter}
                  onChange={(event) => setSupplierPayablesFilter(event.target.value)}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                  aria-label="Filter supplier invoices"
                >
                  <option value="open">Open balances</option>
                  <option value="overdue">Overdue</option>
                  <option value="paid">Paid</option>
                  <option value="all">All invoices</option>
                </select>
              )}
              <div className="text-sm text-slate-500">{activeView === "supplier-payables" ? filteredSupplierPayables.length : filteredOrders.length} total</div>
            </div>
          </div>

          {activeView === "supplier-payables" ? (
            supplierPayablesLoading ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-sm text-slate-500">Loading supplier invoices…</div>
            ) : filteredSupplierPayables.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-8 text-sm text-slate-500">No supplier invoices match this view.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Supplier invoice</th>
                      <th className="px-3 py-2">Order / customer</th>
                      <th className="px-3 py-2">Due</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Invoice</th>
                      <th className="px-3 py-2">Paid</th>
                      <th className="px-3 py-2">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSupplierPayables.map((payable) => {
                      const customer = typeof payable.customer === "string"
                        ? payable.customer
                        : payable.customer.customerName || payable.customer.agencyName || payable.customer.email || payable.customer._id;
                      const overdue = payable.settlement.status === "overdue";
                      return (
                        <tr key={payable.fulfillmentId} className="border-t border-slate-100 align-top">
                          <td className="px-3 py-3">
                            <button type="button" className="text-left" onClick={() => void openOrderDetails(payable.orderId)}>
                              <div className="font-medium text-slate-900 hover:text-[#2063E9]">{payable.supplierName}</div>
                              <div className="text-xs text-slate-500">{payable.invoiceReference || "Invoice reference not set"}</div>
                              <div className="text-xs text-slate-500">{payable.serviceDescription}</div>
                            </button>
                          </td>
                          <td className="px-3 py-3">
                            <button type="button" className="text-left" onClick={() => void openOrderDetails(payable.orderId)}>
                              <div className="font-medium text-slate-800">{payable.orderNumber}</div>
                              <div className="text-xs text-slate-500">{customer}</div>
                            </button>
                          </td>
                          <td className={`px-3 py-3 text-xs ${overdue ? "font-medium text-red-700" : "text-slate-600"}`}>
                            {payable.dueAt ? new Date(payable.dueAt).toLocaleDateString(undefined, { timeZone: "UTC" }) : "No due date"}
                          </td>
                          <td className="px-3 py-3">
                            <span className={`rounded-md px-2 py-1 text-xs font-medium ${overdue ? "bg-red-50 text-red-700" : payable.settlement.status === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                              {payable.settlement.status.replaceAll("_", " ")}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-slate-700">{payable.invoiceAmount.toFixed(2)} {payable.currency}</td>
                          <td className="px-3 py-3 text-slate-700">{payable.settlement.paid.toFixed(2)} {payable.currency}</td>
                          <td className={`px-3 py-3 font-medium ${overdue ? "text-red-700" : "text-slate-900"}`}>{payable.settlement.outstanding.toFixed(2)} {payable.currency}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )
          ) : loading ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-sm text-slate-500">
              Loading orders…
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-8 text-sm text-slate-500">
              No orders yet. Accept a quotation from a lead to create an order.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Order</th>
                    <th className="px-3 py-2">Customer</th>
                    {activeView === "packages" && <th className="px-3 py-2">Package</th>}
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Payment</th>
                    {activeView === "accounting" && <th className="px-3 py-2">Accounting</th>}
                    <th className="px-3 py-2">Customer total</th>
                    <th className="px-3 py-2">Cost</th>
                    <th className="px-3 py-2">Margin</th>
                    <th className="px-3 py-2">Still to collect</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOrders.map((order) => {
                    const summary = packageSummaries[order._id]?.[0];

                    return (
                      <tr id={`order-row-${order._id}`} key={order._id} className="border-t border-slate-100 align-top">
                        <td className="px-3 py-3">
                          <button type="button" className="text-left" onClick={() => setSelectedOrderId(order._id)}>
                            <div className="font-medium text-slate-900 hover:text-[#2063E9]">{order.orderNumber}</div>
                            <div className="text-xs text-slate-500">View order details</div>
                          </button>
                          <div className="text-xs text-slate-500">{order.currency}</div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="font-medium text-slate-800">{customerLabel(order.customerId)}</div>
                          {typeof order.customerId !== "string" && order.customerId.email && <div className="text-xs text-slate-500">{order.customerId.email}</div>}
                        </td>
                        {activeView === "packages" && <td className="px-3 py-3">
                          {summary ? (
                            <div>
                              <div className="font-medium text-slate-900">{summary.packageName}</div>
                              <div className="text-xs text-slate-500">
                                {summary.status} • {summary.itemCount} services • {summary.travelerCount} travelers
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">No package</span>
                          )}

                          {packageFormOpen[order._id] ? (
                            <div className="mt-3 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                              <Input
                                value={packageDrafts[order._id]?.packageName || ""}
                                onChange={(event) =>
                                  setPackageDrafts((previous) => ({
                                    ...previous,
                                    [order._id]: {
                                      packageName: event.target.value,
                                      status: previous[order._id]?.status || "draft",
                                      travelerIds: previous[order._id]?.travelerIds || [],
                                      items: previous[order._id]?.items || [],
                                    },
                                  }))
                                }
                                placeholder="Package name"
                                className="h-9"
                              />
                              <select
                                value={packageDrafts[order._id]?.status || "draft"}
                                onChange={(event) =>
                                  setPackageDrafts((previous) => ({
                                    ...previous,
                                    [order._id]: {
                                      packageName: previous[order._id]?.packageName || `${order.orderNumber} package`,
                                      status: event.target.value,
                                      travelerIds: previous[order._id]?.travelerIds || [],
                                      items: previous[order._id]?.items || [],
                                    },
                                  }))
                                }
                                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700"
                              >
                                <option value="draft">Draft</option>
                                <option value="ready">Ready</option>
                                <option value="confirmed">Confirmed</option>
                                <option value="in_travel">In travel</option>
                                <option value="completed">Completed</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <div className="space-y-1">
                                <div className="text-xs font-medium text-slate-600">Travelers for {customerLabel(order.customerId)}</div>
                                {(travelers[order._id] || []).length === 0 ? (
                                  <div className="text-xs text-slate-400">No travelers on this order</div>
                                ) : (
                                  (travelers[order._id] || []).map((traveler) => {
                                    const selected = packageDrafts[order._id]?.travelerIds.includes(traveler._id);
                                    return (
                                      <label key={traveler._id} className="flex items-center gap-2 text-xs text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={selected}
                                          onChange={(event) =>
                                            setPackageDrafts((previous) => {
                                              const draft = previous[order._id] || {
                                                packageName: `${order.orderNumber} package`,
                                                status: "draft",
                                                travelerIds: [],
                                                items: [],
                                              };
                                              const travelerIds = event.target.checked
                                                ? [...draft.travelerIds, traveler._id]
                                                : draft.travelerIds.filter((id) => id !== traveler._id);
                                              return { ...previous, [order._id]: { ...draft, travelerIds } };
                                            })
                                          }
                                        />
                                        {traveler.firstName} {traveler.lastName}
                                      </label>
                                    );
                                  })
                                )}
                              </div>

                              <div className="rounded-lg border border-slate-200 bg-white p-3">
                                <div className="text-xs font-medium text-slate-600">Services included in this sale</div>
                                <div className="mt-2 space-y-1">
                                  {(order.items || []).map((item, index) => (
                                    <div key={`${order._id}-sale-service-${index}`} className="flex justify-between gap-3 text-xs text-slate-700">
                                      <span>{String(item.description || "Travel service")}</span>
                                      <span>{String(item.productType || "service")}</span>
                                    </div>
                                  ))}
                                  {!(order.items || []).length && <div className="text-xs text-amber-700">No services are on this order yet. Add them to the quotation or sale once; they will appear here.</div>}
                                </div>
                                <div className="mt-2 text-[11px] text-slate-500">This list comes from the order. You don’t need to add the same services again to the package.</div>
                              </div>                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handlePackageSubmit(order)}
                                  disabled={!canWorkflow("operations") || savingPackageId === order._id}
                                >
                                  {savingPackageId === order._id ? "Saving..." : summary ? "Update" : "Create"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setPackageFormOpen((previous) => ({ ...previous, [order._id]: false }))}
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-3">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={!canWorkflow("operations")}
                                onClick={() => {
                                  ensurePackageDraft(order._id, summary);
                                  void loadPackageEditorData(order, summary);
                                  setPackageFormOpen((previous) => ({ ...previous, [order._id]: true }));
                                }}
                              >
                                {summary ? "Edit package" : "Create package"}
                              </Button>
                            </div>
                          )}
                        </td>}
                        <td className="px-3 py-3 text-slate-700">{order.status}</td>
                        <td className="px-3 py-3">
                          <span className={`rounded-md px-2 py-1 text-xs font-medium ${paymentBadgeClass(order.payment?.paymentStatus)}`}>
                            {paymentLabel(order.payment?.paymentStatus)}
                          </span>
                          {Number(order.payment?.pendingPaid || 0) > 0 && (
                            <div className="mt-1 text-[11px] text-amber-700">{Number(order.payment?.pendingPaid || 0).toFixed(2)} pending verification</div>
                          )}
                        </td>
                        {activeView === "accounting" && <td className="px-3 py-3"><span className={`rounded-md px-2 py-1 text-xs font-medium ${order.accountingStatus === "received" ? "bg-indigo-50 text-indigo-700" : order.accountingStatus === "sent" ? "bg-amber-50 text-amber-700" : "bg-sky-50 text-sky-700"}`}>{({ not_ready: "Ready to send", sent: "Sent", received: "Received" } as Record<string, string>)[order.accountingStatus || "not_ready"]}</span></td>}
                        <td className="px-3 py-3 text-slate-700">{order.customerTotal.toFixed(2)}</td>
                        <td className="px-3 py-3 text-slate-700">{order.totalCost.toFixed(2)}</td>
                        <td className="px-3 py-3 text-slate-700">{order.grossMargin.toFixed(2)}</td>
                        <td className="px-3 py-3 font-medium text-slate-900">
                          {Number(order.payment?.verifiedOutstanding ?? order.balance).toFixed(2)}
                          {Number(order.payment?.pendingPaid || 0) > 0 && (
                            <div className="text-[11px] font-normal text-slate-500">
                              {Number(order.payment?.outstandingAfterPending || 0).toFixed(2)} after pending
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {selectedOrder && (
          <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <div className="text-xs font-medium uppercase tracking-[0.12em] text-slate-400">Order detail</div>
                <h2 className="mt-1 text-xl font-semibold text-slate-900">{selectedOrder.orderNumber}</h2>
                <div className="mt-1 text-sm text-slate-500">Customer {customerLabel(selectedOrder.customerId)} · {selectedOrder.currency}</div>
                {selectedOrder.reservationRef && <div className="mt-1 text-sm font-semibold text-blue-700">Reservation Details · {selectedOrder.reservationRef}</div>}
              </div>
              <div className="flex items-center gap-2">
                {selectedOrder.sourceCardId && selectedOrder.sourceBoardId && (
                  <Button type="button" variant="outline" size="sm" onClick={() => setLocation(`/board/${selectedOrder.sourceBoardId}?card=${selectedOrder.sourceCardId}`)}>Open lead and quotation</Button>
                )}
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{selectedOrder.status}</span>
                <Button type="button" variant="outline" size="sm" onClick={() => setSelectedOrderId(null)}>Close</Button>
              </div>
            </div>

            <div className="mt-4 border-b border-slate-100 pb-4">
              <div className="max-w-2xl rounded-xl border border-slate-200 p-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Record payment</div>
                {canWorkflow("sales") || canWorkflow("accounting") ? <div className="space-y-2">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input type="number" min="0.01" step="0.01" value={paymentAmount} onChange={(event) => { setPaymentAmount(event.target.value); setPaymentRequestKey(""); }} placeholder={`Amount in ${selectedOrder.currency}`} className="h-10 min-w-0" />
                    <select
                      value={paymentType}
                      onChange={(event) => { setPaymentType(event.target.value as "deposit" | "balance" | "full" | "other"); setPaymentRequestKey(""); }}
                      aria-label="Payment type"
                      className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700"
                    >
                      <option value="deposit">Deposit</option>
                      <option value="balance">Balance</option>
                      <option value="full">Full payment</option>
                      <option value="other">Other</option>
                    </select>
                    <select
                      value={paymentMethod}
                      onChange={(event) => { setPaymentMethod(event.target.value); setPaymentRequestKey(""); }}
                      aria-label="Payment method"
                      className="h-10 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-sm text-slate-700"
                    >
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="cash">Cash</option>
                      <option value="card">Card</option>
                      <option value="payment_link">Payment link</option>
                      <option value="other">Other</option>
                    </select>
                    <Input type="date" value={paymentDate} onChange={(event) => { setPaymentDate(event.target.value); setPaymentRequestKey(""); }} aria-label="Payment date" className="h-10 min-w-0" />
                    <Input value={paymentReference} onChange={(event) => { setPaymentReference(event.target.value); setPaymentRequestKey(""); }} placeholder="Receipt/reference (optional)" className="h-10 min-w-0" />
                  </div>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <Input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" aria-label="Payment receipt attachment" className="h-10 min-w-0 text-xs" onChange={(event) => setPaymentFile(event.target.files?.[0] || null)} />
                    <Button type="button" size="sm" disabled={actionSaving} onClick={() => void recordPayment()}>Record transfer</Button>
                  </div>
                  <div className="text-[11px] text-slate-500">Recording keeps the transfer pending. Verify it after the accountant confirms receipt.</div>
                </div> : <div className="text-xs text-slate-500">Sales access is required to record client transfers.</div>}
                {paymentFile && <div className="mt-1 text-xs text-slate-500">Receipt: {paymentFile.name}</div>}
              </div>
            </div>

            <div className="mt-4 grid gap-4 lg:grid-cols-[1.5fr_1fr]">
              <div>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-800">Services</div>
                  {canWorkflow("sales") && !selectedOrder.sourceCardId && selectedOrder.accountingStatus !== "sent" && selectedOrder.accountingStatus !== "received" && selectedOrder.accountingStatus !== "closed" && !editingServices[selectedOrder._id] && (selectedOrder.items || []).length > 0 && (
                    <Button type="button" size="sm" variant="outline" onClick={() => {
                      setServiceDrafts((current) => ({ ...current, [selectedOrder._id]: (selectedOrder.items || []).map((item) => ({ description: String(item.description || ""), quantity: Number(item.quantity || 1), salePrice: Number(item.salePrice || 0) })) }));
                      setEditingServices((current) => ({ ...current, [selectedOrder._id]: true }));
                    }}>Edit sale details</Button>
                  )}
                </div>
                {editingServices[selectedOrder._id] && (
                  <div className="mb-3 rounded-xl border border-indigo-100 bg-indigo-50/50 p-3">
                    <div className="mb-2 text-xs text-slate-600">Update the accepted sale details. Supplier invoice costs are managed in Operations.</div>
                    <div className="space-y-2">
                      {(selectedOrder.items || []).map((item, index) => (
                        <div key={`${selectedOrder._id}-edit-${index}`} className="grid gap-2 sm:grid-cols-[2fr_0.7fr_1fr]">
                          <Input value={serviceDrafts[selectedOrder._id]?.[index]?.description || ""} placeholder="Service" onChange={(event) => setServiceDrafts((current) => ({ ...current, [selectedOrder._id]: (current[selectedOrder._id] || []).map((draft, draftIndex) => draftIndex === index ? { ...draft, description: event.target.value } : draft) }))} />
                          <Input type="number" min="1" step="1" value={serviceDrafts[selectedOrder._id]?.[index]?.quantity ?? 1} aria-label="Quantity" onChange={(event) => setServiceDrafts((current) => ({ ...current, [selectedOrder._id]: (current[selectedOrder._id] || []).map((draft, draftIndex) => draftIndex === index ? { ...draft, quantity: Number(event.target.value) } : draft) }))} />
                          <Input type="number" min="0" step="0.01" value={serviceDrafts[selectedOrder._id]?.[index]?.salePrice ?? 0} aria-label="Selling price per unit" onChange={(event) => setServiceDrafts((current) => ({ ...current, [selectedOrder._id]: (current[selectedOrder._id] || []).map((draft, draftIndex) => draftIndex === index ? { ...draft, salePrice: Number(event.target.value) } : draft) }))} />
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex gap-2">
                      <Button size="sm" disabled={actionSaving} onClick={() => void saveServiceChanges(selectedOrder)}>Save sale details</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditingServices((current) => ({ ...current, [selectedOrder._id]: false }))}>Cancel</Button>
                    </div>
                  </div>
                )}
                <div className="space-y-2">
                  {(selectedOrder.items || []).length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-200 p-4 text-sm text-slate-500">No services on this order.</div>
                  ) : (
                    (selectedOrder.items || []).map((item, index) => (
                      <div key={`${selectedOrder._id}-detail-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
                        <div>
                          <div className="font-medium text-slate-900">{String(item.description || "Travel service")}</div>
                          {(() => {
                            const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata as Record<string, unknown> : {};
                            const quantity = Math.max(1, Number(item.quantity || 1));
                            const netRate = Number(item.supplierCost || 0);
                            return <div className="mt-1 text-xs text-slate-500">{metadata.supplierName ? `Supplier ${String(metadata.supplierName)} · ` : ""}Qty {quantity} · Net rate {netRate.toFixed(2)} × {quantity} = {(netRate * quantity).toFixed(2)} {selectedOrder.currency}</div>;
                          })()}
                          <div className="text-xs text-slate-500">{String(item.productType || "other")} · {String(item.status || "draft")}</div>
                        </div>
                        <div className="text-right text-sm font-medium text-slate-800"><div>Sell rate {Number(item.salePrice || 0).toFixed(2)} {selectedOrder.currency}</div><div className="text-xs text-slate-500">Total {(Number(item.salePrice || 0) * Math.max(1, Number(item.quantity || 1))).toFixed(2)} {selectedOrder.currency}</div></div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-3 text-sm font-semibold text-slate-800">Financial summary</div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><div className="text-xs text-slate-500">Net total bookings cost</div><div className="font-semibold">{selectedOrder.totalCost.toFixed(2)} {selectedOrder.currency}</div></div>
                    <div><div className="text-xs text-slate-500">Client paid (verified)</div><div className="font-semibold text-emerald-700">{Number(selectedOrder.payment?.verifiedPaid ?? selectedOrder.amountPaid).toFixed(2)} {selectedOrder.currency}</div></div>
                    {Number(selectedOrder.payment?.pendingPaid || 0) > 0 && (
                      <div><div className="text-xs text-slate-500">Pending verification</div><div className="font-semibold text-amber-700">{Number(selectedOrder.payment?.pendingPaid).toFixed(2)} {selectedOrder.currency}</div></div>
                    )}
                    <div><div className="text-xs text-slate-500">Still to collect (verified)</div><div className="font-semibold text-slate-900">{Number(selectedOrder.payment?.verifiedOutstanding ?? selectedOrder.balance).toFixed(2)} {selectedOrder.currency}</div></div>
                    {Number(selectedOrder.payment?.pendingPaid || 0) > 0 && (
                      <div><div className="text-xs text-slate-500">If the pending clears</div><div className="font-semibold text-slate-500">{Number(selectedOrder.payment?.outstandingAfterPending).toFixed(2)} {selectedOrder.currency}</div></div>
                    )}
                    <div><div className="text-xs text-slate-500">Profit</div><div className="font-semibold text-amber-700">{(selectedOrder.customerTotal - selectedOrder.totalCost).toFixed(2)} {selectedOrder.currency}</div></div>
                  </div>
                  <div className="mt-4 border-t border-slate-100 pt-3">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Payment history</div>
                    {selectedPayments.length === 0 ? <div className="text-xs text-slate-500">No payments recorded.</div> : <div className="space-y-2">{selectedPayments.map((payment) => {
                      const confirmation = paymentConfirmations[payment._id] || { accountantId: "", note: "" };
                      const statusLabel = payment.status === "posted" ? "verified" : payment.status === "pending" ? "pending verification" : payment.status;
                      return <div key={payment._id} className="rounded-lg border border-slate-100 p-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-slate-500">{payment.paymentType ? `${paymentTypeLabel(payment.paymentType)} · ` : ""}{payment.paymentMethod || "Payment"}{payment.status ? ` · ${statusLabel}` : ""}{payment.paymentReference ? ` · ${payment.paymentReference}` : ""}{paymentDateLabel(payment)}</span>
                          <span className={payment.status === "refunded" ? "font-medium text-red-600" : "font-medium text-emerald-700"}>{payment.status === "refunded" ? "-" : ""}{Number(payment.amount || 0).toFixed(2)} {payment.currency}</span>
                        </div>
                        {payment.accountantConfirmation?.confirmedAt && <div className="mt-1 text-emerald-700">Verified by {payment.accountantConfirmation.confirmedBy || "accounting"} · {new Date(payment.accountantConfirmation.confirmedAt).toLocaleString()}</div>}
                        {payment.attachments?.map((attachment, index) => <a key={attachment._id || `${payment._id}-${index}`} href={orderAttachmentUrl(attachment.url)} target="_blank" rel="noreferrer" className="mt-1 block text-blue-700 underline">Transfer proof: {attachment.name}</a>)}
                        {(canWorkflow("sales") || canWorkflow("accounting")) && <label className="mt-2 inline-flex cursor-pointer items-center rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">{payment.attachments?.length ? "Attach another proof" : "Attach transfer proof"}<input type="file" accept="image/*,.pdf" className="sr-only" disabled={actionSaving} onChange={(event) => { const file = event.target.files?.[0]; if (file) void uploadPaymentProof(payment._id, file); event.target.value = ""; }} /></label>}
                        {canWorkflow("accounting") && (payment.status === "pending" || payment.status === "posted") && <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                          <Input
                            value={paymentChangeReasons[payment._id] || ""}
                            onChange={(event) => setPaymentChangeReasons((current) => ({ ...current, [payment._id]: event.target.value }))}
                            placeholder={payment.status === "posted" ? "Why is it being refunded?" : "Why is the transfer rejected?"}
                            aria-label="Reason for changing this payment"
                            className="h-9"
                          />
                          {payment.status === "pending" && <Button type="button" size="sm" variant="outline" className="h-9 text-red-600" disabled={actionSaving} onClick={() => void changePaymentStatus(payment._id, "failed")}>Reject transfer</Button>}
                          {payment.status === "posted" && <Button type="button" size="sm" variant="outline" className="h-9 text-red-600" disabled={actionSaving} onClick={() => void changePaymentStatus(payment._id, "refunded")}>Record refund</Button>}
                        </div>}
                        {payment.status === "pending" && (canWorkflow("sales") || canWorkflow("accounting")) && <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                          <select
                            value={confirmation.accountantId}
                            onChange={(event) => setPaymentConfirmations((current) => ({ ...current, [payment._id]: { ...confirmation, accountantId: event.target.value } }))}
                            aria-label="Accountant who verified this transfer"
                            className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                          >
                            <option value="">{accountants.length ? "Who verified it?" : "No teammates found"}</option>
                            {accountants.map((accountant) => (
                              <option key={accountant._id} value={accountant._id}>{accountant.username || accountant.email}</option>
                            ))}
                          </select>
                          <Input value={confirmation.note} onChange={(event) => setPaymentConfirmations((current) => ({ ...current, [payment._id]: { ...confirmation, note: event.target.value } }))} placeholder="Note (optional)" aria-label="Verification note" className="h-9" />
                          <Button type="button" size="sm" variant="outline" className="h-9" disabled={actionSaving || !confirmation.accountantId} onClick={() => void confirmPaymentViaWhatsApp(payment._id)}>Verify transfer</Button>
                        </div>}
                      </div>;
                    })}</div>}
                  </div>
                </div>
                <OrderAccountingPanel
                  // The balance to settle is the verified outstanding, so a pending or refunded
                  // transfer can never make it read larger or smaller than what is really owed.
                  order={{ ...selectedOrder, balance: Number(selectedOrder.payment?.verifiedOutstanding ?? selectedOrder.balance) }}
                  readiness={accountingReadiness[selectedOrder._id]}
                  amendments={selectedAmendments}
                  canWorkflow={canWorkflow}
                  actionSaving={actionSaving}
                  amendmentReasonDraft={amendmentReasonDraft}
                  setAmendmentReasonDraft={setAmendmentReasonDraft}
                  onAdvance={(step) => void advanceAccounting(selectedOrder, step)}
                  onOpenSupplierDetails={() => void openSupplierDetails(selectedOrder)}
                  onRequestAmendment={() => void requestAmendment(selectedOrder)}
                  onDecideAmendment={(amendment, action) => void decideAmendment(selectedOrder, amendment, action)}
                />
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-800">Travelers on this sale</div>
                    {!canManageTravelers && <span className="text-xs text-slate-500">Sales or Operations role required</span>}
                    {canManageTravelers && (travelers[selectedOrder._id] || []).length > 0 && !showTravelerFormByOrder[selectedOrder._id] && (
                      <Button type="button" size="sm" variant="outline" onClick={() => setShowTravelerFormByOrder((current) => ({ ...current, [selectedOrder._id]: true }))}>Add another traveler</Button>
                    )}
                  </div>
                  <div className="mt-2 space-y-1">
                    {(travelers[selectedOrder._id] || []).map((traveler) => (
                      <div key={traveler._id} className="rounded-md bg-slate-50 px-2 py-1.5 text-sm text-slate-700">
                        {traveler.firstName} {traveler.lastName}
                      </div>
                    ))}
                    {travelers[selectedOrder._id]?.length === 0 && <div className="text-xs text-amber-700">No traveler attached yet.</div>}
                  </div>
                  {((travelers[selectedOrder._id] || []).length === 0 || showTravelerFormByOrder[selectedOrder._id]) && <div className="mt-3 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <Input
                      value={newTravelerDrafts[selectedOrder._id]?.firstName || ""}
                      onChange={(event) => setNewTravelerDrafts((current) => ({ ...current, [selectedOrder._id]: { firstName: event.target.value, lastName: current[selectedOrder._id]?.lastName || "" } }))}
                      placeholder="Traveler name"
                      className="h-9"
                      disabled={!canManageTravelers}
                    />
                    <Input
                      value={newTravelerDrafts[selectedOrder._id]?.lastName || ""}
                      onChange={(event) => setNewTravelerDrafts((current) => ({ ...current, [selectedOrder._id]: { firstName: current[selectedOrder._id]?.firstName || "", lastName: event.target.value } }))}
                      placeholder="Last name (optional)"
                      className="h-9"
                      disabled={!canManageTravelers}
                    />
      <Button type="button" size="sm" variant="outline" disabled={!canManageTravelers} onClick={() => void saveCustomerTraveler(selectedOrder)}>
                      Save traveler
                    </Button>
                  </div>}
                </div>
                <div id={`supplier-bookings-${selectedOrder._id}`} className="rounded-xl border border-slate-200 p-4">
                  <details>
                  <summary className="cursor-pointer text-sm font-semibold text-slate-800">Supplier bookings ({selectedFulfillment.filter((item) => item.status !== "cancelled").length})</summary>
                  <div className="mt-2">
                  <div className="mt-1 text-xs text-slate-500">Supplier details are optional before handoff. Accounting can add invoice costs and proof before closing.</div>
                  {(selectedOrder.items || []).some((orderItem) => !selectedFulfillment.some((fulfillment) => fulfillment.status !== "cancelled" && String(fulfillment.orderItemId || "") === String(orderItem._id || ""))) && (
                    <div className="mt-3 space-y-2">
                      {(selectedOrder.items || []).map((orderItem, index) => {
                        const linked = selectedFulfillment.some((fulfillment) => fulfillment.status !== "cancelled" && String(fulfillment.orderItemId || "") === String(orderItem._id || ""));
                        if (linked) return null;
                        return <div key={String(orderItem._id || index)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2">
                          <span className="text-sm text-slate-700">{String(orderItem.description || orderItem.name || `Service ${index + 1}`)}</span>
                          <Button type="button" size="sm" variant="outline" disabled={actionSaving || !canEditSupplierRecords(selectedOrder)} onClick={() => void addSupplierDetails(selectedOrder, orderItem)}>Add supplier details</Button>
                        </div>;
                      })}
                    </div>
                  )}
                  {selectedFulfillment.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {selectedFulfillment.map((item) => (
                        <div id={`fulfillment-${item._id}`} key={item._id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-medium text-slate-800">{item.supplierName || "Supplier"}</div>
                              <div className="text-xs text-slate-500">
                                {item.orderItemId
                                  ? String((selectedOrder.items || []).find((orderItem) => String(orderItem._id || "") === item.orderItemId)?.description || "Linked service")
                                  : "Not linked to an order service"}
                                {item.supplierReference ? ` · Booking ${item.supplierReference}` : item.orderItemId ? " · Booking reference needed" : ""}
                                {item.hotelConfirmationNumber ? ` · Hotel confirmation ${item.hotelConfirmationNumber}` : ""}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <select
                                value={["in_progress", "completed"].includes(item.status) ? "booked" : item.status}
                                disabled={actionSaving || !canEditSupplierRecords(selectedOrder)}
                                onChange={(event) => void updateFulfillmentStatus(selectedOrder._id, item._id, event.target.value)}
                                className="h-8 rounded-md border border-slate-200 bg-white px-1.5 text-xs text-slate-700"
                              >
                                <option value="pending">Pending</option>
                                <option value="booked">Booked</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={actionSaving || item.status === "cancelled" || !canEditSupplierRecords(selectedOrder)}
                                onClick={() => beginFulfillmentEdit(item)}
                              >Edit</Button>
                            </div>
                          </div>
                          {editingFulfillmentId === item._id && (
                            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                              {!item.orderItemId ? (
                              <>
                              <select
                                value={fulfillmentDrafts[item._id]?.orderItemId || ""}
                                disabled={actionSaving}
                                onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], orderItemId: event.target.value } }))}
                                className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700"
                              >
                                <option value="">Choose order service</option>
                                {(selectedOrder.items || []).map((orderItem, orderItemIndex) => {
                                  const orderItemId = String(orderItem._id || "");
                                  const otherFulfillment = selectedFulfillment.find((other) => other._id !== item._id && other.status !== "cancelled" && String(other.orderItemId || "") === orderItemId);
                                  const description = String(orderItem.description || `Service ${orderItemIndex + 1}`);
                                  return <option key={orderItemId || orderItemIndex} value={orderItemId} disabled={!orderItemId || Boolean(otherFulfillment)}>{description}{otherFulfillment ? ` · already assigned to ${otherFulfillment.supplierName || "another supplier task"}` : ""}</option>;
                                })}
                              </select>
                              {selectedFulfillment.some((other) => other._id !== item._id && other.status !== "cancelled" && other.orderItemId) && (
                                <div className="sm:col-span-2 rounded-md bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
                                  This service is already assigned to another supplier task. Edit that task to update its supplier details.
                                  <div className="mt-1.5 flex flex-wrap gap-2">
                                    {selectedFulfillment.filter((other) => other._id !== item._id && other.status !== "cancelled" && other.orderItemId).map((other) => {
                                      const linkedService = (selectedOrder.items || []).find((orderItem) => String(orderItem._id || "") === String(other.orderItemId || ""));
                                      return (
                                        <Button key={other._id} type="button" variant="outline" size="sm" disabled={actionSaving || other.status === "cancelled"} onClick={() => beginFulfillmentEdit(other)}>
                                          Edit {String(linkedService?.description || "linked service")} · {other.supplierName || "Supplier task"}
                                        </Button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                              </>
                              ) : (
                                <div className="sm:col-span-2 rounded-md bg-slate-100 px-2.5 py-2 text-xs text-slate-600">
                                  Service: {String((selectedOrder.items || []).find((orderItem) => String(orderItem._id || "") === item.orderItemId)?.description || "Linked service")}
                                </div>
                              )}
                              <Input value={fulfillmentDrafts[item._id]?.supplierName || ""} placeholder="Supplier name" aria-label="Supplier name" className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierName: event.target.value } }))} />
                              <Input value={fulfillmentDrafts[item._id]?.supplierReference || ""} placeholder="Booking reference" aria-label="Booking reference" className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierReference: event.target.value } }))} />
                              {item.orderItemId && (() => {
                                const cardItem = (selectedOrder.items || []).find((orderItem) => String(orderItem._id || "") === item.orderItemId);
                                if (!cardItem || cardItem.supplierCost === undefined) return null;
                                const netRate = Number(cardItem.supplierCost || 0) * Math.max(1, Number(cardItem.quantity || 1));
                                return <div className="sm:col-span-2 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">Net rate from card: {netRate.toFixed(2)} {selectedOrder.currency}</div>;
                              })()}
                              <details className="sm:col-span-2 rounded-md border border-slate-200 bg-white px-3 py-2">
                                <summary className="cursor-pointer text-xs font-medium text-slate-600">More details (optional)</summary>
                                <div className="mt-2 text-xs text-slate-500">Net and selling rates already come from the accepted quote. Enter invoice figures only if the supplier charged a different amount.</div>
                                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                                  <Input type="number" min="0" step="0.01" value={fulfillmentDrafts[item._id]?.supplierInvoiceAmount || ""} placeholder={`Actual invoice cost (${selectedOrder.currency})`} aria-label={`Actual supplier invoice cost in ${selectedOrder.currency}`} className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierInvoiceAmount: event.target.value } }))} />
                                  <select value={fulfillmentDrafts[item._id]?.supplierInvoiceCurrency || selectedOrder.currency} aria-label="Supplier invoice currency" className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierInvoiceCurrency: event.target.value } }))}>
                                    {Array.from(new Set([selectedOrder.currency.toUpperCase(), "USD", "SAR", "IDR", "AED", "EUR", "GBP"])).map((currency) => <option key={currency} value={currency}>{currency}</option>)}
                                  </select>
                                  {item.orderItemId && (() => {
                                    const cardItem = (selectedOrder.items || []).find((orderItem) => String(orderItem._id || "") === item.orderItemId);
                                    const cardNetCost = Number(cardItem?.supplierCost || 0) * Math.max(1, Number(cardItem?.quantity || 1));
                                    const invoiceAmount = Number(fulfillmentDrafts[item._id]?.supplierInvoiceAmount || 0);
                                    const invoiceCurrency = (fulfillmentDrafts[item._id]?.supplierInvoiceCurrency || selectedOrder.currency).toUpperCase();
                                    const exchangeRate = invoiceCurrency === selectedOrder.currency.toUpperCase()
                                      ? 1
                                      : Number(fulfillmentDrafts[item._id]?.supplierInvoiceExchangeRateToOrderCurrency || 0);
                                    const convertedInvoice = invoiceAmount * exchangeRate;
                                    const ratio = cardNetCost > 0 ? convertedInvoice / cardNetCost : 0;
                                    if (!invoiceAmount || !cardNetCost || !Number.isFinite(ratio) || ratio <= 100) return null;
                                    return <div className="sm:col-span-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Invoice cost is about {Math.round(ratio).toLocaleString()}× the card net rate. Check the invoice currency and exchange rate before saving.</div>;
                                  })()}
                                  <Input value={fulfillmentDrafts[item._id]?.hotelConfirmationNumber || ""} placeholder="Hotel confirmation number" aria-label="Hotel confirmation number" className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], hotelConfirmationNumber: event.target.value } }))} />
                                  <Input value={fulfillmentDrafts[item._id]?.supplierInvoiceReference || ""} placeholder="Supplier invoice reference" aria-label="Supplier invoice reference" className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierInvoiceReference: event.target.value } }))} />
                                  {(fulfillmentDrafts[item._id]?.supplierInvoiceCurrency || selectedOrder.currency).toUpperCase() !== selectedOrder.currency.toUpperCase() && <Input type="number" min="0.000001" step="0.000001" value={fulfillmentDrafts[item._id]?.supplierInvoiceExchangeRateToOrderCurrency || ""} placeholder={`1 ${fulfillmentDrafts[item._id]?.supplierInvoiceCurrency} = ? ${selectedOrder.currency}`} aria-label={`Exchange rate from ${fulfillmentDrafts[item._id]?.supplierInvoiceCurrency} to ${selectedOrder.currency}`} className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierInvoiceExchangeRateToOrderCurrency: event.target.value } }))} />}
                                  <Input type="date" value={fulfillmentDrafts[item._id]?.supplierInvoiceDueAt || ""} aria-label="Supplier invoice due date" className="h-9" onChange={(event) => setFulfillmentDrafts((drafts) => ({ ...drafts, [item._id]: { ...drafts[item._id], supplierInvoiceDueAt: event.target.value } }))} />
                                  <div className="sm:col-span-2 rounded-md border border-slate-200 p-2">
                                    <div className="mb-1 text-xs font-medium text-slate-600">Invoice attachment</div>
                                    <Input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx" aria-label="Attach supplier invoice" className="h-9 text-xs" disabled={actionSaving || !canEditSupplierRecords(selectedOrder)} onChange={(event) => {
                                      const file = event.target.files?.[0];
                                      if (file) void uploadSupplierInvoice(selectedOrder._id, item._id, file);
                                      event.target.value = "";
                                    }} />
                                    {!!item.supplierInvoiceAttachments?.length && <div className="mt-2 space-y-1">{item.supplierInvoiceAttachments.map((attachment, index) => <a key={attachment._id || `${item._id}-invoice-${index}`} href={orderAttachmentUrl(attachment.url)} target="_blank" rel="noreferrer" className="block text-xs text-blue-700 underline">{attachment.name}</a>)}</div>}
                                  </div>
                                </div>
                              </details>
                              <div className="flex gap-2 sm:col-span-2">
                                <Button type="button" size="sm" disabled={actionSaving || !canEditSupplierRecords(selectedOrder)} onClick={() => void saveFulfillmentDetails(selectedOrder._id, item._id)}>Save details</Button>
                                <Button type="button" variant="outline" size="sm" disabled={actionSaving} onClick={() => setEditingFulfillmentId(null)}>Discard</Button>
                              </div>
                            </div>
                          )}
                          {item.orderItemId && (item.supplierInvoiceReference || item.supplierInvoiceAmount !== undefined) && (
                            <div className="mt-2 text-xs text-slate-500">
                              {item.supplierInvoiceReference ? `Invoice ${item.supplierInvoiceReference}` : ""}
                              {item.supplierInvoiceAmount !== undefined ? ` · Actual cost before tax ${Number(item.supplierInvoiceAmount).toFixed(2)} ${item.supplierInvoiceCurrency || selectedOrder.currency}${item.supplierInvoiceCurrency && item.supplierInvoiceCurrency !== selectedOrder.currency ? ` · ${Number(item.supplierInvoiceExchangeRateToOrderCurrency || 0).toFixed(6)} ${selectedOrder.currency} per ${item.supplierInvoiceCurrency}` : ""}` : ""}
                            </div>
                          )}
                          {item.supplierInvoiceAmount !== undefined && (() => {
                            const invoiceCurrency = item.supplierInvoiceCurrency || selectedOrder.currency;
                            const paid = item.supplierInvoiceSettlement?.paid ?? (item.supplierPayments || []).reduce((total, payment) => total + Number(payment.amount || 0), 0);
                            const outstanding = item.supplierInvoiceSettlement?.outstanding ?? Math.max(0, item.supplierInvoiceAmount - paid);
                            const settlementStatus = item.supplierInvoiceSettlement?.status ?? (outstanding === 0 ? "paid" : paid > 0 ? "partially_paid" : "unpaid");
                            return (
                              <div className="mt-3 border-t border-slate-200 pt-2">
                                <div className="flex items-center justify-between text-xs">
                                  <span className={settlementStatus === "overdue" ? "font-semibold text-red-700" : "font-medium text-slate-600"}>
                                    Invoice settlement · {settlementStatus.replaceAll("_", " ")}
                                    {item.supplierInvoiceDueAt ? ` · Due ${new Date(item.supplierInvoiceDueAt).toLocaleDateString(undefined, { timeZone: "UTC" })}` : ""}
                                  </span>
                                  <span className={settlementStatus === "overdue" ? "font-medium text-red-700" : "text-slate-500"}>Paid {paid.toFixed(2)} · Due {outstanding.toFixed(2)} {invoiceCurrency}</span>
                                </div>
                                {outstanding > 0 && (
                                  <div className="mt-2 flex gap-2">
                                    <Input
                                      type="number"
                                      min="0.01"
                                      max={outstanding}
                                      step="0.01"
                                      value={supplierPaymentDrafts[item._id]?.amount || ""}
                                      placeholder={`Payment up to ${outstanding.toFixed(2)}`}
                                      className="h-8 min-w-0"
                                      disabled={actionSaving}
                                      onChange={(event) => setSupplierPaymentDrafts((current) => ({
                                        ...current,
                                        [item._id]: { amount: event.target.value, paymentReference: current[item._id]?.paymentReference || "" },
                                      }))}
                                    />
                                    <Input
                                      value={supplierPaymentDrafts[item._id]?.paymentReference || ""}
                                      placeholder="Payment reference"
                                      className="h-8 min-w-0"
                                      disabled={actionSaving}
                                      onChange={(event) => setSupplierPaymentDrafts((current) => ({
                                        ...current,
                                        [item._id]: { amount: current[item._id]?.amount || "", paymentReference: event.target.value },
                                      }))}
                                    />
                                    <Button type="button" size="sm" disabled={!canWorkflow("accounting") || actionSaving || selectedOrder.accountingStatus === "closed"} onClick={() => void recordSupplierPayment(selectedOrder._id, item)}>Record</Button>
                                  </div>
                                )}
                                {!!item.supplierPayments?.length && (
                                  <div className="mt-2 space-y-1">
                                    {item.supplierPayments.map((payment) => (
                                      <div key={payment._id} className="flex justify-between gap-2 text-[11px] text-slate-500">
                                        <span>{payment.paymentMethod}{payment.paymentReference ? ` · ${payment.paymentReference}` : ""} · {new Date(payment.paidAt).toLocaleDateString()}</span>
                                        <span className="font-medium text-slate-700">{Number(payment.amount).toFixed(2)} {invoiceCurrency}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ))}
                    </div>
                  )}
                  </div>
                  </details>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
