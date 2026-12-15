import assert from 'node:assert/strict';
import test from 'node:test';
import { assemblyReadiness } from '../src/lib/assembly-readiness';
import { kpis } from '../src/lib/calculations';
import { execute } from '../src/lib/commands';
import { runGuided } from '../src/lib/demo';
import { dateAt, demoAdmin, seed } from '../src/lib/seed';

const day = '2026-12-11';
const walk = (steps: number) => {
  let data = seed(day);
  for (let i = 0; i < steps; i++) data = runGuided(data).data;
  return data;
};

function competingOrders(data = walk(8)) {
  const order = data.assemblies.find((item) => item.id === 'asm0')!;
  const bom = data.boms.find((item) => item.id === order.bomId)!;
  bom.items = [{ componentId: 'c4', perUnit: 1, mandatory: true }];
  order.quantity = 60;
  order.priority = 'Critical';
  data.assemblies = [
    order,
    { ...order, id: 'competing', number: 'ASO-COMPETING', priority: 'Normal' },
  ];
  return data;
}

test('competing assembly orders share usable stock and inbound supply, preserving order-specific reservations', () => {
  const data = competingOrders();
  const stock = data.stock.find(
    (item) => item.plantId === 'p0' && item.componentId === 'c4',
  )!;
  stock.opening = 30;
  const reserved = execute(data, demoAdmin, {
    type: 'reserve',
    id: 'competing',
    units: 20,
  });
  const [critical, normal] = assemblyReadiness(reserved);
  assert.equal(critical.current, 10);
  assert.equal(critical.projected, 60);
  assert.equal(normal.current, 20);
  assert.equal(normal.projected, 60);
  assert.equal(normal.components[0].reserved, 20);
  assert.equal(
    critical.components[0].incoming + normal.components[0].incoming,
    90,
  );
  stock.opening = 10;
  const shared = assemblyReadiness(data);
  assert.deepEqual(
    shared.map((row) => row.current),
    [10, 0],
  );
  assert.deepEqual(
    shared.map((row) => row.projected),
    [60, 40],
  );
  assert.equal(shared[1].components[0].projectedShortage, 20);
  assert.equal(kpis(data).readiness, 8);
});

test('optional materials do not claim supply required by another assembly order', () => {
  const data = competingOrders();
  const [first, second] = data.assemblies;
  const bom = data.boms.find((item) => item.id === first.bomId)!;
  data.boms.push({
    ...bom,
    id: 'optional-bom',
    items: bom.items.map((line) => ({ ...line, mandatory: false })),
  });
  first.bomId = 'optional-bom';
  const rows = assemblyReadiness(data);
  assert.equal(rows[0].missingBom, true);
  assert.equal(rows[1].order.id, second.id);
  assert.equal(rows[1].projected, 60);
});

test('stock is allocated to complete builds before covering partial material demand', () => {
  const data = competingOrders();
  const [first] = data.assemblies;
  const bom = data.boms.find((item) => item.id === first.bomId)!;
  data.boms.push({
    ...bom,
    id: 'blocked-bom',
    items: [
      ...bom.items,
      { componentId: 'missing', perUnit: 1, mandatory: true },
    ],
  });
  first.bomId = 'blocked-bom';
  const stock = data.stock.find(
    (item) => item.plantId === 'p0' && item.componentId === 'c4',
  )!;
  stock.opening = 60;
  const rows = assemblyReadiness(data);
  assert.deepEqual(
    rows.map((row) => row.current),
    [0, 60],
  );
  assert.deepEqual(
    rows.map((row) => row.projected),
    [0, 60],
  );
});

test('readiness derives stage and shortage changes through production, quality, dispatch, ETA and receipt', () => {
  const steered = (step: number) =>
    assemblyReadiness(walk(step)).find((row) => row.order.id === 'asm0')!;
  const steering = (step: number) =>
    steered(step).components.find((item) => item.componentId === 'c4')!;
  assert.equal(steering(3).production - steering(2).production, 60);
  assert.equal(steering(4).production, steering(2).production);
  assert.equal(steering(5).approved, 90);
  assert.equal(steering(6).approved, 0);
  assert.equal(steering(7).ready, 90);
  assert.equal(steering(8).transit, 90);
  assert.equal(steering(8).ready, 0);
  assert.equal(steered(8).projected, 90);
  assert.equal(steered(9).projected, 0);
  assert.ok(
    steering(9).causes.some(
      (cause) =>
        cause.type === 'ETA beyond need-by' &&
        cause.shipmentId === 'guided-shipment',
    ),
  );
  assert.ok(
    steering(10).causes.some((cause) => cause.type === 'Goods receipt pending'),
  );
  assert.equal(steered(11).current, 80);
  assert.equal(steering(11).incoming, 0);
});

test('what-if combines quantity, date, extra stock, hypothetical inbound and ETA without changing live data', () => {
  const data = walk(9);
  const snapshot = structuredClone(data);
  const scenario = assemblyReadiness(data, {
    orderId: 'asm0',
    quantity: 95,
    needBy: dateAt(day, 3),
    componentId: 'c4',
    extraStock: 3,
    extraIncoming: 2,
    arrival: dateAt(day, 3),
    shipmentId: 'guided-shipment',
    eta: dateAt(day, 2),
  }).find((row) => row.order.id === 'asm0')!;
  assert.equal(scenario.current, 3);
  assert.equal(scenario.projected, 95);
  assert.equal(scenario.blocked, 92);
  assert.equal(scenario.projectedRate, 100);
  assert.equal(
    scenario.components.find((item) => item.componentId === 'c4')!
      .projectedShortage,
    0,
  );
  assert.deepEqual(data, snapshot);
  const note =
    'Simulated revised shipment ETA and a three-unit stock increase.';
  const saved = execute(data, demoAdmin, {
    type: 'decision',
    id: 'asm0',
    label: 'Assembly readiness simulation',
    note,
  });
  assert.equal(
    saved.assemblies.find((order) => order.id === 'asm0')!.decisions.at(-1)
      ?.note,
    note,
  );
  assert.deepEqual(saved.shipments, data.shipments);
  assert.deepEqual(saved.stock, data.stock);
});
