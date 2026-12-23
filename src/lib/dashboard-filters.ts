import { exceptions, poStatus, scoped } from './calculations';
import type { Data, Session } from './model';

type DashboardFilters = {
  plant: string;
  vendor: string;
  component: string;
  product: string;
  po: string;
  status: string;
  risk: string;
  from: string;
  to: string;
};
export const dashboardFilterDefaults: DashboardFilters = {
  plant: '',
  vendor: '',
  component: '',
  product: '',
  po: '',
  status: '',
  risk: '',
  from: '',
  to: '',
};
export function filterDashboardData(
  data: Data,
  filters: DashboardFilters,
  session: Session,
) {
  const { plant, vendor, ...otherFilters } = filters;
  let d =
    vendor || (plant && !session.plantId)
      ? scoped(data, { ...session, plantId: session.plantId || plant }, vendor)
      : data;
  if (!Object.values(otherFilters).some(Boolean)) return d;
  const bomIds = d.boms
    .filter((b) => !filters.product || b.productId === filters.product)
    .map((b) => b.id);
  const componentIds = d.boms
    .filter((b) => bomIds.includes(b.id))
    .flatMap((b) => b.items.map((i) => i.componentId));
  const matchesComponent = (id: string) =>
    (!filters.component || filters.component === id) &&
    (!filters.product || componentIds.includes(id));
  const risk = filters.risk
    ? exceptions(d).filter((e) => e.active && e.severity === filters.risk)
    : [];
  const orders = d.orders
    .filter(
      (o) =>
        (!filters.po || o.id === filters.po) &&
        (!filters.status || poStatus(d, o) === filters.status) &&
        (!filters.from || o.required >= filters.from) &&
        (!filters.to || o.required <= filters.to) &&
        (!filters.risk ||
          risk.some(
            (e) =>
              e.orderId === o.id || (!e.orderId && e.vendorId === o.vendorId),
          )),
    )
    .map((o) => ({
      ...o,
      items: o.items.filter((item) => matchesComponent(item.componentId ?? '')),
    }))
    .filter((o) => o.items.length);
  const batches = d.batches.filter((b) =>
    orders.some((o) => o.items.some((i) => i.id === b.itemId)),
  );
  const shipments = d.shipments
    .map((s) => ({
      ...s,
      items: s.items.filter((i) => batches.some((b) => b.id === i.batchId)),
    }))
    .filter((s) => s.items.length);
  const assemblies = d.assemblies.filter(
    (a) =>
      bomIds.includes(a.bomId) &&
      (!filters.component ||
        d.boms
          .find((b) => b.id === a.bomId)
          ?.items.some((i) => i.componentId === filters.component)),
  );
  d = {
    ...d,
    orders,
    batches,
    shipments,
    assemblies,
    stock: d.stock.filter((item) => matchesComponent(item.componentId)),
    reservations: d.reservations.map((reservation) => ({
      ...reservation,
      items: reservation.items.filter((item) =>
        matchesComponent(item.componentId),
      ),
    })),
    vendors: d.vendors.filter((v) => orders.some((o) => o.vendorId === v.id)),
    inspections: d.inspections.filter((q) =>
      batches.some((b) => b.id === q.batchId),
    ),
    receipts: d.receipts.filter((r) =>
      shipments.some((s) => s.id === r.shipmentId),
    ),
    finished: d.finished.filter((f) => batches.some((b) => b.id === f.batchId)),
  };
  return d;
}

export function dashboardFiltersFromQuery(query: URLSearchParams) {
  const filters = { ...dashboardFilterDefaults };
  for (const key of Object.keys(filters) as (keyof DashboardFilters)[]) {
    filters[key] = query.get('kpi.' + key) ?? '';
  }
  return filters;
}

export function dashboardRecordView(
  data: Data,
  session: Session,
  query: URLSearchParams,
  page: string,
) {
  const filtered = filterDashboardData(
    data,
    dashboardFiltersFromQuery(query),
    session,
  );
  if (
    page === 'assembly-readiness' ||
    page === 'inventory' ||
    filtered === data
  )
    return filtered;
  // Destination records retain all original lines so editing a filtered shipment or PO preserves them.
  return {
    ...filtered,
    orders: data.orders.filter((order) =>
      filtered.orders.some((match) => match.id === order.id),
    ),
    shipments: data.shipments.filter((shipment) =>
      filtered.shipments.some((match) => match.id === shipment.id),
    ),
  };
}
