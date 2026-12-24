import { addDays, formatISO, parseISO } from 'date-fns';
import {
  admin,
  customer,
  logistics,
  milestoneNames,
  planner,
  qualityTeam,
  roles,
  vendorCoordinator,
  vendorProduction,
  type Data,
  type ShipmentStatus,
  type User,
} from './model';

export const dateAt = (day: string, offset = 0) =>
  formatISO(addDays(parseISO(day), offset), { representation: 'date' });
export const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
export const milestones = milestoneNames.map((name, sequence) => ({
  id: 'm' + sequence,
  name,
  sequence,
  mandatory: false,
  enabled: true,
}));
export const scenarios = [
  'Normal Supply Chain Operations',
  'Critical Vendor Production Delay',
  'Quality Inspection Failure',
  'Shipment ETA Delay',
  'Partial Goods Receipt',
  'Assembly Material Shortage',
  'Stale Vendor Updates',
  'High Vendor Rejection Rate',
];
const vendorNames = [
  'Apex Engine Systems',
  'Precision Transmission Technologies',
  'SafeMotion Brake Systems',
  'ElectroLink Components',
  'Prime Steering Solutions',
  'Bharat Fabrication Industries',
  'AutoTech Electronics',
  'Velocity Suspension Systems',
  'Industrial Bearing Solutions',
  'Nova Electrical Systems',
];
const componentNames = [
  'Engine Assembly',
  'Transmission Assembly',
  'Brake Assembly',
  'Electrical Harness',
  'Steering Assembly',
  'Suspension System',
  'ECU Module',
  'Radiator',
  'Fuel Pump',
  'Wheel Assembly',
  'Bearing Assembly',
  'Chassis Frame',
  'Steering Pump',
  'Sensor Module',
  'Battery Assembly',
  'Drive Shaft',
  'Alternator',
  'Door Module',
  'Coolant Tank',
  'Airbag Module',
  'Clutch Kit',
  'Hub Assembly',
];
const codes = [
  'ENG',
  'TRN',
  'BRK',
  'ELH',
  'STR',
  'SUS',
  'ECU',
  'RAD',
  'FLP',
  'WHL',
  'BRG',
  'CHS',
  'STP',
  'SNS',
  'BAT',
  'DSH',
  'ALT',
  'DRM',
  'CLT',
  'AIR',
  'CLK',
  'HUB',
];
const userNames = [
  'Aarav Mehta',
  'Diya Sharma',
  'Vikram Rao',
  'Neha Iyer',
  'Karan Patel',
  'Rohan Singh',
  'Ishita Nair',
  'Meera Joshi',
  'Arjun Kapoor',
];
const customerAccounts = [
  { id: 'u9', name: 'Bharat Mobility Fleet Ltd.', orderId: 'co-1' },
  { id: 'u10', name: 'Deccan Commercial Motors', orderId: 'co-3' },
  { id: 'u11', name: 'Western Logistics Corp', orderId: 'co-4' },
];

// Only the three known sample orders can be attributed to an account on upgrade.
export function withCustomerAccounts(data: Data): Data {
  const accounts: User[] = customerAccounts
    .filter((a) => !data.users.some((u) => u.id === a.id))
    .map(({ id, name }) => ({
      id,
      name,
      email: id + '@customer.example',
      role: customer,
      active: true,
      vendorIds: [],
    }));
  return {
    ...data,
    users: [...data.users, ...accounts],
    customerOrders: data.customerOrders?.map((order) => {
      const account = customerAccounts.find(
        (a) => a.orderId === order.id && a.name === order.customer,
      );
      return account && order.type === 'Customer Order' && !order.customerId
        ? { ...order, customerId: account.id }
        : order;
    }),
  };
}

export function seed(day = today()): Data {
  const d = (offset: number) => dateAt(day, offset);
  const plants = [
    'Pune Manufacturing Plant',
    'Chennai Assembly Plant',
    'Greater Noida Manufacturing Plant',
  ].map((name, i) => ({
    id: 'p' + i,
    code: ['PUN', 'CHE', 'GNO'][i],
    name,
    city: ['Pune', 'Chennai', 'Greater Noida'][i],
    active: true,
  }));
  const components = componentNames.map((name, i) => ({
    id: 'c' + i,
    code: codes[i] + '-' + (101 + i),
    name,
    revision: '0' + (1 + (i % 3)),
    unit: 'EA',
    category: ['Powertrain', 'Mechanical', 'Electrical'][i % 3],
    critical: i < 5,
    active: true,
  }));
  const vendors: Data['vendors'] = vendorNames.map((name, i) => ({
    id: 'v' + i,
    code: 'VEN-' + (101 + i),
    name,
    contact: {
      name: userNames[(i + 1) % 9],
      email: 'orders@' + name.split(' ')[0].toLowerCase() + '.example',
      phone: '+91 90000 ' + (41000 + i),
    },
    address: 42 + i + ' Industrial Estate',
    city: [
      'Pune',
      'Chennai',
      'Nashik',
      'Bengaluru',
      'Pune',
      'Faridabad',
      'Chennai',
      'Hosur',
      'Rajkot',
      'Noida',
    ][i],
    state: [
      'Maharashtra',
      'Tamil Nadu',
      'Maharashtra',
      'Karnataka',
      'Maharashtra',
      'Haryana',
      'Tamil Nadu',
      'Tamil Nadu',
      'Gujarat',
      'Uttar Pradesh',
    ][i],
    category: components[i].category,
    plantIds: plants.map((p) => p.id),
    componentIds: components.map((c) => c.id),
    status: 'Active',
    onboarded: d(-420 + i * 21),
    documents: [],
    history: [3, 2, 1].map((month) => ({
      date: d(-month * 30),
      score: 76 + ((i * 11 + month * 7) % 23),
    })),
  }));
  const users = roles
    .filter((role) => role !== customer)
    .map((role, i) => ({
      id: 'u' + i,
      name: userNames[i],
      email: userNames[i].toLowerCase().replace(' ', '.') + '@apex.example',
      role,
      active: true,
      vendorIds:
        role === vendorCoordinator || role === vendorProduction
          ? vendors.map((v) => v.id)
          : [],
      transporterIds: role === logistics ? ['t0', 't1'] : undefined,
    }));
  const products = [
    'Apex X1 Automobile',
    'Apex T2 Utility',
    'Apex E1 Electric',
  ].map((name, i) => ({
    id: 'product' + i,
    name,
    code: ['X1', 'T2', 'E1'][i],
    active: true,
  }));
  const boms = [
    [0, 1, 2, 3, 4],
    [5, 7, 9, 11],
    [6, 13, 14, 17],
  ].map((ids, i) => ({
    id: 'bom' + i,
    productId: products[i].id,
    revision: 'A',
    items: ids.map((id) => ({
      componentId: 'c' + id,
      perUnit: id === 9 ? 4 : 1,
      mandatory: true,
    })),
  }));
  const assemblies: Data['assemblies'] = [100, 140, 80, 120, 60, 72].map(
    (quantity, i) => ({
      id: 'asm' + i,
      number: 'ASO-' + (1048 + i),
      bomId: 'bom' + [0, 1, 2, 1, 2, 0][i],
      plantId: 'p' + (i % 3),
      quantity,
      needBy: d(4 + i * 2),
      priority: i === 0 ? 'Critical' : i % 2 === 0 ? 'High' : 'Normal',
      status: 'Planned',
      notes:
        i === 0
          ? 'Priority 100-vehicle build for the Pune line.'
          : 'Scheduled assembly run.',
      decisions: [],
    }),
  );
  const orders: Data['orders'] = [];
  const batches: Data['batches'] = [];
  const inspections: Data['inspections'] = [];
  const releases: Data['releases'] = [];
  const finished: Data['finished'] = [];
  const shipments: Data['shipments'] = [];
  const receipts: Data['receipts'] = [];
  const audit: Data['audit'] = [];
  for (let i = 0; i < 36; i++) {
    const vendorId = 'v' + (i % 10);
    const plantId = 'p' + (i < 5 ? 0 : i % 3);
    const id = 'po' + i;
    const required = d(i < 5 ? 3 : (i % 18) - 8);
    const lifecycle = i === 25 ? 'Issued' : i === 27 ? 'Draft' : 'Acknowledged';
    const number = 'PO-' + day.slice(0, 4) + '-' + (4201 + i);
    const lines = i < 5 ? 1 : 2;
    orders.push({
      id,
      number,
      vendorId,
      plantId,
      date: d(-36 + (i % 16)),
      required,
      originalCommit: lifecycle === 'Acknowledged' ? required : undefined,
      productionCommit: lifecycle === 'Acknowledged' ? d(-3) : undefined,
      priority: i < 5 ? 'Critical' : i % 3 ? 'Normal' : 'High',
      notes:
        i < 5
          ? 'Apex X1 launch allocation.'
          : 'Scheduled replenishment for the manufacturing line.',
      status: lifecycle,
      revisions: [],
      items: Array.from({ length: lines }, (_, j) => ({
        id: 'line' + i + '-' + j,
        componentId:
          'c' +
          (i < 5
            ? i
            : i % 3 === 0
              ? 5 + ((i + j) % 17)
              : 5 + ((i * 2 + j) % 17)),
        quantity: i < 5 ? 100 : 100 + 25 * ((i + j) % 6),
        required,
        committed: required,
        schedules: [],
      })),
    });
    if (lifecycle !== 'Acknowledged') continue;
    for (const [j, item] of orders[i].items.entries()) {
      const batchId = 'b' + i + '-' + j;
      const complete =
        (i >= 1 && i <= 3) || (i >= 5 && i <= 24 && j === 0) || i >= 30;
      const planned = item.quantity;
      const produced = complete
        ? planned
        : i === 26
          ? 0
          : i === 4
            ? 24
            : Math.floor(planned * (0.26 + (i % 5) * 0.1));
      const completeDay = complete ? d(-14 + (i % 4)) : undefined;
      batches.push({
        id: batchId,
        number: 'BAT-' + (2600 + i) + '-' + (j + 1),
        orderId: id,
        itemId: item.id,
        planned,
        produced,
        rejected: 0,
        rework: 0,
        milestone: complete ? 'm6' : i === 26 ? 'm1' : 'm5',
        plannedStart: d(-20),
        plannedEnd: d(i === 4 ? -3 : -7 + (i % 9)),
        expected: d(i === 4 ? 8 : complete ? -7 + (i % 9) : 3 + (i % 9)),
        actualStart: i === 26 ? undefined : d(-19),
        actualEnd: completeDay,
        delay:
          i === 4
            ? 'Tooling calibration pushed the steering line behind plan.'
            : '',
        updated: d(i === 4 ? -7 : -i % 4),
        updatedBy: 'u3',
        updates:
          i === 26
            ? [
                {
                  date: d(-4),
                  milestone: 'm1',
                  produced: 0,
                  user: 'u3',
                  note: 'Material requirements reviewed',
                },
              ]
            : [
                {
                  date: d(-19),
                  milestone: 'm4',
                  produced: 0,
                  user: 'u3',
                  note: 'Production started',
                },
              ],
        documents: [],
      });
      if (!complete) continue;
      const failed = i === 21 || i === 32;
      const pending = i === 23 || i === 33;
      const inspectionId = 'q' + i + '-' + j;
      const accepted =
        failed || pending ? 0 : planned - (i > 5 && i % 4 === 0 ? 5 : 0);
      inspections.push({
        id: inspectionId,
        number: 'QI-' + (8100 + i) + '-' + (j + 1),
        batchId,
        inspected: pending ? 0 : planned,
        accepted,
        rejected: pending ? 0 : planned - accepted,
        defect: failed
          ? 'Dimensional tolerance'
          : accepted < planned && !pending
            ? 'Surface finish'
            : '',
        notes: failed
          ? 'Hold for corrective action.'
          : 'Incoming lot sampling and visual verification.',
        date: completeDay ? dateAt(completeDay, 2) : d(-7),
        inspector: 'u4',
        status: failed ? 'Failed' : pending ? 'Inspection Requested' : 'Passed',
        documents: [],
      });
      if (!accepted) continue;
      releases.push({
        inspectionId,
        quantity: accepted,
        date: completeDay ? dateAt(completeDay, 3) : d(-6),
      });
      finished.push({
        batchId,
        packed: true,
        labeled: true,
        authorized: i !== 24,
        hold: i === 24 ? 'Label reconciliation required' : '',
      });
      if (j !== 0 || i === 1 || i > 20) continue;
      const status: ShipmentStatus =
        i === 2
          ? 'In Transit'
          : i === 3 || i <= 15
            ? 'Delivered'
            : i === 16
              ? 'Planned'
              : i === 17
                ? 'Picked Up'
                : i === 18
                  ? 'Pickup Scheduled'
                  : i === 19
                    ? 'Out for Delivery'
                    : 'In Transit';
      const eta = d(
        status === 'Delivered' ? -2 : i === 20 ? -1 : i === 2 ? 1 : (i % 3) + 1,
      );
      const shipmentId = 'sh' + i;
      shipments.push({
        id: shipmentId,
        number: 'SHP-' + (6000 + i),
        vendorId,
        plantId,
        transporterId: 't' + (i % 3),
        source: vendors[i % 10].city,
        vehicle: 'MH 12 QX ' + (4400 + i),
        driver: 'Anil Kumar',
        phone: '+91 90000 71234',
        tracking: 'TRK' + (9320100 + i),
        pickup:
          status === 'Planned' || status === 'Pickup Scheduled' ? d(0) : d(-5),
        dispatch:
          status === 'Planned' ||
          status === 'Pickup Scheduled' ||
          status === 'Picked Up'
            ? d(0)
            : d(-4),
        actualPickup:
          status === 'Planned' || status === 'Pickup Scheduled'
            ? undefined
            : d(-5),
        actualDispatch: ['Planned', 'Pickup Scheduled', 'Picked Up'].includes(
          status,
        )
          ? undefined
          : d(-4),
        delivered: status === 'Delivered' ? d(i === 10 ? -1 : -2) : undefined,
        eta,
        originalEta: eta,
        delay: i === 20 ? 'Transit checkpoint missed' : '',
        packages: Math.ceil(accepted / 10),
        remarks: '',
        status,
        items: [{ id: 'si' + i, batchId, quantity: accepted }],
        events: [
          {
            id: 'ev' + i,
            date: d(-5),
            location: vendors[i % 10].city,
            title: 'Shipment Created',
            status: 'Planned',
            note: 'Carrier booking confirmed.',
            user: 'u5',
          },
          {
            id: 'ev2-' + i,
            date: status === 'Delivered' ? d(-2) : d(-1),
            location:
              status === 'Delivered'
                ? plants.find((p) => p.id === plantId)!.city
                : status === 'Planned' ||
                    status === 'Pickup Scheduled' ||
                    status === 'Picked Up'
                  ? vendors[i % 10].city
                  : 'Regional checkpoint',
            title: status,
            status,
            note: 'Tracking update recorded.',
            user: 'u5',
          },
        ],
        documents: [],
      });
      if (status === 'Delivered')
        receipts.push({
          id: 'gr' + i,
          number: 'GRN-' + (3200 + i),
          shipmentId,
          date: d(i === 10 ? -1 : -2),
          user: 'u6',
          notes:
            i === 12
              ? 'Short delivery and packaging damage.'
              : 'Received at inbound dock.',
          proof: 'Dock confirmation',
          items: [
            {
              shipmentItemId: 'si' + i,
              physical: accepted - (i === 12 ? 5 : 0),
              accepted: accepted - (i === 12 ? 8 : 0),
              damaged: i === 12 ? 3 : 0,
              rejected: 0,
              excessApproved: 0,
            },
          ],
        });
      audit.push({
        id: 'audit' + i,
        entity: 'shipments',
        entityId: shipmentId,
        action:
          status === 'Delivered' ? 'Shipment delivered' : 'Tracking updated',
        before: null,
        after: status,
        user: 'u5',
        role: logistics,
        date: d(status === 'Delivered' ? -2 : -1),
        description: number + ' · ' + vendors[i % 10].name,
        vendorId,
        plantId,
      });
    }
  }
  return withCustomerAccounts({
    day,
    initializedDay: day,
    manufacturer: {
      id: 'apex',
      name: 'Apex Automotive Manufacturing Pvt. Ltd.',
    },
    users,
    plants,
    vendors,
    components,
    products,
    boms,
    leads: [],
    quoteRequests: [],
    orders,
    batches,
    inspections,
    releases,
    finished,
    shipments,
    receipts,
    assemblies,
    audit,
    transporters: [
      'BlueRoute Logistics',
      'Deccan Freightways',
      'NorthStar Carriers',
    ].map((name, i) => ({
      id: 't' + i,
      code: 'TR-' + (21 + i),
      name,
      active: true,
    })),
    stock: plants.flatMap((p, i) =>
      components.map((c, j) => ({
        plantId: p.id,
        componentId: c.id,
        opening:
          i === 0 && j < 5
            ? [110, 115, 105, 0, 0][j]
            : i !== 0 && j < 5
              ? 35
              : 35 + ((j * 31 + i * 23) % 170),
        hold: j === 13 ? 8 : 0,
      })),
    ),
    reservations: [],
    customerOrders: [
      {
        id: 'co-1',
        number: 'ORD-2026-101',
        type: 'Customer Order',
        customer: customerAccounts[0].name,
        plantId: plants[0]?.id ?? 'p0',
        productId: products[0]?.id ?? 'pr0',
        quantity: 160,
        items: [
          { productId: products[0]?.id ?? 'pr0', quantity: 120 },
          { productId: products[1]?.id ?? 'pr1', quantity: 40 },
        ],
        orderDate: dateAt(day, -14),
        targetDate: dateAt(day, 10),
        priority: 'Urgent',
        status: 'In Fulfillment',
      },
      {
        id: 'co-2',
        number: 'ORD-2026-102',
        type: 'Internal Demand',
        customer: 'Pune Assembly Line B',
        plantId: plants[0]?.id ?? 'p0',
        productId: products[1]?.id ?? 'pr1',
        quantity: 105,
        items: [
          { productId: products[1]?.id ?? 'pr1', quantity: 80 },
          { productId: products[2]?.id ?? 'pr2', quantity: 25 },
        ],
        orderDate: dateAt(day, -10),
        targetDate: dateAt(day, 16),
        priority: 'High',
        status: 'Shortage Risk',
      },
      {
        id: 'co-3',
        number: 'ORD-2026-103',
        type: 'Customer Order',
        customer: customerAccounts[1].name,
        plantId: plants[1]?.id ?? plants[0]?.id ?? 'p0',
        productId: products[2]?.id ?? products[0]?.id ?? 'pr0',
        quantity: 60,
        items: [
          {
            productId: products[2]?.id ?? products[0]?.id ?? 'pr0',
            quantity: 60,
          },
        ],
        orderDate: dateAt(day, -7),
        targetDate: dateAt(day, 21),
        priority: 'Standard',
        status: 'Confirmed',
      },
      {
        id: 'co-4',
        number: 'ORD-2026-104',
        type: 'Customer Order',
        customer: customerAccounts[2].name,
        plantId: plants[0]?.id ?? 'p0',
        productId: products[0]?.id ?? 'pr0',
        quantity: 45,
        orderDate: dateAt(day, -20),
        targetDate: dateAt(day, 4),
        priority: 'High',
        status: 'Ready for Assembly',
      },
      {
        id: 'co-5',
        number: 'ORD-2026-105',
        type: 'Internal Demand',
        customer: 'Chennai Export Hub',
        plantId: plants[1]?.id ?? plants[0]?.id ?? 'p0',
        productId: products[1]?.id ?? 'pr1',
        quantity: 100,
        orderDate: dateAt(day, -3),
        targetDate: dateAt(day, 28),
        priority: 'Standard',
        status: 'Draft',
      },
    ],
    rawMaterials: [
      {
        id: 'rm-1',
        batchNo: 'RM-B-401',
        materialCode: 'RM-STL-01',
        materialName: 'CRCA High-Tensile Steel Sheet',
        category: 'Ferrous Metals',
        vendorId: vendors[0]?.id ?? 'v0',
        componentId: components[0]?.id ?? 'c0',
        productionBatchId: batches[0]?.id,
        unit: 'kg',
        required: 4800,
        procured: 5000,
        available: 2100,
        reserved: 1400,
        consumed: 1350,
        rejected: 150,
        qualityStatus: 'Passed',
        unitRate: 118,
        leadTimeDays: 3,
        receivedDate: dateAt(day, -12),
      },
      {
        id: 'rm-2',
        batchNo: 'RM-B-402',
        materialCode: 'RM-ALU-04',
        materialName: 'Die-Cast Aluminium Alloy Ingot',
        category: 'Non-Ferrous Metals',
        vendorId: vendors[1]?.id ?? vendors[0]?.id ?? 'v0',
        componentId: components[1]?.id ?? components[0]?.id ?? 'c0',
        productionBatchId: batches[1]?.id,
        unit: 'kg',
        required: 3200,
        procured: 2600,
        available: 650,
        reserved: 900,
        consumed: 1050,
        rejected: 0,
        qualityStatus: 'Passed',
        unitRate: 265,
        leadTimeDays: 4,
        receivedDate: dateAt(day, -9),
      },
      {
        id: 'rm-3',
        batchNo: 'RM-B-403',
        materialCode: 'RM-COP-09',
        materialName: 'Enamelled Copper Winding Wire',
        category: 'Electrical Conductors',
        vendorId: vendors[2]?.id ?? vendors[0]?.id ?? 'v0',
        componentId: components[2]?.id ?? components[0]?.id ?? 'c0',
        productionBatchId: batches[2]?.id,
        unit: 'kg',
        required: 1500,
        procured: 1500,
        available: 420,
        reserved: 380,
        consumed: 520,
        rejected: 180,
        qualityStatus: 'Pending',
        unitRate: 790,
        leadTimeDays: 5,
        receivedDate: dateAt(day, -4),
      },
      {
        id: 'rm-4',
        batchNo: 'RM-B-404',
        materialCode: 'RM-ELM-02',
        materialName: 'Nitrile Elastomer Seal Compound',
        category: 'Polymers & Seals',
        vendorId: vendors[3]?.id ?? vendors[0]?.id ?? 'v0',
        componentId: components[3]?.id ?? components[0]?.id ?? 'c0',
        productionBatchId: batches[3]?.id,
        unit: 'kg',
        required: 900,
        procured: 720,
        available: 120,
        reserved: 180,
        consumed: 300,
        rejected: 120,
        qualityStatus: 'Failed',
        unitRate: 340,
        leadTimeDays: 6,
        receivedDate: dateAt(day, -6),
      },
      {
        id: 'rm-5',
        batchNo: 'RM-B-405',
        materialCode: 'RM-SIL-07',
        materialName: 'Silicon Steel Stator Laminations',
        category: 'Magnetic Cores',
        vendorId: vendors[0]?.id ?? 'v0',
        componentId: components[4]?.id ?? components[0]?.id ?? 'c0',
        unit: 'tonnes',
        required: 12,
        procured: 14,
        available: 6,
        reserved: 4,
        consumed: 4,
        rejected: 0,
        qualityStatus: 'Passed',
        unitRate: 92000,
        leadTimeDays: 3,
        receivedDate: dateAt(day, -15),
      },
      {
        id: 'rm-6',
        batchNo: 'RM-B-406',
        materialCode: 'RM-RES-11',
        materialName: 'Flame-Retardant Glass-Filled Nylon',
        category: 'Engineering Plastics',
        vendorId: vendors[1]?.id ?? vendors[0]?.id ?? 'v0',
        componentId: components[5]?.id ?? components[0]?.id ?? 'c0',
        unit: 'kg',
        required: 2200,
        procured: 2200,
        available: 950,
        reserved: 600,
        consumed: 650,
        rejected: 0,
        qualityStatus: 'Passed',
        unitRate: 215,
        leadTimeDays: 2,
        receivedDate: dateAt(day, -8),
      },
    ],
    exceptions: {},
    comments: [],
    notifications: [
      {
        id: 'welcome',
        title: 'Control Tower workspace is ready',
        description:
          'Review inbound priorities and the Pune assembly schedule.',
        entity: 'dashboard',
        entityId: 'overview',
        severity: 'Information',
        date: day,
        readBy: [],
      },
    ],
    settings: {
      milestones,
      updateDays: 4,
      criticalDays: 3,
      authorization: true,
      requireQuality: true,
      deliveryRule: 'Latest approved commitment',
      weights: [40, 30, 20, 10],
      notificationRules: [
        {
          id: 'risk',
          name: 'Supply risk escalation',
          enabled: true,
          severity: 'High',
          recipient: planner,
          channels: ['Email', 'SMS'],
        },
        {
          id: 'quality',
          name: 'Quality follow-up',
          enabled: true,
          severity: 'Warning',
          recipient: qualityTeam,
        },
      ],
    },
    integrations: [
      'SAP ERP',
      'Oracle ERP',
      'NetSuite',
      'Carrier Tracking API',
      'GPS / Telematics',
      'Enterprise SSO',
      'Email Gateway',
      'SMS Gateway',
      'Business Intelligence Tools',
    ].map((name, i) => ({
      id: 'int' + i,
      name,
      purpose: [
        'Purchase order imports',
        'Procurement data exchange',
        'Inventory synchronization',
        'Shipment event exchange',
        'Vehicle location updates',
        'Identity federation',
        'Email notifications',
        'SMS notifications',
        'Operational reporting',
      ][i],
      status: 'Available',
    })),
    scenario: 'Baseline operations',
    demoStep: 0,
  });
}
export const demoAdmin = { userId: 'u0', role: admin };
export function scenarioData(index: number, day: string) {
  const data = seed(day);
  data.scenario = scenarios[index];
  const steering = data.batches.find((b) => b.id === 'b4-0')!;
  const inspection = data.inspections.find((q) => q.id === 'q22-0')!;
  const shipment = data.shipments.find((s) => s.id === 'sh2')!;
  if (index === 0) {
    steering.plannedEnd = dateAt(day, 1);
    steering.expected = dateAt(day, 1);
    steering.delay = '';
    steering.updated = day;
  }
  if (index === 1) {
    steering.expected = dateAt(day, 15);
    steering.delay = 'Press tooling failure';
  }
  if (index === 2 || index === 7) {
    data.releases = data.releases.filter(
      (r) => r.inspectionId !== inspection.id,
    );
    data.finished = data.finished.filter(
      (f) => f.batchId !== inspection.batchId,
    );
    inspection.rejected =
      index === 2
        ? inspection.inspected
        : Math.floor(inspection.inspected * 0.7);
    inspection.accepted = inspection.inspected - inspection.rejected;
    inspection.status = index === 2 ? 'Failed' : 'Quality Hold';
    inspection.defect = 'Torque tolerance';
  }
  if (index === 3) {
    shipment.eta = dateAt(day, 12);
    shipment.delay = 'Road closure';
    shipment.severity = 'Critical';
  }
  if (index === 4) {
    const receipt = data.receipts.find((r) => r.id === 'gr3')!;
    Object.assign(receipt.items[0], { physical: 85, accepted: 80, damaged: 5 });
  }
  if (index === 5)
    data.stock.find(
      (s) => s.plantId === 'p0' && s.componentId === 'c0',
    )!.opening = 0;
  if (index === 6)
    data.batches
      .filter((b) => b.orderId === 'po4' || b.orderId === 'po14')
      .forEach((b) => {
        b.updated = dateAt(day, -12);
      });
  return data;
}
