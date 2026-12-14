/**
 * Builds the quote from the request's travel services.
 *
 * The salesperson prices a request once, in the Travel services panel. The quote is the same
 * money shown to the client, so it is generated from those services instead of being retyped:
 * one line per service, cost from the service, and the sell price the salesperson can adjust.
 *
 * Only a Draft follows the services. A version that was sent or accepted is a record of what
 * the client received, so it never moves.
 */

export type QuoteServiceType = "Flight" | "Hotel" | "Tour" | "Transfer" | "Other";

export type DraftService = {
  _id?: unknown;
  type?: string;
  title?: string;
  supplierName?: string;
  netCost?: number;
  sellingPrice?: number;
  currency?: string;
};

export type DraftLine = {
  serviceId?: string;
  serviceType: QuoteServiceType;
  description: string;
  supplierName?: string;
  quantity: number;
  netRate: number;
  sellingRate: number;
  /** The service's sell price when this line last followed it, so a price changed on the
   *  service reaches the draft while a price typed on the line is kept. */
  serviceSellingPrice?: number;
};

// Kept in step with SERVICE_PRODUCT_TYPE in lib/orderItemMerge.ts, so a generated line and its
// service land on the same order item and are never billed twice.
export const SERVICE_TO_QUOTE_TYPE: Record<string, QuoteServiceType> = {
  Flight: "Flight",
  Hotel: "Hotel",
  Transfer: "Transfer",
  Transportation: "Transfer",
  Tour: "Tour",
  Activity: "Tour",
  Insurance: "Other",
  Visa: "Other",
  Guide: "Other",
  Cruise: "Other",
  Other: "Other",
};

export function quoteTypeForService(type: unknown): QuoteServiceType {
  return SERVICE_TO_QUOTE_TYPE[String(type || "").trim()] || "Other";
}

const money = (value: unknown) => {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
};

export function lineFromService(service: DraftService): DraftLine {
  return {
    serviceId: service._id === undefined ? undefined : String(service._id),
    serviceType: quoteTypeForService(service.type),
    description: String(service.title || "").trim(),
    supplierName: String(service.supplierName || "").trim(),
    quantity: 1,
    netRate: money(service.netCost),
    sellingRate: money(service.sellingPrice),
    serviceSellingPrice: money(service.sellingPrice),
  };
}

export function linesFromServices(services: DraftService[]): DraftLine[] {
  return services.map(lineFromService);
}

/** The currency the services are priced in. Mixed currencies take the one used most often. */
export function currencyFromServices(services: DraftService[]): string {
  const counts = new Map<string, number>();
  for (const service of services) {
    const currency = String(service.currency || "").trim().toUpperCase();
    if (currency) counts.set(currency, (counts.get(currency) || 0) + 1);
  }
  let best = "";
  let bestCount = 0;
  for (const [currency, count] of counts) {
    if (count > bestCount) {
      best = currency;
      bestCount = count;
    }
  }
  return best || "USD";
}

/**
 * Reads a line as plain values. A stored line is a mongoose subdocument, whose fields are
 * getters on its prototype - spreading one loses every field - so each value is read by name.
 */
function readLine(line: any): DraftLine {
  return {
    serviceId: line?.serviceId === undefined || line?.serviceId === null ? undefined : String(line.serviceId),
    serviceType: quoteTypeForService(line?.serviceType),
    description: String(line?.description || "").trim(),
    supplierName: String(line?.supplierName || "").trim(),
    quantity: Math.max(1, Number(line?.quantity || 1)),
    netRate: money(line?.netRate),
    sellingRate: money(line?.sellingRate),
    serviceSellingPrice: line?.serviceSellingPrice === undefined || line?.serviceSellingPrice === null ? undefined : money(line.serviceSellingPrice),
  };
}

const sameLine = (a: DraftLine, b: DraftLine) =>
  String(a.serviceId || "") === String(b.serviceId || "") &&
  a.serviceType === b.serviceType &&
  a.description === b.description &&
  String(a.supplierName || "") === String(b.supplierName || "") &&
  money(a.quantity) === money(b.quantity) &&
  money(a.netRate) === money(b.netRate) &&
  money(a.sellingRate) === money(b.sellingRate) &&
  money(a.serviceSellingPrice) === money(b.serviceSellingPrice);

/**
 * Refreshes a draft's lines from the current services.
 * - a line that follows a service takes the service's title, cost and (when the service's sell
 *   price moved) its sell price; a sell price typed on the line is kept
 * - a line whose service was deleted or cancelled is dropped
 * - a line with no service is a manual line and is left alone
 * - a new service gets a line at the end
 */
export function syncDraftLines(lines: DraftLine[], services: DraftService[]): { lines: DraftLine[]; changed: boolean } {
  const byId = new Map<string, DraftService>();
  for (const service of services) {
    if (service._id !== undefined) byId.set(String(service._id), service);
  }

  const linked: DraftLine[] = [];
  const manual: DraftLine[] = [];
  for (const stored of lines || []) {
    const line = readLine(stored);
    if (!line.serviceId) {
      manual.push(line);
      continue;
    }
    const service = byId.get(line.serviceId);
    if (!service) continue; // service removed: the line goes with it
    const serviceSellingPrice = money(service.sellingPrice);
    const followsService = line.serviceSellingPrice === serviceSellingPrice;
    linked.push({
      serviceId: line.serviceId,
      serviceType: quoteTypeForService(service.type),
      description: String(service.title || "").trim(),
      supplierName: String(service.supplierName || "").trim(),
      quantity: 1,
      netRate: money(service.netCost),
      sellingRate: followsService ? line.sellingRate : serviceSellingPrice,
      serviceSellingPrice,
    });
  }

  const seen = new Set(linked.map((line) => String(line.serviceId)));
  const added = services
    .filter((service) => service._id !== undefined && !seen.has(String(service._id)))
    .map(lineFromService);

  const next = [...linked, ...added, ...manual];
  const changed = next.length !== (lines || []).length || next.some((line, index) => !sameLine(line, lines[index]));
  return { lines: next, changed };
}

/** Cost always comes from the service; a sell price typed on the line is kept. */
export function priceIncomingLines(lines: DraftLine[], services: DraftService[]): DraftLine[] {
  const byId = new Map<string, DraftService>();
  for (const service of services) {
    if (service._id !== undefined) byId.set(String(service._id), service);
  }
  return (lines || []).map((stored) => {
    const line = readLine(stored);
    const service = line.serviceId ? byId.get(line.serviceId) : undefined;
    if (!service) {
      return { ...line, serviceId: undefined, serviceSellingPrice: undefined };
    }
    return {
      serviceId: String(service._id),
      serviceType: quoteTypeForService(service.type),
      description: String(service.title || "").trim(),
      supplierName: String(service.supplierName || "").trim(),
      quantity: 1,
      netRate: money(service.netCost),
      sellingRate: line.sellingRate,
      serviceSellingPrice: money(service.sellingPrice),
    };
  });
}
