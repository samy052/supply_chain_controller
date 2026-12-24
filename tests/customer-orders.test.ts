import assert from 'node:assert/strict';
import test from 'node:test';
import { demandRequirements, scoped } from '../src/lib/calculations';
import {
  canAct,
  execute,
  notificationsFor,
  refreshRisks,
  type Command,
} from '../src/lib/commands';
import {
  customer,
  procurement,
  vendorCoordinator,
  type Session,
} from '../src/lib/model';
import { canRead } from '../src/lib/navigation';
import { demoAdmin, seed, withCustomerAccounts } from '../src/lib/seed';

const first: Session = { role: customer, userId: 'u9' };
const other: Session = { role: customer, userId: 'u10' };
const buyer: Session = { role: procurement, userId: 'u1' };
const vendor: Session = {
  role: vendorCoordinator,
  userId: 'u2',
  vendorId: 'v0',
};
const day = '2026-12-24';
const place = {
  type: 'place-order',
  id: 'customer-first',
  plantId: 'p1',
  priority: 'High',
  targetDate: '2027-01-03',
  items: [
    { productId: 'product0', quantity: 5000 },
    { productId: 'product1', quantity: 9 },
  ],
} satisfies Command;

test('a customer order creates confirmed demand and reaches the admin before any shortage alerts', () => {
  const original = refreshRisks(seed(day));
  const data = execute(original, first, place);
  const order = scoped(data, demoAdmin).customerOrders![0];
  assert.equal(order.customerId, first.userId);
  assert.equal(order.customer, 'Bharat Mobility Fleet Ltd.');
  assert.equal(order.number, 'ORD-2026-106');
  assert.equal(order.type, 'Customer Order');
  assert.equal(order.status, 'Confirmed');
  assert.equal(order.orderDate, day);
  assert.equal(order.quantity, 5009);
  assert.deepEqual(order.items, place.items);
  assert.equal(order.priority, place.priority);
  assert.equal(order.targetDate, place.targetDate);
  assert.equal(order.plantId, place.plantId);
  assert.ok(
    demandRequirements(data, order).components.some((c) => c.toSource > 0),
  );
  assert.equal(data.orders.length, original.orders.length);
  assert.equal(data.leads?.length, original.leads?.length);
  assert.equal(data.audit[0].user, first.userId);
  const notice = notificationsFor(data, demoAdmin)[0];
  assert.equal(notice.title, 'New customer order · ' + order.number);
  assert.equal(notice.entity, 'customer-orders');
  assert.equal(notice.entityId, order.id);
  assert.match(
    notice.description,
    /Bharat Mobility Fleet Ltd.*5009 units.*2027-01-03/,
  );
  for (const session of [
    first,
    other,
    buyer,
    vendor,
    { ...demoAdmin, plantId: 'p0' },
  ])
    assert.equal(
      notificationsFor(data, session).some((n) => n.id === notice.id),
      false,
    );
  assert.equal(scoped(data, first).customerOrders![0].id, order.id);
  assert.equal(
    scoped(data, { ...first, plantId: 'p0' }).customerOrders!.some(
      (o) => o.id === order.id,
    ),
    false,
  );
  assert.throws(() => execute(data, first, place), /unique/);
  const second = execute(data, other, { ...place, id: 'customer-second' });
  assert.equal(second.customerOrders![0].number, 'ORD-2026-107');
  assert.equal(second.customerOrders![0].customer, 'Deccan Commercial Motors');
  assert.equal(scoped(second, first).customerOrders![0].id, place.id);
});

test('customer access follows the signed-in account and excludes internal workspaces', () => {
  const d = seed(day);
  const attempt = {
    ...place,
    customerId: other.userId,
    customer: 'Different company',
    number: 'fake',
    status: 'Dispatched',
  };
  const data = execute(d, first, attempt);
  const own = scoped(data, first);
  const visible = scoped(data, other);
  assert.deepEqual(
    own.customerOrders?.map((o) => o.id),
    [place.id, 'co-1'],
  );
  assert.deepEqual(
    visible.customerOrders?.map((o) => o.id),
    ['co-3'],
  );
  assert.equal(own.customerOrders![0].status, 'Confirmed');
  assert.equal(own.customerOrders![0].customerId, first.userId);
  assert.equal(own.customerOrders![0].customer, 'Bharat Mobility Fleet Ltd.');
  assert.equal(visible.users.length, 1);
  assert.equal(JSON.stringify(visible).includes(place.id), false);
  for (const key of [
    'orders',
    'vendors',
    'leads',
    'quoteRequests',
    'boms',
    'stock',
    'notifications',
    'audit',
    'rawMaterials',
  ] as const)
    assert.deepEqual(own[key], []);
  assert.ok(
    canRead(customer, 'dashboard') &&
      canRead(customer, 'customer-orders') &&
      canRead(customer, 'notifications'),
  );
  for (const page of [
    'purchase-orders',
    'leads',
    'quote-requests',
    'vendors',
    'users',
    'demo',
    'ask-ai',
  ])
    assert.equal(canRead(customer, page), false);
  for (const user of [vendor, buyer, demoAdmin])
    assert.equal(canAct(user, 'place-order'), false);
  assert.throws(
    () => execute(d, first, { type: 'demand', record: d.customerOrders![1] }),
    /cannot perform/,
  );
  assert.throws(
    () => execute(d, first, { type: 'order', record: d.orders[0] }),
    /cannot perform/,
  );
});

test('customer orders validate the full cart, delivery date and plant before saving', () => {
  const d = seed(day);
  for (const quantity of [0, -1, 1.25, NaN, Number.MAX_SAFE_INTEGER])
    assert.throws(
      () =>
        execute(d, first, {
          ...place,
          items: [place.items[0], { productId: 'product1', quantity }],
        }),
      /whole/,
    );
  assert.throws(
    () => execute(d, first, { ...place, items: [] }),
    /at least one/,
  );
  assert.throws(
    () => execute(d, first, { ...place, targetDate: '2026-12-23' }),
    /target date/,
  );
  assert.throws(
    () => execute(d, first, { ...place, plantId: 'unknown' }),
    /active plant/,
  );
  assert.throws(
    () => execute(d, { ...first, plantId: 'p0' }, place),
    /plant workspace/,
  );
  d.products[1].active = false;
  assert.throws(() => execute(d, first, place), /products/);
  d.users.find((u) => u.id === first.userId)!.active = false;
  assert.throws(() => execute(d, first, place), /active demo account/);
  assert.equal(d.customerOrders?.length, 5);
});

test('restoring customers never infers ownership from company name alone', () => {
  const d = seed(day);
  const order = {
    ...d.customerOrders![0],
    id: 'legacy',
    customerId: undefined,
  };
  d.customerOrders!.push(order);
  const restored = withCustomerAccounts(d);
  assert.deepEqual(restored, d);
  assert.deepEqual(
    scoped(restored, first).customerOrders?.map((o) => o.id),
    ['co-1'],
  );
});
