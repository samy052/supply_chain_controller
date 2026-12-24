import assert from 'node:assert/strict';
import test from 'node:test';
import { scoped } from '../src/lib/calculations';
import { execute, notificationsFor, type Command } from '../src/lib/commands';
import {
  customer,
  vendorCoordinator,
  type Data,
  type Session,
  type OrderStage,
  type AssemblyOrder,
} from '../src/lib/model';
import { assemblyProgress, orderHistory } from '../src/lib/order-tracking';
import { demoAdmin, seed } from '../src/lib/seed';

const account: Session = { userId: 'u9', role: customer };
const other: Session = { userId: 'u10', role: customer };
const vendor: Session = {
  userId: 'u2',
  role: vendorCoordinator,
  vendorId: 'v0',
};
const id = 'test-order';
const placed = () =>
  execute(seed('2026-12-24'), account, {
    type: 'place-order',
    id,
    plantId: 'p0',
    priority: 'High',
    targetDate: '2026-12-31',
    items: [
      { productId: 'product0', quantity: 5 },
      { productId: 'product1', quantity: 3 },
    ],
  });
const order = (d: Data) => d.customerOrders!.find((o) => o.id === id)!;
type Update = Extract<Command, { type: 'update-customer-order' }>;
function update(data: Data, status?: OrderStage, fields: Partial<Update> = {}) {
  return execute(data, demoAdmin, {
    type: 'update-customer-order',
    id,
    from: order(data).status,
    status,
    ...fields,
  });
}
const ready = () =>
  [
    'In Fulfillment',
    'Ready for Assembly',
    'In Assembly',
    'Ready to Dispatch',
  ].reduce<Data>((d, stage) => update(d, stage as OrderStage), placed());
const shipping = {
  carrier: 'Transport Co',
  reference: 'TRACK-42',
  location: 'Pune',
  eta: '2026-12-30',
};
const receipt = { type: 'confirm-delivery', id, receivedBy: 'Meera' } as const;

test('order events, revised ETA and delivery confirmation are shared only with the right customer', () => {
  let d = update(ready(), 'Dispatched', shipping);
  d = update(d, 'In Transit', { location: 'Satara' });
  d = update(d, undefined, {
    location: 'Bengaluru',
    eta: '2027-01-02',
    note: 'Heavy rain',
  });
  const visible = scoped(d, account);
  assert.deepEqual(
    order(visible).tracking,
    order(scoped(d, demoAdmin)).tracking,
  );
  assert.equal(order(visible).tracking!.at(-1)?.reference, shipping.reference);
  assert.equal(order(visible).tracking!.at(-1)?.eta, '2027-01-02');
  assert.equal(order(visible).tracking!.at(-2)?.eta, shipping.eta);
  assert.equal(order(visible).tracking!.at(-1)?.location, 'Bengaluru');
  assert.equal(order(visible).targetDate, '2026-12-31');
  const notice = visible.notifications[0];
  assert.match(notice.description, /Heavy rain.*Bengaluru.*2027-01-02/);
  assert.equal(notice.entityId, id);
  for (const session of [other, vendor, { ...account, plantId: 'p1' }]) {
    assert.equal(
      JSON.stringify(scoped(d, session)).includes(shipping.reference),
      false,
    );
    assert.equal(
      notificationsFor(d, session).some((n) => n.id === notice.id),
      false,
    );
    assert.throws(() => execute(d, session, receipt));
  }
  d = execute(d, account, { type: 'read', id: notice.id });
  assert.deepEqual(notificationsFor(d, account)[0].readBy, [account.userId]);
  d = update(d, 'Out for Delivery', { location: 'Chennai' });
  const delivered = execute(d, account, receipt);
  assert.equal(order(delivered).status, 'Delivered');
  assert.equal(order(delivered).tracking!.at(-1)?.customerConfirmed, true);
  assert.equal(order(delivered).tracking!.at(-1)?.receivedBy, 'Meera');
  assert.equal(order(delivered).tracking!.length, 10);
  assert.match(
    notificationsFor(delivered, demoAdmin)[0].title,
    /Receipt confirmed/,
  );
  assert.throws(() => execute(delivered, account, receipt), /once/);
  assert.throws(
    () => update(delivered, undefined, { note: 'oops' }),
    /already been delivered/,
  );
});

test('only admin can advance stages in order, with dispatch information and delivery proof', () => {
  const d = placed();
  const cmd = {
    type: 'update-customer-order',
    id,
    from: 'Confirmed',
    status: 'In Fulfillment',
  } as const;
  for (const session of [vendor, account, other])
    assert.throws(() => execute(d, session, cmd), /cannot perform/);
  assert.throws(
    () => execute(d, { ...demoAdmin, plantId: 'p1' }, cmd),
    /plant workspace/,
  );
  assert.throws(() => execute(d, account, receipt), /after dispatch/);
  assert.throws(() => update(d, 'Delivered'), /stage/);
  assert.throws(
    () => update(d, undefined, { location: 'Pune' }),
    /after dispatch/,
  );
  assert.throws(
    () => update(d, undefined, { eta: '2026-12-23' }),
    /expected delivery/,
  );
  assert.throws(
    () => execute(execute(d, demoAdmin, cmd), demoAdmin, cmd),
    /stage/,
  );
  const dispatch = ready();
  assert.throws(
    () => update(dispatch, 'Dispatched', { ...shipping, carrier: ' ' }),
    /Dispatch requires/,
  );
  assert.throws(
    () => update(dispatch, 'Dispatched', { ...shipping, reference: '' }),
    /Dispatch requires/,
  );
  let road = update(dispatch, 'Dispatched', shipping);
  road = update(update(road, 'In Transit'), 'Out for Delivery');
  assert.throws(() => update(road, 'Delivered'), /recipient/);
  const delivered = update(road, 'Delivered', { receivedBy: 'Driver report' });
  assert.equal(order(delivered).status, 'Delivered');
  assert.match(notificationsFor(delivered, account)[0].title, /Delivered/);
  const verified = execute(
    { ...delivered, day: '2026-12-25' },
    account,
    receipt,
  );
  assert.equal(order(verified).tracking!.at(-2)?.date, '2026-12-24');
  assert.equal(order(verified).tracking!.at(-1)?.date, '2026-12-25');
  assert.equal(
    orderHistory(d.customerOrders!.find((o) => o.id === 'co-1')!)[0].date,
    '',
  );
});

test('linked lead, quote and PO drive progress while commercial details stay internal', () => {
  let d = execute(placed(), demoAdmin, {
    type: 'create-lead',
    id: 'steel',
    demandOrderId: id,
    material: 'Steel',
    quantity: 45,
    unit: 'kg',
    plantId: 'p0',
    specifications: 'Private grade',
    days: 4,
  });
  assert.equal(order(d).status, 'Confirmed');
  d = execute(d, demoAdmin, { type: 'request-quotes', leadId: 'steel' });
  assert.equal(order(d).status, 'In Fulfillment');
  const request = d.quoteRequests![0];
  assert.equal(request.demandOrderId, undefined);
  assert.equal(scoped(d, vendor).leads![0].demandOrderId, undefined);
  d = execute(d, vendor, {
    type: 'submit-quote',
    id: request.id,
    unitRate: 70,
    days: 3,
    terms: 'Private offer',
  });
  d = execute(d, demoAdmin, {
    type: 'issue-quote-order',
    id: 'po-steel',
    requestId: request.id,
    vendorId: 'v0',
  });
  assert.match(order(d).tracking!.at(-1)!.note!, /Materials ordered/);
  d = execute(d, vendor, {
    type: 'acknowledge',
    id: 'po-steel',
    production: d.day,
    delivery: '2026-12-27',
  });
  assert.match(order(d).tracking!.at(-1)!.note!, /supplier confirmed/);
  const visible = JSON.stringify(scoped(d, account));
  assert.ok(
    !visible.includes('Private grade') && !visible.includes('Private offer'),
  );
  assert.equal(order(d).status, 'In Fulfillment');
});

test('assembly updates count completed units per product before making the whole order dispatchable', () => {
  const assembly = (
    data: Data,
    suffix: string,
    bomId: string,
    quantity: number,
    status: AssemblyOrder['status'],
  ) =>
    execute(data, demoAdmin, {
      type: 'assembly',
      record: {
        id: 'test-' + suffix,
        number: 'TEST-' + suffix,
        plantId: 'p0',
        needBy: '2026-12-30',
        bomId,
        demandOrderId: id,
        quantity,
        status,
        decisions: [],
        priority: 'Normal',
        notes: '',
      },
    });
  let d = assembly(placed(), 'x', 'bom0', 8, 'Planned');
  assert.equal(order(d).status, 'In Fulfillment');
  d = assembly(d, 'x', 'bom0', 8, 'Released');
  assert.equal(order(d).status, 'In Assembly');
  d = assembly(d, 'x', 'bom0', 8, 'Completed');
  assert.equal(assemblyProgress(d, order(d)).completed, 5);
  assert.equal(order(d).status, 'In Assembly');
  assert.throws(() => update(d, 'Ready to Dispatch'), /every ordered product/);
  d = assembly(d, 'y', 'bom1', 3, 'Completed');
  assert.equal(order(d).status, 'Ready to Dispatch');
  assert.equal(order(update(d, 'Dispatched', shipping)).status, 'Dispatched');
});
