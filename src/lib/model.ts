export const roles = [
  'Manufacturer Administrator',
  'Procurement / Sourcing Team',
  'Vendor Coordinator',
  'Vendor Production User',
  'Quality Team',
  'Logistics / Transporter User',
  'Warehouse / Receiving Team',
  'Production Planner',
  'Management User',
  'Customer',
] as const;
export type Role = (typeof roles)[number];
export const [
  admin,
  procurement,
  vendorCoordinator,
  vendorProduction,
  qualityTeam,
  logistics,
  warehouse,
  planner,
  management,
  customer,
] = roles;
export interface Session {
  userId: string;
  role: Role;
  vendorId?: string;
  plantId?: string;
}
export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  active: boolean;
  vendorIds: string[];
  transporterIds?: string[];
}
export interface Manufacturer {
  id: string;
  name: string;
}
export interface Plant {
  id: string;
  code: string;
  name: string;
  city: string;
  active: boolean;
}
export interface VendorContact {
  name: string;
  email: string;
  phone: string;
}
export interface DocumentFile {
  name: string;
  size: number;
  type: string;
}
export interface Vendor {
  id: string;
  code: string;
  name: string;
  contact: VendorContact;
  address: string;
  city: string;
  state: string;
  category: string;
  plantIds: string[];
  componentIds: string[];
  status: 'Pending Approval' | 'Approved' | 'Active' | 'Inactive' | 'Suspended';
  onboarded: string;
  documents: DocumentFile[];
  history: { date: string; score: number }[];
}
export interface Component {
  id: string;
  code: string;
  name: string;
  revision: string;
  unit: string;
  category: string;
  critical: boolean;
  active: boolean;
}
export interface Product {
  id: string;
  code: string;
  name: string;
  active: boolean;
}
export interface BOMItem {
  componentId: string;
  perUnit: number;
  mandatory: boolean;
}
export interface BillOfMaterials {
  id: string;
  productId: string;
  revision: string;
  items: BOMItem[];
}
export const quoteUnits = [
  'kg',
  'tonnes',
  'metres',
  'litres',
  'pieces',
] as const;
export interface VendorQuote {
  number: string;
  vendorId: string;
  vendorName: string;
  date: string;
  unitRate: number;
  delivery: string;
  terms: string;
}
export interface Lead {
  id: string;
  demandOrderId?: string;
  number: string;
  material: string;
  quantity: number;
  unit: (typeof quoteUnits)[number];
  plantId: string;
  date: string;
  required: string;
  specifications: string;
}
export interface QuoteRequest extends Lead {
  leadId: string;
  ordered?: boolean;
  vendorIds: string[];
  quotes: VendorQuote[];
}
export interface PurchaseOrderRevision {
  id: string;
  date: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  requestedAt: string;
}
export interface PurchaseOrderItem {
  id: string;
  componentId?: string;
  demandOrderId?: string;
  quantity: number;
  required: string;
  committed?: string;
  schedules: { date: string; quantity: number }[];
}
export type POStatus =
  | 'Draft'
  | 'Issued'
  | 'Acknowledged'
  | 'In Progress'
  | 'Partially Fulfilled'
  | 'Fulfilled'
  | 'Closed'
  | 'Cancelled';
export interface PurchaseOrder {
  id: string;
  number: string;
  vendorId: string;
  plantId: string;
  date: string;
  required: string;
  originalCommit?: string;
  productionCommit?: string;
  revisions: PurchaseOrderRevision[];
  priority: 'Normal' | 'High' | 'Critical';
  notes: string;
  status: POStatus;
  items: PurchaseOrderItem[];
  quotation?: {
    leadId: string;
    leadNumber: string;
    requestId: string;
    requestNumber: string;
    quoteNumber: string;
    material: string;
    unit: Lead['unit'];
    unitRate: number;
    terms: string;
    delivery: string;
  };
}
export const milestoneNames = [
  'Order Acknowledged',
  'Material Planning',
  'Material Available',
  'Production Not Started',
  'Production Started',
  'Work In Progress',
  'Production Completed',
] as const;
export interface ProductionMilestone {
  id: string;
  name: string;
  sequence: number;
  mandatory: boolean;
  enabled: boolean;
}
export interface ProductionUpdate {
  date: string;
  milestone: string;
  produced: number;
  user: string;
  note: string;
}
export interface ProductionBatch {
  id: string;
  number: string;
  orderId: string;
  itemId: string;
  planned: number;
  produced: number;
  rejected: number;
  rework: number;
  milestone: string;
  plannedStart: string;
  plannedEnd: string;
  expected: string;
  actualStart?: string;
  actualEnd?: string;
  delay: string;
  updated: string;
  updatedBy: string;
  updates: ProductionUpdate[];
  documents: DocumentFile[];
}
export const qualityStatuses = [
  'Inspection Requested',
  'Inspection Pending',
  'Inspection In Progress',
  'Passed',
  'Failed',
  'Conditional Release',
  'Quality Hold',
  'Rework Required',
] as const;
export interface QualityInspection {
  id: string;
  number: string;
  batchId: string;
  reinspectionOf?: string;
  inspected: number;
  accepted: number;
  rejected: number;
  defect: string;
  notes: string;
  date: string;
  inspector: string;
  status: (typeof qualityStatuses)[number];
  documents: DocumentFile[];
}
export interface QualityRelease {
  inspectionId: string;
  quantity: number;
  date: string;
}
export interface FinishedGoodsRecord {
  batchId: string;
  packed: boolean;
  labeled: boolean;
  authorized: boolean;
  hold: string;
}
export interface Transporter {
  id: string;
  code: string;
  name: string;
  active: boolean;
}
export const shipmentStatuses = [
  'Planned',
  'Pickup Scheduled',
  'Picked Up',
  'Dispatched',
  'In Transit',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
] as const;
export type ShipmentStatus = (typeof shipmentStatuses)[number];
export type Severity = 'Information' | 'Warning' | 'High' | 'Critical';
export interface ShipmentItem {
  id: string;
  batchId: string;
  quantity: number;
}
export interface ShipmentEvent {
  id: string;
  date: string;
  location: string;
  title: string;
  status: ShipmentStatus;
  note: string;
  user: string;
}
export interface Shipment {
  id: string;
  number: string;
  vendorId: string;
  plantId: string;
  transporterId: string;
  source: string;
  vehicle: string;
  driver: string;
  phone: string;
  tracking: string;
  pickup: string;
  dispatch: string;
  actualPickup?: string;
  actualDispatch?: string;
  delivered?: string;
  eta: string;
  originalEta: string;
  delay: string;
  severity?: Severity;
  packages: number;
  remarks: string;
  status: ShipmentStatus;
  items: ShipmentItem[];
  events: ShipmentEvent[];
  documents: DocumentFile[];
}
export interface GoodsReceiptItem {
  shipmentItemId: string;
  physical: number;
  accepted: number;
  damaged: number;
  rejected: number;
  excessApproved: number;
}
export interface GoodsReceipt {
  id: string;
  number: string;
  shipmentId: string;
  date: string;
  user: string;
  notes: string;
  proof: string;
  items: GoodsReceiptItem[];
}
export interface InventoryRecord {
  plantId: string;
  componentId: string;
  opening: number;
  hold: number;
}
export interface InventoryTransaction {
  id: string;
  plantId: string;
  componentId: string;
  quantity: number;
  date: string;
  source: string;
}
export interface InventoryReservation {
  id: string;
  assemblyId: string;
  units: number;
  date: string;
  items: { componentId: string; quantity: number }[];
}
export interface AssemblyDecision {
  id: string;
  date: string;
  type: string;
  note: string;
  user: string;
}
export interface AssemblyOrder {
  id: string;
  number: string;
  bomId: string;
  demandOrderId?: string;
  plantId: string;
  quantity: number;
  needBy: string;
  priority: PurchaseOrder['priority'];
  status: 'Planned' | 'Released' | 'Completed' | 'Cancelled';
  notes: string;
  decisions: AssemblyDecision[];
}
export interface Notification {
  id: string;
  title: string;
  description: string;
  entity: string;
  entityId: string;
  role?: Role | 'Vendors';
  customerId?: string;
  vendorId?: string;
  plantId?: string;
  severity: Severity;
  date: string;
  readBy: string[];
  channels?: ('Email' | 'SMS')[];
}
export interface Exception {
  id: string;
  type: string;
  severity: Severity;
  vendorId?: string;
  componentId?: string;
  orderId?: string;
  assemblyId?: string;
  plantId?: string;
  entity: string;
  entityId: string;
  date: string;
  owner: string;
  status: 'Open' | 'Acknowledged' | 'In Progress' | 'Resolved';
  action: string;
  notes: string;
  active: boolean;
}
export interface Comment {
  id: string;
  entity: string;
  entityId: string;
  text: string;
  user: string;
  date: string;
}
export interface AuditLog {
  id: string;
  entity: string;
  entityId: string;
  action: string;
  before: unknown;
  after: unknown;
  user: string;
  role: Role;
  date: string;
  description: string;
  vendorId?: string;
  plantId?: string;
}
export interface WorkflowRule {
  id: string;
  name: string;
  enabled: boolean;
  severity: Severity;
  recipient: Role;
  channels?: ('Email' | 'SMS')[];
}
export interface IntegrationConfig {
  id: string;
  name: string;
  purpose: string;
  status: 'Available' | 'Configured' | 'Connected';
  lastSync?: string;
  alias?: string;
}
export interface Settings {
  milestones: ProductionMilestone[];
  updateDays: number;
  criticalDays: number;
  authorization: boolean;
  requireQuality: boolean;
  deliveryRule: 'Original commitment' | 'Latest approved commitment';
  weights: [number, number, number, number];
  notificationRules: WorkflowRule[];
}
export interface CustomerOrderLine {
  productId: string;
  quantity: number;
}
export const orderStages = [
  'Confirmed',
  'In Fulfillment',
  'Ready for Assembly',
  'In Assembly',
  'Ready to Dispatch',
  'Dispatched',
  'In Transit',
  'Out for Delivery',
  'Delivered',
] as const;
export type OrderStage = (typeof orderStages)[number];
export interface OrderUpdate {
  status: CustomerOrder['status'];
  date: string;
  time?: string;
  note?: string;
  eta?: string;
  carrier?: string;
  reference?: string;
  location?: string;
  receivedBy?: string;
  customerConfirmed?: boolean;
}
export interface CustomerOrder {
  id: string;
  number: string;
  type: 'Customer Order' | 'Internal Demand';
  customer: string;
  customerId?: string;
  plantId: string;
  productId: string;
  quantity: number;
  items?: CustomerOrderLine[];
  orderDate: string;
  targetDate: string;
  priority: 'Standard' | 'High' | 'Urgent';
  status: OrderStage | 'Draft' | 'Shortage Risk';
  tracking?: OrderUpdate[];
}
export interface RawMaterialBatch {
  id: string;
  batchNo: string;
  materialCode: string;
  materialName: string;
  category: string;
  vendorId: string;
  componentId: string;
  productionBatchId?: string;
  unit: 'kg' | 'tonnes' | 'metres' | 'litres';
  required: number;
  procured: number;
  available: number;
  reserved: number;
  consumed: number;
  rejected: number;
  qualityStatus: 'Passed' | 'Pending' | 'Failed';
  unitRate?: number;
  leadTimeDays?: number;
  receivedDate: string;
}
export interface Data {
  day: string;
  initializedDay?: string;
  omittedShipments?: { batchId: string; quantity: number; departed: boolean }[];
  manufacturer: Manufacturer;
  users: User[];
  plants: Plant[];
  vendors: Vendor[];
  components: Component[];
  products: Product[];
  boms: BillOfMaterials[];
  customerOrders?: CustomerOrder[];
  rawMaterials?: RawMaterialBatch[];
  quoteRequests?: QuoteRequest[];
  leads?: Lead[];
  orders: PurchaseOrder[];
  batches: ProductionBatch[];
  inspections: QualityInspection[];
  releases: QualityRelease[];
  finished: FinishedGoodsRecord[];
  transporters: Transporter[];
  shipments: Shipment[];
  receipts: GoodsReceipt[];
  stock: InventoryRecord[];
  reservations: InventoryReservation[];
  assemblies: AssemblyOrder[];
  notifications: Notification[];
  exceptions: Record<string, Exception>;
  comments: Comment[];
  audit: AuditLog[];
  settings: Settings;
  integrations: IntegrationConfig[];
  scenario: string;
  demoStep: number;
}
