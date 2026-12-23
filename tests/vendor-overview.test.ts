import test from 'node:test';
import assert from 'node:assert/strict';
import { materialBalances, scoped } from '../src/lib/calculations';
import { execute } from '../src/lib/commands';
import {
  vendorCoordinator,
  vendorProduction,
  type Session,
} from '../src/lib/model';
import { demoAdmin, seed } from '../src/lib/seed';
import { vendorOverview } from '../src/lib/vendor-overview';

const vendor: Session = {
  role: vendorCoordinator,
  userId: 'u2',
  vendorId: 'v0',
};

test('stock keeps units separate, excludes holds and preserves recorded balances', () => {
  const data = seed('2026-12-23');
  const { balances } = vendorOverview(scoped(data, vendor));
  assert.deepEqual(balances, [
    { unit: 'kg', available: 2100, consumed: 1350, held: 0 },
    { unit: 'tonnes', available: 6, consumed: 4, held: 0 },
  ]);
  const lot = data.rawMaterials![0];
  const mixed = materialBalances([
    { ...lot, available: 0.1, consumed: 0.2 },
    { ...lot, available: 0.2, consumed: 0.1 },
    { ...lot, available: 125, consumed: 0, qualityStatus: 'Pending' },
    { ...lot, available: 100, consumed: 0, qualityStatus: 'Failed' },
    { ...lot, available: 10, consumed: 0, unit: 'litres' },
  ]);
  assert.deepEqual(mixed, [
    { unit: 'kg', available: 0.3, consumed: 0.3, held: 225 },
    { unit: 'litres', available: 10, consumed: 0, held: 0 },
  ]);
  const updated = execute(
    data,
    { role: vendorProduction, vendorId: 'v0', userId: 'u3' },
    { type: 'raw-material-consume', id: lot.id, quantity: 0.25 },
  );
  assert.equal(
    vendorOverview(scoped(updated, vendor)).balances[0].available,
    2099.75,
  );
  assert.deepEqual(
    vendorOverview(scoped(data, { ...vendor, vendorId: 'v5' })).balances,
    [],
  );
});

test('dashboard separates pending requests, replies and expired requests for each vendor and plant', () => {
  const request = {
    type: 'request-quotes',
    material: 'Steel',
    quantity: 500,
    unit: 'kg',
    days: 7,
    plantId: 'p0',
    specifications: '',
  } as const;
  const first = execute(seed('2026-12-23'), demoAdmin, request);
  const sent = execute(first, vendor, {
    type: 'submit-quote',
    id: first.quoteRequests![0].id,
    unitRate: 80,
    days: 3,
    terms: '',
  });
  const second = execute(sent, demoAdmin, {
    ...request,
    material: 'Copper',
    days: 0,
    plantId: 'p1',
  });
  const view = vendorOverview(scoped(second, vendor));
  assert.deepEqual(
    view.pending.map((r) => r.material),
    ['Copper'],
  );
  assert.equal(view.sent, 1);
  assert.equal(
    vendorOverview(scoped(second, { ...vendor, plantId: 'p0' })).pending.length,
    0,
  );
  const other = vendorOverview(scoped(second, { ...vendor, vendorId: 'v2' }));
  assert.equal(other.pending.length, 2);
  assert.equal(other.sent, 0);
  const nextDay = execute(second, demoAdmin, { type: 'date', days: 1 });
  assert.equal(vendorOverview(scoped(nextDay, vendor)).pending.length, 0);
});

test('orders and batches reflect the account, delivery dates and plant filter', () => {
  const data = seed('2026-12-23');
  const overview = vendorOverview(scoped(data, vendor));
  assert.equal(overview.overdue, 1);
  assert.equal(overview.orders[0].due, '2026-12-17');
  assert.equal(overview.orders[0].outstanding, 325);
  assert.ok(
    overview.production.every((b) => b.produced < b.planned && !b.actualEnd),
  );
  assert.deepEqual(overview.ready, [100, 125]);
  const plant = vendorOverview(scoped(data, { ...vendor, plantId: 'p1' }));
  assert.ok(
    plant.orders.length &&
      plant.orders.every(({ order }) => order.plantId === 'p1'),
  );
  assert.equal(plant.overdue, 0);
  assert.equal(plant.ready.length, 0);
  const other = vendorOverview(
    scoped(data, { role: vendorProduction, userId: 'u3', vendorId: 'v3' }),
  );
  assert.equal(other.inspections, 3);
  assert.equal(other.balances[0].available, 0);
  assert.equal(other.balances[0].held, 120);
  assert.ok(!other.orders.some(({ order }) => order.id === 'po3'));
});
