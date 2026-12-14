/**
 * Builds order items from an accepted quotation plus the travel services captured on the request.
 *
 * A service that is already priced in the quote must not be billed twice, so services are matched
 * against quote lines by product type and total amount (not by title: "Flight x2" and "Flight"
 * are the same service when the money matches). When the type matches but the amount differs,
 * the service is still added — it may be an extra leg — and the caller gets a warning so the
 * salesperson can check the total instead of shipping a wrong invoice.
 */

export type QuoteLineInput = {
  serviceType: string;
  description?: string;
  quantity?: number;
  netRate?: number;
  sellingRate?: number;
  supplierName?: string;
  /** The travel service this line was built from, when it follows one. */
  serviceId?: string;
};

export type TravelServiceInput = {
  _id?: unknown;
  type: string;
  title: string;
  netCost?: number;
  sellingPrice?: number;
  supplierName?: string;
};

export type MergedOrderItem = {
  productType: "flight" | "hotel" | "package" | "transfer" | "insurance" | "activity" | "other";
  description: string;
  quantity: number;
  salePrice: number;
  supplierCost: number;
  estimatedSupplierCost: number;
  status: "draft";
  metadata: Record<string, unknown>;
};

export const SERVICE_PRODUCT_TYPE: Record<string, MergedOrderItem["productType"]> = {
  Flight: "flight",
  Hotel: "hotel",
  Transfer: "transfer",
  Tour: "activity",
  Activity: "activity",
  Insurance: "insurance",
  Transportation: "transfer",
  Visa: "other",
  Guide: "other",
  Cruise: "other",
  Other: "other",
};

const QUOTE_LINE_PRODUCT_TYPE: Record<string, MergedOrderItem["productType"]> = {
  Flight: "flight",
  Hotel: "hotel",
  Tour: "activity",
  Transfer: "transfer",
  Other: "other",
};

const AMOUNT_TOLERANCE = 0.01;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function mergeQuotationAndServices(
  quoteLines: QuoteLineInput[],
  services: TravelServiceInput[],
  options: { quotationVersion?: number; currency?: string } = {}
): { items: MergedOrderItem[]; warnings: string[] } {
  const warnings: string[] = [];
  const items: MergedOrderItem[] = quoteLines.map((line) => {
    const quantity = Math.max(1, Number(line.quantity || 1));
    return {
      productType: QUOTE_LINE_PRODUCT_TYPE[String(line.serviceType)] || "other",
      description: String(line.description || "").trim() || String(line.serviceType),
      quantity,
      salePrice: Number(line.sellingRate || 0),
      supplierCost: Number(line.netRate || 0),
      estimatedSupplierCost: Number(line.netRate || 0),
      status: "draft",
      metadata: { supplierName: line.supplierName || "", quotationVersion: options.quotationVersion, ...(line.serviceId ? { serviceId: String(line.serviceId) } : {}) },
    };
  });

  const quoteTotals = items.map((item) => ({
    productType: item.productType,
    total: round2(item.salePrice * item.quantity),
    description: item.description,
  }));

  // A quote line that was built from a service bills that service, whatever price was agreed
  // on the quote. Matching by identity first stops the same hotel being charged twice just
  // because the salesperson changed its sell price in the quote.
  const billedServiceIds = new Set(
    quoteLines.map((line) => (line.serviceId ? String(line.serviceId) : "")).filter(Boolean)
  );

  for (const service of services) {
    if (service._id !== undefined && billedServiceIds.has(String(service._id))) continue;
    const productType = SERVICE_PRODUCT_TYPE[String(service.type)] || "other";
    const salePrice = Number(service.sellingPrice || 0);
    const total = round2(salePrice);
    const sameType = quoteTotals.filter((line) => line.productType === productType);
    const alreadyQuoted = sameType.find((line) => Math.abs(line.total - total) < AMOUNT_TOLERANCE);
    if (alreadyQuoted) {
      // Same service, already priced in the accepted quote.
      continue;
    }
    const suspicion = sameType[0];
    if (suspicion) {
      warnings.push(
        `${service.title} (${total}) is the same type as the quoted "${suspicion.description}" (${suspicion.total}) but the amount differs, so it was added as a separate line. Check the sale total.`
      );
    }
    items.push({
      productType,
      description: String(service.title || "").trim() || String(service.type),
      quantity: 1,
      salePrice,
      supplierCost: Number(service.netCost || 0),
      estimatedSupplierCost: Number(service.netCost || 0),
      status: "draft",
      metadata: {
        supplierName: service.supplierName || "",
        source: "travel_service",
        ...(suspicion ? { possibleDuplicateOf: suspicion.description } : {}),
      },
    });
  }

  return { items, warnings };
}
