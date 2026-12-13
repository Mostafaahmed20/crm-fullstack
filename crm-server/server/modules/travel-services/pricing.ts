/**
 * Pricing rules for a travel service.
 *
 * These used to live in a mongoose pre-validate hook, which meant the numbers the
 * business runs on could only be checked through a database. They are plain
 * functions now, so they can be tested and reused (order items, quotes, reports).
 */

export type ServiceFinancialInput = {
  netCost?: unknown;
  sellingPrice?: unknown;
};

export type ServiceFinancials = {
  profit: number;
  marginPercent: number;
};

export function calculateServiceFinancials(input: ServiceFinancialInput): ServiceFinancials {
  const net = Number(input.netCost || 0);
  const sale = Number(input.sellingPrice || 0);
  const profit = sale - net;
  return {
    profit,
    marginPercent: sale > 0 ? Number(((profit / sale) * 100).toFixed(4)) : 0,
  };
}

export function calculateServiceTotals(services: ServiceFinancialInput[]): {
  netCost: number;
  sellingPrice: number;
  profit: number;
  marginPercent: number;
} {
  const netCost = services.reduce((sum, service) => sum + Number(service.netCost || 0), 0);
  const sellingPrice = services.reduce((sum, service) => sum + Number(service.sellingPrice || 0), 0);
  const { marginPercent } = calculateServiceFinancials({ netCost, sellingPrice });
  return { netCost, sellingPrice, profit: sellingPrice - netCost, marginPercent };
}
