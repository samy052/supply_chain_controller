import assert from 'node:assert/strict';
import test from 'node:test';
import { quoteTotal, scoped } from '../src/lib/calculations';
import { canAct, execute, notificationsFor } from '../src/lib/commands';
import {
  procurement,
  vendorCoordinator,
  vendorProduction,
  type Data,
  type Session,
} from '../src/lib/model';
import { canRead } from '../src/lib/navigation';
import { demoAdmin, seed } from '../src/lib/seed';

const request = {
  type: 'request-quotes',
  material: 'Steel sheets',
  quantity: 500.25,
  unit: 'kg',
  days: 7,
  plantId: 'p0',
  specifications: 'Grade 304, 2 mm',
} as const;
const reply = (id: string) => ({
  type: 'submit-quote' as const,
  id,
  unitRate: 75.25,
  days: 5,
  terms: 'Freight included',
});
const coordinator: Session = {
  userId: 'u2',
  role: vendorCoordinator,
  vendorId: 'v0',
};
const production: Session = {
  userId: 'u3',
  role: vendorProduction,
  vendorId: 'v0',
};
const buyer: Session = { userId: 'u1', role: procurement };
const notices = (d: Data, s: Session) =>
  notificationsFor(d, s).filter((n) => n.entity === 'quote-requests');

test('a request reaches every eligible vendor with independent bell and plant visibility', () => {
  const original = seed('2026-12-29');
  delete original.quoteRequests; // Workspace saved before quote requests existed.
  original.vendors[1].status = 'Approved';
  original.vendors[2].status = 'Inactive';
  original.vendors[3].status = 'Pending Approval';
  original.vendors[4].status = 'Suspended';
  const d = execute(original, demoAdmin, request);
  const r = d.quoteRequests![0];
  assert.equal(r.required, '2027-01-05');
  assert.equal(r.specifications, request.specifications);
  assert.equal(r.vendorIds.length, 7);
  assert.equal(d.orders.length, original.orders.length);
  for (const v of original.vendors) {
    const session = { ...coordinator, vendorId: v.id };
    const invited = ['Active', 'Approved'].includes(v.status);
    assert.equal(scoped(d, session).quoteRequests?.length, invited ? 1 : 0);
    const items = notices(d, session);
    assert.equal(items.length, invited ? 1 : 0);
    if (invited) {
      assert.equal(items[0].entityId, r.id);
      assert.match(items[0].description, /500.25 kg.*2027-01-05/);
    }
  }
  assert.equal(notices(d, demoAdmin).length, 0);
  assert.equal(notices(d, buyer).length, 0);
  assert.equal(notices(d, production).length, 1);
  const otherPlant = { ...coordinator, plantId: 'p1' };
  assert.equal(notices(d, otherPlant).length, 0);
  assert.equal(scoped(d, otherPlant).quoteRequests?.length, 0);
  const read = execute(d, coordinator, { type: 'read' });
  assert.deepEqual(notices(read, coordinator)[0].readBy, [coordinator.userId]);
  assert.deepEqual(
    notices(read, { ...coordinator, vendorId: 'v1' })[0].readBy,
    [],
  );
  d.vendors[2].status = 'Active';
  assert.throws(
    () => execute(d, { ...coordinator, vendorId: 'v2' }, reply(r.id)),
    /not available/,
  );
});

test('vendors see only their own quote and the admin receives all replies', () => {
  const d = execute(seed('2026-12-23'), demoAdmin, request);
  const r = d.quoteRequests![0];
  const first = execute(d, coordinator, reply(r.id));
  const other = { ...production, vendorId: 'v1' };
  assert.throws(() => execute(first, production, reply(r.id)), /already sent/);
  assert.deepEqual(scoped(first, other).quoteRequests![0].quotes, []);
  const second = execute(first, other, {
    ...reply(r.id),
    unitRate: 82,
    days: 9,
    terms: 'Private offer',
  });
  const visible = scoped(second, production);
  assert.deepEqual(visible.quoteRequests![0].vendorIds, ['v0']);
  assert.deepEqual(
    visible.quoteRequests![0].quotes.map((q) => q.vendorId),
    ['v0'],
  );
  assert.equal(JSON.stringify(visible).includes('Private offer'), false);
  assert.equal(notices(second, production).length, 1);
  assert.equal(notices(second, demoAdmin).length, 2);
  assert.equal(notices(second, demoAdmin)[0].entityId, r.id);
  assert.match(notices(second, demoAdmin)[0].title, /Precision Transmission/);
  assert.equal(scoped(second, demoAdmin).quoteRequests![0].quotes.length, 2);
  assert.equal(second.quoteRequests![0].quotes[1].delivery, '2027-01-01');
  assert.deepEqual(scoped(second, buyer).quoteRequests, []);
  assert.equal(
    JSON.stringify(scoped(second, buyer)).includes('Private offer'),
    false,
  );
  assert.equal(
    scoped(second, buyer).audit.some((a) => a.entity === 'quote-requests'),
    false,
  );
  assert.equal(notices(second, buyer).length, 0);
  assert.equal(quoteTotal(500.25, 75.25), 37643.81);
  assert.equal(quoteTotal(0.5, 2.01), 1.01);
});

test('commands enforce role, plant, quantities, rates and delivery dates', () => {
  const d = seed('2026-12-23');
  assert.equal(canRead(buyer.role, 'quote-requests'), false);
  assert.equal(canAct(demoAdmin, 'submit-quote'), false);
  for (const user of [buyer, coordinator, production])
    assert.throws(() => execute(d, user, request), /cannot perform/);
  for (const quantity of [0, -1, NaN, Infinity, 0.0001])
    assert.throws(
      () => execute(d, demoAdmin, { ...request, quantity }),
      /positive quantity/,
    );
  assert.throws(
    () => execute(d, demoAdmin, { ...request, unit: 'pieces' }),
    /whole number/,
  );
  assert.throws(
    () => execute(d, demoAdmin, { ...request, material: '  ' }),
    /material/,
  );
  assert.throws(
    () => execute(d, demoAdmin, { ...request, plantId: 'unknown' }),
    /active delivery/,
  );
  assert.throws(
    () => execute(d, { ...demoAdmin, plantId: 'p1' }, request),
    /plant workspace/,
  );
  const sent = execute(d, demoAdmin, request);
  const quote = reply(sent.quoteRequests![0].id);
  for (const days of [0.5, -1, Infinity, 1e12]) {
    assert.throws(
      () => execute(d, demoAdmin, { ...request, days }),
      /whole days/,
    );
    assert.throws(
      () => execute(sent, coordinator, { ...quote, days }),
      /whole days/,
    );
  }
  for (const unitRate of [0, -1, 1.001, NaN, Infinity])
    assert.throws(
      () => execute(sent, production, { ...quote, unitRate }),
      /positive rate/,
    );
  assert.throws(() => execute(sent, demoAdmin, quote), /cannot perform/);
  assert.throws(() => execute(sent, buyer, quote), /cannot perform/);
  assert.throws(
    () => execute(sent, { ...coordinator, plantId: 'p1' }, quote),
    /plant workspace/,
  );
  assert.throws(
    () => execute(sent, coordinator, reply('missing')),
    /not available/,
  );
  const later = execute(sent, demoAdmin, { type: 'date', days: 8 });
  assert.throws(() => execute(later, coordinator, quote), /date has passed/);
  assert.equal(later.quoteRequests![0].quotes.length, 0);
});
