import {
  allocated,
  approved,
  batchLink,
  departed,
  dispatchAvailable,
  dispatched,
  incomingShipments,
  inspectable,
  inventory,
  percent,
  physical,
  readyGross,
  shipmentRisk,
  sum,
} from './calculations';
import type { AssemblyOrder, Data } from './model';

export const readinessStatuses = [
  'Ready',
  'At Risk',
  'Partially Ready',
  'Not Ready',
  'Blocked',
];
export const riskLevels = ['On Track', 'Warning', 'High', 'Critical'] as const;
type Risk = (typeof riskLevels)[number];

export interface ReadinessScenario {
  orderId: string;
  quantity?: number;
  needBy?: string;
  componentId?: string;
  extraStock?: number;
  extraIncoming?: number;
  arrival?: string;
  shipmentId?: string;
  eta?: string;
}

interface Source {
  vendorId?: string;
  orderId?: string;
  batchId?: string;
  shipmentId?: string;
  qualityId?: string;
  date?: string;
}

export interface ShortageCause extends Source {
  type: string;
  reason: string;
  action?: string;
}

function materialSupply(d: Data, plantId: string, componentId: string) {
  const stock = inventory(d, plantId, componentId);
  const orders = d.orders.filter(
    (po) =>
      po.plantId === plantId &&
      !['Draft', 'Cancelled', 'Closed', 'Fulfilled'].includes(po.status) &&
      po.items.some((item) => item.componentId === componentId),
  );
  const batches = d.batches.filter((batch) => {
    const { order, line } = batchLink(d, batch.id);
    return (
      !!order && orders.includes(order) && line?.componentId === componentId
    );
  });
  const shipments = d.shipments.flatMap((shipment) =>
    shipment.plantId !== plantId || shipment.status === 'Cancelled'
      ? []
      : shipment.items.flatMap((item) => {
          const { order, line, batch } = batchLink(d, item.batchId);
          const remaining = item.quantity - physical(d, item.id);
          if (line?.componentId !== componentId || remaining <= 0) return [];
          return [{ shipment, batch, order, remaining }];
        }),
  );
  const inbound = incomingShipments(d, plantId, componentId)
    .filter(({ shipment, quantity }) => quantity > 0 && shipment.eta >= d.day)
    .map(({ shipment, quantity }) => ({ date: shipment.eta, quantity }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const vendors = [
    ...new Set([
      ...orders.map((order) => order.vendorId),
      ...shipments.map(({ shipment }) => shipment.vendorId),
    ]),
  ];
  return {
    stock,
    orders,
    batches,
    shipments,
    inbound,
    vendors,
    production: sum(batches, (batch) =>
      Math.max(0, batch.planned - batch.produced),
    ),
    approved: sum(batches, (batch) =>
      Math.max(
        0,
        approved(d, batch.id) -
          Math.max(readyGross(d, batch.id), allocated(d, batch.id)),
      ),
    ),
    ready:
      sum(batches, (batch) => dispatchAvailable(d, batch.id)) +
      sum(
        shipments.filter(
          ({ shipment, batch }) =>
            !departed(shipment) &&
            batch &&
            readyGross(d, batch.id) >= allocated(d, batch.id),
        ),
        ({ remaining }) => remaining,
      ),
    transit: sum(
      shipments.filter(
        ({ shipment }) => departed(shipment) && shipment.status !== 'Delivered',
      ),
      ({ remaining }) => remaining,
    ),
  };
}

type Supply = ReturnType<typeof materialSupply>;

function shortageCauses(
  d: Data,
  supply: Supply,
  by: string,
  shortage: number,
  projected: number,
): ShortageCause[] {
  if (!shortage) return [];
  const causes: ShortageCause[] = [];
  for (const batch of supply.batches) {
    const { order } = batchLink(d, batch.id);
    const link = {
      vendorId: order?.vendorId,
      orderId: order?.id,
      batchId: batch.id,
    };
    if (
      batch.produced < batch.planned &&
      (batch.delay || batch.plannedEnd < d.day || batch.expected > by)
    ) {
      causes.push({
        ...link,
        type: 'Production delay',
        reason:
          batch.delay ||
          (batch.plannedEnd < d.day
            ? 'Planned production end has passed with units outstanding.'
            : 'Expected production completion falls after the assembly need-by date.'),
        action: 'Follow up with delayed vendor',
      });
    }
    const finished = d.finished.find((record) => record.batchId === batch.id);
    if (finished?.hold && batch.produced > dispatched(d, batch.id)) {
      causes.push({
        ...link,
        type: 'Dispatch hold',
        reason: finished.hold,
        action: 'Review dispatch hold',
      });
    }
    for (const quality of d.inspections.filter(
      (item) =>
        item.batchId === batch.id &&
        (['Quality Hold', 'Failed', 'Rework Required'].includes(item.status) ||
          item.rejected > 0),
    )) {
      if (inspectable(d, batch.id, undefined, quality.id) > 0)
        causes.push({
          ...link,
          qualityId: quality.id,
          type:
            quality.status === 'Quality Hold'
              ? 'Quality hold'
              : 'Quality rejection',
          reason: quality.defect || quality.status,
          action: 'Review quality disposition',
        });
    }
  }
  for (const { shipment, batch, order } of supply.shipments) {
    const link = {
      vendorId: shipment.vendorId,
      orderId: order?.id,
      batchId: batch?.id,
      shipmentId: shipment.id,
    };
    if (shipment.status === 'Delivered') {
      causes.push({
        ...link,
        type: 'Goods receipt pending',
        reason: 'Delivered quantity is still awaiting physical receipt.',
        action: 'Follow up on goods receipt',
      });
      continue;
    }
    if (
      ['Delayed', 'Exception'].includes(shipmentRisk(d, shipment)) ||
      (!departed(shipment) && shipment.dispatch < d.day)
    ) {
      causes.push({
        ...link,
        date: shipment.eta,
        type: 'Delayed shipment',
        reason:
          shipment.delay ||
          (shipment.eta < d.day
            ? 'The recorded ETA has passed.'
            : shipment.dispatch < d.day && !departed(shipment)
              ? 'The planned dispatch date has passed.'
              : 'Shipment is flagged as a critical exception.'),
        action: 'Expedite shipment',
      });
    }
    if (shipment.eta > by)
      causes.push({
        ...link,
        date: shipment.eta,
        type: 'ETA beyond need-by',
        reason:
          'Shipment is scheduled to arrive after assembly needs the material.',
        action: 'Expedite shipment',
      });
  }
  if (supply.stock.hold)
    causes.push({
      type: 'Inventory hold',
      reason: `${supply.stock.hold} units are on inventory hold.`,
      action: 'Review quality disposition',
    });
  if (!supply.orders.length && !supply.shipments.length && projected) {
    causes.push({
      type: 'Missing component supply',
      reason:
        'There is no active purchase order or pending shipment for this component at the plant.',
      action: 'Review alternative supplier',
    });
  }
  return [
    {
      type: 'Insufficient inventory',
      reason: projected
        ? `${shortage} units are short on hand. ${projected} remain uncovered by the need-by date.`
        : `${shortage} units depend on inbound material arriving before assembly.`,
      action: 'Review assembly schedule',
    },
    ...new Map(causes.map((cause) => [JSON.stringify(cause), cause])).values(),
  ];
}

const priority = { Critical: 0, High: 1, Normal: 2 };
const isPlanned = (order: AssemblyOrder) =>
  order.status === 'Planned' || order.status === 'Released';

function claimInbound(
  inbound: Supply['inbound'],
  quantity: number,
  by = '9999-12-31',
) {
  let claimed = 0;
  let date: string | undefined;
  for (const lot of inbound) {
    if (lot.date > by || claimed >= quantity) break;
    const amount = Math.min(quantity - claimed, lot.quantity);
    if (!amount) continue;
    claimed += amount;
    lot.quantity -= amount;
    date = lot.date;
  }
  return { claimed, date };
}

export function assemblyReadiness(d: Data, scenario?: ReadinessScenario) {
  const target = d.assemblies.find(
    (order) => order.id === scenario?.orderId && isPlanned(order),
  );
  const canReviseEta =
    target &&
    scenario?.shipmentId &&
    scenario.eta &&
    d.shipments.some(
      (shipment) =>
        shipment.id === scenario.shipmentId &&
        shipment.plantId === target.plantId &&
        !['Cancelled', 'Delivered'].includes(shipment.status) &&
        shipment.items.some((item) =>
          d.boms
            .find((bom) => bom.id === target.bomId)
            ?.items.some(
              (line) =>
                line.componentId ===
                batchLink(d, item.batchId).line?.componentId,
            ),
        ),
    );
  if (canReviseEta)
    d = {
      ...d,
      shipments: d.shipments.map((shipment) =>
        shipment.id === scenario?.shipmentId
          ? { ...shipment, eta: scenario.eta! }
          : shipment,
      ),
    };
  const queue = d.assemblies
    .filter(isPlanned)
    .map((order) =>
      order.id === target?.id && scenario
        ? {
            ...order,
            quantity: Math.max(
              1,
              Math.floor(scenario.quantity ?? order.quantity),
            ),
            needBy: scenario.needBy || order.needBy,
          }
        : order,
    )
    .sort(
      (a, b) =>
        priority[a.priority] - priority[b.priority] ||
        a.needBy.localeCompare(b.needBy) ||
        a.number.localeCompare(b.number),
    );
  const pools = new Map<string, Supply & { free: number; reserved: number }>();
  const plans = queue.map((order) => {
    const bom = d.boms.find((record) => record.id === order.bomId);
    const lines = bom?.items ?? [];
    const rows = lines.map((line) => {
      const key = `${order.plantId}/${line.componentId}`;
      let pool = pools.get(key);
      if (!pool) {
        const supply = materialSupply(d, order.plantId, line.componentId);
        const physicalStock = Math.max(
          0,
          supply.stock.opening + supply.stock.received - supply.stock.hold,
        );
        const reserved = Math.min(physicalStock, supply.stock.reserved);
        const changed =
          order.plantId === target?.plantId &&
          line.componentId === scenario?.componentId;
        if (
          changed &&
          scenario.extraIncoming &&
          scenario.arrival &&
          scenario.arrival >= d.day
        ) {
          supply.inbound.push({
            date: scenario.arrival,
            quantity: Math.max(0, scenario.extraIncoming),
          });
          supply.inbound.sort((a, b) => a.date.localeCompare(b.date));
        }
        pool = {
          ...supply,
          reserved,
          free:
            supply.stock.available +
            (changed ? Math.max(0, scenario.extraStock ?? 0) : 0),
        };
        pools.set(key, pool);
      }
      const required = order.quantity * line.perUnit;
      const own = sum(
        d.reservations.filter((r) => r.assemblyId === order.id),
        (r) =>
          sum(
            r.items.filter((item) => item.componentId === line.componentId),
            (item) => item.quantity,
          ),
      );
      const reserved = line.mandatory
        ? Math.min(pool.reserved, own, required)
        : 0;
      pool.reserved -= reserved;
      const component = d.components.find(
        (item) => item.id === line.componentId,
      );
      return {
        ...line,
        pool,
        component,
        required,
        available: reserved,
        reserved,
        incoming: 0,
        date: undefined as string | undefined,
        production: pool.production,
        approved: pool.approved,
        ready: pool.ready,
        transit: pool.transit,
        vendors: pool.vendors,
      };
    });
    return { order, bom, rows };
  });

  const claimStock = (
    row: (typeof plans)[number]['rows'][number],
    required: number,
  ) => {
    const quantity = Math.min(
      row.pool.free,
      Math.max(0, required - row.available - row.incoming),
    );
    row.pool.free -= quantity;
    row.available += quantity;
  };
  const claimByDate = (
    row: (typeof plans)[number]['rows'][number],
    required: number,
    by: string,
  ) => {
    claimStock(row, required);
    const supply = claimInbound(
      row.pool.inbound,
      required - row.available - row.incoming,
      by,
    );
    row.incoming += supply.claimed;
    if (supply.date && (!row.date || supply.date > row.date))
      row.date = supply.date;
  };
  const capacity = (order: AssemblyOrder, quantities: number[]) =>
    quantities.length ? Math.min(order.quantity, ...quantities) : 0;

  // Allocate complete builds from on-hand stock before committing supply to future builds.
  for (const { order, rows } of plans) {
    const mandatory = rows.filter((row) => row.mandatory);
    const units = capacity(
      order,
      mandatory.map((row) =>
        Math.floor((row.available + row.pool.free) / row.perUnit),
      ),
    );
    mandatory.forEach((row) => claimStock(row, units * row.perUnit));
  }
  for (const { order, rows } of plans) {
    const mandatory = rows.filter((row) => row.mandatory);
    const units = capacity(
      order,
      mandatory.map((row) =>
        Math.floor(
          (row.available +
            row.pool.free +
            sum(
              row.pool.inbound.filter((lot) => lot.date <= order.needBy),
              (lot) => lot.quantity,
            )) /
            row.perUnit,
        ),
      ),
    );
    mandatory.forEach((row) =>
      claimByDate(row, units * row.perUnit, order.needBy),
    );
  }
  // Report remaining component coverage after whole builds are accounted for.
  for (const { order, rows } of plans) {
    rows
      .filter((row) => row.mandatory)
      .forEach((row) => claimByDate(row, row.required, order.needBy));
  }

  // Protect every order's in-window supply before looking for recovery after need-by.
  return plans.map(({ order, bom, rows }) => {
    const mandatory = rows.filter((row) => row.mandatory);
    const current = capacity(
      order,
      mandatory.map((row) => Math.floor(row.available / row.perUnit)),
    );
    const projected = capacity(
      order,
      mandatory.map((row) =>
        Math.floor((row.available + row.incoming) / row.perUnit),
      ),
    );
    const blocked = order.quantity - current;
    const components = rows.map(({ pool, date, ...base }) => {
      // Optional materials report remaining availability without reducing mandatory supply.
      const available = base.mandatory
        ? base.available
        : Math.min(base.required, pool.free);
      const shortage = base.required - available;
      const optional = base.mandatory
        ? undefined
        : claimInbound(
            pool.inbound.map((lot) => ({ ...lot })),
            shortage,
            order.needBy,
          );
      const incoming = optional?.claimed ?? base.incoming;
      const projectedShortage = Math.max(0, shortage - incoming);
      const risk: Risk =
        !base.mandatory || !shortage
          ? 'On Track'
          : !projectedShortage
            ? 'Warning'
            : base.component?.critical || order.needBy <= d.day
              ? 'Critical'
              : 'High';
      const row = {
        ...base,
        available,
        incoming,
        shortage,
        projectedShortage,
        risk,
      };
      const recovery = row.mandatory
        ? claimInbound(pool.inbound, row.projectedShortage)
        : undefined;
      const expected = !row.shortage
        ? d.day
        : !row.projectedShortage
          ? (optional?.date ?? date)
          : recovery?.claimed === row.projectedShortage
            ? recovery.date
            : undefined;
      return {
        ...row,
        expected,
        affected:
          blocked && row.mandatory
            ? Math.max(
                0,
                order.quantity - Math.floor(row.available / row.perUnit),
              )
            : 0,
        causes: row.mandatory
          ? shortageCauses(
              d,
              pool,
              order.needBy,
              row.shortage,
              row.projectedShortage,
            )
          : [],
        shipments: [
          ...new Map(
            pool.shipments
              .filter(({ shipment }) => shipment.status !== 'Delivered')
              .map(({ shipment }) => [shipment.id, shipment]),
          ).values(),
        ],
        orders: pool.orders,
        batches: pool.batches,
      };
    });
    const blockers = components.filter(
      (row) => row.mandatory && row.shortage > 0,
    );
    const risk =
      riskLevels[
        Math.max(
          mandatory.length ? 0 : 3,
          ...blockers.map((row) => riskLevels.indexOf(row.risk)),
        )
      ];
    const expected =
      mandatory.length && blockers.every((row) => row.expected)
        ? (blockers
            .map((row) => row.expected!)
            .sort()
            .at(-1) ?? d.day)
        : undefined;
    const status = !blocked
      ? 'Ready'
      : projected === order.quantity
        ? 'At Risk'
        : current
          ? 'Partially Ready'
          : projected
            ? 'Not Ready'
            : 'Blocked';
    return {
      order,
      productId: bom?.productId,
      current,
      projected,
      blocked,
      risk,
      status,
      expected,
      rate: percent(current, order.quantity),
      projectedRate: percent(projected, order.quantity),
      components,
      blockers,
      missingBom: !mandatory.length,
      critical: blockers.filter((row) => row.risk === 'Critical').length,
    };
  });
}

export type AssemblyReadinessResult = ReturnType<
  typeof assemblyReadiness
>[number];
export type ComponentReadiness = AssemblyReadinessResult['components'][number];
