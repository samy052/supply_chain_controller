'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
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
import { chartAxisTick, ChartTooltip } from './charts';
import { NewLeadButton, SourcingSteps } from './leads';
import { canAct, ensure, uid } from '@/lib/commands';
import {
  activeSupplyVendors,
  batchLink,
  eligibleSuppliers,
  fulfillment,
  latestCommit,
  percent,
  poStatus,
  quoteTotal,
  receiptLines,
  scorecard,
  sum,
} from '@/lib/calculations';
import type {
  CustomerOrder,
  Data,
  PurchaseOrder,
  PurchaseOrderItem,
  Vendor,
} from '@/lib/model';
import { canRead } from '@/lib/navigation';
import {
  act,
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  money,
  number,
  options,
  PageTitle,
  Panel,
  PrintButton,
  Select,
  selectField,
  Status,
  Table,
  useEditor,
} from './common';
import {
  Documents,
  History,
  nextCode,
  RecordDialog,
  RecordLink,
  RelatedRecords,
  TabBar,
  Thread,
  type WorkspaceProps,
} from './record-tools';

const orderStatuses = [
  'Draft',
  'Issued',
  'Acknowledged',
  'In Progress',
  'Partially Fulfilled',
  'Fulfilled',
  'Closed',
  'Cancelled',
];
const priorities = options(['Normal', 'High', 'Critical']);
const vendorStatuses = [
  'Pending Approval',
  'Approved',
  'Active',
  'Inactive',
  'Suspended',
] as const;
export function PurchaseOrderForm({
  data,
  initial,
  demand,
  close,
}: {
  data: Data;
  initial?: PurchaseOrder;
  demand?: { order: CustomerOrder; componentId: string; quantity: number };
  close: () => void;
}) {
  const [lines, setLines] = useState<PurchaseOrderItem[]>(
    initial?.items ?? [
      {
        id: uid(),
        componentId: demand?.componentId ?? '',
        demandOrderId: demand?.order.id,
        quantity: demand?.quantity ?? 0,
        required: '',
        schedules: [],
      },
    ],
  );
  const edit = (id: string, values: Partial<PurchaseOrderItem>) =>
    setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...values } : l)));
  const [scheduleLine, setScheduleLine] = useState('');
  const suppliers = demand
    ? eligibleSuppliers(data, demand.order.plantId, demand.componentId)
    : data.vendors.filter((vendor) =>
        ['Active', 'Approved'].includes(vendor.status),
      );
  const defaultVendor = suppliers.length === 1 && demand ? suppliers[0].id : '';
  const [selectedVendor, setSelectedVendor] = useState(
    initial?.vendorId ?? defaultVendor,
  );
  const available = data.components.filter(
    (c) =>
      c.active &&
      (!demand || c.id === demand.componentId) &&
      (!selectedVendor ||
        data.vendors
          .find((v) => v.id === selectedVendor)
          ?.componentIds.includes(c.id)),
  );
  const activePlants = data.plants.filter(
    (p) =>
      p.active &&
      (!demand || p.id === demand.order.plantId) &&
      (!selectedVendor ||
        data.vendors
          .find((v) => v.id === selectedVendor)
          ?.plantIds.includes(p.id)),
  );
  return (
    <Form
      fields={[
        field('number', 'PO number'),
        selectField('vendorId', 'Vendor', entities(suppliers)),
        selectField('plantId', 'Delivery plant', entities(activePlants)),
        field('date', 'Order date', 'date'),
        field('required', 'Required delivery date', 'date'),
        selectField('priority', 'Priority', priorities),
        ...(!initial && !demand
          ? [selectField('status', 'Save as', options(['Draft', 'Issued']))]
          : []),
        field('notes', 'Notes', 'textarea', false),
      ]}
      initial={{
        number: nextCode('PO-' + data.day.slice(0, 4) + '-', data.orders, 4201),
        date: data.day,
        vendorId: defaultVendor,
        plantId:
          demand?.order.plantId ?? data.plants.find((p) => p.active)?.id ?? '',
        required: demand
          ? demand.order.targetDate < data.day
            ? data.day
            : demand.order.targetDate
          : '',
        priority:
          demand?.order.priority === 'Urgent'
            ? 'Critical'
            : demand?.order.priority === 'High'
              ? 'High'
              : 'Normal',
        status: 'Issued',
        ...initial,
      }}
      onClose={close}
      onSelect={(key, value) => {
        if (key === 'vendorId') setSelectedVendor(value);
      }}
      label={
        initial
          ? 'Save purchase order'
          : demand
            ? 'Create draft PO'
            : 'Create purchase order'
      }
      onSave={(f) => {
        ensure(
          lines.every((l) => l.componentId && l.quantity > 0),
          'Select a component and positive quantity on each line.',
        );
        const items = lines.map((l) => ({
          ...l,
          required: l.required || f.required,
        }));
        const record: PurchaseOrder = {
          id: initial?.id ?? uid(),
          number: f.number,
          vendorId: f.vendorId,
          plantId: f.plantId,
          date: f.date,
          required: f.required,
          priority: f.priority as PurchaseOrder['priority'],
          status:
            initial?.status ??
            (demand ? 'Draft' : (f.status as PurchaseOrder['status'])),
          items,
          notes: f.notes,
          revisions: initial?.revisions ?? [],
        };
        return act(
          { type: 'order', record },
          initial ? 'Purchase order updated' : 'Purchase order created',
        );
      }}
    >
      <div className="form-section">
        <div className="section-bar">
          <h3>Line items</h3>
          {!demand && (
            <button
              type="button"
              className="button"
              onClick={() =>
                setLines([
                  ...lines,
                  {
                    id: uid(),
                    componentId: '',
                    quantity: 0,
                    required: '',
                    schedules: [],
                  },
                ])
              }
            >
              <Plus size={15} /> Add line
            </button>
          )}
        </div>
        {lines.map((l, i) => {
          const c = data.components.find((c) => c.id === l.componentId);
          return (
            <div className="line-editor" key={l.id}>
              <div className="form-grid compact">
                <label className="form-field">
                  Component *
                  <select
                    required
                    value={l.componentId}
                    onChange={(e) =>
                      edit(l.id, { componentId: e.target.value })
                    }
                  >
                    <option value="">Select a component</option>
                    {available.map((c) => (
                      <option value={c.id} key={c.id}>
                        {c.code} · {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="form-field">
                  Quantity *
                  <input
                    required
                    min={1}
                    type="number"
                    value={l.quantity || ''}
                    onChange={(e) =>
                      edit(l.id, { quantity: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="form-field">
                  Required date
                  <input
                    type="date"
                    value={l.required}
                    onChange={(e) => edit(l.id, { required: e.target.value })}
                  />
                </label>
                <label className="form-field">
                  Committed date
                  <input
                    type="date"
                    value={l.committed ?? ''}
                    onChange={(e) =>
                      edit(l.id, { committed: e.target.value || undefined })
                    }
                  />
                </label>
              </div>
              <div className="line-footer">
                <span>
                  Line {i + 1}
                  {c ? ' · Rev ' + c.revision + ' · ' + c.unit : ''}
                </span>
                <button
                  className="text-link"
                  type="button"
                  onClick={() =>
                    setScheduleLine(scheduleLine === l.id ? '' : l.id)
                  }
                >
                  Delivery schedule ({l.schedules.length})
                </button>
                <button
                  className="icon-button"
                  type="button"
                  disabled={lines.length === 1}
                  aria-label={'Remove line ' + (i + 1)}
                  onClick={() => setLines(lines.filter((x) => x.id !== l.id))}
                >
                  <Trash2 size={15} />
                </button>
              </div>
              {scheduleLine === l.id && (
                <div className="schedule-lines">
                  {l.schedules.map((s, index) => (
                    <div className="inline-form" key={index}>
                      <input
                        aria-label="Schedule date"
                        type="date"
                        required
                        value={s.date}
                        onChange={(e) =>
                          edit(l.id, {
                            schedules: l.schedules.map((x, i) =>
                              i === index ? { ...x, date: e.target.value } : x,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label="Schedule quantity"
                        type="number"
                        required
                        min={1}
                        value={s.quantity || ''}
                        onChange={(e) =>
                          edit(l.id, {
                            schedules: l.schedules.map((x, i) =>
                              i === index
                                ? { ...x, quantity: Number(e.target.value) }
                                : x,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Remove scheduled delivery"
                        onClick={() =>
                          edit(l.id, {
                            schedules: l.schedules.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="button"
                    onClick={() =>
                      edit(l.id, {
                        schedules: [
                          ...l.schedules,
                          { date: l.required || data.day, quantity: 0 },
                        ],
                      })
                    }
                  >
                    <Plus size={14} /> Add delivery
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Form>
  );
}
export function PurchaseOrders({
  page,
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const acknowledgmentQueue = page === 'vendor-acknowledgment';
  const [statusFilter, setStatus] = useState(query.get('status') ?? '');
  const status = acknowledgmentQueue ? 'Issued' : statusFilter;
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [plant, setPlant] = useState(query.get('plant') ?? '');
  const [component, setComponent] = useState(query.get('component') ?? '');
  const p = d.orders.find((p) => p.id === query.get('record'));
  const sourceLead = d.leads?.find((l) => l.id === p?.quotation?.leadId);
  const sourceRequest = d.quoteRequests?.find(
    (r) => r.id === p?.quotation?.requestId,
  );
  const units = (order: PurchaseOrder, quantity: number) =>
    number(quantity) + (order.quotation ? ' ' + order.quotation.unit : '');
  const linkedBatches = p
    ? d.batches.filter((batch) => batch.orderId === p.id)
    : [];
  const linkedShipments = p
    ? d.shipments.filter((shipment) =>
        shipment.items.some(
          (item) => batchLink(d, item.batchId).order?.id === p.id,
        ),
      )
    : [];
  const roleEdit = canAct(s, 'order');
  const rows = d.orders.filter(
    (p) =>
      (!vendor || p.vendorId === vendor) &&
      (!plant || p.plantId === plant) &&
      (!component || p.items.some((i) => i.componentId === component)) &&
      (!query.get('demand') ||
        p.items.some((line) => line.demandOrderId === query.get('demand'))) &&
      (!status ||
        (status === 'Open' &&
          !['Draft', 'Closed', 'Cancelled', 'Fulfilled'].includes(
            poStatus(d, p),
          )) ||
        poStatus(d, p) === status),
  );
  const vendorName = (id: string) =>
    d.vendors.find((v) => v.id === id)?.name ?? '';
  const plantName = (id: string) =>
    d.plants.find((v) => v.id === id)?.city ?? '';
  const risk = (p: PurchaseOrder) =>
    p.required < d.day && fulfillment(d, p).outstanding
      ? 'High'
      : p.priority === 'Critical'
        ? 'At Risk'
        : 'On Track';
  const orderStatus = (id: string, status: 'Issued' | 'Cancelled' | 'Closed') =>
    editor.show(
      status === 'Issued'
        ? 'Issue purchase order'
        : status === 'Closed'
          ? 'Close purchase order'
          : 'Cancel purchase order',
      (end) => (
        <div>
          <p className="muted">
            Apply this status to the purchase order and update the shared
            workspace.
          </p>
          <div className="form-actions">
            <button className="button" onClick={end}>
              Back
            </button>
            <button
              className="button primary"
              onClick={() => {
                if (act({ type: 'order-status', id, status })) end();
              }}
            >
              Confirm
            </button>
          </div>
        </div>
      ),
    );
  return (
    <>
      <PageTitle
        title={
          acknowledgmentQueue ? 'Vendor Acknowledgment' : 'Purchase Orders'
        }
        description={
          acknowledgmentQueue
            ? 'Open an issued purchase order to review quantities and confirm vendor delivery commitments.'
            : 'Review orders, track vendor commitments and reconcile fulfillment.'
        }
      >
        {roleEdit && !acknowledgmentQueue && (
          <button
            className="button"
            onClick={() =>
              editor.show(
                'Create purchase order',
                (end) => <PurchaseOrderForm data={d} close={end} />,
                true,
              )
            }
          >
            <Plus size={16} /> New component PO
          </button>
        )}
        {!acknowledgmentQueue && canAct(s, 'create-lead') && <NewLeadButton />}
      </PageTitle>
      <div className="filter-panel">
        <Select
          label="Vendor"
          value={vendor}
          onChange={setVendor}
          options={entities(d.vendors)}
          placeholder="All vendors"
        />
        <Select
          label="Plant"
          value={plant}
          onChange={setPlant}
          options={entities(d.plants)}
          placeholder="All plants"
        />
        <Select
          label="Component"
          value={component}
          onChange={setComponent}
          options={entities(d.components)}
          placeholder="All components"
        />
        {!acknowledgmentQueue && (
          <Select
            label="Status"
            value={status}
            onChange={setStatus}
            options={options(['Open', ...orderStatuses])}
            placeholder="All statuses"
          />
        )}
      </div>
      {(() => {
        if (acknowledgmentQueue) return null;
        const statusSummary = [
          'Issued',
          'Acknowledged',
          'In Progress',
          'Partially Fulfilled',
          'Fulfilled',
        ].map((st) => ({
          name: st === 'Partially Fulfilled' ? 'Partial' : st,
          Orders: rows.filter((x) => poStatus(d, x) === st).length,
        }));
        const vendorUnits = d.vendors
          .map((v) => ({
            name: v.name.split(' ')[0],
            Ordered: sum(
              rows.filter((x) => !x.quotation && x.vendorId === v.id),
              (x) => fulfillment(d, x).ordered,
            ),
            Fulfilled: sum(
              rows.filter((x) => !x.quotation && x.vendorId === v.id),
              (x) => fulfillment(d, x).received,
            ),
          }))
          .filter((v) => v.Ordered > 0);
        return (
          <div className="chart-grid-2">
            <Panel
              title="PO lifecycle distribution"
              description="Purchase orders by current fulfillment stage"
            >
              <div className="chart-body">
                <ResponsiveContainer width="100%" height={175}>
                  <BarChart
                    data={statusSummary}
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
                      barSize={26}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel
              title="Order fulfillment by supplier"
              description="Ordered vs fulfilled component units across vendors"
            >
              <div className="chart-body">
                {vendorUnits.length ? (
                  <ResponsiveContainer width="100%" height={175}>
                    <BarChart
                      data={vendorUnits}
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
                      <Bar
                        dataKey="Ordered"
                        fill="#b8cef9"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="Fulfilled"
                        fill="#28926e"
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
        );
      })()}
      <Table
        filename={page}
        rows={rows}
        open={(p) => open(p.id)}
        columns={[
          { title: 'PO number', value: (p) => p.number },
          { title: 'Vendor', value: (p) => vendorName(p.vendorId) },
          { title: 'Plant', value: (p) => plantName(p.plantId) },
          {
            title: 'Ordered on',
            value: (p) => p.date,
            render: (p) => dateLabel(p.date, 'dd MMM yy'),
          },
          {
            title: 'Required',
            value: (p) => p.required,
            render: (p) => dateLabel(p.required, 'dd MMM yy'),
          },
          {
            title: 'Committed',
            value: (p) => latestCommit(p) ?? '',
            render: (p) => dateLabel(latestCommit(p), 'dd MMM yy'),
          },
          { title: 'Lines', value: (p) => p.items.length },
          {
            title: 'Ordered',
            value: (p) => fulfillment(d, p).ordered,
            render: (p) => units(p, fulfillment(d, p).ordered),
          },
          { title: 'Quote', value: (p) => p.quotation?.quoteNumber ?? '—' },
          { title: 'Received', value: (p) => fulfillment(d, p).received },
          {
            title: 'Fulfillment',
            value: (p) => fulfillment(d, p).rate,
            render: (p) => fulfillment(d, p).rate + '%',
          },
          {
            title: 'Status',
            value: (p) => poStatus(d, p),
            render: (p) => <Status value={poStatus(d, p)} />,
          },
          {
            title: 'Risk',
            value: risk,
            render: (p) => <Status value={risk(p)} />,
          },
        ]}
      />
      {p && !editor.dialog && (
        <RecordDialog
          title={p.number}
          description={vendorName(p.vendorId) + ' · ' + plantName(p.plantId)}
          close={close}
        >
          {sourceLead && (
            <SourcingSteps
              lead={sourceLead}
              request={sourceRequest}
              order={p}
            />
          )}
          <div className="record-actions">
            <Status value={poStatus(d, p)} />
            <PrintButton />
            {roleEdit &&
              !p.quotation &&
              !['Closed', 'Cancelled'].includes(p.status) && (
                <button
                  className="button"
                  onClick={() =>
                    editor.show(
                      'Edit ' + p.number,
                      (end) => (
                        <PurchaseOrderForm data={d} initial={p} close={end} />
                      ),
                      true,
                    )
                  }
                >
                  Edit order
                </button>
              )}
            {roleEdit && p.status === 'Draft' && (
              <button
                className="button primary"
                onClick={() => orderStatus(p.id, 'Issued')}
              >
                Issue order
              </button>
            )}
            {roleEdit &&
              !['Cancelled', 'Closed'].includes(p.status) &&
              !d.batches.some((b) => b.orderId === p.id) && (
                <button
                  className="button"
                  onClick={() => orderStatus(p.id, 'Cancelled')}
                >
                  Cancel order
                </button>
              )}
            {roleEdit && poStatus(d, p) === 'Fulfilled' && (
              <button
                className="button"
                onClick={() => orderStatus(p.id, 'Closed')}
              >
                Close order
              </button>
            )}
            {canAct(s, 'acknowledge') && p.status === 'Issued' && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show('Acknowledge ' + p.number, (end) => (
                    <Form
                      fields={[
                        field(
                          'production',
                          'Committed production date',
                          'date',
                        ),
                        field('delivery', 'Committed delivery date', 'date'),
                      ]}
                      initial={{
                        production: d.day,
                        delivery: p.required < d.day ? d.day : p.required,
                      }}
                      onClose={end}
                      label="Acknowledge order"
                      onSave={(f) =>
                        act(
                          {
                            type: 'acknowledge',
                            id: p.id,
                            delivery: f.delivery,
                            production: f.production,
                          },
                          'Order acknowledged',
                        )
                      }
                    />
                  ))
                }
              >
                <Check size={16} /> Acknowledge order
              </button>
            )}
            {canAct(s, 'revision') &&
              !['Draft', 'Issued', 'Cancelled', 'Closed'].includes(
                p.status,
              ) && (
                <button
                  className="button"
                  onClick={() =>
                    editor.show('Request delivery revision', (end) => (
                      <Form
                        fields={[
                          field('date', 'Revised delivery date', 'date'),
                          field('reason', 'Reason', 'textarea'),
                        ]}
                        onClose={end}
                        onSave={(f) =>
                          act({
                            type: 'revision',
                            id: p.id,
                            date: f.date,
                            reason: f.reason,
                          })
                        }
                      />
                    ))
                  }
                >
                  Request date revision
                </button>
              )}
          </div>
          {p.quotation && (
            <Details
              items={[
                ['Material', p.quotation.material],
                ['Quantity', units(p, p.items[0].quantity)],
                ['Quoted delivery', dateLabel(p.quotation.delivery)],
                [
                  'Rate / ' + p.quotation.unit,
                  money.format(p.quotation.unitRate),
                ],
                [
                  'Order total',
                  money.format(
                    quoteTotal(p.items[0].quantity, p.quotation.unitRate),
                  ),
                ],
                ['Terms and notes', p.quotation.terms || '—'],
              ]}
            />
          )}
          <Details
            items={[
              ['Order date', dateLabel(p.date)],
              ['Required by', dateLabel(p.required)],
              ['Original commitment', dateLabel(p.originalCommit)],
              ['Current commitment', dateLabel(latestCommit(p))],
              ['Production commitment', dateLabel(p.productionCommit)],
              ['Priority', p.priority],
              ['Accepted received', units(p, fulfillment(d, p).received)],
              ['Outstanding', units(p, fulfillment(d, p).outstanding)],
              ['Notes', p.notes || '—'],
            ]}
          />
          <RelatedRecords
            session={s}
            records={[
              ...d.vendors
                .filter((vendor) => vendor.id === p.vendorId)
                .map((vendor) => ({
                  page: 'vendors',
                  id: vendor.id,
                  label: vendor.name,
                })),
              ...(d.customerOrders ?? [])
                .filter((order) =>
                  sourceLead?.demandOrderId === order.id ||
                    p.items.some((item) => item.demandOrderId === order.id),
                )
                .map((order) => ({
                  page: 'customer-orders',
                  id: order.id,
                  label: order.number,
                })),
              ...linkedBatches.map((batch) => ({
                page: 'production',
                id: batch.id,
                label: batch.number,
              })),
              ...linkedShipments.map((shipment) => ({
                page: 'shipments',
                id: shipment.id,
                label: shipment.number,
              })),
              ...d.receipts
                .filter((receipt) =>
                  linkedShipments.some(
                    (shipment) => shipment.id === receipt.shipmentId,
                  ),
                )
                .map((receipt) => ({
                  page: 'goods-receipts',
                  id: receipt.id,
                  label: receipt.number,
                })),
            ]}
          />
          <Panel title="Line items">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      p.quotation ? 'Material' : 'Component',
                      p.quotation ? 'Unit' : 'Revision / UOM',
                      'Ordered',
                      'Required',
                      'Committed',
                      'Dispatched',
                      'Accepted',
                      'Fulfilled',
                      'Schedule',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.items.map((i) => {
                    const c = d.components.find((c) => c.id === i.componentId);
                    const accepted = sum(
                      receiptLines(d).filter((r) => r.line?.id === i.id),
                      (r) => r.usable,
                    );
                    const shipped = sum(
                      d.shipments.filter((s) => s.actualDispatch),
                      (s) =>
                        sum(
                          s.items.filter(
                            (x) => batchLink(d, x.batchId).line?.id === i.id,
                          ),
                          (x) => x.quantity,
                        ),
                    );
                    return (
                      <tr key={i.id}>
                        <td>
                          {p.quotation?.material ?? c?.name}{' '}
                          <small className="muted">{c?.code}</small>
                          {canRead(s.role, 'customer-orders') &&
                            (d.customerOrders ?? [])
                              .filter((order) => order.id === i.demandOrderId)
                              .map((order) => (
                                <RecordLink
                                  key={order.id}
                                  page="customer-orders"
                                  id={order.id}
                                >
                                  {order.number}
                                </RecordLink>
                              ))}
                        </td>
                        <td>
                          {p.quotation?.unit ?? c?.revision + ' / ' + c?.unit}
                        </td>
                        <td>{i.quantity}</td>
                        <td>{dateLabel(i.required, 'dd MMM')}</td>
                        <td>
                          {dateLabel(i.committed ?? latestCommit(p), 'dd MMM')}
                        </td>
                        <td>{shipped}</td>
                        <td>{accepted}</td>
                        <td>{Math.min(100, percent(accepted, i.quantity))}%</td>
                        <td>
                          {i.schedules
                            .map(
                              (x) =>
                                x.quantity +
                                ' on ' +
                                dateLabel(x.date, 'dd MMM'),
                            )
                            .join(', ') || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="Delivery revision history">
            <div className="padded">
              {!p.revisions.length && (
                <span className="muted">No date revisions requested.</span>
              )}
              {p.revisions.map((r) => (
                <div key={r.id} className="revision-row">
                  <strong>{dateLabel(r.date)}</strong>
                  <Status value={r.status} />
                  <span>{r.reason}</span>
                  {canAct(s, 'revision-decision') && r.status === 'Pending' && (
                    <div className="record-actions">
                      <button
                        className="button"
                        onClick={() =>
                          act({
                            type: 'revision-decision',
                            id: p.id,
                            revisionId: r.id,
                            approve: false,
                          })
                        }
                      >
                        Reject
                      </button>
                      <button
                        className="button primary"
                        onClick={() =>
                          act({
                            type: 'revision-decision',
                            id: p.id,
                            revisionId: r.id,
                            approve: true,
                          })
                        }
                      >
                        Approve
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Panel>
          <Thread data={d} session={s} entity="purchase-orders" id={p.id} />
          <Panel title="Activity">
            <div className="padded">
              <History data={d} entity="purchase-orders" id={p.id} />
            </div>
          </Panel>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
function VendorForm({
  data,
  initial,
  close,
}: {
  data: Data;
  initial?: Vendor;
  close: () => void;
}) {
  const [plants, setPlants] = useState(initial?.plantIds ?? []);
  const [parts, setParts] = useState(initial?.componentIds ?? []);
  const [docs, setDocs] = useState(initial?.documents ?? []);
  const fields = [
    field('name', 'Company name'),
    field('code', 'Vendor code'),
    field('contactName', 'Contact person'),
    field('email', 'Email', 'email'),
    field('phone', 'Phone'),
    field('category', 'Category'),
    field('address', 'Address'),
    field('city', 'City'),
    field('state', 'State'),
    selectField('status', 'Status', options(vendorStatuses)),
  ];
  return (
    <Form
      fields={fields}
      initial={{
        code: 'VEN-' + (101 + data.vendors.length),
        status: 'Pending Approval',
        ...initial,
        contactName: initial?.contact.name ?? '',
        email: initial?.contact.email ?? '',
        phone: initial?.contact.phone ?? '',
      }}
      onClose={close}
      onSave={(f) =>
        act({
          type: 'master',
          kind: 'vendors',
          record: {
            id: initial?.id ?? uid(),
            code: f.code,
            name: f.name,
            contact: { name: f.contactName, email: f.email, phone: f.phone },
            address: f.address,
            city: f.city,
            state: f.state,
            category: f.category,
            status: f.status as Vendor['status'],
            plantIds: plants,
            componentIds: parts,
            documents: docs,
            onboarded: initial?.onboarded ?? data.day,
            history: initial?.history ?? [],
          },
        })
      }
    >
      <div className="form-grid form-section">
        <label className="form-field">
          Assigned plants
          <select
            multiple
            value={plants}
            onChange={(e) =>
              setPlants(Array.from(e.target.selectedOptions, (x) => x.value))
            }
          >
            {data.plants.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="form-field">
          Allocated components
          <select
            multiple
            value={parts}
            onChange={(e) =>
              setParts(Array.from(e.target.selectedOptions, (x) => x.value))
            }
          >
            {data.components.map((p) => (
              <option value={p.id} key={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Documents
        documents={docs}
        change={(newDocs) => setDocs([...docs, ...newDocs])}
      />
    </Form>
  );
}
export function Vendors({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [status, setStatus] = useState(query.get('status') ?? '');
  const [tab, setTab] = useState('Overview');
  const v = d.vendors.find((v) => v.id === query.get('record'));
  const writable = canAct(s, 'master');
  const supplyVendors = activeSupplyVendors(d);
  const supplierPlant = query.get('plant') ?? '';
  const supplierComponent = query.get('component') ?? '';
  const eligible =
    supplierPlant && supplierComponent && query.get('eligible') === '1'
      ? eligibleSuppliers(d, supplierPlant, supplierComponent)
      : d.vendors;
  const tabs = [
    'Overview',
    'Purchase Orders',
    'Production',
    'Quality',
    'Shipments',
    'Documents',
    'Performance',
    'Activity',
  ];
  return (
    <>
      <PageTitle
        title="Vendor Management"
        description="Manage supplier onboarding, allocations, contacts, and performance."
      >
        {writable && (
          <button
            className="button primary"
            onClick={() =>
              editor.show(
                'Add vendor',
                (end) => <VendorForm data={d} close={end} />,
                true,
              )
            }
          >
            <Plus size={16} /> Add vendor
          </button>
        )}
      </PageTitle>
      <div style={{ marginBottom: 14 }}>
        <Panel
          title="Supplier scorecard comparison"
          description="On-time delivery, OTIF, and quality acceptance across vendors"
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={190}>
              <BarChart
                data={d.vendors.map((v) => {
                  const sc = scorecard(d, v.id);
                  return {
                    name: v.name.split(' ')[0],
                    Delivery: sc.delivery,
                    OTIF: sc.otif,
                    Quality: sc.quality,
                  };
                })}
                margin={{ top: 8, right: 10, left: -14, bottom: 0 }}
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
                  domain={[0, 100]}
                  tick={chartAxisTick}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<ChartTooltip suffix="%" />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar
                  dataKey="Delivery"
                  fill="#2b61e6"
                  radius={[4, 4, 0, 0]}
                />
                <Bar dataKey="OTIF" fill="#28926e" radius={[4, 4, 0, 0]} />
                <Bar
                  dataKey="Quality"
                  fill="#645dd8"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <Table
        filename="vendors"
        rows={eligible.filter(
          (v) =>
            (!status ||
              (status === 'Active supply'
                ? supplyVendors.has(v.id)
                : v.status === status)) &&
            (!query.get('vendor') || query.get('vendor') === v.id),
        )}
        controls={
          <Select
            label="Status"
            value={status}
            onChange={setStatus}
            options={options(['Active supply', ...vendorStatuses])}
            placeholder="All statuses"
          />
        }
        open={(r) => {
          setTab('Overview');
          open(r.id);
        }}
        columns={[
          { title: 'Vendor', value: (v) => v.name },
          { title: 'Code', value: (v) => v.code },
          { title: 'Location', value: (v) => v.city + ', ' + v.state },
          { title: 'Contact', value: (v) => v.contact.name },
          { title: 'Category', value: (v) => v.category },
          { title: 'Plants', value: (v) => v.plantIds.length },
          {
            title: 'Status',
            value: (v) => v.status,
            render: (v) => <Status value={v.status} />,
          },
          { title: 'Score', value: (v) => scorecard(d, v.id).score },
        ]}
      />
      {v && !editor.dialog && (
        <RecordDialog
          title={v.name}
          description={v.code + ' · ' + v.city}
          close={close}
        >
          <div className="record-actions">
            <Status value={v.status} />
            {writable && (
              <>
                <button
                  className="button"
                  onClick={() =>
                    editor.show(
                      'Edit vendor',
                      (end) => <VendorForm data={d} initial={v} close={end} />,
                      true,
                    )
                  }
                >
                  Edit vendor
                </button>
                <button
                  className="button primary"
                  onClick={() =>
                    act({
                      type: 'master',
                      kind: 'vendors',
                      record: {
                        ...v,
                        status:
                          v.status === 'Pending Approval'
                            ? 'Approved'
                            : v.status === 'Active'
                              ? 'Inactive'
                              : 'Active',
                      },
                    })
                  }
                >
                  {v.status === 'Pending Approval'
                    ? 'Approve vendor'
                    : v.status === 'Active'
                      ? 'Deactivate vendor'
                      : 'Activate vendor'}
                </button>
              </>
            )}
          </div>
          {canRead(s.role, 'raw-materials') && (
            <Link className="button" href={`/raw-materials/?vendor=${v.id}`}>
              Vendor Raw Materials
            </Link>
          )}
          <RelatedRecords
            session={s}
            records={(d.customerOrders ?? [])
              .filter((order) =>
                d.orders.some(
                  (po) =>
                    po.vendorId === v.id &&
                    po.items.some((item) => item.demandOrderId === order.id),
                ),
              )
              .map((order) => ({
                page: 'customer-orders',
                id: order.id,
                label: order.number,
              }))}
          />
          <TabBar tabs={tabs} value={tab} onChange={setTab} />
          {tab === 'Overview' && (
            <>
              <Details
                items={[
                  ['Contact', v.contact.name],
                  ['Email', v.contact.email],
                  ['Phone', v.contact.phone],
                  ['Address', [v.address, v.city, v.state].join(', ')],
                  ['Onboarded', dateLabel(v.onboarded)],
                  ['Category', v.category],
                  [
                    'Assigned plants',
                    d.plants
                      .filter((p) => v.plantIds.includes(p.id))
                      .map((p) => p.city)
                      .join(', '),
                  ],
                  [
                    'Vendor users',
                    d.users
                      .filter((u) => u.vendorIds.includes(v.id))
                      .map((u) => u.name)
                      .join(', ') || '—',
                  ],
                  [
                    'Allocated components',
                    d.components
                      .filter((c) => v.componentIds.includes(c.id))
                      .map((c) => c.name)
                      .join(', '),
                  ],
                ]}
              />
            </>
          )}
          {tab === 'Documents' && (
            <Documents
              documents={v.documents}
              change={
                writable
                  ? (docs) =>
                      act({
                        type: 'master',
                        kind: 'vendors',
                        record: { ...v, documents: [...v.documents, ...docs] },
                      })
                  : undefined
              }
            />
          )}
          {tab === 'Activity' && (
            <>
              <History data={d} entity="vendors" id={v.id} />
              <h3>Supplier communication</h3>
              <ol className="timeline">
                {d.comments
                  .filter((c) =>
                    d.orders.some(
                      (p) => p.id === c.entityId && p.vendorId === v.id,
                    ),
                  )
                  .map((c) => (
                    <li key={c.id}>
                      <strong>{dateLabel(c.date)}</strong>
                      <p>{c.text}</p>
                    </li>
                  ))}
              </ol>
            </>
          )}
          {tab === 'Performance' && (
            <>
              <Details
                items={[
                  ['Overall score', scorecard(d, v.id).score + '/100'],
                  ['On-time delivery', scorecard(d, v.id).delivery + '%'],
                  ['Quality acceptance', scorecard(d, v.id).quality + '%'],
                ]}
              />
              <ol className="timeline">
                {v.history.map((h) => (
                  <li key={h.date}>
                    <strong>{dateLabel(h.date)}</strong>
                    <p>Historical score · {h.score}/100</p>
                  </li>
                ))}
              </ol>
            </>
          )}
          {['Purchase Orders', 'Production', 'Quality', 'Shipments'].includes(
            tab,
          ) &&
            (() => {
              const list =
                tab === 'Purchase Orders'
                  ? d.orders.filter((x) => x.vendorId === v.id)
                  : tab === 'Production'
                    ? d.batches.filter(
                        (x) => batchLink(d, x.id).order?.vendorId === v.id,
                      )
                    : tab === 'Quality'
                      ? d.inspections.filter(
                          (x) =>
                            batchLink(d, x.batchId).order?.vendorId === v.id,
                        )
                      : d.shipments.filter((x) => x.vendorId === v.id);
              const target = tab.toLowerCase().replace(' ', '-');
              return (
                <div className="compact-list">
                  {list.map((x) => (
                    <div key={x.id}>
                      <RecordLink page={target} id={x.id}>
                        {x.number}
                      </RecordLink>
                    </div>
                  ))}
                  {!list.length && <Empty title="No related records" />}
                </div>
              );
            })()}
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
