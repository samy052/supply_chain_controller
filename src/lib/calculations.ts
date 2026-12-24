import { differenceInCalendarDays, parseISO } from 'date-fns';
import {
  admin,
  customer,
  logistics,
  type AssemblyOrder,
  type CustomerOrder,
  type Data,
  type Exception,
  type GoodsReceipt,
  type Notification,
  type PurchaseOrder,
  type QuoteRequest,
  type RawMaterialBatch,
  type Session,
  type Shipment,
  type Vendor,
} from './model';
import { assemblyReadiness } from './assembly-readiness';
import { isVendor } from './navigation';
import { dateAt } from './seed';

export const sum = <T>(items: T[], value: (item: T) => number) =>
  items.reduce((total, item) => total + value(item), 0);
export const percent = (part: number, total: number) =>
  total > 0 ? Math.round((100 * part) / total) : 0;
export const customerOrderLines = (order: CustomerOrder) =>
  order.items?.length
    ? order.items
    : [{ productId: order.productId, quantity: order.quantity }];
export const age = (from: string, to: string) =>
  differenceInCalendarDays(
    parseISO(to.slice(0, 10)),
    parseISO(from.slice(0, 10)),
  );
export const quoteRecipients = (vendors: Vendor[]) =>
  vendors.filter((v) => v.status === 'Active' || v.status === 'Approved');
// Vendor-scoped requests only contain the current vendor's replies.
export const quotePending = (request: QuoteRequest, day: string) =>
  !request.ordered && !request.quotes.length && request.required >= day;
export const quoteDeliveryDate = (day: string, days: number) =>
  Number.isSafeInteger(days) && days >= 0 && days <= age(day, '9999-12-31')
    ? dateAt(day, days)
    : undefined;
export function quoteTotal(quantity: number, unitRate: number) {
  // Multiply thousandths of a unit by paise, then round the line total once.
  const product = Math.round(quantity * 1000) * Math.round(unitRate * 100);
  return Number.isSafeInteger(product) ? Math.round(product / 1000) / 100 : NaN;
}
export const latestCommit = (po: PurchaseOrder) =>
  po.revisions.filter((r) => r.status === 'Approved').at(-1)?.date ??
  po.originalCommit;
export const commitment = (d: Data, po: PurchaseOrder) =>
  (d.settings.deliveryRule === 'Original commitment'
    ? po.originalCommit
    : latestCommit(po)) ?? po.required;
export const batchLink = (d: Data, batchId: string) => {
  const batch = d.batches.find((b) => b.id === batchId);
  const order = d.orders.find((p) => p.id === batch?.orderId);
  const line = order?.items.find((l) => l.id === batch?.itemId);
  return {
    batch,
    order,
    line,
    component: d.components.find((c) => c.id === line?.componentId),
  };
};
export function materialBalances(lots: RawMaterialBatch[]) {
  const totals = new Map<
    RawMaterialBatch['unit'],
    { available: number; held: number; consumed: number }
  >();
  for (const lot of lots) {
    const row = totals.get(lot.unit) ?? { available: 0, held: 0, consumed: 0 };
    // Lot balances already exclude reserved, consumed and rejected quantities.
    const bucket = lot.qualityStatus === 'Passed' ? 'available' : 'held';
    row[bucket] += Math.round(lot.available * 1000);
    row.consumed += Math.round(lot.consumed * 1000);
    totals.set(lot.unit, row);
  }
  return Array.from(totals, ([unit, row]) => ({
    unit,
    available: row.available / 1000,
    held: row.held / 1000,
    consumed: row.consumed / 1000,
  }));
}
export const rawMaterialShortage = (lot: RawMaterialBatch) =>
  Math.max(0, Math.round(lot.required * 1000) - Math.round(lot.procured * 1000)) /
  1000;
export const rawMaterialProduction = (d: Data, lot: RawMaterialBatch) => {
  if (!lot.productionBatchId) return undefined;
  const { batch, order, line } = batchLink(d, lot.productionBatchId);
  return batch &&
    order?.vendorId === lot.vendorId &&
    line?.componentId === lot.componentId
    ? { batch, order }
    : undefined;
};
export const hasRawMaterialHold = (d: Data, batchId: string) =>
  (d.rawMaterials ?? []).some(
    (lot) =>
      lot.productionBatchId === batchId &&
      lot.qualityStatus !== 'Passed' &&
      rawMaterialProduction(d, lot),
  );
export const allocated = (d: Data, batchId: string, except?: string) =>
  sum(
    d.shipments.filter((s) => s.id !== except && s.status !== 'Cancelled'),
    (s) =>
      sum(
        s.items.filter((i) => i.batchId === batchId),
        (i) => i.quantity,
      ),
  ) +
  sum(
    d.omittedShipments?.filter((i) => i.batchId === batchId) ?? [],
    (i) => i.quantity,
  );
export const departed = (s: Shipment) =>
  ['Dispatched', 'In Transit', 'Out for Delivery', 'Delivered'].includes(
    s.status,
  );
export const dispatched = (d: Data, batchId: string) =>
  sum(d.shipments.filter(departed), (s) =>
    sum(
      s.items.filter((i) => i.batchId === batchId),
      (i) => i.quantity,
    ),
  ) +
  sum(
    d.omittedShipments?.filter((i) => i.batchId === batchId && i.departed) ??
      [],
    (i) => i.quantity,
  );
export const approved = (d: Data, batchId: string) =>
  sum(
    d.inspections.filter(
      (q) =>
        q.batchId === batchId &&
        ['Passed', 'Conditional Release'].includes(q.status),
    ),
    (q) => q.accepted,
  );
export const released = (d: Data, batchId: string) =>
  sum(
    d.inspections.filter(
      (q) =>
        q.batchId === batchId &&
        ['Passed', 'Conditional Release'].includes(q.status),
    ),
    (q) => d.releases.find((r) => r.inspectionId === q.id)?.quantity ?? 0,
  );
export const productionEligible = (batch?: {
  produced: number;
  rejected: number;
  rework: number;
}) => (batch ? Math.max(0, batch.produced - batch.rejected - batch.rework) : 0);

export function inspectable(
  d: Data,
  batchId: string,
  except?: string,
  parentId?: string,
) {
  const parent = parentId
    ? d.inspections.find((q) => q.id === parentId && q.batchId === batchId)
    : undefined;
  const pool = parent
    ? parent.status === 'Quality Hold'
      ? parent.inspected
      : parent.status.startsWith('Inspection')
        ? 0
        : parent.rejected
    : productionEligible(d.batches.find((b) => b.id === batchId));
  if (parentId && !parent) return 0;
  return Math.max(
    0,
    pool -
      sum(
        d.inspections.filter(
          (q) =>
            q.batchId === batchId &&
            q.id !== except &&
            q.reinspectionOf === parentId,
        ),
        (q) => q.inspected,
      ),
  );
}
export const readyGross = (d: Data, batchId: string) => {
  const f = d.finished.find((f) => f.batchId === batchId);
  const b = d.batches.find((b) => b.id === batchId);
  if (
    !f?.packed ||
    !f.labeled ||
    f.hold ||
    hasRawMaterialHold(d, batchId) ||
    (d.settings.authorization && !f.authorized)
  )
    return 0;
  return d.settings.requireQuality
    ? released(d, batchId)
    : Math.max(
        0,
        productionEligible(b) -
          sum(
            d.inspections.filter(
              (q) => q.batchId === batchId && !q.reinspectionOf,
            ),
            (q) => q.inspected,
          ) +
          released(d, batchId),
      );
};
export const dispatchAvailable = (d: Data, batchId: string, except?: string) =>
  Math.max(0, readyGross(d, batchId) - allocated(d, batchId, except));
export const physical = (d: Data, shipmentItemId: string) =>
  sum(d.receipts, (r) =>
    sum(
      r.items.filter((i) => i.shipmentItemId === shipmentItemId),
      (i) => i.physical,
    ),
  );
export function receiptLines(d: Data, shipments = d.shipments) {
  const byItem = new Map(
    shipments.flatMap((s) => s.items.map((i) => [i.id, { s, i }] as const)),
  );
  const counted = new Map<string, number>();
  return d.receipts.flatMap((receipt) =>
    receipt.items.flatMap((item) => {
      const link = byItem.get(item.shipmentItemId);
      if (!link) return [];
      const { s, i } = link;
      const remaining = Math.max(0, i.quantity - (counted.get(i.id) ?? 0));
      const regularAccepted = Math.min(item.accepted, remaining);
      counted.set(i.id, (counted.get(i.id) ?? 0) + item.physical);
      return [
        {
          receipt,
          item,
          shipment: s,
          shipmentItem: i,
          regularAccepted,
          usable: regularAccepted + item.excessApproved,
          excess: Math.max(0, item.physical - remaining),
          ...batchLink(d, i.batchId),
        },
      ];
    }),
  );
}
export const lineFulfillment = (d: Data, po: PurchaseOrder, itemId: string) => {
  const item = po.items.find((i) => i.id === itemId);
  const ordered = item?.quantity ?? 0;
  const received = Math.min(
    ordered,
    sum(
      receiptLines(d).filter((r) => r.line?.id === itemId),
      (r) => r.usable,
    ),
  );
  return {
    ordered,
    received,
    outstanding: ordered - received,
    rate: percent(received, ordered),
  };
};
export const fulfillment = (d: Data, po: PurchaseOrder) => {
  const ordered = sum(po.items, (i) => i.quantity);
  const lines = receiptLines(d).filter((r) => r.order?.id === po.id);
  const received = sum(po.items, (item) =>
    Math.min(
      item.quantity,
      sum(
        lines.filter((r) => r.line?.id === item.id),
        (r) => r.usable,
      ),
    ),
  );
  return {
    ordered,
    received,
    outstanding: ordered - received,
    rate: percent(received, ordered),
  };
};
export const poStatus = (d: Data, po: PurchaseOrder) => {
  if (['Draft', 'Issued', 'Closed', 'Cancelled'].includes(po.status))
    return po.status;
  const f = fulfillment(d, po);
  return f.received >= f.ordered
    ? 'Fulfilled'
    : f.received
      ? 'Partially Fulfilled'
      : d.batches.some((b) => b.orderId === po.id && b.produced > 0)
        ? 'In Progress'
        : po.status;
};
export const shipmentRisk = (d: Data, s: Shipment) => {
  if (s.status === 'Cancelled' || s.status === 'Delivered') return 'On Track';
  if (s.severity === 'Critical') return 'Exception';
  if (s.delay || s.eta < d.day) return 'Delayed';
  if (
    s.items.some((i) => {
      const { line, order } = batchLink(d, i.batchId);
      return !!order && s.eta > (line?.required ?? order.required);
    })
  )
    return 'At Risk';
  return 'On Track';
};
export const incomingShipments = (
  d: Data,
  plantId: string,
  componentId: string,
  by = '9999-12-31',
) =>
  d.shipments
    .filter(
      (s) =>
        s.plantId === plantId &&
        s.status !== 'Cancelled' &&
        s.status !== 'Delivered' &&
        s.eta <= by,
    )
    .flatMap((s) =>
      s.items
        .filter(
          (i) =>
            batchLink(d, i.batchId).line?.componentId === componentId &&
            (departed(s) ||
              readyGross(d, i.batchId) >= allocated(d, i.batchId)),
        )
        .map((i) => ({
          shipment: s,
          quantity: Math.max(0, i.quantity - physical(d, i.id)),
        })),
    );
export function inventory(
  d: Data,
  plantId: string,
  componentId: string,
  assemblyId?: string,
) {
  const record = d.stock.find(
    (s) => s.plantId === plantId && s.componentId === componentId,
  );
  const receipts = receiptLines(d).filter(
    (r) =>
      r.shipment.plantId === plantId && r.line?.componentId === componentId,
  );
  const received = sum(receipts, (r) => r.usable);
  const opening = record?.opening ?? 0;
  const reserved = sum(
    d.reservations.filter(
      (r) =>
        r.assemblyId !== assemblyId &&
        d.assemblies.some(
          (a) => a.id === r.assemblyId && a.plantId === plantId,
        ),
    ),
    (r) =>
      sum(
        r.items.filter((i) => i.componentId === componentId),
        (i) => i.quantity,
      ),
  );
  const hold = record?.hold ?? 0;
  return {
    opening,
    received,
    reserved,
    hold,
    available: Math.max(0, opening + received - reserved - hold),
    incoming: sum(
      incomingShipments(d, plantId, componentId),
      (i) => i.quantity,
    ),
    updated: receipts.at(-1)?.receipt.date ?? d.day,
  };
}

export const eligibleSuppliers = (
  d: Data,
  plantId: string,
  componentId: string,
) =>
  d.vendors.filter(
    (vendor) =>
      ['Active', 'Approved'].includes(vendor.status) &&
      vendor.plantIds.includes(plantId) &&
      vendor.componentIds.includes(componentId),
  );

export const activeDemand = (order: CustomerOrder) =>
  ['Confirmed', 'In Fulfillment', 'Shortage Risk'].includes(order.status);

export function demandRequirements(d: Data, order: CustomerOrder) {
  const requirements = new Map<
    string,
    { required: number; mandatory: number }
  >();
  const missing = new Set<string>();
  const committedToShipments = new Map<string, number>();
  for (const shipment of d.shipments) {
    if (
      shipment.plantId !== order.plantId ||
      ['Delivered', 'Cancelled'].includes(shipment.status)
    )
      continue;
    for (const item of shipment.items) {
      const { line } = batchLink(d, item.batchId);
      if (line?.demandOrderId !== order.id) continue;
      const remaining = Math.max(0, item.quantity - physical(d, item.id));
      committedToShipments.set(
        line.id,
        (committedToShipments.get(line.id) ?? 0) + remaining,
      );
    }
  }
  for (const line of customerOrderLines(order)) {
    const bom = d.boms.find((item) => item.productId === line.productId);
    if (!bom?.items.some((item) => item.mandatory)) missing.add(line.productId);
    for (const item of bom?.items ?? []) {
      const quantity = line.quantity * item.perUnit;
      const requirement = requirements.get(item.componentId) ?? {
        required: 0,
        mandatory: 0,
      };
      requirement.required += quantity;
      if (item.mandatory) requirement.mandatory += quantity;
      requirements.set(item.componentId, requirement);
    }
  }
  return {
    missingProducts: [...missing],
    components: [...requirements.entries()].map(
      ([componentId, requirement]) => {
        const { available } = inventory(d, order.plantId, componentId);
        const inbound = incomingShipments(
          d,
          order.plantId,
          componentId,
          order.targetDate,
        ).filter(({ shipment }) => shipment.eta >= d.day);
        const incoming = sum(inbound, (item) => item.quantity);
        const shortage = Math.max(
          0,
          requirement.mandatory - available - incoming,
        );
        const sourced = sum(
          d.orders.filter(
            (po) =>
              po.plantId === order.plantId &&
              !['Cancelled', 'Closed'].includes(po.status),
          ),
          (po) =>
            sum(
              po.items.filter(
                (line) =>
                  line.demandOrderId === order.id &&
                  line.componentId === componentId,
              ),
              (line) => {
                const sourcingDate =
                  order.targetDate < d.day ? d.day : order.targetDate;
                if (
                  (line.committed ?? latestCommit(po) ?? line.required) >
                  sourcingDate
                )
                  return 0;
                return Math.max(
                  0,
                  lineFulfillment(d, po, line.id).outstanding -
                    (committedToShipments.get(line.id) ?? 0),
                );
              },
            ),
        );
        return {
          componentId,
          name:
            d.components.find((item) => item.id === componentId)?.name ??
            componentId,
          ...requirement,
          available,
          incoming,
          shortage,
          sourced,
          toSource: Math.max(0, shortage - sourced),
        };
      },
    ),
  };
}

export function clientNames(orders: CustomerOrder[] = []) {
  const names = orders
    .filter((order) => order.type === 'Customer Order')
    .map((order) => order.customer);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b));
}

export function matchesDemandFilters(
  order: CustomerOrder,
  filters: {
    type?: string;
    customer?: string;
    status?: string;
    plant?: string;
    product?: string;
    from?: string;
    to?: string;
  },
) {
  return (
    (!filters.type || order.type === filters.type) &&
    (!filters.customer || order.customer === filters.customer) &&
    (!filters.status || order.status === filters.status) &&
    (!filters.plant || order.plantId === filters.plant) &&
    (!filters.from || order.targetDate >= filters.from) &&
    (!filters.to || order.targetDate <= filters.to) &&
    (!filters.product ||
      customerOrderLines(order).some(
        (line) => line.productId === filters.product,
      ))
  );
}
export interface WhatIf {
  quantity?: number;
  by?: string;
  componentId?: string;
  onHand?: number;
  incoming?: number;
  arrival?: string;
  shipmentId?: string;
}
export function readiness(d: Data, a: AssemblyOrder, what: WhatIf = {}) {
  const quantity = Math.max(0, Math.floor(what.quantity ?? a.quantity));
  const by = what.by || a.needBy;
  const bom = d.boms.find((b) => b.id === a.bomId);
  const rows = (bom?.items ?? []).map((b) => {
    const inv = inventory(d, a.plantId, b.componentId, a.id);
    const batches = d.batches.filter((batch) => {
      const { line, order } = batchLink(d, batch.id);
      return (
        line?.componentId === b.componentId &&
        order?.plantId === a.plantId &&
        order.status !== 'Cancelled'
      );
    });
    const shipments = incomingShipments(d, a.plantId, b.componentId);
    const selected = b.componentId === what.componentId;
    const incoming =
      sum(
        shipments.filter(
          (x) =>
            (x.shipment.id === what.shipmentId && what.arrival
              ? what.arrival
              : x.shipment.eta) <= by,
        ),
        (x) => x.quantity,
      ) +
      (selected && !what.shipmentId && (!what.arrival || what.arrival <= by)
        ? Math.max(0, what.incoming ?? 0)
        : 0);
    const available =
      selected && what.onHand !== undefined
        ? Math.max(0, what.onHand)
        : inv.available;
    const required = Math.max(0, quantity * b.perUnit);
    const shortage = Math.max(0, required - available);
    return {
      ...b,
      required,
      available,
      incoming,
      reserved: inv.reserved,
      shortage,
      projectedShortage: Math.max(0, shortage - incoming),
      shipments,
      production: sum(batches, (x) => x.planned - x.produced),
      approved: sum(batches, (x) =>
        Math.max(
          0,
          approved(d, x.id) - Math.max(readyGross(d, x.id), allocated(d, x.id)),
        ),
      ),
      ready: sum(batches, (x) => dispatchAvailable(d, x.id)),
      transit: sum(
        shipments.filter((x) => departed(x.shipment)),
        (x) => x.quantity,
      ),
      possible: b.perUnit > 0 ? Math.floor(available / b.perUnit) : 0,
      projected:
        b.perUnit > 0 ? Math.floor((available + incoming) / b.perUnit) : 0,
    };
  });
  const mandatory = rows.filter((r) => r.mandatory);
  const current =
    mandatory.length && quantity > 0
      ? Math.min(quantity, ...mandatory.map((r) => r.possible))
      : 0;
  const projected =
    mandatory.length && quantity > 0
      ? Math.min(quantity, ...mandatory.map((r) => r.projected))
      : 0;
  return {
    quantity,
    current,
    projected,
    blocked: Math.max(0, quantity - current),
    rate: percent(current, quantity),
    rows,
    status:
      current === quantity && quantity > 0
        ? 'Ready'
        : projected === quantity && quantity > 0
          ? 'At Risk'
          : current > 0
            ? 'Partially Ready'
            : projected > 0
              ? 'Not Ready'
              : 'Blocked',
  };
}
export function exceptions(d: Data, assemblies = assemblyReadiness(d)) {
  const result: Exception[] = [];
  const add = (
    type: string,
    entity: string,
    entityId: string,
    severity: Exception['severity'],
    action: string,
    links: Partial<Exception> = {},
  ) => {
    const id =
      type.toLowerCase().replaceAll(' ', '-') +
      '-' +
      entityId +
      (links.componentId ? '-' + links.componentId : '');
    const prev = d.exceptions[id];
    result.push({
      id,
      type,
      severity,
      entity,
      entityId,
      action,
      date: prev?.date ?? d.day,
      status: prev?.status ?? 'Open',
      notes: prev?.notes ?? '',
      owner: prev?.owner ?? '',
      active: true,
      ...links,
    });
  };
  d.orders
    .filter(
      (p) =>
        p.status === 'Issued' && age(p.date, d.day) >= d.settings.updateDays,
    )
    .forEach((p) =>
      add(
        'Acknowledgment overdue',
        'purchase-orders',
        p.id,
        'Warning',
        'Contact the vendor for an order acknowledgment.',
        { vendorId: p.vendorId, plantId: p.plantId, orderId: p.id },
      ),
    );
  for (const b of d.batches) {
    const { order, line } = batchLink(d, b.id);
    if (!order || order.status === 'Cancelled' || order.status === 'Closed')
      continue;
    const links = {
      vendorId: order.vendorId,
      plantId: order.plantId,
      orderId: order.id,
      componentId: line?.componentId,
    };
    if (b.produced < b.planned && b.plannedEnd < d.day)
      add(
        'Overdue production milestone',
        'production',
        b.id,
        age(b.plannedEnd, d.day) >= d.settings.criticalDays
          ? 'High'
          : 'Warning',
        'Confirm revised production plan.',
        links,
      );
    if (
      b.produced < b.planned &&
      age(b.updated, d.day) >= d.settings.updateDays
    )
      add(
        'Stale vendor update',
        'production',
        b.id,
        'Warning',
        'Request a current milestone and quantity update.',
        links,
      );
    if (b.produced < b.planned && b.delay)
      add(
        'Production delay reported',
        'production',
        b.id,
        'High',
        'Review production recovery options.',
        links,
      );
    if (d.finished.find((f) => f.batchId === b.id)?.hold)
      add(
        'Dispatch hold',
        'finished-goods',
        b.id,
        'High',
        'Clear packaging or authorization issues.',
        links,
      );
  }
  for (const q of d.inspections) {
    const { order, line } = batchLink(d, q.batchId);
    const links = {
      vendorId: order?.vendorId,
      plantId: order?.plantId,
      orderId: order?.id,
      componentId: line?.componentId,
    };
    if (
      ['Failed', 'Quality Hold', 'Rework Required'].includes(q.status) ||
      q.rejected > 0
    )
      add(
        q.status === 'Quality Hold'
          ? 'Quality hold'
          : 'Failed quality inspection',
        'quality',
        q.id,
        q.rejected === q.inspected ? 'High' : 'Warning',
        'Review defects and agree corrective action.',
        links,
      );
  }
  for (const s of d.shipments) {
    if (s.status === 'Cancelled') continue;
    const links = { vendorId: s.vendorId, plantId: s.plantId };
    if (!departed(s) && s.dispatch < d.day)
      add(
        'Missed dispatch date',
        'shipments',
        s.id,
        'High',
        'Confirm carrier pickup and dispatch date.',
        links,
      );
    if (['Exception', 'Delayed'].includes(shipmentRisk(d, s)))
      add(
        'Delayed shipment',
        'shipments',
        s.id,
        s.severity ?? 'High',
        'Request an updated ETA and carrier recovery plan.',
        links,
      );
    if (
      s.status === 'Delivered' &&
      s.items.some(
        (i) => physical(d, i.id) > 0 && physical(d, i.id) < i.quantity,
      )
    )
      add(
        'Partial receipt',
        'shipments',
        s.id,
        'Warning',
        'Reconcile outstanding quantity with the vendor.',
        links,
      );
    if (s.status !== 'Delivered')
      for (const i of s.items) {
        const { line, order } = batchLink(d, i.batchId);
        const a = d.assemblies.find(
          (a) =>
            a.plantId === s.plantId &&
            a.needBy < s.eta &&
            a.status !== 'Cancelled' &&
            a.status !== 'Completed' &&
            d.boms
              .find((b) => b.id === a.bomId)
              ?.items.some(
                (r) => r.componentId === line?.componentId && r.mandatory,
              ),
        );
        if (a)
          add(
            'ETA beyond need-by date',
            'shipments',
            s.id,
            'Critical',
            'Escalate expedite options to the production planner.',
            {
              ...links,
              orderId: order?.id,
              componentId: line?.componentId,
              assemblyId: a.id,
            },
          );
      }
  }
  for (const row of receiptLines(d)) {
    const links = {
      vendorId: row.shipment.vendorId,
      plantId: row.shipment.plantId,
      orderId: row.order?.id,
      componentId: row.line?.componentId,
    };
    if (row.item.damaged || row.item.rejected)
      add(
        'Damaged or rejected receipt',
        'goods-receipts',
        row.receipt.id,
        'High',
        'Quarantine affected stock and reconcile with the supplier.',
        links,
      );
    if (row.excess > row.item.excessApproved)
      add(
        'Excess receipt',
        'goods-receipts',
        row.receipt.id,
        'Warning',
        'Review approval for accepted excess stock.',
        links,
      );
  }
  for (const lot of d.rawMaterials ?? []) {
    if (lot.qualityStatus !== 'Failed') continue;
    const production = rawMaterialProduction(d, lot);
    add(
      'Raw material QC hold',
      'raw-materials',
      lot.id,
      'High',
      'Review the failed lot and replace or recheck it before continuing production.',
      {
        vendorId: lot.vendorId,
        componentId: lot.componentId,
        plantId: production?.order.plantId,
        orderId: production?.order.id,
      },
    );
  }
  for (const demand of (d.customerOrders ?? []).filter(activeDemand)) {
    const { components, missingProducts } = demandRequirements(d, demand);
    if (missingProducts.length) continue;
    for (const row of components.filter((item) => item.toSource > 0)) {
      add(
        'Demand component shortage',
        'customer-orders',
        demand.id,
        'High',
        `Source ${row.toSource} more units of ${row.name} for ${demand.number} by ${demand.targetDate}.`,
        { plantId: demand.plantId, componentId: row.componentId },
      );
    }
  }
  for (const { order: a, components } of assemblies)
    for (const row of components.filter(
      (r) => r.mandatory && r.projectedShortage > 0,
    )) {
      const order = d.orders.find(
        (po) =>
          po.plantId === a.plantId &&
          po.status !== 'Cancelled' &&
          po.items.some((i) => i.componentId === row.componentId),
      );
      add(
        'Assembly component shortage',
        'assembly-readiness',
        a.id,
        d.components.find((c) => c.id === row.componentId)?.critical
          ? 'Critical'
          : 'High',
        'Review available stock, expedite or qualify alternatives.',
        {
          assemblyId: a.id,
          componentId: row.componentId,
          plantId: a.plantId,
          vendorId: order?.vendorId,
          orderId: order?.id,
        },
      );
    }
  return [
    ...new Map(result.map((x) => [x.id, x])).values(),
    ...Object.values(d.exceptions)
      .filter((x) => !result.some((r) => r.id === x.id))
      .map((x) => ({ ...x, active: false })),
  ].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      ['Critical', 'High', 'Warning', 'Information'].indexOf(a.severity) -
        ['Critical', 'High', 'Warning', 'Information'].indexOf(b.severity),
  );
}

export function readableNotification(s: Session, n: Notification) {
  if (s.role === customer)
    return (
      n.role === customer &&
      n.customerId === s.userId &&
      n.entity === 'customer-orders' &&
      (!s.plantId || n.plantId === s.plantId)
    );
  if (n.role === customer) return false;
  return (
    (n.role === 'Vendors'
      ? isVendor(s.role)
      : !n.role || s.role === admin || n.role === s.role) &&
    (!isVendor(s.role) || n.vendorId === s.vendorId) &&
    (!s.plantId || !n.plantId || s.plantId === n.plantId)
  );
}
export function scoped(d: Data, s: Session, vendorFilter?: string): Data {
  if (s.role === customer) {
    const account = d.users.find(
      (u) => u.id === s.userId && u.active && u.role === customer,
    );
    return {
      ...d,
      users: account ? [account] : [],
      customerOrders: (d.customerOrders ?? []).filter(
        (order) =>
          account &&
          order.type === 'Customer Order' &&
          order.customerId === account.id &&
          (!s.plantId || order.plantId === s.plantId),
      ),
      vendors: [],
      components: [],
      boms: [],
      rawMaterials: [],
      leads: [],
      quoteRequests: [],
      orders: [],
      batches: [],
      inspections: [],
      releases: [],
      finished: [],
      transporters: [],
      shipments: [],
      omittedShipments: [],
      receipts: [],
      stock: [],
      reservations: [],
      assemblies: [],
      notifications: account
        ? d.notifications.filter((n) => readableNotification(s, n))
        : [],
      exceptions: {},
      comments: [],
      audit: [],
      integrations: [],
      settings: { ...d.settings, notificationRules: [] },
    };
  }
  const vendorRole = isVendor(s.role);
  const vendor = vendorRole ? s.vendorId : vendorFilter;
  const canSeeQuotes = s.role === admin || (vendorRole && !!vendor);
  const quoteRequests = canSeeQuotes
    ? d.quoteRequests
        ?.filter(
          (r) =>
            (!s.plantId || r.plantId === s.plantId) &&
            (!vendor || r.vendorIds.includes(vendor)),
        )
        .map((r) =>
          vendor
            ? {
                ...r,
                vendorIds: [vendor],
                quotes: r.quotes.filter((q) => q.vendorId === vendor),
              }
            : r,
        )
    : [];
  const leads = canSeeQuotes
    ? d.leads?.filter(
        (lead) =>
          (!s.plantId || lead.plantId === s.plantId) &&
          (!vendor || quoteRequests?.some((r) => r.leadId === lead.id)),
      )
    : [];
  const audit = d.audit.filter(
    (a) =>
      (!['leads', 'quote-requests'].includes(a.entity) || canSeeQuotes) &&
      (!vendor || a.vendorId === vendor) &&
      (!s.plantId || !a.plantId || a.plantId === s.plantId),
  );
  const notifications = d.notifications.filter(
    (n) => readableNotification(s, n) && (!vendor || n.vendorId === vendor),
  );
  if (!vendorRole && !vendor && !s.plantId && s.role !== logistics)
    return { ...d, leads, quoteRequests, audit, notifications };
  const assigned =
    s.role === logistics
      ? d.users.find((u) => u.id === s.userId)?.transporterIds
      : undefined;
  const plant = s.plantId;
  const orders = d.orders.filter(
    (o) =>
      (!vendor || o.vendorId === vendor) &&
      (!plant || o.plantId === plant) &&
      (!vendorRole || o.status !== 'Draft'),
  );
  const batches = d.batches.filter((b) =>
    orders.some((o) => o.id === b.orderId),
  );
  const inspections = d.inspections.filter((q) =>
    batches.some((b) => b.id === q.batchId),
  );
  const shipments = d.shipments.filter(
    (h) =>
      (!vendor || h.vendorId === vendor) &&
      (!plant || h.plantId === plant) &&
      (!assigned || assigned.includes(h.transporterId)),
  );
  const receipts = d.receipts.filter((r) =>
    shipments.some((h) => h.id === r.shipmentId),
  );
  const omittedShipments = assigned
    ? d.shipments
        .filter(
          (h) =>
            h.status !== 'Cancelled' && !assigned.includes(h.transporterId),
        )
        .flatMap((h) => h.items.map((i) => ({ ...i, departed: departed(h) })))
    : d.omittedShipments;
  const assemblies = vendor
    ? []
    : d.assemblies.filter((a) => !plant || a.plantId === plant);
  return {
    ...d,
    leads: vendorRole
      ? leads?.map((lead) => {
          if (!lead.demandOrderId) return lead;
          const shared = { ...lead };
          delete shared.demandOrderId;
          return shared;
        })
      : leads,
    quoteRequests,
    orders,
    batches,
    inspections,
    shipments,
    receipts,
    assemblies,
    customerOrders: vendor
      ? []
      : d.customerOrders?.filter((order) => !plant || order.plantId === plant),
    rawMaterials: d.rawMaterials?.filter((lot) => {
      if (vendor && lot.vendorId !== vendor) return false;
      if (!plant) return true;
      const production = rawMaterialProduction(d, lot);
      return production
        ? production.order.plantId === plant
        : d.vendors.some(
            (supplier) =>
              supplier.id === lot.vendorId && supplier.plantIds.includes(plant),
          );
    }),
    omittedShipments,
    vendors: d.vendors.filter(
      (v) =>
        (!vendor || v.id === vendor) && (!plant || v.plantIds.includes(plant)),
    ),
    releases: d.releases.filter((r) =>
      inspections.some((q) => q.id === r.inspectionId),
    ),
    finished: d.finished.filter((f) => batches.some((b) => b.id === f.batchId)),
    stock: vendor ? [] : d.stock.filter((i) => !plant || i.plantId === plant),
    reservations: d.reservations.filter((r) =>
      assemblies.some((a) => a.id === r.assemblyId),
    ),
    audit,
    notifications,
    exceptions: Object.fromEntries(
      Object.entries(d.exceptions).filter(
        ([, e]) =>
          (!vendor || (e.vendorId === vendor && !e.assemblyId)) &&
          (!plant || !e.plantId || e.plantId === plant),
      ),
    ),
  };
}
export function scorecard(d: Data, vendorId: string) {
  const orders = d.orders.filter(
    (p) =>
      p.vendorId === vendorId &&
      p.status !== 'Cancelled' &&
      p.status !== 'Draft',
  );
  const shipments = d.shipments.filter(
    (s) => s.vendorId === vendorId && s.status === 'Delivered' && s.delivered,
  );
  const onTime = shipments.filter((s) =>
    s.items.every((i) => {
      const { order } = batchLink(d, i.batchId);
      return !!order && s.delivered! <= commitment(d, order);
    }),
  );
  const otif = onTime.filter(
    (s) =>
      receiptLines(d, [s]).filter((r) => r.usable > 0).length > 0 &&
      s.items.every(
        (i) =>
          sum(
            receiptLines(d, [s]).filter((r) => r.shipmentItem.id === i.id),
            (r) => r.regularAccepted,
          ) >= i.quantity,
      ),
  );
  const batches = d.batches.filter((b) =>
    orders.some((o) => o.id === b.orderId),
  );
  const inspections = d.inspections.filter((q) =>
    batches.some((b) => b.id === q.batchId),
  );
  const inspected = sum(inspections, (q) => q.inspected);
  const complete = batches.filter((b) => b.actualEnd);
  const delivery = percent(onTime.length, shipments.length);
  const quality = percent(
    sum(inspections, (q) => q.accepted),
    inspected,
  );
  const milestones = percent(
    complete.filter((b) => b.actualEnd! <= b.plannedEnd).length,
    complete.length,
  );
  const responsiveness = percent(
    batches.filter(
      (b) => b.actualEnd || age(b.updated, d.day) < d.settings.updateDays,
    ).length,
    batches.length,
  );
  const metrics = [delivery, quality, milestones, responsiveness];
  const weighted = d.settings.weights.reduce(
    (n, w, i) => n + w * metrics[i],
    0,
  );
  const delayed = shipments.filter((s) => !onTime.includes(s));
  return {
    vendorId,
    delivery,
    quality,
    milestones,
    responsiveness,
    score: Math.round(weighted / (sum(d.settings.weights, (w) => w) || 1)),
    otif: percent(otif.length, shipments.length),
    productionLead: complete.length
      ? Math.round(
          sum(complete, (b) =>
            age(b.actualStart ?? b.plannedStart, b.actualEnd!),
          ) / complete.length,
        )
      : 0,
    deliveryLead: shipments.length
      ? Math.round(
          sum(shipments, (s) =>
            age(s.actualDispatch ?? s.dispatch, s.delivered!),
          ) / shipments.length,
        )
      : 0,
    delayFrequency: percent(delayed.length, shipments.length),
    delayDuration: delayed.length
      ? Math.round(
          sum(delayed, (s) =>
            Math.max(
              ...s.items.map((i) => {
                const { order } = batchLink(d, i.batchId);
                return order
                  ? Math.max(0, age(commitment(d, order), s.delivered!))
                  : 0;
              }),
            ),
          ) / delayed.length,
        )
      : 0,
    delivered: shipments.length,
    onTime: onTime.length,
    fullOnTime: otif.length,
    inspected,
  };
}
export const pipelineStages = [
  'PO Issued',
  'Acknowledged',
  'Material Planning',
  'In Production',
  'Quality Inspection',
  'Ready for Dispatch',
  'In Transit',
  'Received',
];
export function pipeline(d: Data) {
  const rows = pipelineStages.map((name) => ({
    name,
    quantity: 0,
    orderIds: new Set<string>(),
  }));
  const receipts = receiptLines(d);
  for (const po of d.orders.filter(
    (p) => p.status !== 'Draft' && p.status !== 'Cancelled',
  ))
    for (const i of po.items) {
      let remaining = i.quantity;
      const mark = (index: number, quantity: number) => {
        const accepted = Math.min(remaining, Math.max(0, quantity));
        if (accepted > 0) {
          // Material orders count as orders, but kg, litres, etc. are not component units.
          if (!po.quotation) rows[index].quantity += accepted;
          rows[index].orderIds.add(po.id);
          remaining -= accepted;
        }
      };
      for (const b of d.batches.filter((b) => b.itemId === i.id)) {
        const received = sum(
          receipts.filter((r) => r.shipmentItem.batchId === b.id),
          (r) => r.usable,
        );
        const shipped = dispatched(d, b.id);
        const ready = readyGross(d, b.id);
        mark(7, received);
        mark(
          6,
          Math.max(
            0,
            shipped -
              sum(
                receipts.filter((r) => r.shipmentItem.batchId === b.id),
                (r) => r.item.physical,
              ),
          ),
        );
        mark(5, Math.max(0, ready - shipped));
        mark(4, Math.max(0, b.produced - Math.max(ready, shipped)));
        mark(
          (d.settings.milestones.find((m) => m.id === b.milestone)?.sequence ??
            0) >= 4
            ? 3
            : 2,
          b.planned - b.produced,
        );
      }
      mark(po.status === 'Issued' ? 0 : 1, remaining);
    }
  return rows.map(({ name, quantity, orderIds }) => ({
    name,
    quantity,
    orders: orderIds.size,
  }));
}
export const openOrders = (d: Data) =>
  d.orders.filter(
    (p) =>
      !['Draft', 'Closed', 'Cancelled', 'Fulfilled'].includes(poStatus(d, p)),
  );
export const activeSupplyVendors = (d: Data, orders = openOrders(d)) =>
  new Set([
    ...orders.map((p) => p.vendorId),
    ...d.shipments
      .filter((s) => !['Delivered', 'Cancelled'].includes(s.status))
      .map((s) => s.vendorId),
  ]);
export function kpis(d: Data) {
  const active = openOrders(d);
  const transit = d.shipments.filter(
    (s) => departed(s) && s.status !== 'Delivered',
  );
  const scores = d.vendors.map((v) => scorecard(d, v.id));
  const assemblies = assemblyReadiness(d);
  const risks = exceptions(d, assemblies).filter((e) => e.active);
  const checks = d.inspections.filter((q) => q.inspected > 0);
  const delivered = d.shipments.filter((s) => s.delivered);
  return {
    vendors: activeSupplyVendors(d, active).size,
    orders: active.length,
    production: sum(
      d.batches.filter((b) => b.milestone === 'm4' || b.milestone === 'm5'),
      (b) => b.planned - b.produced,
    ),
    ready: sum(d.batches, (b) => dispatchAvailable(d, b.id)),
    transit: transit.length,
    delivery: percent(
      sum(scores, (s) => s.onTime),
      sum(scores, (s) => s.delivered),
    ),
    delayed: new Set(
      risks
        .filter((e) => e.componentId && /delay|overdue/i.test(e.type))
        .map((e) => e.componentId),
    ).size,
    expected: d.shipments.filter(
      (s) =>
        !['Delivered', 'Cancelled'].includes(s.status) &&
        s.eta >= d.day &&
        s.eta <= dateAt(d.day, 7),
    ).length,
    readiness: percent(
      sum(assemblies, (a) => a.current),
      sum(assemblies, (a) => a.order.quantity),
    ),
    score: scores.length
      ? Math.round(sum(scores, (s) => s.score) / scores.length)
      : 0,
    critical: risks.filter((e) => e.severity === 'Critical').length,
    pending: d.inspections.filter((q) => q.status.startsWith('Inspection'))
      .length,
    compliance: percent(
      d.batches.filter(
        (b) => b.actualEnd || age(b.updated, d.day) < d.settings.updateDays,
      ).length,
      d.batches.length,
    ),
    rejection: percent(
      sum(checks, (q) => q.rejected),
      sum(checks, (q) => q.inspected),
    ),
    otif: percent(
      sum(scores, (s) => s.fullOnTime),
      sum(scores, (s) => s.delivered),
    ),
    accuracy: percent(
      delivered.filter((s) => Math.abs(age(s.originalEta, s.delivered!)) <= 1)
        .length,
      delivered.length,
    ),
    outstanding: sum(
      active.filter((p) => !p.quotation),
      (p) => fulfillment(d, p).outstanding,
    ),
  };
}
export function receiptShort(d: Data, receipt: GoodsReceipt) {
  const shipment = d.shipments.find((s) => s.id === receipt.shipmentId);
  return sum(shipment?.items ?? [], (i) =>
    Math.max(0, i.quantity - physical(d, i.id)),
  );
}
