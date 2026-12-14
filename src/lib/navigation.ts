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
    label: 'Overview',
    items: [
      { key: 'dashboard', label: 'Control Tower', icon: LayoutDashboard },
      { key: 'exceptions', label: 'Exception Center', icon: AlertTriangle },
      { key: 'activity', label: 'Activity Feed', icon: Activity },
    ],
  },
  {
    label: 'Procurement',
    items: [
      { key: 'customer-orders', label: 'Order Management', icon: ShoppingBag },
      { key: 'vendors', label: 'Vendor Management', icon: Users },
      { key: 'purchase-orders', label: 'Purchase Orders', icon: ClipboardList },
      { key: 'components', label: 'Component Master', icon: Boxes },
    ],
  },
  {
    label: 'Manufacturing',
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
    label: 'Logistics',
    items: [
      { key: 'dispatch', label: 'Dispatch Management', icon: Archive },
      { key: 'shipments', label: 'Shipment Tracking', icon: Truck },
      { key: 'goods-receipts', label: 'Goods Receipt', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Production Planning',
    items: [
      { key: 'inventory', label: 'Inventory Availability', icon: Warehouse },
      { key: 'products', label: 'Product Master', icon: Layers3 },
      { key: 'bom', label: 'Bill of Materials', icon: Workflow },
      { key: 'assembly-orders', label: 'Assembly Orders', icon: Settings2 },
      { key: 'assembly-readiness', label: 'Assembly Readiness', icon: Gauge },
    ],
  },
  {
    label: 'Analytics',
    items: [
      {
        key: 'vendor-performance',
        label: 'Vendor Performance',
        icon: BarChart3,
      },
      { key: 'reports', label: 'Operational Reports', icon: FileChartColumn },
      { key: 'analytics', label: 'KPI Analytics', icon: Gauge },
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
      { key: 'audit-logs', label: 'Audit Logs', icon: FileClock },
      { key: 'demo', label: 'Demo Settings', icon: Route },
    ],
  },
  {
    label: 'AI Assistant',
    items: [{ key: 'ask-ai', label: 'Ask AI', icon: Sparkles }],
  },
];
export const modules = navigation
  .flatMap((group) =>
    group.items.map((item) => ({ ...item, group: group.label })),
  )
  .concat({
    key: 'notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'Overview',
  });
const reads: Record<Role, string[]> = {
  [admin]: ['*'],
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
  order: [procurement],
  acknowledge: [vendorCoordinator],
  batch: [vendorProduction],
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
  notify: [...(Object.keys(reads) as Role[])],
} satisfies Record<string, readonly Role[]>;
export type Permission = keyof typeof writes;
export const permissions = Object.keys(writes) as Permission[];
export const isVendor = (role: Role) =>
  role === vendorCoordinator || role === vendorProduction;
export const canRead = (role: Role, page: string) =>
  ['notifications', 'demo', 'ask-ai'].includes(page) ||
  reads[role].includes('*') ||
  reads[role].includes(page);
export const canWrite = (role: Role, action: Permission) =>
  role === admin || (writes[action] as readonly Role[]).includes(role);
export const moduleLabel = (key: string) =>
  modules.find((module) => module.key === key)?.label ?? key;
