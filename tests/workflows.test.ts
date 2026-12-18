import assert from 'node:assert/strict';
import test from 'node:test';
import {
  activeSupplyVendors,
  allocated,
  clientNames,
  demandRequirements,
  dispatchAvailable,
  eligibleSuppliers,
  exceptions,
  fulfillment,
  incomingShipments,
  inspectable,
  inventory,
  matchesDemandFilters,
  pipeline,
  poStatus,
  rawMaterialShortage,
  readiness,
  receiptLines,
  receiptShort,
  scoped,
  sum,
} from '../src/lib/calculations';
import { execute, refreshRisks } from '../src/lib/commands';
import {
  dashboardFilterDefaults,
  dashboardRecordView,
  filterDashboardData,
} from '../src/lib/dashboard-filters';
import { guided, runGuided } from '../src/lib/demo';
import {
  admin,
  management,
  qualityTeam,
  vendorCoordinator,
  vendorProduction,
} from '../src/lib/model';
import { canRead } from '../src/lib/navigation';
import {
  dateAt,
  demoAdmin,
  scenarioData,
  scenarios,
  seed,
} from '../src/lib/seed';

const day = '2026-12-11';
const walk = (steps: number) => {
  let d = refreshRisks(seed(day));
  for (let i = 0; i < steps; i++) d = runGuided(d).data;
  return d;
};

test('client options exclude internal demand and filter all orders for one client', () => {
  const [first, internal, other] = seed(day).customerOrders!;
  const repeat = { ...first, id: 'repeat', status: 'Dispatched' as const };
  const orders = [other, internal, first, repeat];
  assert.deepEqual(clientNames(orders), [first.customer, other.customer]);

  const filters = { type: 'Customer Order', customer: first.customer };
  assert.deepEqual(
    orders.filter((order) => matchesDemandFilters(order, filters)),
    [first, repeat],
  );
  assert.deepEqual(
    orders.filter((order) =>
      matchesDemandFilters(order, { ...filters, status: 'Dispatched' }),
    ),
    [repeat],
  );
  assert.deepEqual(
    orders.filter((order) =>
      matchesDemandFilters(order, { ...filters, customer: '' }),
    ),
    [other, first, repeat],
  );
});

test('vendor KPIs and linked records share the same supplier and plant filters', () => {
  const data = seed(day);
  const vendor = 'v0';
  const view = filterDashboardData(
    data,
    { ...dashboardFilterDefaults, vendor },
    demoAdmin,
  );
  const orders = data.orders.filter((o) => o.vendorId === vendor);
  assert.deepEqual(view.orders, orders);
  assert.deepEqual(
    view.batches,
    data.batches.filter((b) => orders.some((o) => o.id === b.orderId)),
  );
  assert.deepEqual(view.shipments, data.shipments.filter((s) => s.vendorId === vendor));
  assert.deepEqual(view.stock, []);
  assert.deepEqual(view.assemblies, []);

  const plant = orders[0].plantId;
  const query = new URLSearchParams({ 'kpi.vendor': vendor, 'kpi.plant': plant });
  const linked = dashboardRecordView(data, demoAdmin, query, 'purchase-orders');
  assert.deepEqual(linked.orders, orders.filter((o) => o.plantId === plant));
  assert.equal(filterDashboardData(data, dashboardFilterDefaults, demoAdmin), data);
});

test('a dashboard vendor filter preserves user permissions and assigned vendor', () => {
  const data = seed(day);
  const draft = data.orders.find((o) => o.status === 'Draft')!;
  const filters = { ...dashboardFilterDefaults, vendor: draft.vendorId };
  assert.ok(filterDashboardData(data, filters, demoAdmin).orders.includes(draft));
  const session = {
    userId: 'u2',
    role: vendorCoordinator,
    vendorId: draft.vendorId,
  };
  const visible = scoped(data, session);
  const view = filterDashboardData(visible, { ...filters, vendor: 'v0' }, session);
  assert.deepEqual(view.orders, visible.orders);
  assert.ok(!view.orders.includes(draft));
});

test('demand creates one traceable draft for the shortage due by the target date', () => {
  const data = walk(1);
  const demand = data.customerOrders!.find(
    (order) => order.id === 'guided-demand',
  )!;
  const issued = data.orders.find((order) => order.id === 'guided-po')!;
  assert.equal(issued.items[0].demandOrderId, demand.id);
  const supplierScope = {
    ...data,
    vendors: data.vendors.map((vendor) =>
      vendor.id === 'v4'
        ? vendor
        : {
            ...vendor,
            componentIds: vendor.componentIds.filter((id) => id !== 'c4'),
          },
    ),
  };
  assert.deepEqual(
    eligibleSuppliers(supplierScope, demand.plantId, 'c4').map(
      (vendor) => vendor.id,
    ),
    ['v4'],
  );
  const unsourced = {
    ...data,
    orders: data.orders.filter((order) => order.id !== issued.id),
  };
  const draft = { ...issued, status: 'Draft' as const };
  const drafted = execute(unsourced, demoAdmin, {
    type: 'order',
    record: draft,
  });
  const steering = demandRequirements(drafted, demand).components.find(
    (item) => item.componentId === 'c4',
  )!;
  assert.deepEqual(
    [steering.shortage, steering.sourced, steering.toSource],
    [100, 100, 0],
  );
  assert.throws(
    () =>
      execute(drafted, demoAdmin, {
        type: 'order',
        record: {
          ...draft,
          id: 'duplicate-draft',
          number: 'PO-DUPLICATE',
          items: [{ ...draft.items[0], id: 'duplicate-line' }],
        },
      }),
    /remaining verified shortage/,
  );

  const moving = walk(8);
  const shipment = moving.shipments.find(
    (record) => record.id === 'guided-shipment',
  )!;
  assert.equal(
    demandRequirements(moving, demand).components.find(
      (item) => item.componentId === 'c4',
    )?.incoming,
    90,
  );
  shipment.eta = dateAt(demand.targetDate, 1);
  const delayed = demandRequirements(moving, demand).components.find(
    (item) => item.componentId === 'c4',
  )!;
  assert.deepEqual(
    [delayed.incoming, delayed.shortage, delayed.toSource],
    [0, 100, 90],
  );
});

test('raw material shortages measure missing receipts independently of QC and consumption', () => {
  const lots = seed(day).rawMaterials!;
  const shortages = lots.filter((lot) => rawMaterialShortage(lot) > 0);
  assert.deepEqual(
    shortages.map((lot) => [lot.batchNo, rawMaterialShortage(lot), lot.unit]),
    [['RM-B-402', 600, 'kg'], ['RM-B-404', 180, 'kg']],
  );
  const lot = lots[0];
  assert.equal(rawMaterialShortage({ ...lot, qualityStatus: 'Failed' }), 0);
  assert.equal(rawMaterialShortage({ ...lot, procured: lot.required }), 0);
  assert.equal(
    rawMaterialShortage({ ...lot, required: 1.2, procured: 1.199 }),
    0.001,
  );
});

test('raw-material QC is role scoped and a failed lot blocks production and consumption', () => {
  const data = walk(3);
  const lot = data.rawMaterials!.find((item) => item.id === 'guided-material')!;
  const batch = data.batches.find((item) => item.id === 'guided-batch')!;
  assert.deepEqual(
    [lot.qualityStatus, lot.consumed, lot.available],
    ['Passed', 80, 120],
  );
  const inspector = data.users.find((user) => user.role === qualityTeam)!;
  const producer = data.users.find(
    (user) => user.role === vendorProduction && user.vendorIds.includes('v4'),
  )!;
  const team = { role: qualityTeam, userId: inspector.id };
  const vendor = {
    role: vendorProduction,
    userId: producer.id,
    vendorId: 'v4',
  };
  assert.ok(
    scoped(data, vendor).rawMaterials!.every((item) => item.vendorId === 'v4'),
  );
  assert.equal(
    scoped(data, { ...vendor, plantId: 'p1' }).rawMaterials!.some(
      (item) => item.id === lot.id,
    ),
    false,
  );
  assert.throws(
    () =>
      execute(data, vendor, {
        type: 'raw-material-quality',
        id: lot.id,
        status: 'Failed',
      }),
    /role cannot/,
  );
  const held = execute(data, team, {
    type: 'raw-material-quality',
    id: lot.id,
    status: 'Failed',
  });
  assert.ok(
    held.notifications.some(
      (notice) =>
        notice.entity === 'raw-materials' && notice.entityId === lot.id,
    ),
  );
  assert.throws(
    () =>
      execute(held, vendor, {
        type: 'raw-material-consume',
        id: lot.id,
        quantity: 1,
      }),
    /QC-passed/,
  );
  assert.throws(
    () =>
      execute(held, vendor, {
        type: 'batch',
        record: { ...batch, produced: 41 },
        note: '',
      }),
    /QC holds/,
  );
  const cleared = execute(held, team, {
    type: 'raw-material-quality',
    id: lot.id,
    status: 'Passed',
  });
  const updated = execute(cleared, vendor, {
    type: 'raw-material-consume',
    id: lot.id,
    quantity: 1.125,
  });
  assert.equal(
    updated.rawMaterials!.find((item) => item.id === lot.id)?.consumed,
    81.125,
  );
});

test('seed references and quantities reconcile across every module', () => {
  const d = seed(day);
  assert.equal(d.plants.length, 3);
  for (const [records, minimum] of [
    [d.vendors, 10],
    [d.components, 20],
    [d.orders, 30],
    [d.batches, 40],
    [d.inspections, 20],
    [d.shipments, 15],
    [d.receipts, 10],
    [d.assemblies, 5],
  ] as const)
    assert.ok(records.length >= minimum);
  for (const p of d.orders)
    for (const i of p.items)
      assert.ok(
        sum(
          d.batches.filter((b) => b.itemId === i.id),
          (b) => b.planned,
        ) <= i.quantity,
      );
  for (const b of d.batches) assert.ok(allocated(d, b.id) <= b.produced);
  for (const r of receiptLines(d))
    assert.ok(r.usable + r.item.rejected + r.item.damaged <= r.item.physical);
  assert.equal(
    sum(pipeline(d), (r) => r.quantity),
    sum(
      d.orders.filter((p) => p.status !== 'Draft'),
      (p) => sum(p.items, (i) => i.quantity),
    ),
  );
});
test('vendor workspace sees issued records only for its assigned vendor', () => {
  const d = walk(1);
  const p = d.orders.find((p) => p.id === 'guided-po')!;
  assert.equal(p.status, 'Issued');
  assert.equal(
    scoped(d, {
      userId: 'u2',
      role: vendorCoordinator,
      vendorId: 'v4',
    }).orders.some((o) => o.id === p.id),
    true,
  );
  const other = { userId: 'u2', role: vendorCoordinator, vendorId: 'v3' };
  assert.equal(
    scoped(d, other).orders.some((o) => o.id === p.id),
    false,
  );
  assert.throws(
    () =>
      execute(d, other, {
        type: 'acknowledge',
        id: p.id,
        delivery: dateAt(day, 2),
        production: day,
      }),
    /outside your vendor/,
  );
  assert.equal(canRead(management, 'purchase-orders'), false);
  assert.throws(
    () =>
      execute(
        d,
        { userId: 'u8', role: management },
        { type: 'order-status', id: p.id, status: 'Cancelled' },
      ),
    /role cannot/,
  );
});
test('inspection allocation and quality release cap shipment availability', () => {
  const d = walk(6);
  assert.equal(inspectable(d, 'guided-batch'), 0);
  assert.equal(dispatchAvailable(d, 'guided-batch'), 90);
  const h = walk(7).shipments.find((h) => h.id === 'guided-shipment')!;
  assert.throws(
    () =>
      execute(d, demoAdmin, {
        type: 'ship',
        record: { ...h, items: [{ ...h.items[0], quantity: 91 }] },
      }),
    /remaining dispatch-ready/,
  );
  const reserved = execute(d, demoAdmin, { type: 'ship', record: h });
  assert.equal(dispatchAvailable(reserved, 'guided-batch'), 0);
  assert.throws(
    () =>
      execute(reserved, demoAdmin, {
        type: 'ship',
        record: {
          ...h,
          id: 'other',
          number: 'DUP-SHP',
          items: [{ ...h.items[0], id: 'other-line', quantity: 1 }],
        },
      }),
    /remaining dispatch-ready/,
  );
  const cancelled = execute(reserved, demoAdmin, {
    type: 'track',
    id: h.id,
    action: 'cancel',
  });
  assert.equal(dispatchAvailable(cancelled, 'guided-batch'), 90);
  assert.throws(
    () =>
      execute(
        d,
        { role: vendorProduction, userId: 'u3', vendorId: 'v4' },
        { type: 'request', batchId: 'guided-batch' },
      ),
    /no new units/,
  );
});
test('late ETA excludes incoming quantities and creates a critical alert without duplicates', () => {
  const before = walk(8);
  const a = before.assemblies[0];
  assert.equal(readiness(before, a).projected, 90);
  const after = runGuided(before).data;
  assert.equal(incomingShipments(after, 'p0', 'c4', a.needBy).length, 0);
  assert.equal(readiness(after, a).projected, 0);
  assert.ok(
    exceptions(after).some(
      (e) =>
        e.type === 'ETA beyond need-by date' &&
        e.componentId === 'c4' &&
        e.severity === 'Critical',
    ),
  );
  const second = execute(after, demoAdmin, { type: 'risk' });
  assert.equal(second.notifications.length, after.notifications.length);
});
test('partial receipt posts 80 usable and leaves 20 outstanding, with idempotent GRN', () => {
  const d = walk(guided.length);
  const p = d.orders.find((p) => p.id === 'guided-po')!;
  const r = d.receipts.find((r) => r.id === 'guided-receipt')!;
  assert.deepEqual(fulfillment(d, p), {
    ordered: 100,
    received: 80,
    outstanding: 20,
    rate: 80,
  });
  assert.equal(poStatus(d, p), 'Partially Fulfilled');
  assert.equal(inventory(d, 'p0', 'c4').available, 80);
  assert.equal(receiptShort(d, r), 5);
  assert.equal(readiness(d, d.assemblies[0]).current, 80);
  assert.throws(
    () => execute(d, demoAdmin, { type: 'receipt', record: r }),
    /already been recorded/,
  );
  assert.ok(
    exceptions(d).some(
      (e) => e.entityId === r.id && e.type === 'Damaged or rejected receipt',
    ),
  );
});
test('excess stock is quarantined until separately approved', () => {
  const d = walk(10);
  const h = d.shipments.find((h) => h.id === 'guided-shipment')!;
  const receipt = {
    id: 'excess',
    number: 'GRN-EXCESS',
    shipmentId: h.id,
    date: d.day,
    user: '',
    notes: '',
    proof: '',
    items: [
      {
        shipmentItemId: h.items[0].id,
        physical: 93,
        accepted: 93,
        damaged: 0,
        rejected: 0,
        excessApproved: 0,
      },
    ],
  };
  const recorded = execute(d, demoAdmin, { type: 'receipt', record: receipt });
  assert.equal(inventory(recorded, 'p0', 'c4').available, 90);
  const approved = execute(recorded, demoAdmin, {
    type: 'excess',
    id: receipt.id,
    itemId: h.items[0].id,
  });
  assert.equal(inventory(approved, 'p0', 'c4').available, 93);
  assert.throws(
    () =>
      execute(approved, demoAdmin, {
        type: 'excess',
        id: receipt.id,
        itemId: h.items[0].id,
      }),
    /no accepted excess/,
  );
});
test('reservations cannot double-claim material and release is reflected immediately', () => {
  const d = walk(11);
  const a = d.assemblies[0];
  const other = { ...a, id: 'competing', number: 'ASO-TEST' };
  const created = execute(d, demoAdmin, { type: 'assembly', record: other });
  const reserved = execute(created, demoAdmin, {
    type: 'reserve',
    id: a.id,
    units: 70,
  });
  assert.equal(inventory(reserved, 'p0', 'c4').available, 10);
  assert.equal(readiness(reserved, a).current, 80);
  assert.equal(readiness(reserved, other).current, 10);
  assert.throws(
    () =>
      execute(reserved, demoAdmin, {
        type: 'reserve',
        id: other.id,
        units: 11,
      }),
    /unallocated inventory/,
  );
  const cleared = execute(reserved, demoAdmin, {
    type: 'reserve',
    id: a.id,
    units: 0,
  });
  assert.equal(readiness(cleared, other).current, 80);
  assert.equal(
    readiness(cleared, other, { componentId: 'c4', onHand: 0 }).current,
    0,
  );
  assert.equal(readiness(cleared, other).current, 80);
});
test('invalid receipts and unavailable BOM inputs stay safe', () => {
  const d = walk(10);
  assert.equal(
    readiness(d, { ...d.assemblies[0], bomId: 'missing' }).current,
    0,
  );
  const h = d.shipments.find((s) => s.id === 'guided-shipment')!;
  assert.throws(
    () =>
      execute(
        d,
        { role: admin, userId: 'u0' },
        {
          type: 'receipt',
          record: {
            id: 'bad',
            number: 'GRN-BAD',
            shipmentId: h.id,
            date: d.day,
            user: '',
            proof: '',
            notes: '',
            items: [
              {
                shipmentItemId: h.items[0].id,
                physical: 85,
                accepted: 85,
                damaged: 5,
                rejected: 0,
                excessApproved: 0,
              },
            ],
          },
        },
      ),
    /must reconcile/,
  );
});
test('every scenario restores internally linked seed quantities', () => {
  for (const [i, name] of scenarios.entries()) {
    const d = scenarioData(i, day);
    assert.equal(d.scenario, name);
    for (const b of d.batches) assert.ok(allocated(d, b.id) <= b.produced);
  }
  const reset = execute(walk(13), demoAdmin, { type: 'reset' });
  assert.equal(reset.demoStep, 0);
  assert.equal(
    reset.orders.some((o) => o.id === 'guided-po'),
    false,
  );
});

test('reinspection releases recovered rejects without counting prior approvals twice', () => {
  const d = walk(6);
  const original = d.inspections.find((q) => q.batchId === 'guided-batch')!;
  const requested = execute(d, demoAdmin, {
    type: 'request',
    batchId: original.batchId,
    parentId: original.id,
  });
  const q = requested.inspections.find(
    (q) => q.reinspectionOf === original.id,
  )!;
  assert.equal(inspectable(requested, q.batchId, q.id, original.id), 10);
  assert.throws(
    () =>
      execute(requested, demoAdmin, {
        type: 'inspect',
        record: { ...q, status: 'Passed', inspected: 11, accepted: 11 },
      }),
    /eligible production/,
  );
  const recovered = execute(requested, demoAdmin, {
    type: 'inspect',
    record: { ...q, status: 'Passed', inspected: 10, accepted: 8, rejected: 2 },
  });
  const released = execute(recovered, demoAdmin, {
    type: 'release',
    id: q.id,
    quantity: 8,
  });
  assert.equal(dispatchAvailable(released, q.batchId), 98);
  assert.equal(inspectable(released, q.batchId, undefined, original.id), 0);
});

test('priority allocation and demo reset are deterministic', () => {
  const base = walk(11);
  const a = base.assemblies[0];
  const competing = {
    ...a,
    id: 'standard',
    number: 'ASO-STANDARD',
    quantity: 80,
    priority: 'Normal' as const,
  };
  const orders = execute(base, demoAdmin, {
    type: 'assembly',
    record: competing,
  });
  const allocated = execute(orders, demoAdmin, { type: 'allocate-priority' });
  assert.equal(
    allocated.reservations.find((r) => r.assemblyId === a.id)?.units,
    80,
  );
  assert.equal(
    allocated.reservations.some((r) => r.assemblyId === competing.id),
    false,
  );
  const advanced = execute(allocated, demoAdmin, { type: 'date', days: 12 });
  assert.equal(execute(advanced, demoAdmin, { type: 'reset' }).day, day);
});

test('held goods reserved on an undispatched shipment are excluded from projected inventory', () => {
  const base = walk(7);
  const held = execute(base, demoAdmin, {
    type: 'finish',
    record: {
      batchId: 'guided-batch',
      packed: true,
      labeled: true,
      authorized: false,
      hold: 'Packaging anomaly',
    },
  });
  assert.equal(incomingShipments(held, 'p0', 'c4').length, 0);
});

test('active suppliers are measured by operational commitments', () => {
  const d = seed(day);
  const order = { ...d.orders[0], status: 'Issued' as const };
  const shipment = { ...d.shipments[0], status: 'Planned' as const };
  const open = { ...d, orders: [order], shipments: [shipment] };
  assert.deepEqual(
    activeSupplyVendors(open),
    new Set([order.vendorId, shipment.vendorId]),
  );
  const complete = {
    ...open,
    orders: [{ ...order, status: 'Closed' as const }],
    shipments: [{ ...shipment, status: 'Delivered' as const }],
  };
  assert.equal(activeSupplyVendors(complete).size, 0);
});

test('dispatch date revisions require a reason and keep history and notification', () => {
  const d = walk(7);
  const h = d.shipments.find((s) => s.id === 'guided-shipment')!;
  const record = { ...h, dispatch: dateAt(day, 1) };
  assert.throws(
    () => execute(d, demoAdmin, { type: 'ship', record }),
    /Enter a reason/,
  );
  const revised = execute(d, demoAdmin, {
    type: 'ship',
    record,
    dispatchChangeReason: 'Carrier slot moved',
  });
  const event = revised.shipments.find((s) => s.id === h.id)?.events.at(-1);
  assert.equal(event?.title, 'Dispatch date revised');
  assert.match(
    event?.note ?? '',
    /2026-12-11 to 2026-12-12.*Carrier slot moved/,
  );
  const audit = revised.audit.find((a) => a.entityId === h.id);
  assert.equal(audit?.action, 'Dispatch date revised');
  assert.equal((audit?.before as typeof h).dispatch, h.dispatch);
  assert.equal((audit?.after as typeof h).dispatch, record.dispatch);
  assert.ok(
    revised.notifications.some(
      (n) => n.entityId === h.id && n.title === 'Dispatch date revised',
    ),
  );
});
