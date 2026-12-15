import { execute, uid } from './commands';
import { fulfillment } from './calculations';
import {
  logistics,
  management,
  planner,
  procurement,
  qualityTeam,
  vendorCoordinator,
  vendorProduction,
  warehouse,
  type Data,
  type Session,
} from './model';
import { dateAt } from './seed';
import { assemblyReadiness } from './assembly-readiness';

export const guided = [
  {
    title: 'Convert customer demand into a steering PO',
    role: procurement,
    page: 'customer-orders',
    description:
      'Capture a 100-vehicle order for Pune, turn the BOM steering shortage into a linked draft PO, and issue it to Prime Steering Solutions.',
  },
  {
    title: 'Acknowledge and commit delivery',
    role: vendorCoordinator,
    page: 'purchase-orders',
    description:
      'Acknowledge the assigned order and record the initial production and delivery commitments.',
  },
  {
    title: 'Start production',
    role: vendorProduction,
    page: 'production',
    description:
      'Create the batch, receive and clear raw material QC, and record the first production update.',
  },
  {
    title: 'Complete batch and request inspection',
    role: vendorProduction,
    page: 'production',
    description:
      'Complete all 100 units and submit the batch to quality inspection.',
  },
  {
    title: 'Inspect and release accepted units',
    role: qualityTeam,
    page: 'quality',
    description:
      'Inspect 100 units, accept 90, reject 10, and release the accepted quantity.',
  },
  {
    title: 'Confirm packaging and labeling',
    role: vendorCoordinator,
    page: 'finished-goods',
    description:
      'Confirm packaging, labeling, and dispatch authorization for the released units.',
  },
  {
    title: 'Create a 90-unit shipment',
    role: vendorCoordinator,
    page: 'dispatch',
    description: 'Reserve the full released quantity for delivery to Pune.',
  },
  {
    title: 'Confirm pickup and dispatch',
    role: logistics,
    page: 'shipments',
    description:
      'Schedule carrier pickup, confirm dispatch, and advance to the first transit update.',
  },
  {
    title: 'Report a delay beyond need-by',
    role: logistics,
    page: 'shipments',
    description:
      'Revise the ETA beyond the assembly need-by date and inspect the critical alert.',
  },
  {
    title: 'Confirm plant arrival',
    role: logistics,
    page: 'shipments',
    description:
      'Advance the truck to the receiving plant and record delivery.',
  },
  {
    title: 'Record a partial goods receipt',
    role: warehouse,
    page: 'goods-receipts',
    description:
      'Receive 85 units, accept 80, quarantine five damaged units, and leave five short against the shipment.',
  },
  {
    title: 'Verify assembly readiness',
    role: planner,
    page: 'assembly-readiness',
    description:
      'Verify the purchase order shows 80 received and 20 outstanding. Record the resulting assembly plan.',
  },
  {
    title: 'Review executive results',
    role: management,
    page: 'dashboard',
    description: 'Review the dashboard and scorecards with management access.',
  },
];
const ids = {
  demand: 'guided-demand',
  material: 'guided-material',
  order: 'guided-po',
  line: 'guided-line',
  batch: 'guided-batch',
  shipment: 'guided-shipment',
  shipmentItem: 'guided-shipment-item',
  receipt: 'guided-receipt',
};
export function demoRecord(d: Data, page: string) {
  if (page === 'customer-orders') return ids.demand;
  if (page === 'purchase-orders') return ids.order;
  if (page === 'production' || page === 'finished-goods') return ids.batch;
  if (page === 'quality')
    return d.inspections.find((q) => q.batchId === ids.batch)?.id;
  if (page === 'dispatch' || page === 'shipments') return ids.shipment;
  if (page === 'goods-receipts') return ids.receipt;
  if (page === 'assembly-readiness') return 'asm0';
}
export function runGuided(original: Data): { data: Data; session: Session } {
  const step = original.demoStep;
  const next = guided[step];
  if (!next)
    throw new Error(
      'The walkthrough is complete. Reset demo data to replay the baseline.',
    );
  const user = original.users.find(
    (u) =>
      u.active &&
      u.role === next.role &&
      (![vendorCoordinator, vendorProduction].some((r) => r === next.role) ||
        u.vendorIds.includes('v4')),
  );
  if (!user)
    throw new Error(
      'Activate a demo user for ' +
        next.role +
        ' and the required vendor assignment.',
    );
  const session = {
    role: next.role,
    userId: user.id,
    vendorId:
      next.role === vendorCoordinator || next.role === vendorProduction
        ? 'v4'
        : undefined,
  };
  let data = original;
  const apply = (
    command: Parameters<typeof execute>[2],
    actor: Session = session,
  ) => {
    data = execute(data, actor, command);
  };
  const day = data.day;
  const eta = dateAt(day, 2);
  const batch = () => data.batches.find((b) => b.id === ids.batch)!;
  const tracking = () =>
    apply({ type: 'track', id: ids.shipment, action: 'next' });
  switch (step) {
    case 0: {
      const assembly = data.assemblies.find((order) => order.id === 'asm0');
      const productId = data.boms.find(
        (bom) => bom.id === assembly?.bomId,
      )?.productId;
      if (!productId)
        throw new Error(
          'Restore the Pune assembly BOM before running the demo.',
        );
      apply({
        type: 'demand',
        record: {
          id: ids.demand,
          number: 'ORD-' + day.slice(0, 4) + '-X100',
          type: 'Customer Order',
          customer: 'Pune 100-vehicle demonstration',
          plantId: 'p0',
          productId,
          quantity: 100,
          items: [{ productId, quantity: 100 }],
          orderDate: day,
          targetDate: dateAt(day, 4),
          priority: 'Urgent',
          status: 'Confirmed',
        },
      });
      apply({
        type: 'order',
        record: {
          id: ids.order,
          number: 'PO-' + day.slice(0, 4) + '-X100',
          date: day,
          required: dateAt(day, 3),
          vendorId: 'v4',
          plantId: 'p0',
          priority: 'Critical',
          status: 'Draft',
          notes: '100-vehicle steering recovery order.',
          revisions: [],
          items: [
            {
              id: ids.line,
              componentId: 'c4',
              demandOrderId: ids.demand,
              quantity: 100,
              required: dateAt(day, 3),
              schedules: [{ date: dateAt(day, 3), quantity: 100 }],
            },
          ],
        },
      });
      apply({ type: 'order-status', id: ids.order, status: 'Issued' });
      break;
    }
    case 1:
      apply({
        type: 'acknowledge',
        id: ids.order,
        production: day,
        delivery: eta,
      });
      break;
    case 2: {
      const inspector = data.users.find(
        (user) => user.active && user.role === qualityTeam,
      );
      if (!inspector)
        throw new Error(
          'Activate a Quality Team demo user to approve the material lot.',
        );
      apply({
        type: 'batch',
        record: {
          id: ids.batch,
          number: 'BAT-X100',
          orderId: ids.order,
          itemId: ids.line,
          planned: 100,
          produced: 0,
          rejected: 0,
          rework: 0,
          milestone: 'm3',
          plannedStart: day,
          plannedEnd: day,
          expected: day,
          delay: '',
          updated: day,
          updatedBy: session.userId,
          updates: [],
          documents: [],
        },
        note: 'Batch created for the steering recovery run.',
      });
      apply({
        type: 'raw-material',
        record: {
          id: ids.material,
          batchNo: 'RM-B-X100',
          materialCode: 'RM-STL-X100',
          materialName: 'Steering-grade steel',
          category: 'Ferrous Metals',
          vendorId: 'v4',
          componentId: 'c4',
          productionBatchId: ids.batch,
          unit: 'kg',
          required: 200,
          procured: 200,
          available: 0,
          reserved: 0,
          consumed: 0,
          rejected: 0,
          qualityStatus: 'Pending',
          receivedDate: day,
        },
      });
      apply(
        { type: 'raw-material-quality', id: ids.material, status: 'Passed' },
        {
          role: qualityTeam,
          userId: inspector.id,
        },
      );
      apply({ type: 'raw-material-consume', id: ids.material, quantity: 80 });
      apply({
        type: 'batch',
        record: { ...batch(), produced: 40, milestone: 'm5' },
        note: 'QC-cleared steering run started.',
      });
      break;
    }
    case 3:
      if (data.rawMaterials?.some((lot) => lot.id === ids.material)) {
        apply({
          type: 'raw-material-consume',
          id: ids.material,
          quantity: 120,
        });
      }
      apply({
        type: 'batch',
        record: { ...batch(), produced: 100, milestone: 'm6' },
        note: 'All 100 units completed.',
      });
      apply({ type: 'request', batchId: ids.batch });
      break;
    case 4: {
      const q = data.inspections.find((q) => q.batchId === ids.batch)!;
      apply({
        type: 'inspect',
        record: {
          ...q,
          inspected: 100,
          accepted: 90,
          rejected: 10,
          defect: 'Torque exceeds tolerance',
          notes: 'Isolate the rejected units and release the accepted units.',
          status: 'Passed',
        },
      });
      apply({ type: 'release', id: q.id, quantity: 90 });
      break;
    }
    case 5:
      apply({
        type: 'finish',
        record: {
          batchId: ids.batch,
          packed: true,
          labeled: true,
          authorized: true,
          hold: '',
        },
      });
      break;
    case 6:
      apply({
        type: 'ship',
        record: {
          id: ids.shipment,
          number: 'SHP-X100',
          vendorId: 'v4',
          plantId: 'p0',
          transporterId: 't0',
          source: 'Prime Steering · Pune',
          vehicle: 'MH 12 QX 4832',
          driver: 'Anil Kumar',
          phone: '+91 90000 71234',
          tracking: 'TRK-X100',
          pickup: day,
          dispatch: day,
          eta,
          originalEta: eta,
          delay: '',
          packages: 9,
          remarks: 'Priority steering assembly delivery',
          status: 'Planned',
          items: [{ id: ids.shipmentItem, batchId: ids.batch, quantity: 90 }],
          events: [],
          documents: [],
        },
      });
      break;
    case 7:
      tracking();
      tracking();
      tracking();
      tracking();
      apply({
        type: 'track',
        id: ids.shipment,
        action: 'checkpoint',
        location: 'Pune industrial corridor',
        reason: 'Carrier location confirmed',
      });
      break;
    case 8:
      apply({
        type: 'track',
        id: ids.shipment,
        action: 'delay',
        eta: [
          dateAt(day, 7),
          dateAt(
            data.assemblies.find((a) => a.id === 'asm0')?.needBy ?? day,
            1,
          ),
        ]
          .sort()
          .at(-1)!,
        reason: 'Road closure on the inbound route',
        severity: 'Critical',
      });
      break;
    case 9:
      tracking();
      tracking();
      break;
    case 10:
      apply({
        type: 'receipt',
        record: {
          id: ids.receipt,
          number: 'GRN-X100',
          shipmentId: ids.shipment,
          date: day,
          user: session.userId,
          notes: 'Partial receipt. Five units damaged in transit.',
          proof: 'Pune receiving dock confirmation',
          items: [
            {
              shipmentItemId: ids.shipmentItem,
              physical: 85,
              accepted: 80,
              damaged: 5,
              rejected: 0,
              excessApproved: 0,
            },
          ],
        },
      });
      break;
    case 11: {
      const order = data.orders.find((p) => p.id === ids.order)!;
      const a = data.assemblies.find((a) => a.id === 'asm0')!;
      const result = fulfillment(data, order);
      if (data.customerOrders?.some((demand) => demand.id === ids.demand)) {
        apply({
          type: 'assembly',
          record: { ...a, demandOrderId: ids.demand },
        });
      }
      const capacity = assemblyReadiness(data).find(
        (item) => item.order.id === a.id,
      );
      apply({
        type: 'decision',
        id: a.id,
        label: 'Record shortage mitigation plan',
        note:
          result.received +
          ' accepted, ' +
          result.outstanding +
          ' still outstanding. Current capacity ' +
          (capacity?.current ?? 0) +
          ' vehicles. Plan a follow-up for the remaining steering assemblies.',
      });
      break;
    }
  }
  return {
    data: {
      ...data,
      demoStep: step + 1,
      audit:
        step === 12
          ? [
              {
                id: uid(),
                entity: 'demo',
                entityId: 'guided',
                action: 'Guided demo reviewed',
                before: 12,
                after: 13,
                user: session.userId,
                role: session.role,
                date: day,
                description:
                  'Management review of the 100-vehicle assembly demonstration.',
              },
              ...data.audit,
            ]
          : data.audit,
    },
    session,
  };
}
