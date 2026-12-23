import assert from 'node:assert/strict';
import test from 'node:test';
import {
  kpis,
  pipeline,
  quotePending,
  quoteTotal,
  scoped,
} from '../src/lib/calculations';
import { execute, notificationsFor } from '../src/lib/commands';
import {
  vendorCoordinator,
  vendorProduction,
  type Data,
  type Session,
} from '../src/lib/model';
import { demoAdmin, seed } from '../src/lib/seed';
import { leadProgress, restoreLeads } from '../src/lib/sourcing';

const lead = {
  type: 'create-lead',
  id: 'lead-steel',
  material: 'Steel sheets',
  quantity: 500.25,
  unit: 'kg',
  days: 7,
  plantId: 'p0',
  specifications: 'Grade 304, 2 mm',
} as const;
const publish = { type: 'request-quotes', leadId: lead.id } as const;
const first: Session = {
  userId: 'u2',
  role: vendorCoordinator,
  vendorId: 'v0',
};
const second: Session = {
  userId: 'u3',
  role: vendorProduction,
  vendorId: 'v1',
};
const later = { ...first, vendorId: 'v2' };
const initial = () => execute(seed('2026-12-23'), demoAdmin, lead);
const stage = (data: Data) => leadProgress(data, data.leads![0]).status;
const reply = (id: string) => ({
  type: 'submit-quote' as const,
  id,
  unitRate: 75.25,
  days: 5,
  terms: 'Freight included',
});
const award = (requestId: string) => ({
  type: 'issue-quote-order' as const,
  requestId,
  vendorId: 'v1',
  id: 'po-steel',
});

test('saving a lead is private until the admin invites vendors once', () => {
  const d = initial();
  assert.equal(stage(d), 'New lead');
  assert.equal(d.leads![0].number, 'LEAD-1001');
  assert.equal(d.quoteRequests?.length, 0);
  assert.equal(scoped(d, first).leads?.length, 0);
  assert.equal(
    notificationsFor(d, first).some((n) => n.entity === 'quote-requests'),
    false,
  );
  assert.throws(() => execute(d, first, lead), /cannot perform/);
  assert.throws(() => execute(d, first, publish), /cannot perform/);
  assert.throws(
    () => execute(d, demoAdmin, { ...publish, leadId: 'unknown' }),
    /not found/,
  );
  assert.throws(
    () => execute(d, { ...demoAdmin, plantId: 'p1' }, publish),
    /plant workspace/,
  );
  assert.throws(
    () => execute({ ...d, day: '2026-12-31' }, demoAdmin, publish),
    /current delivery/,
  );
  const shared = execute({ ...d, day: '2026-12-25' }, demoAdmin, publish);
  const request = shared.quoteRequests![0];
  assert.equal(stage(shared), 'Awaiting quotes');
  assert.equal(request.leadId, lead.id);
  assert.equal(request.date, '2026-12-25');
  assert.equal(request.required, '2026-12-30');
  assert.equal(shared.orders.length, d.orders.length);
  assert.deepEqual(scoped(shared, first).leads, d.leads);
  assert.deepEqual(scoped(shared, { ...second, plantId: 'p1' }).leads, []);
  assert.equal(
    notificationsFor(shared, second).filter((n) => n.entityId === request.id)
      .length,
    1,
  );
  assert.throws(() => execute(shared, demoAdmin, publish), /already requested/);
});

test('only a submitted quote can become the single issued PO for its lead', () => {
  const d = execute(initial(), demoAdmin, publish);
  const id = d.quoteRequests![0].id;
  const issue = award(id);
  const one = execute(d, first, reply(id));
  assert.throws(() => execute(one, demoAdmin, issue), /submitted vendor quote/);
  const two = execute(one, second, {
    ...reply(id),
    unitRate: 70,
    days: 9,
    terms: 'Excluding taxes',
  });
  assert.equal(stage(two), 'Quoted');
  assert.equal(two.orders.length, d.orders.length);
  assert.throws(() => execute(two, second, issue), /cannot perform/);
  assert.throws(
    () => execute(two, { ...demoAdmin, plantId: 'p1' }, issue),
    /plant workspace/,
  );
  assert.throws(
    () => execute({ ...two, day: '2027-01-02' }, demoAdmin, issue),
    /date has passed/,
  );
  const inactive = structuredClone(two);
  inactive.vendors[1].status = 'Suspended';
  assert.throws(() => execute(inactive, demoAdmin, issue), /active vendor/);
  const issued = execute(two, demoAdmin, issue);
  assert.equal(stage(issued), 'PO issued');
  assert.equal(issued.orders.length, d.orders.length + 1);
  const po = issued.orders[0];
  assert.equal(po.status, 'Issued');
  assert.equal(po.vendorId, second.vendorId);
  assert.equal(po.plantId, lead.plantId);
  assert.equal(po.notes, lead.specifications);
  assert.equal(po.required, '2027-01-01');
  assert.equal(po.items[0].quantity, 500.25);
  assert.equal(po.items[0].required, po.required);
  assert.deepEqual(po.quotation, {
    leadId: lead.id,
    leadNumber: 'LEAD-1001',
    requestId: id,
    requestNumber: 'RFQ-1001',
    quoteNumber: 'QT-1001-02',
    material: lead.material,
    unit: lead.unit,
    unitRate: 70,
    terms: 'Excluding taxes',
    delivery: po.required,
  });
  assert.equal(
    quoteTotal(po.items[0].quantity, po.quotation!.unitRate),
    35017.5,
  );
  const notified = (s: Session) =>
    notificationsFor(issued, s).some((n) => n.entityId === po.id);
  assert.equal(notified(second), true);
  assert.equal(notified(first), false);
  assert.equal(stage(scoped(issued, second)), 'PO issued');
  assert.equal(stage(scoped(issued, first)), 'Closed');
  assert.equal(
    JSON.stringify(scoped(issued, first)).includes('Excluding taxes'),
    false,
  );
  assert.equal(
    scoped(issued, first).orders.some((p) => p.id === po.id),
    false,
  );
  assert.equal(
    quotePending(scoped(issued, later).quoteRequests![0], issued.day),
    false,
  );
  assert.throws(() => execute(issued, later, reply(id)), /already been issued/);
  assert.throws(
    () =>
      execute(issued, demoAdmin, { ...issue, id: 'second-po', vendorId: 'v0' }),
    /already been issued/,
  );
  assert.throws(
    () =>
      execute(issued, demoAdmin, {
        type: 'order',
        record: { ...po, quotation: undefined },
      }),
    /fixed/,
  );
  const acknowledged = execute(
    issued,
    { ...first, vendorId: second.vendorId },
    {
      type: 'acknowledge',
      id: po.id,
      production: '2026-12-28',
      delivery: po.required,
    },
  );
  assert.equal(acknowledged.orders[0].status, 'Acknowledged');
  assert.deepEqual(acknowledged.orders[0].quotation, po.quotation);
});

test('material orders count as POs without mixing kilograms into component quantities', () => {
  const shared = execute(initial(), demoAdmin, publish);
  const request = shared.quoteRequests![0];
  const quoted = execute(shared, second, reply(request.id));
  const issued = execute(quoted, demoAdmin, award(request.id));
  const before = pipeline(quoted)[0];
  const after = pipeline(issued)[0];
  assert.equal(after.orders, before.orders + 1);
  assert.equal(after.quantity, before.quantity);
  assert.equal(kpis(issued).outstanding, kpis(quoted).outstanding);
});

test('older workspaces retain offers and gain a linked lead without duplicate invites', () => {
  const d = execute(initial(), demoAdmin, publish);
  const id = d.quoteRequests![0].id;
  const legacy = execute(d, second, reply(id));
  delete legacy.leads;
  Reflect.deleteProperty(legacy.quoteRequests![0], 'leadId');
  Reflect.deleteProperty(legacy.quoteRequests![0].quotes[0], 'number');
  const restored = restoreLeads(legacy);
  assert.deepEqual(restoreLeads(restored), restored);
  assert.equal(restored.leads!.length, 1);
  assert.equal(restored.quoteRequests![0].leadId, restored.leads![0].id);
  assert.equal(restored.quoteRequests![0].quotes[0].number, 'QT-1001-01');
  assert.deepEqual(restored.notifications, legacy.notifications);
  assert.equal(stage(execute(restored, demoAdmin, award(id))), 'PO issued');
});
