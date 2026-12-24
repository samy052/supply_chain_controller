'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Plus, Trash2 } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  activeDemand,
  clientNames,
  customerOrderLines as orderLines,
  demandRequirements,
  eligibleSuppliers,
  matchesDemandFilters,
  sum,
} from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import { admin, orderStages, type CustomerOrder, type CustomerOrderLine, type Data } from '@/lib/model';
import { OrderTracking, deliveryLabel } from './order-tracking';
import { canRead } from '@/lib/navigation';
import { PurchaseOrderForm } from './procurement';
import { NewLeadButton } from './leads';
import { chartAxisTick, ChartTooltip } from './charts';
import {
  act,
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  number,
  options,
  PageTitle,
  Panel,
  Select,
  selectField,
  Status,
  Table,
  useEditor,
} from './common';
import {
  nextCode,
  RecordDialog,
  RecordLink,
  type WorkspaceProps,
} from './record-tools';

const orderTypes = ['Customer Order', 'Internal Demand'] as const;
const orderStatuses = [
  'Draft',
  ...orderStages,
  'Shortage Risk',
] as const;

export function DemandOrderForm({
  d,
  close,
  plantId,
  customerView = false,
  productId,
}: {
  d: Data;
  plantId?: string;
  close: () => void;
  customerView?: boolean;
  productId?: string;
}) {
  const products = d.products.filter((p) => p.active);
  const plants = d.plants.filter(
    (p) => p.active && (!plantId || p.id === plantId),
  );
  const [lines, setLines] = useState<CustomerOrderLine[]>([
    {
      productId:
        products.find((p) => p.id === productId)?.id ?? products[0]?.id ?? '',
      quantity: customerView ? 1 : 50,
    },
  ]);

  const addLine = () =>
    setLines((prev) => [
      ...prev,
      {
        productId:
          products.find((p) => !prev.some((l) => l.productId === p.id))?.id ??
          products[0]?.id ??
          '',
        quantity: customerView ? 1 : 25,
      },
    ]);

  const updateLine = (idx: number, patch: Partial<CustomerOrderLine>) =>
    setLines((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    );

  const removeLine = (idx: number) =>
    setLines((prev) => prev.filter((_, i) => i !== idx));

  return (
    <Form
      label={customerView ? 'Place order' : 'Save changes'}
      fields={[
        ...(customerView
          ? []
          : [
              selectField('type', 'Order type', options([...orderTypes])),
              field('customer', 'Customer / internal line', 'text'),
            ]),
        selectField('plantId', 'Delivery plant', entities(plants)),
        { ...field('targetDate', 'Target delivery date', 'date'), min: d.day },
        selectField(
          'priority',
          'Priority',
          options(['Standard', 'High', 'Urgent']),
        ),
      ]}
      initial={{
        type: 'Customer Order',
        customer: '',
        plantId: plantId ?? plants[0]?.id ?? '',
        targetDate: customerView ? '' : d.day,
        priority: customerView ? 'Standard' : 'High',
      }}
      onClose={close}
      onSave={(vals) => {
        if (customerView)
          return act(
            {
              type: 'place-order',
              id: uid(),
              plantId: vals.plantId,
              items: lines,
              targetDate: vals.targetDate,
              priority: vals.priority as CustomerOrder['priority'],
            },
            'Order placed. The administrator has been notified.',
          );
        const validLines = lines.filter((l) => l.productId && l.quantity > 0);
        if (!validLines.length) return false;
        const totalQty = sum(validLines, (l) => l.quantity);
        const newOrder: CustomerOrder = {
          id: uid(),
          number: nextCode(
            'ORD-' + d.day.slice(0, 4) + '-',
            d.customerOrders ?? [],
            106,
          ),
          type: (vals.type as CustomerOrder['type']) || 'Customer Order',
          customer: vals.customer.trim() || 'Internal Production Line',
          plantId: vals.plantId,
          productId: validLines[0].productId,
          quantity: totalQty,
          items: validLines,
          orderDate: d.day,
          targetDate: vals.targetDate || d.day,
          priority: (vals.priority as CustomerOrder['priority']) || 'Standard',
          status: 'Confirmed',
        };
        return act(
          { type: 'demand', record: newOrder },
          'Demand order created',
        );
      }}
    >
      <div className="line-editor">
        <div className="section-bar">
          <strong style={{ fontSize: 12 }}>Product line items</strong>
          <button
            type="button"
            className="button"
            onClick={addLine}
            disabled={customerView && lines.length >= products.length}
          >
            <Plus size={14} /> Add product
          </button>
        </div>
        <div className="order-line-labels" aria-hidden="true">
          <span>Product</span>
          <span>Quantity</span>
        </div>
        {lines.map((line, idx) => (
          <div key={idx} className="order-line">
            <select
              aria-label={`Product ${idx + 1}`}
              required
              value={line.productId}
              onChange={(e) => updateLine(idx, { productId: e.target.value })}
            >
              {products.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  disabled={
                    customerView &&
                    lines.some(
                      (other, i) => i !== idx && other.productId === p.id,
                    )
                  }
                >
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              required
              aria-label={`Quantity ${idx + 1}`}
              value={line.quantity || ''}
              onChange={(e) =>
                updateLine(idx, {
                  quantity: Number(e.target.value),
                })
              }
            />
            <button
              type="button"
              className="icon-button"
              disabled={lines.length === 1}
              aria-label="Remove product line"
              onClick={() => removeLine(idx)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        ))}
        {customerView && (
          <strong>Total units · {number(sum(lines, (l) => l.quantity))}</strong>
        )}
      </div>
    </Form>
  );
}

export function OrderSummary({
  data: d,
  session: s,
  order: selected,
}: Pick<WorkspaceProps, 'data' | 'session'> & { order: CustomerOrder }) {
  const productName = (id: string) =>
    d.products.find((p) => p.id === id)?.name ?? '—';
  const plantName = (id: string) =>
    d.plants.find((p) => p.id === id)?.city ?? '—';
  return (
    <>
      {selected.type === 'Customer Order' && (
        <OrderTracking
          key={selected.id + '-' + (selected.tracking?.length ?? 0)}
          data={d}
          session={s}
          order={selected}
        />
      )}
      <Details
        items={[
          ['Products', `${orderLines(selected).length} product line(s)`],
          [
            'Total quantity',
            number(sum(orderLines(selected), (l) => l.quantity)),
          ],
          ['Plant', plantName(selected.plantId)],
          ['Order date', dateLabel(selected.orderDate)],
          ['Target date', dateLabel(selected.targetDate)],
          ['Priority', <Status key="p" value={selected.priority} />],
          ['Status', <Status key="s" value={selected.status} />],
        ]}
      />
      <Panel
        title="Ordered products"
        description="Products and quantities included in this order"
      >
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Quantity</th>
              </tr>
            </thead>
            <tbody>
              {orderLines(selected).map((line, i) => {
                const bom = d.boms.find(
                  (record) => record.productId === line.productId,
                );
                return (
                  <tr key={`${line.productId}-${i}`}>
                    <td>
                      {productName(line.productId)}
                      {bom && canRead(s.role, 'bom') && (
                        <div>
                          <RecordLink page="bom" id={bom.id}>
                            BOM revision {bom.revision}
                          </RecordLink>
                        </div>
                      )}
                    </td>
                    <td>{number(line.quantity)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  );
}

export function OrderManagement({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [orderType, setOrderType] = useState(query.get('type') ?? '');
  const [selectedClient, setSelectedClient] = useState(query.get('customer') ?? '');
  const [status, setStatus] = useState(query.get('status') ?? '');
  const [plant, setPlant] = useState(query.get('plant') ?? '');

  const [product, setProduct] = useState(query.get('product') ?? '');
  const [from, setFrom] = useState(query.get('from') ?? '');
  const [to, setTo] = useState(query.get('to') ?? '');
  const orders = useMemo(() => d.customerOrders ?? [], [d.customerOrders]);
  const clientOptions = orderType === 'Customer Order' ? clientNames(orders) : [];
  const customer = clientOptions.includes(selectedClient) ? selectedClient : '';
  const rows = orders.filter((order) =>
    matchesDemandFilters(order, {
      type: orderType,
      customer,
      status,
      plant,
      product,
      from,
      to,
    }),
  );
  const selected = orders.find((o) => o.id === query.get('record'));

  const productName = (id: string) =>
    d.products.find((p) => p.id === id)?.name ?? '—';
  const plantName = (id: string) =>
    d.plants.find((p) => p.id === id)?.city ?? '—';
  const productsSummary = (o: CustomerOrder) => {
    const lines = orderLines(o);
    const first = productName(lines[0].productId);
    return lines.length > 1 ? `${first} + ${lines.length - 1} more` : first;
  };

  const selectedRequirements = selected
    ? demandRequirements(d, selected)
    : undefined;
  const linkedPOs = selected
    ? d.orders.filter(
        (po) =>
          po.items.some((item) => item.demandOrderId === selected.id) ||
          d.leads?.some(
            (lead) =>
              lead.id === po.quotation?.leadId &&
              lead.demandOrderId === selected.id,
          ),
      )
    : [];
  const linkedAssemblies = selected
    ? d.assemblies.filter((order) => order.demandOrderId === selected.id)
    : [];

  const statusChart = orderStatuses
    .map((st) => ({
      name: st === 'Ready for Assembly' ? 'Ready' : st,
      Orders: rows.filter((r) => r.status === st).length,
    }))
    .filter((stage) => stage.Orders > 0);

  const demandBreakdown = rows.slice(0, 6).map((o) => {
    const reqs = demandRequirements(d, o).components;
    const totalReq = sum(reqs, (r) => r.mandatory);
    const totalShort = sum(reqs, (r) => r.shortage);
    return {
      name: o.number.replace('ORD-2026-', 'ORD-'),
      Covered: Math.max(0, totalReq - totalShort),
      Shortfall: totalShort,
    };
  });

  return (
    <>
      <PageTitle
        title="Order Management"
        description="Capture customer and internal demand across multiple products, explode BOM component requirements, and track fulfillment."
      >
        {canAct(s, 'create-lead') && <NewLeadButton />}
        {s.role !== admin && canAct(s, 'demand') && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Create demand order', (end) => (
                <DemandOrderForm d={d} plantId={s.plantId} close={end} />
              ))
            }
          >
            <Plus size={16} /> New order
          </button>
        )}
      </PageTitle>

      <div className="summary-strip">
        <div>
          <span>Active orders</span>
          <strong>
            {number(
              rows.filter(
                (r) => r.status !== 'Delivered' && r.status !== 'Draft',
              ).length,
            )}
          </strong>
        </div>
        <div>
          <span>Total units ordered</span>
          <strong>
            {number(sum(rows, (r) => sum(orderLines(r), (l) => l.quantity)))}
          </strong>
        </div>
        <div>
          <span>Ready for assembly</span>
          <strong>
            {number(
              rows.filter((r) => r.status === 'Ready for Assembly').length,
            )}
          </strong>
        </div>
        <div>
          <span>Shortage risk</span>
          <strong>
            {number(rows.filter((r) => r.status === 'Shortage Risk').length)}
          </strong>
        </div>
      </div>

      <div className="chart-grid-2">
        <Panel
          title="Orders by fulfillment status"
          description="Customer and internal demand lifecycle"
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={180}>
              <BarChart
                data={statusChart}
                margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="name"
                  tick={chartAxisTick}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={chartAxisTick}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Bar
                  dataKey="Orders"
                  fill="#2b61e6"
                  radius={[5, 5, 0, 0]}
                  barSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel
          title="BOM component coverage"
          description="Aggregated covered vs shortfall component units per order"
        >
          <div className="chart-body">
            {demandBreakdown.length ? (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart
                  data={demandBreakdown}
                  margin={{ top: 8, right: 8, left: -14, bottom: 0 }}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--line)"
                    strokeDasharray="4 4"
                  />
                  <XAxis
                    dataKey="name"
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Covered" stackId="bom" fill="#28926e" />
                  <Bar
                    dataKey="Shortfall"
                    stackId="bom"
                    fill="#d75061"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No orders in scope" />
            )}
          </div>
        </Panel>
      </div>

      <div className="filter-panel">
        <Select
          label="Order type"
          value={orderType}
          onChange={(type) => {
            setOrderType(type);
            setSelectedClient('');
          }}
          options={options([...orderTypes])}
          placeholder="All types"
        />
        {orderType === 'Customer Order' && (
          <Select
            label="Client"
            value={customer}
            onChange={setSelectedClient}
            options={options(clientOptions)}
            placeholder="All clients"
          />
        )}
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={options([...orderStatuses])}
          placeholder="All statuses"
        />
        <Select
          label="Plant"
          value={plant}
          onChange={setPlant}
          options={entities(d.plants)}
          placeholder="All plants"
        />
        <Select
          label="Product"
          value={product}
          onChange={setProduct}
          options={entities(d.products)}
          placeholder="All products"
        />
        <label className="filter-label">
          Target date from
          <input
            aria-label="Target date from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="filter-label">
          Target date to
          <input
            aria-label="Target date to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>

      <Table
        filename="customer-orders"
        rows={rows}
        open={(o) => open(o.id)}
        columns={[
          { title: 'Order no.', value: (o) => o.number },
          {
            title: 'Tracking',
            value: (o) =>
              o.type === 'Customer Order' ? deliveryLabel(o) : '—',
            render: (o) =>
              o.type === 'Customer Order' ? (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => open(o.id)}
                >
                  Track order
                </button>
              ) : (
                '—'
              ),
          },
          { title: 'Type', value: (o) => o.type },
          { title: 'Customer / Line', value: (o) => o.customer },
          { title: 'Products', value: (o) => productsSummary(o) },
          { title: 'Plant', value: (o) => plantName(o.plantId) },
          {
            title: product ? 'Selected product qty' : 'Total Qty',
            value: (o) =>
              sum(
                orderLines(o).filter(
                  (line) => !product || line.productId === product,
                ),
                (l) => l.quantity,
              ),
          },
          {
            title: 'Target date',
            value: (o) => o.targetDate,
            render: (o) => dateLabel(o.targetDate, 'dd MMM'),
          },
          {
            title: 'Priority',
            value: (o) => o.priority,
            render: (o) => <Status value={o.priority} />,
          },
          {
            title: 'Status',
            value: (o) => o.status,
            render: (o) => <Status value={o.status} />,
          },
        ]}
      />

      {selected && selectedRequirements && !editor.dialog && (
        <RecordDialog
          title={selected.number}
          description={`${selected.type} · ${selected.customer}`}
          close={close}
        >
          <OrderSummary data={d} session={s} order={selected} />
          <Panel
            title="Aggregated BOM component requirements"
            description="Mandatory component demand compared with usable plant stock and inbound deliveries due by the target date."
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'Component',
                      'Required',
                      'Mandatory',
                      'Available',
                      'Inbound by target',
                      'Shortfall',
                      'On linked POs',
                      'Still to source',
                      'Sourcing',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selectedRequirements.components.map((req) => {
                    const suppliers = eligibleSuppliers(
                      d,
                      selected.plantId,
                      req.componentId,
                    );
                    const needsSourcing =
                      activeDemand(selected) &&
                      req.toSource > 0 &&
                      !selectedRequirements.missingProducts.length;
                    return (
                      <tr key={req.componentId}>
                        <td>{req.name}</td>
                        <td>{number(req.required)}</td>
                        <td>{number(req.mandatory)}</td>
                        <td>{number(req.available)}</td>
                        <td>{number(req.incoming)}</td>
                        <td>{number(req.shortage)}</td>
                        <td>{number(req.sourced)}</td>
                        <td>{number(req.toSource)}</td>
                        <td>
                          {needsSourcing && (
                            <div className="record-actions">
                              {canRead(s.role, 'vendors') && (
                                <Link
                                  className="text-link"
                                  href={`/vendors/?plant=${selected.plantId}&component=${req.componentId}&eligible=1`}
                                >
                                  Find Vendors
                                </Link>
                              )}
                              {canAct(s, 'order') && suppliers.length > 0 && (
                                <button
                                  type="button"
                                  className="button"
                                  onClick={() =>
                                    editor.show(
                                      'Create draft PO for ' + selected.number,
                                      (end) => (
                                        <PurchaseOrderForm
                                          data={d}
                                          demand={{
                                            order: selected,
                                            componentId: req.componentId,
                                            quantity: req.toSource,
                                          }}
                                          close={end}
                                        />
                                      ),
                                      true,
                                    )
                                  }
                                >
                                  Create Draft PO
                                </button>
                              )}
                              {!suppliers.length && (
                                <span className="muted">
                                  No assigned approved vendor
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {selectedRequirements.missingProducts.length > 0 && (
              <p className="muted">
                Add a BOM with mandatory components for{' '}
                {selectedRequirements.missingProducts
                  .map(productName)
                  .join(', ')}{' '}
                before sourcing this order.
              </p>
            )}
          </Panel>
          <Panel title="Related records">
            <div className="record-actions">
              {canRead(s.role, 'leads') &&
                d.leads
                  ?.filter((lead) => lead.demandOrderId === selected.id)
                  .map((lead) => (
                    <RecordLink key={lead.id} page="leads" id={lead.id}>
                      {lead.number}
                    </RecordLink>
                  ))}
              {canRead(s.role, 'purchase-orders') &&
                linkedPOs.map((po) => (
                  <RecordLink key={po.id} page="purchase-orders" id={po.id}>
                    {po.number}
                  </RecordLink>
                ))}
              {canRead(s.role, 'assembly-readiness') &&
                linkedAssemblies.map((order) => (
                  <RecordLink
                    key={order.id}
                    page="assembly-readiness"
                    id={order.id}
                  >
                    {order.number}
                  </RecordLink>
                ))}
              {canRead(s.role, 'assembly-orders') && (
                <Link
                  className="button"
                  href={`/assembly-orders/?demand=${selected.id}`}
                >
                  Open Assembly Orders <ArrowRight size={14} />
                </Link>
              )}
              {canRead(s.role, 'purchase-orders') && (
                <Link
                  className="button"
                  href={`/purchase-orders/?demand=${selected.id}`}
                >
                  Open Linked Purchase Orders <ArrowRight size={14} />
                </Link>
              )}
            </div>
          </Panel>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
