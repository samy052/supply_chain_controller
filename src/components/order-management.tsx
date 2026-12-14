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
import { inventory, sum } from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type { CustomerOrder, CustomerOrderLine, Data } from '@/lib/model';
import { useTower } from '@/lib/store';
import { chartAxisTick, ChartTooltip } from './charts';
import {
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
import { RecordDialog, type WorkspaceProps } from './record-tools';

const orderTypes = ['Customer Order', 'Internal Demand'] as const;
const orderStatuses = [
  'Draft',
  'Confirmed',
  'In Fulfillment',
  'Ready for Assembly',
  'Dispatched',
  'Shortage Risk',
] as const;

const orderLines = (o: CustomerOrder): CustomerOrderLine[] =>
  o.items?.length ? o.items : [{ productId: o.productId, quantity: o.quantity }];

function DemandOrderForm({
  d,
  ordersCount,
  close,
}: {
  d: Data;
  ordersCount: number;
  close: () => void;
}) {
  const [lines, setLines] = useState<CustomerOrderLine[]>([
    { productId: d.products[0]?.id ?? '', quantity: 50 },
  ]);

  const addLine = () =>
    setLines((prev) => [
      ...prev,
      {
        productId: d.products[prev.length % d.products.length]?.id ?? '',
        quantity: 25,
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
      fields={[
        selectField('type', 'Order type', options([...orderTypes])),
        field('customer', 'Customer / internal line', 'text'),
        selectField('plantId', 'Delivery plant', entities(d.plants)),
        field('targetDate', 'Target delivery date', 'date'),
        selectField('priority', 'Priority', options(['Standard', 'High', 'Urgent'])),
      ]}
      initial={{
        type: 'Customer Order',
        customer: '',
        plantId: d.plants[0]?.id ?? '',
        targetDate: d.day,
        priority: 'High',
      }}
      onClose={close}
      onSave={(vals) => {
        const validLines = lines.filter((l) => l.productId && l.quantity > 0);
        if (!validLines.length) return false;
        const totalQty = sum(validLines, (l) => l.quantity);
        const newOrder: CustomerOrder = {
          id: uid(),
          number: `ORD-2026-${106 + ordersCount}`,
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
        useTower.setState((state) => ({
          data: {
            ...state.data,
            customerOrders: [newOrder, ...(state.data.customerOrders ?? [])],
          },
        }));
        return true;
      }}
    >
      <div className="line-editor">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 8,
          }}
        >
          <strong style={{ fontSize: 12 }}>Product line items</strong>
          <button type="button" className="button" onClick={addLine}>
            <Plus size={14} /> Add product
          </button>
        </div>
        {lines.map((line, idx) => (
          <div
            key={idx}
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) 92px 34px',
              gap: 8,
              alignItems: 'center',
              marginBottom: 8,
            }}
          >
            <select
              aria-label={`Product ${idx + 1}`}
              value={line.productId}
              onChange={(e) => updateLine(idx, { productId: e.target.value })}
            >
              {d.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              type="number"
              min={1}
              aria-label={`Quantity ${idx + 1}`}
              value={line.quantity || ''}
              onChange={(e) =>
                updateLine(idx, {
                  quantity: Math.max(1, Number(e.target.value) || 1),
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
      </div>
    </Form>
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
  const [orderType, setOrderType] = useState('');
  const [status, setStatus] = useState(query.get('status') ?? '');
  const [plant, setPlant] = useState(query.get('plant') ?? '');

  const orders = useMemo(() => d.customerOrders ?? [], [d.customerOrders]);
  const rows = orders.filter(
    (o) =>
      (!orderType || o.type === orderType) &&
      (!status || o.status === status) &&
      (!plant || o.plantId === plant),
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

  const bomRequirements = (o: CustomerOrder) => {
    const aggregated = new Map<string, number>();
    for (const line of orderLines(o)) {
      const bom = d.boms.find((b) => b.productId === line.productId);
      if (!bom) continue;
      for (const item of bom.items) {
        aggregated.set(
          item.componentId,
          (aggregated.get(item.componentId) ?? 0) + line.quantity * item.perUnit,
        );
      }
    }
    return [...aggregated.entries()].map(([componentId, required]) => {
      const comp = d.components.find((c) => c.id === componentId);
      const inv = inventory(d, o.plantId, componentId);
      const covered = inv.available + inv.incoming;
      const shortfall = Math.max(0, required - covered);
      return {
        componentId,
        name: comp?.name ?? componentId,
        required,
        available: inv.available,
        incoming: inv.incoming,
        shortfall,
      };
    });
  };

  const statusChart = orderStatuses.map((st) => ({
    name: st === 'Ready for Assembly' ? 'Ready' : st,
    Orders: rows.filter((r) => r.status === st).length,
  }));

  const demandBreakdown = rows.slice(0, 6).map((o) => {
    const reqs = bomRequirements(o);
    const totalReq = sum(reqs, (r) => r.required);
    const totalShort = sum(reqs, (r) => r.shortfall);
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
        {(canAct(s, 'order') || canAct(s, 'bom')) && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Create demand order', (end) => (
                <DemandOrderForm
                  d={d}
                  ordersCount={orders.length}
                  close={end}
                />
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
          <strong>{number(rows.length)}</strong>
        </div>
        <div>
          <span>Total units ordered</span>
          <strong>
            {number(
              sum(rows, (r) => sum(orderLines(r), (l) => l.quantity)),
            )}
          </strong>
        </div>
        <div>
          <span>Ready for assembly</span>
          <strong>
            {number(rows.filter((r) => r.status === 'Ready for Assembly').length)}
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
          onChange={setOrderType}
          options={options([...orderTypes])}
          placeholder="All types"
        />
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
      </div>

      <Table
        filename="customer-orders"
        rows={rows}
        open={(o) => open(o.id)}
        columns={[
          { title: 'Order no.', value: (o) => o.number },
          { title: 'Type', value: (o) => o.type },
          { title: 'Customer / Line', value: (o) => o.customer },
          { title: 'Products', value: (o) => productsSummary(o) },
          { title: 'Plant', value: (o) => plantName(o.plantId) },
          {
            title: 'Total Qty',
            value: (o) => sum(orderLines(o), (l) => l.quantity),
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

      {selected && (
        <RecordDialog
          title={selected.number}
          description={`${selected.type} · ${selected.customer}`}
          close={close}
        >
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
                  {orderLines(selected).map((line, i) => (
                    <tr key={`${line.productId}-${i}`}>
                      <td>{productName(line.productId)}</td>
                      <td>{number(line.quantity)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel
            title="Aggregated BOM component requirements"
            description="Combined component demand across all ordered products vs plant stock"
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'Component',
                      'Required',
                      'Available',
                      'Incoming',
                      'Shortfall',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bomRequirements(selected).map((req) => (
                    <tr key={req.componentId}>
                      <td>{req.name}</td>
                      <td>{number(req.required)}</td>
                      <td>{number(req.available)}</td>
                      <td>{number(req.incoming)}</td>
                      <td>
                        <strong
                          style={{
                            color: req.shortfall > 0 ? '#d75061' : '#28926e',
                          }}
                        >
                          {req.shortfall > 0 ? number(req.shortfall) : 'Covered'}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', gap: 10, padding: '10px 14px' }}>
              <Link className="button" href="/purchase-orders/">
                Open Purchase Orders <ArrowRight size={14} />
              </Link>
              <Link className="button" href="/assembly-readiness/">
                Assembly Readiness <ArrowRight size={14} />
              </Link>
            </div>
          </Panel>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
