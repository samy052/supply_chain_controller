import {
  Activity,
  AlertTriangle,
  Archive,
  BarChart3,
  Bell,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  Factory,
  FileChartColumn,
  FileClock,
  FileText,
  Inbox,
  Gauge,
  Layers3,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Package,
  PackageCheck,
  Plug,
  Route,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Truck,
  Users,
  Warehouse,
  Workflow,
} from 'lucide-react';
import {
  admin,
  customer,
  logistics,
  management,
  planner,
  procurement,
  qualityTeam,
  vendorCoordinator,
  vendorProduction,
  warehouse,
  type Role,
} from './model';

export const navigation = [
  {
    label: 'Order Management',
    standalone: true,
    items: [
      { key: 'customer-orders', label: 'Order Management', icon: ShoppingBag },
    ],
  },
  {
    label: 'Component Requirements',
    items: [
      { key: 'bom', label: 'Bill of Materials', icon: Workflow },
      { key: 'components', label: 'Component Master', icon: Boxes },
      { key: 'products', label: 'Product Master', icon: Layers3 },
    ],
  },
  {
    label: 'Vendor & Purchasing',
    items: [
      { key: 'vendors', label: 'Vendor Management', icon: Users },
      { key: 'leads', label: 'Leads', icon: Inbox },
      { key: 'quote-requests', label: 'Quote Requests', icon: FileText },
      { key: 'purchase-orders', label: 'Purchase Orders', icon: ClipboardList },
      {
        key: 'vendor-acknowledgment',
        label: 'Vendor Acknowledgment',
        icon: ClipboardCheck,
      },
    ],
  },
  {
    label: 'Materials & Manufacturing',
    items: [
      { key: 'raw-materials', label: 'Raw Material Management', icon: Package },
      { key: 'production', label: 'Production Tracking', icon: Factory },
      { key: 'milestones', label: 'Production Milestones', icon: ListChecks },
      { key: 'quality', label: 'Quality Inspection', icon: ShieldCheck },
      {
        key: 'finished-goods',
        label: 'Finished Goods Readiness',
        icon: PackageCheck,
      },
    ],
  },
  {
    label: 'Logistics & Receiving',
    items: [
      { key: 'dispatch', label: 'Dispatch Management', icon: Archive },
      { key: 'shipments', label: 'Shipment Tracking', icon: Truck },
      { key: 'goods-receipts', label: 'Goods Receipt', icon: ClipboardCheck },
      { key: 'inventory', label: 'Inventory Availability', icon: Warehouse },
    ],
  },
  {
    label: 'Assembly Planning',
    items: [
      { key: 'assembly-readiness', label: 'Assembly Readiness', icon: Gauge },
      { key: 'assembly-orders', label: 'Assembly Orders', icon: Settings2 },
      { key: 'final-assembly', label: 'Final Assembly', icon: Factory },
    ],
  },
  {
    label: 'Monitoring & Reports',
    items: [
      { key: 'dashboard', label: 'Control Tower', icon: LayoutDashboard },
      { key: 'exceptions', label: 'Exception Center', icon: AlertTriangle },
      { key: 'notifications', label: 'Notifications', icon: Bell },
      { key: 'reports', label: 'Operational Reports', icon: FileChartColumn },
      { key: 'analytics', label: 'KPI Analytics', icon: Gauge },
      {
        key: 'vendor-performance',
        label: 'Vendor Performance',
        icon: BarChart3,
      },
      { key: 'activity', label: 'Activity Feed', icon: Activity },
      { key: 'audit-logs', label: 'Audit Logs', icon: FileClock },
    ],
  },
  {
    label: 'Administration',
    items: [
      { key: 'users', label: 'Users and Roles', icon: Users },
      { key: 'plants', label: 'Plants and Locations', icon: MapPin },
      { key: 'transporters', label: 'Transporter Master', icon: Truck },
      {
        key: 'workflow',
        label: 'Workflow Configuration',
        icon: SlidersHorizontal,
      },
      { key: 'notification-rules', label: 'Notification Rules', icon: Bell },
      { key: 'integrations', label: 'Integration Settings', icon: Plug },
      { key: 'demo', label: 'Demo Settings', icon: Route },
    ],
  },
  {
    label: 'AI Assistant',
    items: [{ key: 'ask-ai', label: 'Ask AI', icon: Sparkles }],
  },
];
export const modules = navigation.flatMap((group) =>
  group.items.map((item) => ({ ...item, group: group.label })),
);
const moduleLabels = new Map(modules.map(({ key, label }) => [key, label]));
const reads: Record<Role, string[]> = {
  [admin]: ['*'],
  [customer]: ['dashboard', 'customer-orders', 'notifications'],
  [procurement]: [
    'dashboard',
    'exceptions',
    'activity',
    'customer-orders',
    'vendors',
    'purchase-orders',
    'components',
    'raw-materials',
    'production',
    'milestones',
    'quality',
    'shipments',
    'reports',
    'vendor-performance',
    'analytics',
  ],
  [vendorCoordinator]: [
    'leads',
    'quote-requests',
    'dashboard',
    'exceptions',
    'activity',
    'purchase-orders',
    'raw-materials',
    'production',
    'milestones',
    'quality',
    'finished-goods',
    'dispatch',
    'shipments',
  ],
  [vendorProduction]: [
    'leads',
    'quote-requests',
    'dashboard',
    'exceptions',
    'activity',
    'purchase-orders',
    'raw-materials',
    'production',
    'milestones',
    'quality',
  ],
  [qualityTeam]: [
    'dashboard',
    'exceptions',
    'activity',
    'purchase-orders',
    'raw-materials',
    'production',
    'quality',
    'finished-goods',
    'reports',
  ],
  [logistics]: [
    'dashboard',
    'exceptions',
    'activity',
    'dispatch',
    'shipments',
    'finished-goods',
  ],
  [warehouse]: [
    'dashboard',
    'exceptions',
    'activity',
    'shipments',
    'goods-receipts',
    'inventory',
  ],
  [planner]: [
    'dashboard',
    'exceptions',
    'activity',
    'customer-orders',
    'inventory',
    'components',
    'products',
    'bom',
    'assembly-orders',
    'assembly-readiness',
    'reports',
  ],
  [management]: [
    'dashboard',
    'exceptions',
    'activity',
    'customer-orders',
    'raw-materials',
    'reports',
    'vendor-performance',
    'analytics',
    'assembly-readiness',
  ],
};
const writes = {
  master: [admin],
  'create-lead': [admin],
  'request-quotes': [admin],
  'issue-quote-order': [admin],
  'submit-quote': [vendorCoordinator, vendorProduction],
  order: [procurement],
  demand: [procurement, planner],
  'place-order': [customer],
  'update-customer-order': [admin],
  'confirm-delivery': [customer],
  acknowledge: [vendorCoordinator],
  batch: [vendorProduction],
  'raw-material': [procurement, vendorProduction, vendorCoordinator],
  request: [vendorProduction, qualityTeam],
  inspect: [qualityTeam],
  finish: [vendorCoordinator, qualityTeam],
  ship: [vendorCoordinator, logistics],
  track: [logistics],
  receipt: [warehouse],
  excess: [],
  plan: [planner],
  exception: [
    procurement,
    qualityTeam,
    logistics,
    warehouse,
    planner,
    vendorCoordinator,
    vendorProduction,
  ],
  comment: [
    procurement,
    vendorCoordinator,
    vendorProduction,
    qualityTeam,
    logistics,
    warehouse,
    planner,
  ],
  demo: [],
  notify: Object.keys(reads) as Role[],
} satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof writes;
export const permissions = Object.keys(writes) as Permission[];
export const isVendor = (role: Role) =>
  role === vendorCoordinator || role === vendorProduction;
export const canRead = (role: Role, page: string) => {
  if (role === customer) return reads[customer].includes(page);
  const workspace =
    page === 'vendor-acknowledgment'
      ? 'purchase-orders'
      : page === 'final-assembly'
        ? 'assembly-orders'
        : page;
  return (
    ['notifications', 'demo', 'ask-ai'].includes(workspace) ||
    reads[role].includes('*') ||
    reads[role].includes(workspace)
  );
};
export const canWrite = (role: Role, action: Permission) =>
  (role === admin &&
    !['submit-quote', 'place-order', 'confirm-delivery'].includes(action)) ||
  (writes[action] as readonly Role[]).includes(role);
export const workspaceName = (role: Role) =>
  role === customer
    ? 'Customer Portal'
    : isVendor(role)
      ? 'Vendor Portal'
      : 'Control Tower';
const vendorDashboard = 'Vendor Dashboard';
export const dashboardTitle = (role: Role) =>
  role === customer
    ? 'Customer Dashboard'
    : isVendor(role)
      ? vendorDashboard
      : 'Control Tower Dashboard';
export const moduleLabel = (key: string, role?: Role) => {
  if (key === 'customer-orders' && role === customer) return 'My Orders';
  if (key === 'dashboard' && role && (role === customer || isVendor(role)))
    return dashboardTitle(role);
  return moduleLabels.get(key) ?? key;
};
