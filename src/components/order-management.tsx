'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Plus } from 'lucide-react';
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
import type { CustomerOrder } from '@/lib/model';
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

  const bomRequirements = (o: CustomerOrder) => {
    const bom = d.boms.find((b) => b.productId === o.productId);
    if (!bom) return [];
    return bom.items.map((item) => {
      const comp = d.components.find((c) => c.id === item.componentId);
      const inv = inventory(d, o.plantId, item.componentId);
      const required = o.quantity * item.perUnit;
      const covered = inv.available + inv.incoming;
      const shortfall = Math.max(0, required - covered);
      return {
        componentId: item.componentId,
        name: comp?.name ?? item.componentId,
        perUnit: item.perUnit,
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

  const addOrder = (vals: Record<string, string>) => {
    const qty = Math.max(1, Number(vals.quantity) || 1);
    const newOrder: CustomerOrder = {
      id: uid(),
      number: `ORD-2026-${106 + orders.length}`,
      type: (vals.type as CustomerOrder['type']) || 'Customer Order',
      customer: vals.customer.trim() || 'Internal Production Line',
      plantId: vals.plantId,
      productId: vals.productId,
      quantity: qty,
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
  };

  return (
    <>
      <PageTitle
        title="Order Management"
        description="Capture customer and internal demand, explode BOM component requirements, and track fulfillment."
      >
        {(canAct(s, 'order') || canAct(s, 'bom')) && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Create demand order', (end) => (
                <Form
                  fields={[
                    selectField(
                      'type',
                      'Order type',
                      options([...orderTypes]),
                    ),
                    field('customer', 'Customer / internal line', 'text'),
                    selectField(
                      'plantId',
                      'Delivery plant',
                      entities(d.plants),
                    ),
                    selectField('productId', 'Product', entities(d.products)),
                    field('quantity', 'Order quantity', 'number'),
                    field('targetDate', 'Target delivery date', 'date'),
                    selectField(
                      'priority',
                      'Priority',
                      options(['Standard', 'High', 'Urgent']),
                    ),
                  ]}
                  initial={{
                    type: 'Customer Order',
                    customer: '',
                    plantId: d.plants[0]?.id ?? '',
                    productId: d.products[0]?.id ?? '',
                    quantity: '50',
                    targetDate: d.day,
                    priority: 'High',
                  }}
                  onClose={end}
                  onSave={(f) => {
                    addOrder(f);
                    return true;
                  }}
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
          <strong>{number(sum(rows, (r) => r.quantity))}</strong>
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
          description="Covered vs shortfall component units per order"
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
          { title: 'Product', value: (o) => productName(o.productId) },
          { title: 'Plant', value: (o) => plantName(o.plantId) },
          { title: 'Qty', value: (o) => o.quantity },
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
              ['Product', productName(selected.productId)],
              ['Quantity', number(selected.quantity)],
              ['Plant', plantName(selected.plantId)],
              ['Order date', dateLabel(selected.orderDate)],
              ['Target date', dateLabel(selected.targetDate)],
              ['Priority', <Status key="p" value={selected.priority} />],
              ['Status', <Status key="s" value={selected.status} />],
            ]}
          />
          <Panel
            title="BOM component requirements"
            description="Auto-calculated from product Bill of Materials vs plant stock"
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'Component',
                      'Per unit',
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
                      <td>{req.perUnit}</td>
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
