import {
  commitment,
  dispatchAvailable,
  fulfillment,
  materialBalances,
  openOrders,
  poStatus,
  quotePending,
} from './calculations';
import type { Data } from './model';

// The shell applies the signed-in vendor and plant scope before this summary.
export function vendorOverview(data: Data) {
  const lots = data.rawMaterials ?? [];
  const requests = data.quoteRequests ?? [];
  const pending = requests.filter((r) => quotePending(r, data.day));
  const orders = openOrders(data)
    .map((order) => ({
      order,
      due: commitment(data, order),
      status: poStatus(data, order),
      outstanding: fulfillment(data, order).outstanding,
    }))
    .sort((a, b) => a.due.localeCompare(b.due));
  const openIds = new Set(orders.map(({ order }) => order.id));
  const batches = data.batches.filter((b) => openIds.has(b.orderId));
  const production = batches
    .filter((b) => !b.actualEnd && b.produced < b.planned)
    .sort((a, b) => a.expected.localeCompare(b.expected));
  const ready = data.batches
    .map((b) => dispatchAvailable(data, b.id))
    .filter((units) => units > 0);
  return {
    balances: materialBalances(lots),
    pending,
    sent: requests.filter((r) => r.quotes.length).length,
    orders,
    overdue: orders.filter((r) => r.due < data.day).length,
    production,
    ready,
    inspections: data.inspections.filter((q) =>
      q.status.startsWith('Inspection'),
    ).length,
  };
}
