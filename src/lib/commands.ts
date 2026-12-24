import {
  allocated,
  activeDemand,
  age,
  batchLink,
  customerOrderLines,
  demandRequirements,
  departed,
  dispatchAvailable,
  exceptions,
  fulfillment,
  hasRawMaterialHold,
  inspectable,
  physical,
  productionEligible,
  quoteDeliveryDate,
  quoteRecipients,
  quoteTotal,
  rawMaterialProduction,
  readableNotification,
  readiness,
  receiptLines,
  sum,
} from './calculations';
import {
  admin,
  customer,
  logistics,
  qualityTeam,
  quoteUnits,
  vendorCoordinator,
  type AssemblyOrder,
  type AuditLog,
  type BillOfMaterials,
  type Component,
  type CustomerOrder,
  type CustomerOrderLine,
  type OrderStage,
  type OrderUpdate,
  type Data,
  type DocumentFile,
  type FinishedGoodsRecord,
  type GoodsReceipt,
  type IntegrationConfig,
  type Lead,
  type Plant,
  type Product,
  type ProductionBatch,
  type PurchaseOrder,
  type QualityInspection,
  type QuoteRequest,
  type RawMaterialBatch,
  type Session,
  type Settings,
  type Severity,
  type Shipment,
  type ShipmentStatus,
  type Transporter,
  type User,
  type Vendor,
} from './model';
import { canRead, canWrite, isVendor, type Permission } from './navigation';
import { dateAt, scenarioData, seed } from './seed';
import { nextCode, quoteNumber } from './sourcing';
import {
  assemblyProgress,
  isOutbound,
  nextOrderStage,
  orderHistory,
  orderTime,
} from './order-tracking';

type Master =
  | { kind: 'vendors'; record: Vendor }
  | { kind: 'plants'; record: Plant }
  | { kind: 'components'; record: Component }
  | { kind: 'users'; record: User }
  | { kind: 'products'; record: Product }
  | { kind: 'transporters'; record: Transporter };
export type Command =
  | ({ type: 'master' } & Master)
  | { type: 'request-quotes'; leadId: string }
  | {
      type: 'issue-quote-order';
      requestId: string;
      vendorId: string;
      id: string;
    }
  | {
      type: 'create-lead' | 'request-quotes';
      demandOrderId?: string;
      id?: string;
      material: string;
      quantity: number;
      unit: QuoteRequest['unit'];
      plantId: string;
      days: number;
      specifications: string;
    }
  | {
      type: 'submit-quote';
      id: string;
      unitRate: number;
      days: number;
      terms: string;
    }
  | { type: 'order'; record: PurchaseOrder }
  | { type: 'demand'; record: CustomerOrder }
  | {
      type: 'update-customer-order';
      id: string;
      from: CustomerOrder['status'];
      status?: OrderStage;
      note?: string;
      carrier?: string;
      reference?: string;
      location?: string;
      eta?: string;
      receivedBy?: string;
    }
  | { type: 'confirm-delivery'; id: string; receivedBy: string }
  | {
      type: 'place-order';
      id: string;
      plantId: string;
      items: CustomerOrderLine[];
      targetDate: string;
      priority: CustomerOrder['priority'];
    }
  | { type: 'raw-material'; record: RawMaterialBatch }
  | { type: 'raw-material-link'; id: string; batchId: string }
  | { type: 'raw-material-quality'; id: string; status: 'Passed' | 'Failed' }
  | { type: 'raw-material-consume'; id: string; quantity: number }
  | {
      type: 'order-status';
      id: string;
      status: 'Issued' | 'Closed' | 'Cancelled';
    }
  | { type: 'acknowledge'; id: string; delivery: string; production: string }
  | { type: 'revision'; id: string; date: string; reason: string }
  | {
      type: 'revision-decision';
      id: string;
      revisionId: string;
      approve: boolean;
    }
  | { type: 'batch'; record: ProductionBatch; note: string }
  | { type: 'request'; batchId: string; parentId?: string }
  | { type: 'inspect'; record: QualityInspection }
  | { type: 'release'; id: string; quantity: number }
  | { type: 'finish'; record: FinishedGoodsRecord }
  | { type: 'ship'; record: Shipment; dispatchChangeReason?: string }
  | {
      type: 'track';
      id: string;
      action: 'next' | 'cancel' | 'eta' | 'delay' | 'checkpoint' | 'document';
      eta?: string;
      reason?: string;
      severity?: Severity;
      location?: string;
      documents?: DocumentFile[];
    }
  | { type: 'receipt'; record: GoodsReceipt }
  | { type: 'excess'; id: string; itemId: string }
  | { type: 'bom'; record: BillOfMaterials }
  | { type: 'assembly'; record: AssemblyOrder }
  | { type: 'reserve'; id: string; units: number }
  | { type: 'allocate-priority' }
  | { type: 'decision'; id: string; label: string; note: string }
  | {
      type: 'exception';
      id: string;
      status: Data['exceptions'][string]['status'];
      owner: string;
      notes: string;
    }
  | { type: 'comment'; entity: string; id: string; text: string }
  | { type: 'settings'; settings: Settings }
  | {
      type: 'integration';
      id: string;
      action: 'configure' | 'connect' | 'sync';
      alias?: string;
    }
  | { type: 'import'; orders: PurchaseOrder[] }
  | { type: 'read'; id?: string }
  | { type: 'date'; days: number }
  | { type: 'risk' }
  | { type: 'scenario'; index: number }
  | { type: 'reset' };
export const uid = () => crypto.randomUUID();
export function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const integer = (n: number) => Number.isSafeInteger(n) && n >= 0;
const materialQuantity = (n: number) =>
  Number.isSafeInteger(Math.round(n * 1000)) &&
  n >= 0.001 &&
  Math.abs(n - Math.round(n * 1000) / 1000) <= Number.EPSILON * Math.max(1, n);
const date = (v: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) &&
  new Date(v).toISOString().slice(0, 10) === v;
const openOrder = (p: PurchaseOrder) =>
  !['Draft', 'Issued', 'Cancelled', 'Closed'].includes(p.status);
const put = <T extends { id: string }>(list: T[], record: T) => {
  const i = list.findIndex((x) => x.id === record.id);
  if (i < 0) list.push(record);
  else list[i] = record;
};
const authorization: Record<Command['type'], Permission> = {
  master: 'master',
  'create-lead': 'create-lead',
  'request-quotes': 'request-quotes',
  'issue-quote-order': 'issue-quote-order',
  'submit-quote': 'submit-quote',
  order: 'order',
  demand: 'demand',
  'place-order': 'place-order',
  'update-customer-order': 'update-customer-order',
  'confirm-delivery': 'confirm-delivery',
  'raw-material': 'raw-material',
  'raw-material-link': 'raw-material',
  'raw-material-quality': 'inspect',
  'raw-material-consume': 'raw-material',
  'order-status': 'order',
  acknowledge: 'acknowledge',
  revision: 'acknowledge',
  'revision-decision': 'order',
  batch: 'batch',
  request: 'request',
  inspect: 'inspect',
  release: 'inspect',
  finish: 'finish',
  ship: 'ship',
  track: 'track',
  receipt: 'receipt',
  excess: 'excess',
  bom: 'plan',
  assembly: 'plan',
  reserve: 'plan',
  'allocate-priority': 'plan',
  decision: 'plan',
  exception: 'exception',
  comment: 'comment',
  settings: 'master',
  integration: 'master',
  import: 'master',
  read: 'notify',
  date: 'demo',
  risk: 'demo',
  scenario: 'demo',
  reset: 'demo',
};
export const canAct = (s: Session, action: Command['type']) =>
  canWrite(s.role, authorization[action]) ||
  (action === 'track' && canWrite(s.role, 'ship'));
export function validSession(d: Data, s: Session) {
  const user = d.users.find(
    (u) => u.id === s.userId && u.active && u.role === s.role,
  );
  return (
    !!user &&
    (!isVendor(s.role) ||
      (!!s.vendorId &&
        user.vendorIds.includes(s.vendorId) &&
        d.vendors.some(
          (v) =>
            v.id === s.vendorId && ['Active', 'Approved'].includes(v.status),
        ))) &&
    (!s.plantId || d.plants.some((p) => p.id === s.plantId && p.active))
  );
}
export function notificationsFor(d: Data, s: Session) {
  return d.notifications.filter((n) => readableNotification(s, n));
}

function notify(
  d: Data,
  a: Omit<Data['notifications'][number], 'id' | 'date' | 'readBy'>,
  id = uid(),
) {
  if (d.notifications.some((n) => n.id === id)) return;
  d.notifications.unshift({ ...a, id, date: d.day, readBy: [] });
}
export function refreshRisks(d: Data) {
  const severities = ['Information', 'Warning', 'High', 'Critical'];
  for (const e of exceptions(d).filter((e) => e.active)) {
    d.exceptions[e.id] = e;
    for (const rule of d.settings.notificationRules.filter(
      (r) =>
        r.enabled &&
        severities.indexOf(e.severity) >= severities.indexOf(r.severity) &&
        (!r.name.toLowerCase().includes('quality') ||
          ['quality', 'raw-materials'].includes(e.entity)),
    )) {
      notify(
        d,
        {
          title: e.type,
          description: e.action,
          entity: e.entity,
          entityId: e.entityId,
          vendorId: e.vendorId,
          plantId: e.plantId,
          severity: e.severity,
          role: rule.recipient,
          channels: rule.channels,
        },
        'risk-' + rule.id + '-' + e.id + '-' + e.severity,
      );
    }
  }
  for (const h of d.shipments.filter(
    (h) =>
      !['Delivered', 'Cancelled'].includes(h.status) &&
      h.eta >= d.day &&
      h.eta <= dateAt(d.day, 1),
  ))
    notify(
      d,
      {
        title: 'Shipment expected to arrive',
        description: h.number + ' is expected ' + h.eta + '.',
        entity: 'shipments',
        entityId: h.id,
        vendorId: h.vendorId,
        plantId: h.plantId,
        severity: 'Information',
      },
      'arrival-' + h.id + '-' + h.eta,
    );
  return d;
}

export function execute(original: Data, s: Session, c: Command): Data {
  ensure(validSession(original, s), 'Choose an active demo account.');
  ensure(canAct(s, c.type), 'Your role cannot perform this action.');
  if (c.type === 'reset')
    return refreshRisks(seed(original.initializedDay ?? original.day));
  if (c.type === 'scenario') {
    ensure(
      !!Number.isInteger(c.index) && c.index >= 0 && c.index < 8,
      'Choose a scenario.',
    );
    return refreshRisks({
      ...scenarioData(c.index, original.day),
      initializedDay: original.initializedDay ?? original.day,
    });
  }
  const d = structuredClone(original);
  const scope = (vendorId?: string, plantId?: string) => {
    ensure(
      !isVendor(s.role) || s.vendorId === vendorId,
      'This record is outside your vendor workspace.',
    );
    ensure(
      !s.plantId || !plantId || s.plantId === plantId,
      'This record is outside your plant workspace.',
    );
    return { vendorId, plantId };
  };
  const order = (id: string) => {
    const p = d.orders.find((p) => p.id === id);
    ensure(
      p && (!isVendor(s.role) || p.status !== 'Draft'),
      'Purchase order was not found.',
    );
    scope(p.vendorId, p.plantId);
    return p;
  };
  const batch = (id: string) => {
    const b = d.batches.find((b) => b.id === id);
    ensure(b, 'Production batch was not found.');
    order(b.orderId);
    return b;
  };
  const carrierAllowed = (id: string) =>
    s.role !== logistics ||
    (
      d.users.find((u) => u.id === s.userId)?.transporterIds ??
      d.transporters.map((t) => t.id)
    ).includes(id);
  const shipment = (id: string) => {
    const h = d.shipments.find((h) => h.id === id);
    ensure(
      h && carrierAllowed(h.transporterId),
      'Shipment was not found in your assigned workspace.',
    );
    scope(h.vendorId, h.plantId);
    return h;
  };
  const assembly = (id: string) => {
    const a = d.assemblies.find((a) => a.id === id);
    ensure(a, 'Assembly order was not found.');
    scope(undefined, a.plantId);
    return a;
  };
  const rawMaterialScope = (lot: RawMaterialBatch) => {
    const plantId = rawMaterialProduction(d, lot)?.order.plantId;
    ensure(
      plantId ||
        !s.plantId ||
        d.vendors.some(
          (vendor) =>
            vendor.id === lot.vendorId && vendor.plantIds.includes(s.plantId!),
        ),
      'This lot is outside your plant workspace.',
    );
    return scope(lot.vendorId, plantId);
  };
  const ensureMaterialsCleared = (id: string) =>
    ensure(
      !hasRawMaterialHold(d, id),
      'Clear incoming material QC holds before progressing this batch.',
    );
  const verifyOrder = (p: PurchaseOrder, previous?: PurchaseOrder) => {
    ensure(
      !p.quotation && !previous?.quotation,
      'Quoted orders are fixed to the selected offer.',
    );
    scope(p.vendorId, p.plantId);
    const vendor = d.vendors.find(
      (v) =>
        v.id === p.vendorId &&
        ['Active', 'Approved'].includes(v.status) &&
        v.plantIds.includes(p.plantId),
    );
    ensure(
      vendor && d.plants.some((x) => x.id === p.plantId && x.active),
      'Choose an active vendor assigned to the delivery plant.',
    );
    ensure(
      p.number.trim() &&
        !d.orders.some(
          (x) =>
            x.id !== p.id && x.number.toUpperCase() === p.number.toUpperCase(),
        ),
      'Enter a unique purchase order number.',
    );
    ensure(
      date(p.date) && date(p.required) && p.required >= p.date,
      'Required delivery must be on or after the order date.',
    );
    ensure(
      p.items.length &&
        new Set(p.items.map((i) => i.id)).size === p.items.length,
      'Add one or more valid line items.',
    );
    for (const i of p.items) {
      if (i.demandOrderId) {
        const demand = d.customerOrders?.find(
          (order) => order.id === i.demandOrderId,
        );
        ensure(
          demand?.plantId === p.plantId &&
            customerOrderLines(demand).some((line) =>
              d.boms
                .find((bom) => bom.productId === line.productId)
                ?.items.some(
                  (item) =>
                    item.componentId === i.componentId && item.mandatory,
                ),
            ),
          'Link the PO line to a required component on demand for the same plant.',
        );
      }
      ensure(
        integer(i.quantity) &&
          i.quantity > 0 &&
          i.required >= p.date &&
          date(i.required) &&
          (!i.committed || date(i.committed)) &&
          !!i.componentId &&
          d.components.some((x) => x.id === i.componentId && x.active) &&
          vendor.componentIds.includes(i.componentId),
        'Each line needs an allocated active component, a positive quantity and valid dates.',
      );
      ensure(
        i.schedules.every(
          (x) =>
            date(x.date) &&
            x.date >= p.date &&
            integer(x.quantity) &&
            x.quantity > 0,
        ) &&
          (!i.schedules.length ||
            sum(i.schedules, (x) => x.quantity) === i.quantity),
        'Delivery schedules must total the ordered quantity.',
      );
      ensure(
        !d.orders.some(
          (x) => x.id !== p.id && x.items.some((l) => l.id === i.id),
        ),
        'Line identifiers must be unique.',
      );
    }
    if (previous && previous.status !== 'Draft') {
      ensure(
        previous.vendorId === p.vendorId && previous.plantId === p.plantId,
        'Vendor and plant are fixed after issue.',
      );
      for (const i of previous.items) {
        const line = p.items.find((l) => l.id === i.id);
        const planned = sum(
          d.batches.filter((b) => b.itemId === i.id),
          (b) => b.planned,
        );
        ensure(
          !planned ||
            (line &&
              line.componentId === i.componentId &&
              line.quantity >= planned),
          'An active production line must retain its component and batch quantity.',
        );
      }
    }
  };
  const event = (
    entity: string,
    entityId: string,
    action: string,
    before: unknown,
    after: unknown,
    description: string,
    links: Partial<ReturnType<typeof scope>> = {},
  ) => {
    const entry: AuditLog = {
      id: uid(),
      entity,
      entityId,
      action,
      before,
      after,
      user: s.userId,
      role: s.role,
      date: d.day + 'T' + new Date().toISOString().slice(11),
      description,
      ...links,
    };
    d.audit.unshift(entry);
  };
  const recordUpdate = (
    order: CustomerOrder,
    update: Omit<OrderUpdate, 'date' | 'time'>,
  ) => {
    const previous = order.status;
    const history = orderHistory(order);
    const last = history.at(-1);
    const entry: OrderUpdate = {
      carrier: last?.carrier,
      reference: last?.reference,
      eta: last?.eta,
      location: last?.location,
      ...update,
      date: d.day,
      time: orderTime(),
    };
    order.status = entry.status;
    order.tracking = [...history, entry];
    // Both dashboards show the three orders with the latest activity first.
    const index = d.customerOrders?.indexOf(order) ?? -1;
    if (d.customerOrders && index > 0) {
      d.customerOrders.splice(index, 1);
      d.customerOrders.unshift(order);
    }
    const title = entry.customerConfirmed ? 'Receipt confirmed' : entry.status;
    const links = { plantId: order.plantId };
    event(
      'customer-orders',
      order.id,
      'Order tracking updated',
      previous,
      entry,
      order.number + ' · ' + title,
      links,
    );
    if (order.customerId)
      notify(d, {
        ...links,
        ...(entry.customerConfirmed
          ? { role: admin }
          : { role: customer, customerId: order.customerId }),
        entity: 'customer-orders',
        entityId: order.id,
        title: order.number + ' · ' + title,
        description: entry.customerConfirmed
          ? order.customer + ' · Received by ' + entry.receivedBy
          : [
              entry.note,
              entry.location,
              entry.eta && entry.status !== 'Delivered'
                ? 'ETA ' + entry.eta
                : '',
            ]
              .filter(Boolean)
              .join(' · ') || 'View order tracking',
        severity: 'Information',
      });
  };
  const sourcingUpdate = (id: string | undefined, note: string) => {
    if (!id) return;
    const order = d.customerOrders?.find(
      (o) => o.id === id && o.type === 'Customer Order',
    );
    if (order && activeDemand(order))
      recordUpdate(order, { status: 'In Fulfillment', note });
  };
  const supplierProgress = (po: PurchaseOrder, note: string) => {
    const ids = new Set(po.items.map((line) => line.demandOrderId));
    if (po.quotation)
      ids.add(
        d.leads?.find((lead) => lead.id === po.quotation?.leadId)
          ?.demandOrderId,
      );
    for (const id of ids) sourcingUpdate(id, note);
  };
  switch (c.type) {
    case 'update-customer-order':
    case 'confirm-delivery': {
      const order = d.customerOrders?.find(
        (o) =>
          o.id === c.id &&
          o.type === 'Customer Order' &&
          (s.role !== customer || o.customerId === s.userId),
      );
      ensure(order, 'Customer order not found.');
      scope(undefined, order.plantId);
      const last = order.tracking?.at(-1);
      if (c.type === 'confirm-delivery') {
        ensure(
          (isOutbound(order.status) || order.status === 'Delivered') &&
            !last?.customerConfirmed,
          'Confirm receipt once, after dispatch.',
        );
        ensure(
          c.receivedBy.trim(),
          'Enter the name of the person who received this order.',
        );
        recordUpdate(order, {
          status: 'Delivered',
          receivedBy: c.receivedBy.trim(),
          customerConfirmed: true,
          note: 'Customer confirmed receipt.',
        });
        break;
      }
      ensure(
        order.status !== 'Delivered',
        'This order has already been delivered.',
      );
      ensure(
        c.from === order.status &&
          (!c.status || c.status === nextOrderStage(order.status)),
        'The order stage has changed. Review the current status before continuing.',
      );
      const status = c.status ?? order.status;
      const update: Omit<OrderUpdate, 'date' | 'time'> = {
        status,
        note: c.note?.trim(),
      };
      if (status === 'Ready to Dispatch' || status === 'Dispatched') {
        const progress = assemblyProgress(d, order);
        ensure(
          !progress.linked || progress.complete,
          'Complete the linked assemblies for every ordered product before dispatch.',
        );
      }
      if (c.eta && c.eta !== last?.eta) {
        ensure(
          date(c.eta) && c.eta >= d.day,
          'Enter an expected delivery date from today onward.',
        );
        update.eta = c.eta;
      }
      if (c.status === 'Dispatched') {
        ensure(
          c.carrier?.trim() && c.reference?.trim() && c.eta && c.eta >= d.day,
          'Dispatch requires a carrier, tracking number and current ETA.',
        );
        update.carrier = c.carrier?.trim();
        update.reference = c.reference?.trim();
      }
      if (c.location?.trim()) {
        ensure(
          isOutbound(status) || status === 'Delivered',
          'Location updates start after dispatch.',
        );
        update.location = c.location.trim();
      }
      if (status === 'Delivered') {
        ensure(c.receivedBy?.trim(), 'Enter the name of the recipient.');
        update.receivedBy = c.receivedBy?.trim();
      }
      ensure(
        c.status ||
          update.note ||
          update.eta ||
          (update.location && update.location !== last?.location),
        'Add a note, a new location or a revised delivery estimate.',
      );
      recordUpdate(order, update);
      break;
    }
    case 'create-lead':
    case 'request-quotes': {
      let lead: Lead;
      if ('leadId' in c) {
        const existing = d.leads?.find((l) => l.id === c.leadId);
        ensure(existing, 'Lead not found.');
        lead = existing;
      } else {
        const links = scope(undefined, c.plantId);
        const plant = d.plants.find((p) => p.id === c.plantId && p.active);
        ensure(plant, 'Choose an active delivery plant.');
        ensure(c.material.trim(), 'Enter the material you need.');
        ensure(
          quoteUnits.includes(c.unit) &&
            materialQuantity(c.quantity) &&
            (c.unit !== 'pieces' || integer(c.quantity)),
          'Use a positive quantity with up to three decimals or a whole number of pieces.',
        );
        const required = quoteDeliveryDate(d.day, c.days);
        ensure(required, 'Enter a valid number of whole days until delivery.');
        const leads = (d.leads ??= []);
        if (c.demandOrderId)
          ensure(
            d.customerOrders?.some(
              (o) =>
                o.id === c.demandOrderId &&
                o.type === 'Customer Order' &&
                o.plantId === plant.id &&
                activeDemand(o),
            ),
            'Choose an open customer order for this plant.',
          );
        lead = {
          id: c.id ?? uid(),
          ...(c.demandOrderId ? { demandOrderId: c.demandOrderId } : {}),
          number: nextCode('LEAD-', leads, 1001),
          date: d.day,
          material: c.material.trim(),
          quantity: c.quantity,
          unit: c.unit,
          plantId: plant.id,
          required,
          specifications: c.specifications.trim(),
        };
        ensure(
          lead.id && !leads.some((l) => l.id === lead.id),
          'Lead already exists.',
        );
        leads.unshift(lead);
        event(
          'leads',
          lead.id,
          'Lead created',
          null,
          lead,
          lead.number + ' · ' + lead.material,
          links,
        );
        if (c.type === 'create-lead') break;
      }
      const links = scope(undefined, lead.plantId);
      const plant = d.plants.find((p) => p.id === lead.plantId && p.active);
      ensure(
        plant && lead.required >= d.day,
        'The lead needs an active plant and a current delivery date.',
      );
      const vendorIds = quoteRecipients(d.vendors).map((v) => v.id);
      ensure(vendorIds.length, 'No active or approved vendors are available.');
      const requests = (d.quoteRequests ??= []);
      ensure(
        !requests.some((r) => r.leadId === lead.id),
        'Quotes already requested for this lead.',
      );
      const request: QuoteRequest = {
        ...lead,
        leadId: lead.id,
        id: uid(),
        number: nextCode('RFQ-', requests, 1001),
        date: d.day,
        vendorIds,
        quotes: [],
      };
      delete request.demandOrderId;
      requests.unshift(request);
      sourcingUpdate(lead.demandOrderId, 'Material sourcing started.');
      const daysRemaining = age(request.date, request.required);
      event(
        'quote-requests',
        request.id,
        'Quotes requested',
        null,
        structuredClone(request),
        request.number + ' · ' + request.material,
        links,
      );
      for (const vendorId of vendorIds) {
        notify(d, {
          vendorId,
          plantId: plant.id,
          role: 'Vendors',
          entity: 'quote-requests',
          entityId: request.id,
          title: 'Quote requested · ' + request.material,
          description: `${lead.number} · ${request.number} · ${lead.quantity} ${lead.unit} · ${plant.city} by ${lead.required} (${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'})`,
          severity: 'Information',
        });
      }
      break;
    }
    case 'submit-quote': {
      const request = d.quoteRequests?.find((r) => r.id === c.id);
      const vendor = d.vendors.find((v) => v.id === s.vendorId);
      ensure(
        vendor && request && request.vendorIds.includes(vendor.id),
        'This request is not available to your vendor.',
      );
      const links = scope(vendor.id, request.plantId);
      ensure(!request.ordered, 'A purchase order has already been issued.');
      ensure(
        d.day <= request.required,
        'The requested delivery date has passed.',
      );
      ensure(
        !request.quotes.some((q) => q.vendorId === vendor.id),
        'Your vendor has already sent a quote for this request.',
      );
      const delivery = quoteDeliveryDate(d.day, c.days);
      ensure(delivery, 'Enter a valid delivery time in whole days.');
      const total = quoteTotal(request.quantity, c.unitRate);
      ensure(
        c.unitRate > 0 &&
          Math.round(c.unitRate * 100) / 100 === c.unitRate &&
          Number.isFinite(total) &&
          total > 0,
        'Enter a positive rate with up to two decimals and a valid total.',
      );
      const quote = {
        number: quoteNumber(request, request.quotes.length),
        vendorId: vendor.id,
        vendorName: vendor.name,
        date: d.day,
        unitRate: c.unitRate,
        delivery,
        terms: c.terms.trim(),
      };
      request.quotes.push(quote);
      event(
        'quote-requests',
        request.id,
        'Quote submitted',
        null,
        quote,
        request.number + ' · ' + vendor.name,
        links,
      );
      notify(d, {
        ...links,
        role: admin,
        entity: 'quote-requests',
        entityId: request.id,
        title: 'Quote received · ' + vendor.name,
        description: `${request.number} · ${request.material} · ₹${total.toLocaleString('en-IN')} · Delivery ${delivery}`,
        severity: 'Information',
      });
      break;
    }
    case 'issue-quote-order': {
      const request = d.quoteRequests?.find((r) => r.id === c.requestId);
      const lead = d.leads?.find((l) => l.id === request?.leadId);
      ensure(request && lead, 'A linked lead and quote request are required.');
      const quote = request.quotes.find((q) => q.vendorId === c.vendorId);
      ensure(
        quote && request.vendorIds.includes(c.vendorId),
        'Select a submitted vendor quote.',
      );
      const links = scope(quote.vendorId, request.plantId);
      ensure(
        !request.ordered &&
          !d.orders.some((p) => p.quotation?.leadId === lead.id),
        'A purchase order has already been issued for this lead.',
      );
      ensure(
        c.id && !d.orders.some((p) => p.id === c.id),
        'Order already exists.',
      );
      ensure(
        d.plants.some((p) => p.active && p.id === request.plantId) &&
          quoteRecipients(d.vendors).some(
            (v) =>
              v.id === quote.vendorId && v.plantIds.includes(request.plantId),
          ),
        'Choose an active vendor assigned to the delivery plant.',
      );
      ensure(
        date(quote.delivery) && quote.delivery >= d.day,
        'The quoted delivery date has passed.',
      );
      const po: PurchaseOrder = {
        id: c.id,
        number: nextCode('PO-' + d.day.slice(0, 4) + '-', d.orders, 4201),
        vendorId: quote.vendorId,
        plantId: request.plantId,
        date: d.day,
        required: quote.delivery,
        priority: 'Normal',
        status: 'Issued',
        revisions: [],
        notes: request.specifications,
        items: [
          {
            id: uid(),
            quantity: request.quantity,
            required: quote.delivery,
            schedules: [],
          },
        ],
        quotation: {
          leadId: lead.id,
          leadNumber: lead.number,
          requestId: request.id,
          requestNumber: request.number,
          quoteNumber: quote.number,
          material: request.material,
          unit: request.unit,
          unitRate: quote.unitRate,
          terms: quote.terms,
          delivery: quote.delivery,
        },
      };
      d.orders.unshift(po);
      request.ordered = true;
      supplierProgress(po, 'Materials ordered from the selected supplier.');
      event(
        'purchase-orders',
        po.id,
        'Purchase order issued',
        null,
        structuredClone(po),
        [lead.number, quote.number, po.number].join(' → '),
        links,
      );
      notify(d, {
        ...links,
        role: 'Vendors',
        title: 'Purchase order issued · ' + po.number,
        description: `${quote.number} · ${request.material} · ${request.quantity} ${request.unit} by ${po.required}`,
        entity: 'purchase-orders',
        entityId: po.id,
        severity: 'Information',
      });
      break;
    }
    case 'place-order':
    case 'demand': {
      let r: CustomerOrder;
      if (c.type === 'place-order') {
        const account = d.users.find((u) => u.id === s.userId)!;
        ensure(c.id.trim() && c.items.length, 'Add at least one product.');
        ensure(
          ['Standard', 'High', 'Urgent'].includes(c.priority),
          'Choose a valid priority.',
        );
        const items = c.items.map(({ productId, quantity }) => ({
          productId,
          quantity,
        }));
        const quantity = sum(items, (line) => line.quantity);
        ensure(
          integer(quantity) && quantity > 0,
          'Enter a positive whole quantity.',
        );
        r = {
          id: c.id,
          number: nextCode(
            'ORD-' + d.day.slice(0, 4) + '-',
            d.customerOrders ?? [],
            106,
          ),
          type: 'Customer Order',
          customer: account.name,
          customerId: account.id,
          plantId: c.plantId,
          productId: items[0].productId,
          quantity,
          items,
          orderDate: d.day,
          targetDate: c.targetDate,
          priority: c.priority,
          status: 'Confirmed',
          tracking: [
            {
              status: 'Confirmed',
              date: d.day,
              time: orderTime(),
              note: 'Order placed.',
            },
          ],
        };
      } else {
        r = c.record;
      }
      const links = scope(undefined, r.plantId);
      const lines = customerOrderLines(r);
      ensure(
        r.number.trim() &&
          !(d.customerOrders ?? []).some(
            (order) => order.id === r.id || order.number === r.number,
          ),
        'Enter a unique demand order number.',
      );
      ensure(
        d.plants.some((plant) => plant.id === r.plantId && plant.active) &&
          date(r.orderDate) &&
          date(r.targetDate) &&
          r.targetDate >= r.orderDate &&
          lines.every(
            (line) =>
              integer(line.quantity) &&
              line.quantity > 0 &&
              d.products.some(
                (product) => product.id === line.productId && product.active,
              ),
          ),
        'Choose an active plant and products, positive whole quantities, and a valid target date.',
      );
      (d.customerOrders ??= []).unshift(r);
      event(
        'customer-orders',
        r.id,
        c.type === 'place-order'
          ? 'Customer order placed'
          : 'Demand order created',
        undefined,
        structuredClone(r),
        r.number,
        links,
      );
      if (c.type === 'place-order') {
        // Keep the order above any component shortage alerts it generated in the bell.
        refreshRisks(d);
        notify(d, {
          ...links,
          role: admin,
          entity: 'customer-orders',
          entityId: r.id,
          title: 'New customer order · ' + r.number,
          description: `${r.customer} · ${r.quantity} ${r.quantity === 1 ? 'unit' : 'units'} · Due ${r.targetDate}`,
          severity: 'Information',
        });
        return d;
      }
      break;
    }
    case 'raw-material': {
      const lot = c.record;
      ensure(
        !(d.rawMaterials ?? []).some(
          (item) => item.id === lot.id || item.batchNo === lot.batchNo,
        ) &&
          lot.batchNo.trim() &&
          lot.materialCode.trim() &&
          lot.materialName.trim() &&
          ['kg', 'tonnes', 'metres', 'litres'].includes(lot.unit) &&
          d.vendors.some(
            (vendor) =>
              vendor.id === lot.vendorId &&
              ['Active', 'Approved'].includes(vendor.status) &&
              vendor.componentIds.includes(lot.componentId),
          ) &&
          materialQuantity(lot.procured) &&
          materialQuantity(lot.required) &&
          date(lot.receivedDate),
        'Choose a unique lot, an assigned vendor/component and positive quantities.',
      );
      ensure(
        !lot.productionBatchId || rawMaterialProduction(d, lot),
        'Choose a production batch for the same vendor and component.',
      );
      const links = rawMaterialScope(lot);
      const r = {
        ...lot,
        available: lot.procured,
        reserved: 0,
        consumed: 0,
        rejected: 0,
        qualityStatus: 'Pending' as const,
      };
      (d.rawMaterials ??= []).unshift(r);
      event(
        'raw-materials',
        r.id,
        'Incoming material recorded',
        undefined,
        r,
        r.batchNo,
        links,
      );
      break;
    }
    case 'raw-material-link':
    case 'raw-material-quality':
    case 'raw-material-consume': {
      const lot = d.rawMaterials?.find((item) => item.id === c.id);
      ensure(lot, 'Raw material lot was not found.');
      rawMaterialScope(lot);
      const r = { ...lot };
      let action: string;
      if (c.type === 'raw-material-link') {
        const current = rawMaterialProduction(d, lot);
        ensure(
          !current || !lot.consumed || current.batch.id === c.batchId,
          'A consumed lot cannot be moved to another batch.',
        );
        r.productionBatchId = c.batchId;
        ensure(
          rawMaterialProduction(d, r),
          'Choose a production batch for the same vendor and component.',
        );
        action = 'Production batch linked';
      } else if (c.type === 'raw-material-quality') {
        r.qualityStatus = c.status;
        action =
          c.status === 'Passed' ? 'Incoming QC approved' : 'Incoming QC hold';
      } else {
        ensure(
          lot.qualityStatus === 'Passed' &&
            rawMaterialProduction(d, lot) &&
            materialQuantity(c.quantity) &&
            Math.round(c.quantity * 1000) <= Math.round(lot.available * 1000),
          'Enter a positive quantity within the available balance of a QC-passed lot linked to production.',
        );
        r.available =
          (Math.round(lot.available * 1000) - Math.round(c.quantity * 1000)) /
          1000;
        r.consumed =
          (Math.round(lot.consumed * 1000) + Math.round(c.quantity * 1000)) /
          1000;
        action = 'Raw material consumed';
      }
      const links = rawMaterialScope(r);
      put(d.rawMaterials!, r);
      event('raw-materials', r.id, action, lot, r, r.batchNo, links);
      break;
    }
    case 'master': {
      const r = c.record;
      ensure(r.name.trim(), 'Name is required.');
      const records = d[c.kind] as {
        id: string;
        name: string;
        code?: string;
      }[];
      ensure(
        !records.some(
          (x) =>
            x.id !== r.id &&
            ('code' in r
              ? x.code?.toUpperCase() === r.code.trim().toUpperCase()
              : x.name === r.name),
        ),
        'The master record already exists.',
      );
      if ('code' in r) ensure(r.code.trim(), 'Code is required.');
      if (c.kind === 'vendors') {
        ensure(
          c.record.contact.email.includes('@') &&
            c.record.plantIds.length &&
            c.record.componentIds.length,
          'Add a valid email and vendor allocations.',
        );
        ensure(
          c.record.plantIds.every((id) => d.plants.some((p) => p.id === id)) &&
            c.record.componentIds.every((id) =>
              d.components.some((p) => p.id === id),
            ),
          'Check vendor allocations.',
        );
      }
      if (c.kind === 'users') {
        ensure(c.record.email.includes('@'), 'Enter a valid email.');
        ensure(
          c.record.vendorIds.every((id) =>
            d.vendors.some((v) => v.id === id),
          ) &&
            (!c.record.transporterIds ||
              c.record.transporterIds.every((id) =>
                d.transporters.some((t) => t.id === id),
              )),
          'Check vendor and carrier assignments.',
        );
        ensure(
          c.record.id !== s.userId ||
            (c.record.active && c.record.role === s.role),
          'Keep the current demo administrator active.',
        );
        ensure(
          !isVendor(c.record.role) ||
            c.record.vendorIds.some((id) => d.vendors.some((v) => v.id === id)),
          'Assign a vendor to this account.',
        );
      }
      const prev = records.find((x) => x.id === r.id);
      put(records, r);
      event(
        c.kind,
        r.id,
        prev ? 'Master record updated' : 'Master record created',
        prev,
        r,
        r.name,
      );
      break;
    }
    case 'order': {
      const p = c.record;
      const prev = d.orders.find((o) => o.id === p.id);
      if (prev) {
        order(prev.id);
        ensure(
          !['Closed', 'Cancelled'].includes(prev.status),
          'This order is locked.',
        );
      }
      ensure(
        prev
          ? p.status === prev.status
          : ['Draft', 'Issued'].includes(p.status),
        'Use the order lifecycle actions.',
      );
      const r = {
        ...p,
        originalCommit: prev?.originalCommit,
        productionCommit: prev?.productionCommit,
        revisions: prev?.revisions ?? [],
      };
      verifyOrder(r, prev);
      for (const line of r.items) {
        if (!line.demandOrderId) continue;
        const previous = prev?.items.find((item) => item.id === line.id);
        if (
          previous?.demandOrderId === line.demandOrderId &&
          previous.componentId === line.componentId &&
          previous.quantity === line.quantity
        )
          continue;
        const demand = d.customerOrders!.find(
          (item) => item.id === line.demandOrderId,
        )!;
        const requirement = demandRequirements(
          { ...d, orders: d.orders.filter((item) => item.id !== r.id) },
          demand,
        );
        const requested = sum(
          r.items.filter(
            (item) =>
              item.demandOrderId === demand.id &&
              item.componentId === line.componentId,
          ),
          (item) => item.quantity,
        );
        ensure(
          r.status === 'Draft' &&
            activeDemand(demand) &&
            !requirement.missingProducts.length &&
            requested <=
              (requirement.components.find(
                (item) => item.componentId === line.componentId,
              )?.toSource ?? 0),
          'Create a draft within the remaining verified shortage for this demand.',
        );
      }
      put(d.orders, r);
      const links = scope(r.vendorId, r.plantId);
      event(
        'purchase-orders',
        r.id,
        prev
          ? 'Purchase order updated'
          : r.status === 'Issued'
            ? 'Purchase order issued'
            : 'Draft created',
        prev,
        r,
        r.number,
        links,
      );
      if (!prev && r.status === 'Issued')
        notify(d, {
          ...links,
          title: 'New purchase order assigned',
          description: r.number,
          entity: 'purchase-orders',
          entityId: r.id,
          role: vendorCoordinator,
          severity: 'Information',
        });
      break;
    }
    case 'order-status': {
      const p = order(c.id);
      const links = scope(p.vendorId, p.plantId);
      if (c.status === 'Issued') {
        ensure(p.status === 'Draft', 'Only draft orders can be issued.');
        verifyOrder(p);
        notify(d, {
          ...links,
          title: 'New purchase order assigned',
          description: p.number,
          entity: 'purchase-orders',
          entityId: p.id,
          role: vendorCoordinator,
          severity: 'Information',
        });
      } else if (c.status === 'Cancelled')
        ensure(
          !['Cancelled', 'Closed'].includes(p.status) &&
            !d.batches.some((b) => b.orderId === p.id),
          'Only orders without production records can be cancelled.',
        );
      else
        ensure(
          openOrder(p) && fulfillment(d, p).outstanding === 0,
          'Close fully fulfilled orders only.',
        );
      event(
        'purchase-orders',
        p.id,
        'Purchase order ' + c.status.toLowerCase(),
        p.status,
        c.status,
        p.number,
        links,
      );
      p.status = c.status;
      if (c.status === 'Issued')
        supplierProgress(p, 'Components ordered for production.');
      if (c.status === 'Cancelled')
        supplierProgress(p, 'The supply plan is being revised.');
      break;
    }
    case 'acknowledge': {
      const p = order(c.id);
      ensure(
        p.status === 'Issued' &&
          date(c.delivery) &&
          date(c.production) &&
          c.production >= p.date &&
          c.delivery >= c.production,
        'An issued order needs valid production and delivery commitments.',
      );
      p.status = 'Acknowledged';
      supplierProgress(p, 'A supplier confirmed the supply schedule.');
      p.originalCommit = c.delivery;
      p.productionCommit = c.production;
      event(
        'purchase-orders',
        p.id,
        'Purchase order acknowledged',
        'Issued',
        p,
        p.number,
        scope(p.vendorId, p.plantId),
      );
      break;
    }
    case 'revision': {
      const p = order(c.id);
      ensure(
        openOrder(p) && date(c.date) && c.date >= p.date && c.reason.trim(),
        'Provide a revised date and reason for an acknowledged order.',
      );
      const r = {
        id: uid(),
        date: c.date,
        reason: c.reason,
        status: 'Pending' as const,
        requestedAt: d.day,
      };
      p.revisions.push(r);
      event(
        'purchase-orders',
        p.id,
        'Revision requested',
        null,
        r,
        p.number,
        scope(p.vendorId, p.plantId),
      );
      break;
    }
    case 'revision-decision': {
      const p = order(c.id);
      const r = p.revisions.find((r) => r.id === c.revisionId);
      ensure(
        openOrder(p) && r?.status === 'Pending',
        'This revision has already been reviewed.',
      );
      r.status = c.approve ? 'Approved' : 'Rejected';
      const links = scope(p.vendorId, p.plantId);
      event(
        'purchase-orders',
        p.id,
        'Revision ' + r.status.toLowerCase(),
        'Pending',
        r,
        p.number,
        links,
      );
      notify(d, {
        ...links,
        title: 'Delivery revision ' + r.status.toLowerCase(),
        description: p.number + ' · ' + r.date,
        entity: 'purchase-orders',
        entityId: p.id,
        role: vendorCoordinator,
        severity: 'Information',
      });
      break;
    }
    case 'batch': {
      const b = c.record;
      const p = order(b.orderId);
      const line = p.items.find((x) => x.id === b.itemId);
      const prev = d.batches.find((x) => x.id === b.id);
      ensure(
        line?.componentId && openOrder(p),
        'Production requires an acknowledged order and a valid line.',
      );
      ensure(
        !prev || (prev.itemId === b.itemId && prev.orderId === b.orderId),
        'A batch cannot move to another PO line.',
      );
      ensure(
        b.number.trim() &&
          !d.batches.some((x) => x.id !== b.id && x.number === b.number),
        'Enter a unique batch number.',
      );
      ensure(
        [b.planned, b.produced, b.rejected, b.rework].every(integer) &&
          b.planned > 0 &&
          b.produced <= b.planned &&
          b.rejected + b.rework <= b.produced,
        'Check planned, produced, rejected and rework quantities.',
      );
      ensure(
        sum(
          d.batches.filter((x) => x.id !== b.id && x.itemId === b.itemId),
          (x) => x.planned,
        ) +
          b.planned <=
          line.quantity,
        'Batch plans cannot exceed the order line quantity.',
      );
      ensure(
        productionEligible(b) >= allocated(d, b.id) &&
          productionEligible(b) >=
            sum(
              d.inspections.filter((q) => q.batchId === b.id),
              (q) => (q.reinspectionOf ? 0 : q.inspected),
            ),
        'Eligible production cannot fall below inspected or shipment-allocated units.',
      );
      ensure(
        [b.plannedStart, b.plannedEnd, b.expected].every(date) &&
          b.plannedStart <= b.plannedEnd &&
          b.plannedStart <= b.expected,
        'Check the production dates.',
      );
      const stage = d.settings.milestones.find((m) => m.id === b.milestone);
      ensure(
        stage && (stage.enabled || prev?.milestone === stage.id),
        'Choose an enabled milestone.',
      );
      ensure(
        stage.id !== 'm6' || b.produced === b.planned,
        'Complete the planned quantity before closing the batch.',
      );
      const prior =
        d.settings.milestones.find((m) => m.id === prev?.milestone)?.sequence ??
        -1;
      if (
        b.produced > (prev?.produced ?? 0) ||
        (stage.sequence > prior && stage.sequence >= 4)
      ) {
        ensureMaterialsCleared(b.id);
      }
      ensure(
        !d.settings.milestones.some(
          (m) =>
            m.enabled &&
            m.mandatory &&
            m.sequence > prior &&
            m.sequence < stage.sequence &&
            !prev?.updates.some((u) => u.milestone === m.id),
        ),
        'Record required milestones before advancing.',
      );
      const r = {
        ...b,
        actualStart:
          prev?.actualStart ?? (stage.sequence >= 4 ? d.day : undefined),
        actualEnd: stage.id === 'm6' ? (prev?.actualEnd ?? d.day) : undefined,
        updated: d.day,
        updatedBy: s.userId,
        updates: [
          ...(prev?.updates ?? []),
          {
            date: d.day,
            milestone: b.milestone,
            produced: b.produced,
            user: s.userId,
            note: c.note,
          },
        ],
      };
      const links = scope(p.vendorId, p.plantId);
      put(d.batches, r);
      if (!prev?.actualEnd && r.actualEnd)
        sourcingUpdate(
          line.demandOrderId,
          'A component batch completed production.',
        );
      else if (!prev?.produced && r.produced > 0)
        sourcingUpdate(line.demandOrderId, 'Component production started.');
      event(
        'production',
        b.id,
        prev ? 'Production updated' : 'Production batch created',
        prev,
        r,
        b.number,
        links,
      );
      if (
        b.produced > 0 &&
        b.produced !== prev?.produced &&
        b.expected <= d.day &&
        b.produced < b.planned
      )
        notify(d, {
          ...links,
          title: 'Production quantity variance',
          description: b.number,
          entity: 'production',
          entityId: b.id,
          severity: 'Warning',
        });
      break;
    }
    case 'request': {
      const b = batch(c.batchId);
      ensure(
        inspectable(d, b.id, undefined, c.parentId) > 0 &&
          !d.inspections.some(
            (q) =>
              q.batchId === b.id &&
              q.reinspectionOf === c.parentId &&
              q.status.startsWith('Inspection'),
          ),
        'There are no new units available for inspection.',
      );
      const p = order(b.orderId);
      const links = scope(p.vendorId, p.plantId);
      const id = uid();
      const q: QualityInspection = {
        id,
        number:
          'QI-' +
          b.number +
          '-' +
          (d.inspections.filter((q) => q.batchId === b.id).length + 1),
        batchId: b.id,
        reinspectionOf: c.parentId,
        inspected: 0,
        accepted: 0,
        rejected: 0,
        defect: '',
        notes: '',
        date: d.day,
        inspector: '',
        status: 'Inspection Requested',
        documents: [],
      };
      d.inspections.push(q);
      event('quality', id, 'Inspection requested', null, q, b.number, links);
      notify(d, {
        ...links,
        title: 'Quality approval pending',
        description: b.number,
        entity: 'quality',
        entityId: id,
        role: qualityTeam,
        severity: 'Information',
      });
      break;
    }
    case 'inspect': {
      const q = c.record;
      const prev = d.inspections.find((x) => x.id === q.id);
      ensure(
        prev &&
          prev.batchId === q.batchId &&
          q.reinspectionOf === prev.reinspectionOf,
        'Select an existing inspection.',
      );
      ensure(
        !d.inspections.some((x) => x.reinspectionOf === q.id),
        'Inspection results with linked reinspection records are locked.',
      );
      const b = batch(q.batchId);
      const p = order(b.orderId);
      ensure(
        d.settings.requireQuality || !allocated(d, b.id),
        'Release or cancel allocations before inspecting bypassed goods.',
      );
      ensure(
        !d.releases.some((r) => r.inspectionId === q.id),
        'Released inspections are locked.',
      );
      ensure(
        q.number === prev.number &&
          date(q.date) &&
          [q.inspected, q.accepted, q.rejected].every(integer) &&
          q.accepted + q.rejected <= q.inspected &&
          q.inspected <= inspectable(d, b.id, q.id, q.reinspectionOf),
        'Inspected quantities must reconcile with eligible production.',
      );
      ensure(
        q.inspected >= prev.inspected,
        'Recorded inspected units cannot be discarded.',
      );
      if (q.status === 'Passed' || q.status === 'Conditional Release')
        ensure(q.accepted > 0, 'Enter accepted quantity before approving.');
      if (q.status === 'Conditional Release')
        ensure(q.notes.trim(), 'Add the conditional approval reason.');
      if (['Failed', 'Rework Required'].includes(q.status))
        ensure(
          q.rejected > 0 && q.defect.trim(),
          'Record rejected quantity and defect type.',
        );
      const r = { ...q, inspector: s.userId };
      put(d.inspections, r);
      event(
        'quality',
        q.id,
        'Inspection ' + q.status.toLowerCase(),
        prev,
        r,
        q.number,
        scope(p.vendorId, p.plantId),
      );
      break;
    }
    case 'release': {
      const q = d.inspections.find((x) => x.id === c.id);
      ensure(
        q && ['Passed', 'Conditional Release'].includes(q.status),
        'Approve inspected units before release.',
      );
      const b = batch(q.batchId);
      ensureMaterialsCleared(b.id);
      const p = order(b.orderId);
      const r = d.releases.find((x) => x.inspectionId === q.id);
      ensure(
        integer(c.quantity) &&
          c.quantity > (r?.quantity ?? 0) &&
          c.quantity <= q.accepted,
        'Release can only increase up to the accepted quantity.',
      );
      const release = { inspectionId: q.id, quantity: c.quantity, date: d.day };
      d.releases = d.releases
        .filter((x) => x.inspectionId !== q.id)
        .concat(release);
      event(
        'quality',
        q.id,
        'Quality quantity released',
        r,
        release,
        q.number,
        scope(p.vendorId, p.plantId),
      );
      break;
    }
    case 'finish': {
      const r = c.record;
      const b = batch(r.batchId);
      const p = order(b.orderId);
      ensure(b.produced > 0, 'Produced units are required for packaging.');
      ensure(
        !r.authorized || (r.packed && r.labeled && !r.hold),
        'Clear holds and confirm packaging and labeling before authorizing.',
      );
      const prev = d.finished.find((x) => x.batchId === r.batchId);
      d.finished = d.finished.filter((x) => x.batchId !== r.batchId).concat(r);
      event(
        'finished-goods',
        b.id,
        'Finished goods updated',
        prev,
        r,
        b.number,
        scope(p.vendorId, p.plantId),
      );
      break;
    }
    case 'ship': {
      const h = c.record;
      const links = scope(h.vendorId, h.plantId);
      const prev = d.shipments.find((x) => x.id === h.id);
      ensure(
        carrierAllowed(h.transporterId) &&
          (!prev || carrierAllowed(prev.transporterId)),
        'The carrier is outside your assigned workspace.',
      );
      ensure(
        prev
          ? ['Planned', 'Pickup Scheduled'].includes(prev.status) &&
              h.status === prev.status
          : h.status === 'Planned',
        'Only planned shipments can be edited.',
      );
      ensure(
        !prev || (prev.vendorId === h.vendorId && prev.plantId === h.plantId),
        'The vendor and plant are fixed for reserved shipments.',
      );
      ensure(
        h.number.trim() &&
          !d.shipments.some(
            (x) =>
              x.id !== h.id &&
              x.number.toUpperCase() === h.number.toUpperCase(),
          ),
        'Enter a unique shipment number.',
      );
      ensure(
        d.plants.some((p) => p.id === h.plantId && p.active) &&
          d.transporters.some((t) => t.id === h.transporterId && t.active) &&
          h.source.trim() &&
          integer(h.packages) &&
          h.packages > 0,
        'Choose an active destination, carrier, source and package count.',
      );
      ensure(
        [h.pickup, h.dispatch, h.eta].every(date) &&
          h.pickup <= h.dispatch &&
          h.dispatch <= h.eta,
        'Check pickup, dispatch and ETA order.',
      );
      ensure(
        h.items.length &&
          new Set(h.items.map((i) => i.batchId)).size === h.items.length &&
          new Set(h.items.map((i) => i.id)).size === h.items.length,
        'Use a unique batch on each shipment line.',
      );
      for (const i of h.items) {
        const b = batch(i.batchId);
        const p = order(b.orderId);
        ensure(
          openOrder(p) && p.vendorId === h.vendorId && p.plantId === h.plantId,
          'All items must belong to this vendor and destination.',
        );
        ensure(
          integer(i.quantity) &&
            i.quantity > 0 &&
            i.quantity <= dispatchAvailable(d, b.id, h.id),
          'Shipment quantity exceeds remaining dispatch-ready quantity.',
        );
        ensure(
          !d.shipments.some(
            (x) => x.id !== h.id && x.items.some((si) => si.id === i.id),
          ),
          'Shipment item identifiers must be unique.',
        );
      }
      const dispatchChanged = prev && prev.dispatch !== h.dispatch;
      const reason = c.dispatchChangeReason?.trim();
      ensure(
        !dispatchChanged || reason,
        'Enter a reason for the planned dispatch date change.',
      );
      const dispatchNote = dispatchChanged
        ? `Planned dispatch changed from ${prev.dispatch} to ${h.dispatch}. ${reason}`
        : h.remarks;
      const events = prev?.events ?? [];
      const r = {
        ...h,
        events: [
          ...events,
          {
            id: uid(),
            date: d.day,
            location: h.source,
            title: dispatchChanged
              ? 'Dispatch date revised'
              : prev
                ? 'Shipment plan updated'
                : 'Shipment Created',
            status: h.status,
            note: dispatchNote,
            user: s.userId,
          },
        ],
        originalEta: prev?.originalEta ?? h.eta,
        actualPickup: prev?.actualPickup,
        actualDispatch: prev?.actualDispatch,
        delivered: undefined,
      };
      put(d.shipments, r);
      event(
        'shipments',
        h.id,
        dispatchChanged
          ? 'Dispatch date revised'
          : prev
            ? 'Shipment plan updated'
            : 'Shipment created',
        prev,
        r,
        dispatchChanged ? h.number + ' · ' + dispatchNote : h.number,
        links,
      );
      if (dispatchChanged)
        notify(d, {
          ...links,
          title: 'Dispatch date revised',
          description: h.number + ' · ' + dispatchNote,
          entity: 'shipments',
          entityId: h.id,
          severity: 'Information',
        });
      break;
    }
    case 'track': {
      const h = shipment(c.id);
      const previous = structuredClone(h);
      ensure(
        canWrite(s.role, 'track') ||
          c.action === 'cancel' ||
          c.action === 'document',
        'This tracking action requires the logistics role.',
      );
      ensure(
        h.status !== 'Cancelled' &&
          (h.status !== 'Delivered' || c.action === 'document'),
        'This shipment is already finalized.',
      );
      let title = '';
      let location = c.location || 'Regional checkpoint';
      if (c.action === 'cancel') {
        ensure(!departed(h), 'Dispatched shipments cannot be cancelled.');
        h.status = 'Cancelled';
        title = 'Shipment cancelled';
      }
      if (c.action === 'document') {
        h.documents.push(...(c.documents ?? []));
        title = 'Shipment documents added';
      }
      if (c.action === 'eta' || c.action === 'delay') {
        ensure(
          c.eta && date(c.eta) && c.eta >= d.day,
          'Enter an ETA on or after the demo date.',
        );
        ensure(
          c.action !== 'delay' || c.reason?.trim(),
          'Enter a delay reason.',
        );
        h.eta = c.eta;
        if (c.action === 'delay') {
          h.delay = c.reason!;
          h.severity = c.severity ?? 'High';
        } else {
          h.delay = '';
          h.severity = undefined;
        }
        title = c.action === 'eta' ? 'ETA Revised' : 'Delay Reported';
        notify(d, {
          ...scope(h.vendorId, h.plantId),
          title,
          description: h.number + ' · ' + h.eta,
          entity: 'shipments',
          entityId: h.id,
          severity: c.severity ?? 'Warning',
        });
      }
      if (c.action === 'checkpoint') {
        ensure(
          departed(h),
          'Dispatch the shipment before adding a transit checkpoint.',
        );
        title = 'Transit Checkpoint';
      }
      if (c.action === 'next') {
        const next: Partial<Record<ShipmentStatus, [ShipmentStatus, string]>> =
          {
            Planned: ['Pickup Scheduled', 'Pickup Scheduled'],
            'Pickup Scheduled': ['Picked Up', 'Pickup Confirmed'],
            'Picked Up': ['Dispatched', 'Departed Vendor Facility'],
            Dispatched: ['In Transit', 'In Transit'],
            'In Transit': ['Out for Delivery', 'Out for Delivery'],
            'Out for Delivery': ['Delivered', 'Arrived at Plant'],
          };
        const step = next[h.status];
        ensure(step, 'No further tracking event is available.');
        if (step[0] === 'Dispatched')
          for (const i of h.items)
            ensure(
              i.quantity <= dispatchAvailable(d, i.batchId, h.id),
              'Dispatch authorization or available quantity changed. Review the shipment plan.',
            );
        h.status = step[0];
        title = step[1];
        if (h.status === 'Picked Up') h.actualPickup = d.day;
        if (h.status === 'Dispatched') h.actualDispatch = d.day;
        if (h.status === 'Delivered') {
          h.delivered = d.day;
          location = d.plants.find((p) => p.id === h.plantId)?.city ?? location;
        }
        if (['Pickup Scheduled', 'Picked Up', 'Dispatched'].includes(h.status))
          location = h.source;
      }
      h.events.push({
        id: uid(),
        date: d.day,
        location,
        title,
        status: h.status,
        note: [c.reason, c.eta ? 'Revised ETA ' + c.eta : '']
          .filter(Boolean)
          .join(' · '),
        user: s.userId,
      });
      if (h.status === 'Delivered' && c.action === 'next')
        h.events.push({
          id: uid(),
          date: d.day,
          location,
          title: 'Delivered',
          status: h.status,
          note: 'Plant arrival confirmed',
          user: s.userId,
        });
      event(
        'shipments',
        h.id,
        title,
        previous,
        h,
        h.number,
        scope(h.vendorId, h.plantId),
      );
      break;
    }
    case 'receipt': {
      const r = c.record;
      const h = shipment(r.shipmentId);
      ensure(h.status === 'Delivered', 'Receive material after plant arrival.');
      ensure(
        r.number.trim() &&
          !d.receipts.some(
            (x) =>
              x.id === r.id ||
              x.number.toUpperCase() === r.number.toUpperCase(),
          ),
        'This receipt has already been recorded or the GRN number is in use.',
      );
      ensure(
        date(r.date) &&
          r.date >= (h.delivered ?? h.dispatch) &&
          r.date <= d.day,
        'Receipt date must follow arrival and be within the current demo date.',
      );
      ensure(
        r.items.length &&
          new Set(r.items.map((i) => i.shipmentItemId)).size === r.items.length,
        'Select one or more unique shipment lines.',
      );
      for (const i of r.items) {
        const item = h.items.find((x) => x.id === i.shipmentItemId);
        ensure(
          item &&
            [i.physical, i.accepted, i.damaged, i.rejected].every(integer) &&
            i.physical > 0 &&
            i.accepted + i.damaged + i.rejected <= i.physical,
          'Physical, accepted, damaged and rejected amounts must reconcile.',
        );
        ensure(
          physical(d, item.id) < item.quantity,
          'The entire shipment line has already been received.',
        );
        ensure(!i.excessApproved, 'Excess stock requires separate approval.');
      }
      const links = scope(h.vendorId, h.plantId);
      d.receipts.push({ ...r, user: s.userId });
      const receivedOrders = new Set(
        r.items
          .filter((item) => item.accepted > 0)
          .map((item) => {
            const shipmentItem = h.items.find(
              (i) => i.id === item.shipmentItemId,
            );
            return (
              shipmentItem &&
              batchLink(d, shipmentItem.batchId).line?.demandOrderId
            );
          }),
      );
      for (const id of receivedOrders)
        sourcingUpdate(id, 'Components received at the assembly plant.');
      event(
        'goods-receipts',
        r.id,
        'Goods receipt confirmed',
        null,
        r,
        r.number,
        links,
      );
      break;
    }
    case 'excess': {
      const row = receiptLines(d).find(
        (r) => r.receipt.id === c.id && r.item.shipmentItemId === c.itemId,
      );
      ensure(row, 'Receipt line was not found.');
      const links = scope(row.shipment.vendorId, row.shipment.plantId);
      const approved = row.item.accepted - row.regularAccepted;
      ensure(
        approved > row.item.excessApproved,
        'There is no accepted excess awaiting approval.',
      );
      event(
        'goods-receipts',
        c.id,
        'Excess stock approved',
        row.item.excessApproved,
        approved,
        row.receipt.number,
        links,
      );
      row.item.excessApproved = approved;
      break;
    }
    case 'bom': {
      const b = c.record;
      ensure(
        d.products.some((p) => p.id === b.productId && p.active) &&
          b.revision.trim() &&
          b.items.length &&
          b.items.some((i) => i.mandatory),
        'Select an active product, revision and mandatory components.',
      );
      ensure(
        new Set(b.items.map((i) => i.componentId)).size === b.items.length &&
          b.items.every(
            (i) =>
              integer(i.perUnit) &&
              i.perUnit > 0 &&
              d.components.some((x) => x.id === i.componentId && x.active),
          ),
        'BOM components must be unique and have positive quantities.',
      );
      ensure(
        !d.boms.some(
          (p) =>
            p.id !== b.id &&
            p.productId === b.productId &&
            p.revision === b.revision,
        ),
        'A BOM with this revision already exists.',
      );
      const prev = d.boms.find((x) => x.id === b.id);
      ensure(
        !prev || !d.assemblies.some((a) => a.bomId === b.id),
        'Create a new revision for a BOM used by an assembly order.',
      );
      put(d.boms, b);
      event('bom', b.id, 'BOM saved', prev, b, b.revision);
      break;
    }
    case 'assembly': {
      const a = c.record;
      const links = scope(undefined, a.plantId);
      const prev = d.assemblies.find((x) => x.id === a.id);
      if (a.demandOrderId) {
        const demand = d.customerOrders?.find(
          (order) => order.id === a.demandOrderId,
        );
        const bom = d.boms.find((record) => record.id === a.bomId);
        ensure(
          demand?.plantId === a.plantId &&
            customerOrderLines(demand).some(
              (line) => line.productId === bom?.productId,
            ),
          'Link demand for the assembly product and plant.',
        );
      }
      ensure(
        a.number.trim() &&
          !d.assemblies.some((x) => x.id !== a.id && x.number === a.number),
        'Enter a unique assembly order number.',
      );
      ensure(
        d.boms.some((b) => b.id === a.bomId) &&
          d.plants.some((p) => p.id === a.plantId && p.active) &&
          integer(a.quantity) &&
          a.quantity > 0 &&
          date(a.needBy),
        'Select a BOM, plant, date and positive assembly quantity.',
      );
      const reservation = d.reservations.find((r) => r.assemblyId === a.id);
      ensure(
        !reservation ||
          a.status === 'Cancelled' ||
          (a.plantId === prev?.plantId &&
            a.bomId === prev?.bomId &&
            a.quantity >= reservation.units),
        'Release stock before changing the plant, BOM or quantity.',
      );
      if (a.status === 'Cancelled')
        d.reservations = d.reservations.filter((r) => r.assemblyId !== a.id);
      const r = { ...a, decisions: prev?.decisions ?? [] };
      put(d.assemblies, r);
      for (const demandId of new Set([a.demandOrderId, prev?.demandOrderId])) {
        if (!demandId) continue;
        const demand = d.customerOrders?.find(
          (o) => o.id === demandId && o.type === 'Customer Order',
        );
        if (
          !demand ||
          isOutbound(demand.status) ||
          demand.status === 'Delivered'
        )
          continue;
        const progress = assemblyProgress(d, demand);
        if (!progress.complete && demand.status === 'Ready to Dispatch') {
          recordUpdate(demand, {
            status: progress.linked ? 'In Assembly' : 'In Fulfillment',
            note: 'Assembly quantities revised. Dispatch is pending.',
          });
        } else if (a.demandOrderId !== demandId || a.status === 'Cancelled') {
          continue;
        } else if (progress.complete && demand.status !== 'Ready to Dispatch') {
          recordUpdate(demand, {
            status: 'Ready to Dispatch',
            note: 'Assembly complete for all ordered products.',
          });
        } else if (
          !progress.complete &&
          (a.status === 'Released' || a.status === 'Completed') &&
          (prev?.status !== a.status ||
            prev.demandOrderId !== a.demandOrderId ||
            prev.quantity !== a.quantity)
        ) {
          recordUpdate(demand, {
            status: 'In Assembly',
            note: progress.completed
              ? `${progress.completed} of ${progress.total} units assembled.`
              : 'Assembly released for production.',
          });
        } else if (demand.status === 'Confirmed') {
          recordUpdate(demand, {
            status: 'In Fulfillment',
            note: 'Assembly planned.',
          });
        }
      }
      event(
        'assembly-orders',
        a.id,
        'Assembly order saved',
        prev,
        r,
        a.number,
        links,
      );
      break;
    }
    case 'reserve': {
      const a = assembly(c.id);
      const r = readiness(d, a);
      ensure(
        integer(c.units) &&
          c.units <= r.current &&
          !['Completed', 'Cancelled'].includes(a.status),
        'Reserve only units fully supported by usable, unallocated inventory.',
      );
      const prev = d.reservations.find((r) => r.assemblyId === a.id);
      d.reservations = d.reservations.filter((x) => x.assemblyId !== a.id);
      const next = {
        id: prev?.id ?? uid(),
        assemblyId: a.id,
        units: c.units,
        date: d.day,
        items: r.rows
          .filter((x) => x.mandatory)
          .map((x) => ({
            componentId: x.componentId,
            quantity: x.perUnit * c.units,
          })),
      };
      if (c.units) d.reservations.push(next);
      event(
        'assembly-orders',
        a.id,
        c.units
          ? 'Inventory reservation saved'
          : 'Inventory reservation released',
        prev,
        next,
        a.number,
        scope(undefined, a.plantId),
      );
      break;
    }
    case 'allocate-priority': {
      const rank = { Critical: 0, High: 1, Normal: 2 };
      const queue = d.assemblies
        .filter(
          (a) =>
            ['Planned', 'Released'].includes(a.status) &&
            (!s.plantId || s.plantId === a.plantId),
        )
        .sort(
          (a, b) =>
            rank[a.priority] - rank[b.priority] ||
            a.needBy.localeCompare(b.needBy) ||
            a.number.localeCompare(b.number),
        );
      const previous = d.reservations.filter((r) =>
        queue.some((a) => a.id === r.assemblyId),
      );
      d.reservations = d.reservations.filter(
        (r) => !queue.some((a) => a.id === r.assemblyId),
      );
      for (const a of queue) {
        const r = readiness(d, a);
        if (!r.current) continue;
        d.reservations.push({
          id: previous.find((p) => p.assemblyId === a.id)?.id ?? uid(),
          assemblyId: a.id,
          units: r.current,
          date: d.day,
          items: r.rows
            .filter((x) => x.mandatory)
            .map((x) => ({
              componentId: x.componentId,
              quantity: x.perUnit * r.current,
            })),
        });
      }
      event(
        'assembly-orders',
        'priority',
        'Inventory allocated by priority',
        previous,
        d.reservations.filter((r) => queue.some((a) => a.id === r.assemblyId)),
        'Priority, need-by date, and order number determine allocation',
        scope(undefined, s.plantId),
      );
      break;
    }
    case 'decision': {
      const a = assembly(c.id);
      ensure(
        c.label.trim() && c.note.trim(),
        'Add a planning decision and note.',
      );
      const r = {
        id: uid(),
        date: d.day,
        type: c.label,
        note: c.note,
        user: s.userId,
      };
      a.decisions.push(r);
      event(
        'assembly-orders',
        a.id,
        'Planning decision recorded',
        null,
        r,
        c.label,
        scope(undefined, a.plantId),
      );
      break;
    }
    case 'exception': {
      const e = exceptions(d).find((e) => e.id === c.id);
      ensure(e, 'Exception was not found.');
      const links = scope(e.vendorId, e.plantId);
      ensure(
        !isVendor(s.role) || !e.assemblyId,
        'This exception belongs to the planning workspace.',
      );
      ensure(
        !c.owner || d.users.some((u) => u.id === c.owner && u.active),
        'Choose an active owner.',
      );
      const r = { ...e, status: c.status, notes: c.notes, owner: c.owner };
      d.exceptions[c.id] = r;
      event(
        'exceptions',
        e.id,
        'Exception ' + r.status.toLowerCase(),
        e,
        r,
        e.type,
        links,
      );
      break;
    }
    case 'comment': {
      ensure(
        canRead(s.role, c.entity) && c.text.trim(),
        'Enter a comment for an accessible record.',
      );
      let links: ReturnType<typeof scope>;
      if (c.entity === 'assembly-orders')
        links = scope(undefined, assembly(c.id).plantId);
      else if (c.entity === 'shipments' || c.entity === 'dispatch') {
        const h = shipment(c.id);
        links = scope(h.vendorId, h.plantId);
      } else {
        ensure(
          ['purchase-orders', 'production', 'quality'].includes(c.entity),
          'This record does not support comments.',
        );
        const q =
          c.entity === 'quality'
            ? d.inspections.find((q) => q.id === c.id)
            : undefined;
        const p = order(
          c.entity === 'purchase-orders'
            ? c.id
            : batch(q?.batchId ?? c.id).orderId,
        );
        links = scope(p.vendorId, p.plantId);
      }
      const comment = {
        id: uid(),
        entity: c.entity,
        entityId: c.id,
        text: c.text.trim(),
        user: s.userId,
        date: d.day,
      };
      d.comments.push(comment);
      event(
        c.entity,
        c.id,
        'Comment added',
        null,
        comment,
        comment.text,
        links,
      );
      break;
    }
    case 'settings': {
      const r = c.settings;
      ensure(
        integer(r.updateDays) &&
          r.updateDays > 0 &&
          integer(r.criticalDays) &&
          r.criticalDays > 0 &&
          r.weights.every(integer) &&
          sum(r.weights, (w) => w) === 100,
        'Thresholds must be positive and score weights must sum to 100.',
      );
      ensure(
        new Set(r.milestones.map((m) => m.id)).size === r.milestones.length &&
          new Set(r.milestones.map((m) => m.sequence)).size ===
            r.milestones.length &&
          r.milestones.every((m) => m.name.trim() && integer(m.sequence)) &&
          d.settings.milestones.every((m) =>
            r.milestones.some((n) => n.id === m.id),
          ) &&
          r.milestones.find((m) => m.id === 'm6')?.enabled,
        'Keep historical milestone identifiers and an enabled completion milestone.',
      );
      event(
        'workflow',
        'settings',
        'Workflow configuration updated',
        d.settings,
        r,
        'Workflow, risk and measurement preferences',
      );
      d.settings = r;
      break;
    }
    case 'integration': {
      const i = d.integrations.find((i) => i.id === c.id);
      ensure(i, 'Integration was not found.');
      const prev = { ...i };
      if (c.action === 'configure') {
        ensure(c.alias?.trim(), 'Enter a demo configuration name.');
        i.alias = c.alias;
        i.status = 'Configured';
      }
      if (c.action === 'connect') i.status = 'Connected';
      if (c.action === 'sync') {
        ensure(
          i.status === 'Connected',
          'Simulate a connection before synchronizing.',
        );
        i.lastSync = d.day;
      }
      event('integrations', i.id, 'Simulated ' + c.action, prev, i, i.name);
      break;
    }
    case 'import': {
      ensure(c.orders.length > 0, 'There are no valid orders to import.');
      for (const p of c.orders) {
        ensure(
          !d.orders.some((o) => o.id === p.id),
          'This source identifier has already been imported.',
        );
        verifyOrder(p);
        d.orders.push({ ...p, status: 'Issued', revisions: [] });
        event(
          'purchase-orders',
          p.id,
          'Simulated ERP order imported',
          null,
          p,
          p.number,
          scope(p.vendorId, p.plantId),
        );
      }
      break;
    }
    case 'read': {
      const entries = d.notifications.filter(
        (n) => (!c.id || n.id === c.id) && readableNotification(s, n),
      );
      for (const n of entries)
        if (!n.readBy.includes(s.userId)) n.readBy.push(s.userId);
      return d;
    }
    case 'date': {
      ensure(
        integer(c.days) && c.days > 0 && c.days <= 365,
        'Advance by 1 to 365 days.',
      );
      const before = d.day;
      d.day = dateAt(d.day, c.days);
      event(
        'demo',
        'clock',
        'Demo date advanced',
        before,
        d.day,
        'Simulated business date updated',
      );
      break;
    }
    case 'risk':
      event(
        'demo',
        'risks',
        'Risk check completed',
        null,
        exceptions(d).filter((e) => e.active).length,
        'Operational risks recalculated',
      );
      break;
  }
  return refreshRisks(d);
}
export type { IntegrationConfig };
