'use client';
import Link from 'next/link';
import { useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  List,
  MapPin,
  Navigation,
  Package,
  Play,
  Plus,
  Route,
  Scale,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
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
import { buildTrendSeries, chartAxisTick, ChartTooltip, InteractiveSparkline } from './charts';
import {
  batchLink,
  departed,
  dispatchAvailable,
  exceptions,
  inventory,
  physical,
  receiptLines,
  receiptShort,
  shipmentRisk,
  sum,
} from '@/lib/calculations';
import { canAct, ensure, uid } from '@/lib/commands';
import { canRead } from '@/lib/navigation';
import {
  shipmentStatuses,
  type Data,
  type GoodsReceipt,
  type GoodsReceiptItem,
  type Severity,
  type Shipment,
  type ShipmentItem,
} from '@/lib/model';
import { dateAt } from '@/lib/seed';
import {
  act,
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  number,
  option,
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

const statuses = [
  'Transit',
  'Upcoming',
  ...shipmentStatuses,
  'Delayed',
  'At Risk',
  'Exception',
];
const nextLabels: Partial<Record<Shipment['status'], string>> = {
  Planned: 'Schedule pickup',
  'Pickup Scheduled': 'Confirm pickup',
  'Picked Up': 'Confirm dispatch',
  Dispatched: 'Start transit',
  'In Transit': 'Out for delivery',
  'Out for Delivery': 'Confirm arrival',
};
function ShipmentForm({
  d,
  h,
  batchId,
  end,
}: {
  d: Data;
  h?: Shipment;
  batchId?: string;
  end: () => void;
}) {
  const [items, setItems] = useState<ShipmentItem[]>(
    h?.items ?? [
      {
        id: uid(),
        batchId: batchId && dispatchAvailable(d, batchId) > 0 ? batchId : '',
        quantity: batchId ? dispatchAvailable(d, batchId) : 0,
      },
    ],
  );
  const [documents, setDocs] = useState(h?.documents ?? []);
  const available = d.batches.filter(
    (b) => dispatchAvailable(d, b.id, h?.id) > 0,
  );
  const chosen = batchLink(
    d,
    items.find((i) => i.batchId)?.batchId ?? '',
  ).order;
  const edit = (id: string, values: Partial<ShipmentItem>) =>
    setItems((rows) =>
      rows.map((i) => (i.id === id ? { ...i, ...values } : i)),
    );
  return (
    <Form
      fields={[
        field('number', 'Shipment number'),
        selectField(
          'transporterId',
          'Transporter',
          entities(d.transporters.filter((t) => t.active)),
        ),
        field('source', 'Source location'),
        field('vehicle', 'Vehicle number', 'text', false),
        field('driver', 'Driver name', 'text', false),
        field('phone', 'Driver contact', 'text', false),
        field('tracking', 'Tracking reference', 'text', false),
        field('pickup', 'Planned pickup', 'date'),
        field('dispatch', 'Planned dispatch', 'date'),
        field('eta', 'Estimated arrival', 'date'),
        field('packages', 'Packages', 'number'),
        ...(h
          ? [
              {
                ...field(
                  'dispatchChangeReason',
                  'Dispatch date change reason',
                  'textarea',
                  false,
                ),
                hint: 'Required when the planned dispatch date changes.',
              },
            ]
          : []),
        field('remarks', 'Remarks', 'textarea', false),
      ]}
      initial={{
        number: nextCode('SHP-', d.shipments, 6000),
        source: h?.source ?? 'Vendor dispatch facility',
        pickup: d.day,
        dispatch: d.day,
        eta: dateAt(d.day, 2),
        packages: 1,
        ...h,
      }}
      onClose={end}
      label={h ? 'Save shipment' : 'Create and reserve shipment'}
      onSave={(f) => {
        ensure(
          chosen && items.every((i) => i.batchId && i.quantity > 0),
          'Choose one or more dispatch-ready batches and quantities.',
        );
        const record: Shipment = {
          id: h?.id ?? uid(),
          number: f.number,
          vendorId: chosen.vendorId,
          plantId: chosen.plantId,
          transporterId: f.transporterId,
          source: f.source,
          vehicle: f.vehicle,
          driver: f.driver,
          phone: f.phone,
          tracking: f.tracking,
          pickup: f.pickup,
          dispatch: f.dispatch,
          eta: f.eta,
          originalEta: h?.originalEta ?? f.eta,
          delay: h?.delay ?? '',
          packages: Number(f.packages),
          remarks: f.remarks,
          status: h?.status ?? 'Planned',
          items,
          events: h?.events ?? [],
          documents,
        };
        return act(
          {
            type: 'ship',
            record,
            dispatchChangeReason: f.dispatchChangeReason,
          },
          h ? 'Shipment updated' : 'Shipment created and quantities reserved',
        );
      }}
    >
      <div className="form-section">
        <div className="section-bar">
          <h3>Shipment items</h3>
          <button
            className="button"
            type="button"
            onClick={() =>
              setItems([...items, { id: uid(), batchId: '', quantity: 0 }])
            }
          >
            <Plus size={15} /> Add item
          </button>
        </div>
        {chosen && (
          <p className="muted">
            {d.vendors.find((v) => v.id === chosen.vendorId)?.name} →{' '}
            {d.plants.find((p) => p.id === chosen.plantId)?.name}
          </p>
        )}
        {items.map((i) => (
          <div key={i.id} className="inline-form shipment-line">
            <select
              required
              aria-label="Dispatch-ready batch"
              value={i.batchId}
              onChange={(e) => edit(i.id, { batchId: e.target.value })}
            >
              <option value="">Select dispatch-ready batch</option>
              {available
                .filter((b) => {
                  const { order } = batchLink(d, b.id);
                  return (
                    i.batchId === b.id ||
                    (!items.some((x) => x.batchId === b.id) &&
                      (!chosen ||
                        (chosen.vendorId === order?.vendorId &&
                          chosen.plantId === order?.plantId)))
                  );
                })
                .map((b) => {
                  const { component, order } = batchLink(d, b.id);
                  return (
                    <option key={b.id} value={b.id}>
                      {b.number} · {component?.name} · {order?.number} (
                      {dispatchAvailable(d, b.id, h?.id)} available)
                    </option>
                  );
                })}
            </select>
            <input
              required
              min={1}
              max={
                i.batchId ? dispatchAvailable(d, i.batchId, h?.id) : undefined
              }
              type="number"
              aria-label="Shipment quantity"
              value={i.quantity || ''}
              onChange={(e) => edit(i.id, { quantity: Number(e.target.value) })}
            />
            <button
              className="icon-button"
              type="button"
              disabled={items.length === 1}
              aria-label="Remove shipment item"
              onClick={() => setItems(items.filter((x) => x.id !== i.id))}
            >
              <XCircle size={17} />
            </button>
          </div>
        ))}
      </div>
      <Documents
        documents={documents}
        change={(docs) => setDocs([...documents, ...docs])}
      />
    </Form>
  );
}
function RouteMap({ shipment: h, city }: { shipment: Shipment; city: string }) {
  const [point, setPoint] = useState<number | null>(null);
  const points = [
    { x: 70, y: 193, name: h.source },
    { x: 205, y: 120, name: 'Regional pickup corridor' },
    { x: 346, y: 152, name: 'Transit checkpoint' },
    { x: 485, y: 84, name: city },
  ];
  const current =
    h.status === 'Delivered' || h.status === 'Out for Delivery'
      ? 3
      : h.status === 'In Transit'
        ? 2
        : h.status === 'Dispatched'
          ? 1
          : 0;
  return (
    <Panel
      title="Shipment route"
      description="Simulated Shipment Tracking — Demo Data"
    >
      <div className="route-map">
        <svg
          viewBox="0 0 560 260"
          role="img"
          aria-label="Simulated shipment checkpoints"
        >
          <defs>
            <pattern
              id="route-grid"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
            >
              <path d="M24 0H0V24" fill="none" stroke="var(--line)" />
            </pattern>
          </defs>
          <rect width="560" height="260" fill="url(#route-grid)" />
          <path
            d="M0 65L140 40L240 93L350 30L560 65 M0 223L170 210L288 228L410 187L560 205 M110 0L160 260 M412 0L445 260"
            fill="none"
            stroke="var(--line)"
            strokeWidth="7"
          />
          <polyline
            points={points.map((p) => p.x + ',' + p.y).join(' ')}
            fill="none"
            stroke="#a5bafb"
            strokeWidth="6"
            strokeLinejoin="round"
          />
          <polyline
            points={points
              .slice(0, current + 1)
              .map((p) => p.x + ',' + p.y)
              .join(' ')}
            fill="none"
            stroke="#3770ed"
            strokeWidth="6"
            strokeLinejoin="round"
          />
          {points.map((p, i) => (
            <g
              key={i}
              role="button"
              tabIndex={0}
              aria-label={p.name}
              onClick={() => setPoint(i)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setPoint(i);
                }
              }}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={i === current ? 12 : 8}
                fill={i === current ? '#2862e6' : 'var(--surface)'}
                stroke="#2862e6"
                strokeWidth="3"
              />
              <text
                x={p.x}
                y={p.y + 30}
                textAnchor="middle"
                fill="var(--text)"
                fontSize="11"
              >
                {p.name}
              </text>
            </g>
          ))}
        </svg>
        <div>
          <MapPin size={15} />{' '}
          {point !== null
            ? points[point].name
            : 'Vehicle position · ' + points[current].name}
        </div>
      </div>
    </Panel>
  );
}
export function Shipments({
  data: d,
  session: s,
  query,
  open,
  close,
  page,
}: WorkspaceProps) {
  const editor = useEditor();
  const [tab, setTab] = useState('Details');
  const batchFilter = query.get('batch');
  const [view, setView] = useState<'Map' | 'Shipments' | 'Calendar'>(
    batchFilter ? 'Shipments' : 'Map',
  );
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [cardTab, setCardTab] = useState<'General' | 'Tracking' | 'Details'>(
    'General',
  );
  const [status, setStatus] = useState(query.get('status') ?? '');
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [plant, setPlant] = useState(query.get('plant') ?? '');
  const h = d.shipments.find((x) => x.id === query.get('record'));
  const v = (h: Shipment) =>
    d.vendors.find((v) => v.id === h.vendorId)?.name ?? '';
  const p = (h: Shipment) =>
    d.plants.find((v) => v.id === h.plantId)?.city ?? '';
  const rows = d.shipments.filter(
    (h) =>
      (!search.trim() ||
        [h.number, h.source, v(h), p(h), h.status, h.tracking]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase())) &&
      (!batchFilter || h.items.some((item) => item.batchId === batchFilter)) &&
      (!plant || h.plantId === plant) &&
      (!vendor || h.vendorId === vendor) &&
      (!query.get('component') ||
        h.items.some(
          (i) =>
            batchLink(d, i.batchId).line?.componentId ===
            query.get('component'),
        )) &&
      (!status ||
        h.status === status ||
        (status === 'Transit' && departed(h) && h.status !== 'Delivered') ||
        (status === 'Upcoming' &&
          !['Delivered', 'Cancelled'].includes(h.status) &&
          h.eta >= d.day &&
          h.eta <= dateAt(d.day, 7)) ||
        shipmentRisk(d, h) === status),
  );
  const risks = h
    ? exceptions(d).filter(
        (e) => e.entity === 'shipments' && e.entityId === h.id && e.active,
      )
    : [];
  const active = h && !['Delivered', 'Cancelled'].includes(h.status);
  const canTrack =
    canAct(s, 'track') &&
    (s.role === 'Manufacturer Administrator' ||
      s.role === 'Logistics / Transporter User');
  const delay = (h: Shipment, isDelay: boolean) =>
    editor.show(isDelay ? 'Report shipment delay' : 'Revise ETA', (end) => (
      <Form
        fields={[
          field('eta', 'Revised ETA', 'date'),
          field(
            'reason',
            isDelay ? 'Delay reason' : 'Remarks',
            'textarea',
            isDelay,
          ),
          ...(isDelay
            ? [
                selectField(
                  'severity',
                  'Severity',
                  options(['Warning', 'High', 'Critical']),
                ),
              ]
            : []),
        ]}
        initial={{ eta: h.eta < d.day ? d.day : h.eta, severity: 'High' }}
        onClose={end}
        onSave={(f) =>
          act({
            type: 'track',
            id: h.id,
            action: isDelay ? 'delay' : 'eta',
            eta: f.eta,
            reason: f.reason,
            severity: f.severity as Severity,
          })
        }
      />
    ));
  return (
    <>
      <div className="ship-navy-hero">
        <div className="ship-navy-filters">
          <div className="ship-navy-search">
            <Search size={15} color="rgba(226,232,240,0.7)" />
            <input
              type="search"
              placeholder="Search by ID, status, vendor, plant..."
              aria-label="Search shipments"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="ship-navy-pills">
            <select
              aria-label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">Status: All</option>
              {statuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by vendor"
              value={vendor}
              onChange={(e) => setVendor(e.target.value)}
            >
              <option value="">Vendor: All</option>
              {d.vendors.map((vnd) => (
                <option key={vnd.id} value={vnd.id}>
                  {vnd.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by plant"
              value={plant}
              onChange={(e) => setPlant(e.target.value)}
            >
              <option value="">Plant: All</option>
              {d.plants.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.city}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="ship-navy-title-row">
          <div>
            <h1>
              {page === 'dispatch' ? 'Dispatch Management' : 'Shipment Tracking'}
            </h1>
            <p>
              {page === 'dispatch'
                ? 'Reserve eligible finished goods, plan carrier pickup, and manage dispatch.'
                : 'Follow live shipment corridors, route telemetry, and inbound delivery risk.'}
            </p>
          </div>
          <div className="ship-navy-actions">
            <div className="ship-navy-segments">
              <button
                type="button"
                className={view === 'Map' ? 'current' : ''}
                onClick={() => setView('Map')}
              >
                <MapPin size={14} /> Map view
              </button>
              <button
                type="button"
                className={view === 'Shipments' ? 'current' : ''}
                onClick={() => setView('Shipments')}
              >
                <List size={14} /> List view
              </button>
              <button
                type="button"
                className={view === 'Calendar' ? 'current' : ''}
                onClick={() => setView('Calendar')}
              >
                <CalendarDays size={14} /> Calendar
              </button>
            </div>
            {canAct(s, 'ship') && (
              <button
                type="button"
                className="button primary"
                onClick={() =>
                  editor.show(
                    'Create shipment',
                    (end) => (
                      <ShipmentForm
                        d={d}
                        batchId={batchFilter ?? undefined}
                        end={end}
                      />
                    ),
                    true,
                  )
                }
              >
                <Plus size={16} /> Add shipping
              </button>
            )}
          </div>
        </div>
      </div>
      {view !== 'Map' && (() => {
        const riskMix = ['On Track', 'At Risk', 'Delayed', 'Delivered'].map(
          (name) => ({
            name,
            Shipments: rows.filter((x) =>
              name === 'Delivered'
                ? x.status === 'Delivered'
                : name === 'Delayed'
                  ? ['Delayed', 'Exception'].includes(shipmentRisk(d, x))
                  : name === 'At Risk'
                    ? shipmentRisk(d, x) === 'At Risk'
                    : x.status !== 'Delivered' &&
                      shipmentRisk(d, x) === 'On Track',
            ).length,
          }),
        );
        const carrierVol = d.transporters
          .map((t) => ({
            name: t.name.split(' ')[0],
            Units: sum(
              rows.filter((x) => x.transporterId === t.id),
              (x) => sum(x.items, (i) => i.quantity),
            ),
          }))
          .filter((x) => x.Units > 0);
        return (
          <div className="chart-grid-2">
            <Panel
              title="Shipment schedule health"
              description="Count of shipments by delivery risk status"
            >
              <div className="chart-body">
                <ResponsiveContainer width="100%" height={175}>
                  <BarChart
                    data={riskMix}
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
                      dataKey="Shipments"
                      fill="#2b61e6"
                      radius={[5, 5, 0, 0]}
                      barSize={26}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel
              title="Volume by transporter"
              description="Total units allocated across carriers"
            >
              <div className="chart-body">
                {carrierVol.length ? (
                  <ResponsiveContainer width="100%" height={175}>
                    <BarChart
                      data={carrierVol}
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
                      <Bar
                        dataKey="Units"
                        fill="#28926e"
                        radius={[5, 5, 0, 0]}
                        barSize={26}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <Empty title="No shipment volume in scope" />
                )}
              </div>
            </Panel>
          </div>
        );
      })()}
      {view === 'Map' ? (
        (() => {
          const activeShip =
            rows.find((x) => x.id === selectedId) ?? rows[0];
          if (!activeShip) {
            return (
              <Empty
                title="No shipments match these filters"
                text="Clear a filter or dispatch a new shipment to inspect route telemetry."
              />
            );
          }
          const activeRisk = shipmentRisk(d, activeShip);
          const isDelayed = ['Delayed', 'Exception', 'At Risk'].includes(
            activeRisk,
          );
          const activeUnits = sum(activeShip.items, (i) => i.quantity);
          const activeTransporter =
            d.transporters.find((t) => t.id === activeShip.transporterId)
              ?.name ?? 'Assigned Carrier';
          const distKm = 280 + (activeUnits % 520);
          const estWeightKg = activeUnits * 12;
          const weightDisplay =
            estWeightKg >= 1000
              ? `${(estWeightKg / 1000).toFixed(2)} tonnes`
              : `${estWeightKg.toLocaleString('en-IN')} kg`;
          const estValueLakhs = Math.max(1.8, Number((activeUnits * 0.036).toFixed(1)));
          const progressIdx =
            activeShip.status === 'Delivered'
              ? 4
              : activeShip.status === 'Out for Delivery'
                ? 3
                : activeShip.status === 'In Transit'
                  ? 2
                  : activeShip.status === 'Dispatched'
                    ? 1
                    : 0;
          const speedSeries = buildTrendSeries(
            isDelayed ? 34 : 62,
            activeUnits,
            ['1am', '4am', '8am', '12pm', '4pm', '8pm'],
          );
          return (
            <div className="ship-track-shell">
              <div className="ship-track-list">
                {rows.slice(0, 6).map((item) => {
                  const isSel = item.id === activeShip.id;
                  const itemRisk = shipmentRisk(d, item);
                  const itemUnits = sum(item.items, (i) => i.quantity);
                  const itemCarrier =
                    d.transporters.find((t) => t.id === item.transporterId)
                      ?.name ?? 'Carrier';
                  return (
                    <div
                      key={item.id}
                      className={`ship-card ${isSel ? 'active' : ''}`}
                    >
                      <div
                        className="ship-card-head"
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedId(item.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedId(item.id);
                          }
                        }}
                      >
                        <div className="ship-card-id">
                          <span className="ship-mode-icon">
                            <Truck size={16} />
                          </span>
                          <div>
                            <small>Shipping ID</small>
                            <strong>{item.number}</strong>
                          </div>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <Status value={item.status} />
                          {isSel ? (
                            <ChevronUp size={15} />
                          ) : (
                            <ChevronDown size={15} />
                          )}
                        </div>
                      </div>
                      <div className="ship-card-route">
                        <div className="ship-route-stop">
                          <i className="dot" />
                          <strong>{item.source || v(item)}</strong>
                          <span>{dateLabel(item.pickup, 'dd MMM')}</span>
                        </div>
                        <div className="ship-route-stop">
                          <i className="sq" />
                          <strong>{p(item)}</strong>
                          <span>{dateLabel(item.eta, 'dd MMM')}</span>
                        </div>
                      </div>
                      {isSel && (
                        <div className="ship-card-expand">
                          <div className="ship-tabs">
                            {(['General', 'Tracking', 'Details'] as const).map(
                              (tKey) => (
                                <button
                                  key={tKey}
                                  type="button"
                                  className={cardTab === tKey ? 'current' : ''}
                                  onClick={() => setCardTab(tKey)}
                                >
                                  {tKey}
                                </button>
                              ),
                            )}
                          </div>
                          {cardTab === 'General' && (
                            <div>
                              <div className="ship-telemetry-head">
                                <strong>Transit Telemetry</strong>
                                <span>
                                  {itemRisk} · {itemUnits} units
                                </span>
                              </div>
                              <InteractiveSparkline
                                data={speedSeries}
                                color={isDelayed ? '#d75061' : '#2b61e6'}
                                height={42}
                                unit=" km/h"
                              />
                              <div className="ship-timeline-bar">
                                <span style={{ background: '#2b61e6' }} />
                                <span style={{ background: '#16a34a' }} />
                                <span style={{ background: '#2b61e6' }} />
                                <span
                                  style={{
                                    background: isDelayed
                                      ? '#d75061'
                                      : '#16a34a',
                                  }}
                                />
                                <span style={{ background: 'var(--line)' }} />
                              </div>
                              <div className="ship-timeline-times">
                                <span>1am</span>
                                <span>4am</span>
                                <span>8am</span>
                                <span>12pm</span>
                                <span>4pm</span>
                                <span>8pm</span>
                              </div>
                            </div>
                          )}
                          {cardTab === 'Tracking' && (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text)',
                                paddingBottom: 8,
                              }}
                            >
                              <div style={{ marginBottom: 5 }}>
                                <strong>Origin:</strong> {item.source} (
                                {dateLabel(item.pickup, 'dd MMM')})
                              </div>
                              <div style={{ marginBottom: 5 }}>
                                <strong>Current stage:</strong> {item.status}
                              </div>
                              <div>
                                <strong>Destination ETA:</strong> {p(item)} (
                                {dateLabel(item.eta, 'dd MMM')})
                              </div>
                            </div>
                          )}
                          {cardTab === 'Details' && (
                            <div
                              style={{
                                fontSize: 11.5,
                                color: 'var(--text)',
                                paddingBottom: 8,
                              }}
                            >
                              <div style={{ marginBottom: 5 }}>
                                <strong>Vendor:</strong> {v(item)}
                              </div>
                              <div style={{ marginBottom: 5 }}>
                                <strong>Line items:</strong> {item.items.length}{' '}
                                batches ({itemUnits} units)
                              </div>
                              <div>
                                <strong>Risk status:</strong>{' '}
                                <Status value={itemRisk} />
                              </div>
                            </div>
                          )}
                          <div className="ship-driver-foot">
                            <div className="ship-driver-meta">
                              <span className="ship-driver-avatar">
                                <Truck size={16} />
                              </span>
                              <div>
                                <strong>{itemCarrier}</strong>
                                <small>
                                  {item.tracking || item.number} · {distKm} km
                                </small>
                              </div>
                            </div>
                            <button
                              type="button"
                              className="button"
                              onClick={() => {
                                setTab('Details');
                                open(item.id);
                              }}
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="ship-track-right">
                <div className="ship-kpi-row">
                  <div className="ship-kpi-box">
                    <div className="ship-kpi-label">
                      <span className="metric-icon green">
                        <Route size={15} />
                      </span>
                      Total distance
                    </div>
                    <strong>{distKm.toLocaleString('en-IN')} km</strong>
                    <small className={isDelayed ? 'down' : 'up'}>
                      {isDelayed
                        ? '↓ Transit delay flagged on corridor'
                        : '↑ Route operating on schedule'}
                    </small>
                  </div>
                  <div className="ship-kpi-box">
                    <div className="ship-kpi-label">
                      <span className="metric-icon red">
                        <Scale size={15} />
                      </span>
                      Total load
                    </div>
                    <strong>{weightDisplay}</strong>
                    <small className="up">
                      ↑ {activeUnits} units across {activeShip.items.length}{' '}
                      batch(es)
                    </small>
                  </div>
                  <div className="ship-kpi-box">
                    <div className="ship-kpi-label">
                      <span className="metric-icon blue">
                        <Package size={15} />
                      </span>
                      Shipment value
                    </div>
                    <strong>₹{estValueLakhs} L</strong>
                    <small>
                      → {activeTransporter} · ETA{' '}
                      {dateLabel(activeShip.eta, 'dd MMM')}
                    </small>
                  </div>
                </div>
                <div className="ship-map-canvas">
                  <svg
                    viewBox="0 0 720 430"
                    role="img"
                    aria-label="Interactive shipment corridor map"
                  >
                    <defs>
                      <pattern
                        id="ship-road-grid"
                        width="36"
                        height="36"
                        patternUnits="userSpaceOnUse"
                      >
                        <path
                          d="M36 0H0V36"
                          fill="none"
                          stroke="var(--line)"
                          strokeWidth="0.7"
                        />
                      </pattern>
                    </defs>
                    <rect
                      width="720"
                      height="430"
                      fill="var(--surface-alt)"
                    />
                    <rect
                      width="720"
                      height="430"
                      fill="url(#ship-road-grid)"
                    />
                    {/* Secondary highway network */}
                    <path
                      d="M0 95 L180 78 L360 120 L540 70 L720 110 M0 280 L210 250 L420 290 L610 230 L720 255 M140 0 L195 430 M475 0 L515 430 M325 0 L300 430"
                      fill="none"
                      stroke="var(--line-strong)"
                      strokeWidth="3"
                      strokeOpacity="0.65"
                    />
                    {/* Highway shields */}
                    <g transform="translate(555,248)">
                      <rect
                        width="38"
                        height="20"
                        rx="4"
                        fill="var(--surface)"
                        stroke="var(--line-strong)"
                      />
                      <text
                        x="19"
                        y="14"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="var(--muted)"
                      >
                        NH-48
                      </text>
                    </g>
                    <g transform="translate(215,172)">
                      <rect
                        width="38"
                        height="20"
                        rx="4"
                        fill="var(--surface)"
                        stroke="var(--line-strong)"
                      />
                      <text
                        x="19"
                        y="14"
                        textAnchor="middle"
                        fontSize="10"
                        fontWeight="700"
                        fill="var(--muted)"
                      >
                        NH-44
                      </text>
                    </g>
                    {/* Planned full corridor */}
                    <path
                      d="M 140 370 C 210 350, 260 300, 310 245 C 355 195, 395 160, 445 120 C 495 82, 540 72, 585 58"
                      fill="none"
                      stroke="#cbd5e1"
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                    {/* Completed green segment */}
                    <path
                      d="M 140 370 C 210 350, 260 300, 310 245"
                      fill="none"
                      stroke="#16a34a"
                      strokeWidth="6"
                      strokeLinecap="round"
                    />
                    {/* Active blue segment */}
                    {progressIdx >= 2 && (
                      <path
                        d="M 310 245 C 355 195, 395 160, 445 120"
                        fill="none"
                        stroke={isDelayed ? '#dc2626' : '#2b61e6'}
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                    )}
                    {/* Final leg when delivered */}
                    {progressIdx >= 3 && (
                      <path
                        d="M 445 120 C 495 82, 540 72, 585 58"
                        fill="none"
                        stroke="#2b61e6"
                        strokeWidth="6"
                        strokeLinecap="round"
                      />
                    )}
                    {/* Origin Pin */}
                    <circle
                      cx="140"
                      cy="370"
                      r="8"
                      fill="var(--surface)"
                      stroke="#2b61e6"
                      strokeWidth="4"
                    />
                    <text
                      x="140"
                      y="395"
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="700"
                      fill="var(--heading)"
                    >
                      {activeShip.source || v(activeShip)}
                    </text>
                    {/* Destination Pin */}
                    <circle
                      cx="585"
                      cy="58"
                      r="8"
                      fill="var(--surface)"
                      stroke="#16a34a"
                      strokeWidth="4"
                    />
                    <text
                      x="585"
                      y="40"
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight="700"
                      fill="var(--heading)"
                    >
                      {p(activeShip)}
                    </text>
                    {/* Live Vehicle Marker */}
                    {(() => {
                      const pos =
                        progressIdx >= 4
                          ? { x: 585, y: 58 }
                          : progressIdx === 3
                            ? { x: 515, y: 84 }
                            : progressIdx === 2
                              ? { x: 395, y: 160 }
                              : progressIdx === 1
                                ? { x: 265, y: 295 }
                                : { x: 140, y: 370 };
                      return (
                        <g transform={`translate(${pos.x}, ${pos.y})`}>
                          <circle
                            r="18"
                            fill="#2b61e6"
                            fillOpacity="0.18"
                          />
                          <circle r="11" fill="#2b61e6" />
                          <Navigation
                            x={-6}
                            y={-6}
                            size={12}
                            color="#ffffff"
                          />
                        </g>
                      );
                    })()}
                    {/* Delay / Congestion Callout */}
                    {isDelayed && (
                      <g transform="translate(415, 138)">
                        <rect
                          x="0"
                          y="0"
                          width="134"
                          height="26"
                          rx="6"
                          fill="#dc2626"
                        />
                        <text
                          x="67"
                          y="17"
                          textAnchor="middle"
                          fontSize="11"
                          fontWeight="650"
                          fill="#ffffff"
                        >
                          {activeRisk}: Route Delay
                        </text>
                      </g>
                    )}
                  </svg>
                  <div className="ship-map-overlay">
                    <Status value={activeShip.status} />
                    <strong>{activeShip.number}</strong>
                    <span style={{ color: 'var(--muted)' }}>
                      {activeShip.source} → {p(activeShip)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })()
      ) : view === 'Shipments' ? (
        <Table
          filename={page}
          rows={rows}
          open={(h) => {
            setTab('Details');
            open(h.id);
          }}
          columns={[
            { title: 'Shipment', value: (h) => h.number },
            { title: 'Vendor', value: v },
            { title: 'Destination', value: p },
            {
              title: 'Transporter',
              value: (h) =>
                d.transporters.find((t) => t.id === h.transporterId)?.name ??
                '',
            },
            {
              title: 'Quantity',
              value: (h) => sum(h.items, (i) => i.quantity),
            },
            {
              title: 'Pickup',
              value: (h) => h.pickup,
              render: (h) => dateLabel(h.pickup, 'dd MMM'),
            },
            {
              title: 'ETA',
              value: (h) => h.eta,
              render: (h) => dateLabel(h.eta, 'dd MMM'),
            },
            {
              title: 'Status',
              value: (h) => h.status,
              render: (h) => <Status value={h.status} />,
            },
            {
              title: 'Risk',
              value: (h) => shipmentRisk(d, h),
              render: (h) => <Status value={shipmentRisk(d, h)} />,
            },
          ]}
        />
      ) : (
        <div className="calendar-grid">
          {Array.from({ length: 7 }, (_, i) => dateAt(d.day, i)).map((day) => (
            <Panel key={day} title={dateLabel(day, 'EEE dd MMM')}>
              <div className="padded">
                {rows
                  .filter(
                    (h) =>
                      h.eta === day &&
                      !['Delivered', 'Cancelled'].includes(h.status),
                  )
                  .map((h) => (
                    <button
                      className="text-link"
                      key={h.id}
                      onClick={() => open(h.id)}
                    >
                      {h.number}
                    </button>
                  ))}
                {!rows.some(
                  (h) =>
                    h.eta === day &&
                    !['Delivered', 'Cancelled'].includes(h.status),
                ) && <p className="muted">No deliveries</p>}
              </div>
            </Panel>
          ))}
        </div>
      )}
      {h && !editor.dialog && (
        <RecordDialog
          title={h.number}
          description={v(h) + ' · ' + p(h)}
          close={close}
        >
          <div className="record-actions">
            <Status value={h.status} />
            <Status value={shipmentRisk(d, h)} />
            {page === 'dispatch' && canRead(s.role, 'shipments') && (
              <Link className="button" href={`/shipments/?record=${h.id}`}>
                Track Shipment
              </Link>
            )}
            {h.status === 'Delivered' &&
              canAct(s, 'receipt') &&
              h.items.some((item) => physical(d, item.id) < item.quantity) && (
                <button
                  className="button primary"
                  onClick={() =>
                    editor.show(
                      'Confirm goods receipt',
                      (end) => <ReceiptForm d={d} initial={h.id} end={end} />,
                      true,
                    )
                  }
                >
                  Record Receipt
                </button>
              )}
            {active && canTrack && nextLabels[h.status] && (
              <button
                className="button primary"
                onClick={() =>
                  act(
                    { type: 'track', id: h.id, action: 'next' },
                    'Tracking timeline updated',
                  )
                }
              >
                <Play size={14} /> {nextLabels[h.status]}
              </button>
            )}
            {active && canTrack && (
              <>
                <button className="button" onClick={() => delay(h, false)}>
                  Revise ETA
                </button>
                <button className="button" onClick={() => delay(h, true)}>
                  <AlertTriangle size={15} /> Report delay
                </button>
              </>
            )}
            {active &&
              canAct(s, 'ship') &&
              ['Planned', 'Pickup Scheduled'].includes(h.status) && (
                <button
                  className="button"
                  onClick={() =>
                    editor.show(
                      'Edit shipment plan',
                      (end) => <ShipmentForm d={d} h={h} end={end} />,
                      true,
                    )
                  }
                >
                  Edit plan
                </button>
              )}
            {active && !departed(h) && canAct(s, 'ship') && (
              <button
                className="button"
                onClick={() =>
                  editor.show('Cancel undispatched shipment', (end) => (
                    <>
                      <p className="muted">
                        Cancellation releases the reserved dispatch quantities.
                      </p>
                      <div className="form-actions">
                        <button className="button" onClick={end}>
                          Back
                        </button>
                        <button
                          className="button danger"
                          onClick={() => {
                            if (
                              act({ type: 'track', id: h.id, action: 'cancel' })
                            )
                              end();
                          }}
                        >
                          Cancel shipment
                        </button>
                      </div>
                    </>
                  ))
                }
              >
                Cancel shipment
              </button>
            )}
          </div>
          <TabBar
            tabs={['Details', 'Tracking', 'Documents', 'Activity']}
            value={tab}
            onChange={setTab}
          />
          {tab === 'Details' && (
            <>
              <Details
                items={[
                  ['Vendor', v(h)],
                  ['Source', h.source],
                  ['Destination', p(h)],
                  [
                    'Transporter',
                    d.transporters.find((t) => t.id === h.transporterId)?.name,
                  ],
                  ['Driver', h.driver || '—'],
                  ['Driver contact', h.phone || '—'],
                  ['Vehicle', h.vehicle || '—'],
                  ['Tracking reference', h.tracking || '—'],
                  ['Planned pickup', dateLabel(h.pickup)],
                  ['Actual pickup', dateLabel(h.actualPickup)],
                  ['Planned dispatch', dateLabel(h.dispatch)],
                  ['Actual dispatch', dateLabel(h.actualDispatch)],
                  ['Original ETA', dateLabel(h.originalEta)],
                  ['Current ETA', dateLabel(h.eta)],
                  ['Delivered', dateLabel(h.delivered)],
                  ['Packages', h.packages],
                  ['Remarks', h.remarks || '—'],
                  ['Delay reason', h.delay || '—'],
                ]}
              />
              <Panel title="Shipment items">
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        {[
                          'PO',
                          'Component',
                          'Batch',
                          'Shipped',
                          'Physically received',
                          'Outstanding',
                        ].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {h.items.map((i) => {
                        const { order, batch, component } = batchLink(
                          d,
                          i.batchId,
                        );
                        return (
                          <tr key={i.id}>
                            <td>{order?.number}</td>
                            <td>{component?.name}</td>
                            <td>{batch?.number}</td>
                            <td>{i.quantity}</td>
                            <td>{physical(d, i.id)}</td>
                            <td>
                              {Math.max(0, i.quantity - physical(d, i.id))}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </>
          )}
          {tab === 'Tracking' && (
            <>
              <RouteMap shipment={h} city={p(h)} />
              <div className="record-actions">
                {active && canTrack && (
                  <button
                    className="button primary"
                    onClick={() =>
                      act(
                        { type: 'track', id: h.id, action: 'next' },
                        'Tracking timeline updated',
                      )
                    }
                  >
                    Simulate next tracking event
                  </button>
                )}
                {active && canTrack && departed(h) && (
                  <button
                    className="button"
                    onClick={() =>
                      editor.show('Add transit checkpoint', (end) => (
                        <Form
                          fields={[
                            field('location', 'Location'),
                            field('reason', 'Event description', 'textarea'),
                          ]}
                          onClose={end}
                          onSave={(f) =>
                            act({
                              type: 'track',
                              id: h.id,
                              action: 'checkpoint',
                              location: f.location,
                              reason: f.reason,
                            })
                          }
                        />
                      ))
                    }
                  >
                    Add checkpoint
                  </button>
                )}
              </div>
              <ol className="timeline">
                {[...h.events].reverse().map((e) => (
                  <li key={e.id}>
                    <div>
                      <strong>
                        {e.title} · {e.location}
                      </strong>
                      <small>{dateLabel(e.date)}</small>
                    </div>
                    <p>
                      {e.note || e.status} ·{' '}
                      {d.users.find((u) => u.id === e.user)?.name ??
                        'Demo user'}
                    </p>
                  </li>
                ))}
              </ol>
            </>
          )}
          {tab === 'Documents' && (
            <Documents
              documents={h.documents}
              change={
                canAct(s, 'ship') && h.status !== 'Cancelled'
                  ? (docs) =>
                      act({
                        type: 'track',
                        id: h.id,
                        action: 'document',
                        documents: docs,
                      })
                  : undefined
              }
            />
          )}
          {tab === 'Activity' && (
            <>
              <History data={d} entity="shipments" id={h.id} />
              <Thread data={d} session={s} entity="shipments" id={h.id} />
            </>
          )}
          <RelatedRecords
            session={s}
            records={[
              ...h.items.flatMap((item) => {
                const { batch, order } = batchLink(d, item.batchId);
                return [
                  ...(batch
                    ? [
                        {
                          page: 'finished-goods',
                          id: batch.id,
                          label: 'Finished goods · ' + batch.number,
                        },
                      ]
                    : []),
                  ...(order
                    ? [
                        {
                          page: 'purchase-orders',
                          id: order.id,
                          label: order.number,
                        },
                      ]
                    : []),
                ];
              }),
              ...d.receipts
                .filter((receipt) => receipt.shipmentId === h.id)
                .map((receipt) => ({
                  page: 'goods-receipts',
                  id: receipt.id,
                  label: receipt.number,
                })),
            ]}
          />
          {risks.length > 0 && (
            <Panel title="Shipment exceptions">
              <div className="compact-list">
                {risks.map((r) => (
                  <div key={r.id}>
                    <Status value={r.severity} />
                    <RecordLink page="exceptions" id={r.id}>
                      {r.type}
                    </RecordLink>
                  </div>
                ))}
              </div>
            </Panel>
          )}
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
function ReceiptForm({
  d,
  initial,
  end,
}: {
  d: Data;
  initial?: string;
  end: () => void;
}) {
  const eligible = d.shipments.filter(
    (h) =>
      h.status === 'Delivered' &&
      h.items.some((i) => physical(d, i.id) < i.quantity),
  );
  const [shipmentId, setShipment] = useState(initial ?? '');
  const h = eligible.find((s) => s.id === shipmentId);
  const [items, setItems] = useState<Record<string, GoodsReceiptItem>>({});
  const update = (
    id: string,
    key: keyof Pick<
      GoodsReceiptItem,
      'physical' | 'accepted' | 'damaged' | 'rejected'
    >,
    value: string,
  ) =>
    setItems((m) => ({
      ...m,
      [id]: {
        ...(m[id] ?? {
          shipmentItemId: id,
          physical: 0,
          accepted: 0,
          damaged: 0,
          rejected: 0,
          excessApproved: 0,
        }),
        [key]: Number(value),
      },
    }));
  return (
    <Form
      fields={[
        field('number', 'GRN number'),
        field('date', 'Received date', 'date'),
        field('proof', 'Proof of delivery reference', 'text', false),
        field('notes', 'Remarks', 'textarea', false),
      ]}
      initial={{ number: nextCode('GRN-', d.receipts, 3200), date: d.day }}
      onClose={end}
      label="Confirm goods receipt"
      onSave={(f) => {
        ensure(h, 'Select a delivered shipment.');
        return act(
          {
            type: 'receipt',
            record: {
              id: uid(),
              number: f.number,
              shipmentId: h.id,
              date: f.date,
              user: '',
              notes: f.notes,
              proof: f.proof,
              items: Object.values(items).filter((i) => i.physical > 0),
            },
          },
          'Receipt confirmed and inventory updated',
        );
      }}
    >
      <div className="form-section">
        <Select
          label="Delivered shipment"
          value={shipmentId}
          onChange={(id) => {
            setShipment(id);
            setItems({});
          }}
          options={eligible.map((h) =>
            option(
              h.id,
              h.number +
                ' · ' +
                (d.plants.find((p) => p.id === h.plantId)?.city ?? ''),
            ),
          )}
          placeholder="Select a shipment"
        />
        {h?.items
          .filter((i) => physical(d, i.id) < i.quantity)
          .map((i) => {
            const names = batchLink(d, i.batchId);
            const outstanding = i.quantity - physical(d, i.id);
            const actual = items[i.id]?.physical ?? 0;
            return (
              <div className="line-editor" key={i.id}>
                <strong>
                  {names.component?.name} · {names.order?.number}
                </strong>
                <p className="muted">
                  {i.quantity} dispatched · {outstanding} outstanding ·{' '}
                  {Math.max(0, outstanding - actual)} short ·{' '}
                  {Math.max(0, actual - outstanding)} excess
                </p>
                <div className="form-grid compact">
                  {(
                    ['physical', 'accepted', 'damaged', 'rejected'] as const
                  ).map((k) => (
                    <label key={k} className="form-field">
                      {k[0].toUpperCase() + k.slice(1)} quantity
                      <input
                        type="number"
                        min={0}
                        value={items[i.id]?.[k] ?? ''}
                        onChange={(e) => update(i.id, k, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
      </div>
    </Form>
  );
}
export function Receipts({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [view, setView] = useState('Receipt history');
  const r = d.receipts.find((r) => r.id === query.get('record'));
  const eligible = d.shipments.filter(
    (s) =>
      s.status === 'Delivered' &&
      s.items.some((i) => physical(d, i.id) < i.quantity),
  );
  const start = (id?: string) =>
    editor.show(
      'Confirm goods receipt',
      (end) => <ReceiptForm d={d} initial={id} end={end} />,
      true,
    );
  const reconciliation = r
    ? receiptLines(d).filter((row) => row.receipt.id === r.id)
    : [];
  const affectedAssembly = r
    ? d.assemblies.filter(
        (order) =>
          ['Planned', 'Released'].includes(order.status) &&
          reconciliation.some(
            (row) =>
              row.shipment.plantId === order.plantId &&
              d.boms
                .find((bom) => bom.id === order.bomId)
                ?.items.some(
                  (item) =>
                    item.mandatory &&
                    item.componentId === row.line?.componentId,
                ),
          ),
      )
    : [];
  const refs = (r: GoodsReceipt) =>
    d.shipments.find((h) => h.id === r.shipmentId);
  return (
    <>
      <PageTitle
        title="Goods Receipt"
        description="Reconcile received quantities, document damage, and post usable inventory."
      >
        {canAct(s, 'receipt') && (
          <button className="button primary" onClick={() => start()}>
            <Plus size={16} /> Record receipt
          </button>
        )}
      </PageTitle>
      <TabBar
        tabs={['Receipt history', 'Awaiting receipt']}
        value={view}
        onChange={setView}
      />
      {view === 'Receipt history' ? (
        <Table
          rows={d.receipts}
          filename="goods-receipts"
          open={(r) => open(r.id)}
          columns={[
            { title: 'GRN', value: (r) => r.number },
            { title: 'Shipment', value: (r) => refs(r)?.number ?? '' },
            {
              title: 'Plant',
              value: (r) =>
                d.plants.find((p) => p.id === refs(r)?.plantId)?.city ?? '',
            },
            {
              title: 'Received on',
              value: (r) => r.date,
              render: (r) => dateLabel(r.date),
            },
            {
              title: 'Physical',
              value: (r) => sum(r.items, (i) => i.physical),
            },
            {
              title: 'Accepted stock',
              value: (r) =>
                sum(
                  receiptLines(d).filter((x) => x.receipt.id === r.id),
                  (x) => x.usable,
                ),
            },
            { title: 'Damaged', value: (r) => sum(r.items, (i) => i.damaged) },
            {
              title: 'Rejected',
              value: (r) => sum(r.items, (i) => i.rejected),
            },
            { title: 'Outstanding', value: (r) => receiptShort(d, r) },
          ]}
        />
      ) : (
        <Table
          rows={eligible}
          filename="awaiting-receipt"
          open={canAct(s, 'receipt') ? (h) => start(h.id) : undefined}
          columns={[
            { title: 'Shipment', value: (h) => h.number },
            { title: 'Delivered', value: (h) => h.delivered ?? '' },
            {
              title: 'Destination',
              value: (h) =>
                d.plants.find((p) => p.id === h.plantId)?.name ?? '',
            },
            {
              title: 'Physically outstanding',
              value: (h) =>
                sum(h.items, (i) =>
                  Math.max(0, i.quantity - physical(d, i.id)),
                ),
            },
          ]}
        />
      )}
      {r && !editor.dialog && (
        <RecordDialog
          title={r.number}
          description={refs(r)?.number}
          close={close}
        >
          <div className="record-actions">
            <Status value="Confirmed" />
            <PrintButton />
          </div>
          <Details
            items={[
              [
                'Receiving plant',
                d.plants.find((p) => p.id === refs(r)?.plantId)?.name,
              ],
              ['Date', dateLabel(r.date)],
              ['Received by', d.users.find((u) => u.id === r.user)?.name],
              ['Proof of delivery', r.proof || '—'],
              ['Outstanding against shipment', receiptShort(d, r)],
              ['Remarks', r.notes || '—'],
            ]}
          />
          <Panel title="Receipt reconciliation">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'PO',
                      'Component',
                      'Dispatched',
                      'Physical',
                      'Usable',
                      'Damaged',
                      'Rejected',
                      'Excess',
                      'Approval',
                    ].map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reconciliation.map((x) => (
                    <tr key={x.shipmentItem.id}>
                      <td>
                        {x.order && canRead(s.role, 'purchase-orders') ? (
                          <RecordLink page="purchase-orders" id={x.order.id}>
                            {x.order.number}
                          </RecordLink>
                        ) : (
                          x.order?.number
                        )}
                      </td>
                      <td>{x.component?.name}</td>
                      <td>{x.shipmentItem.quantity}</td>
                      <td>{x.item.physical}</td>
                      <td>{x.usable}</td>
                      <td>{x.item.damaged}</td>
                      <td>{x.item.rejected}</td>
                      <td>{x.excess}</td>
                      <td>
                        {x.item.accepted >
                          x.regularAccepted + x.item.excessApproved &&
                        canAct(s, 'excess') ? (
                          <button
                            className="button"
                            onClick={() =>
                              act(
                                {
                                  type: 'excess',
                                  id: r.id,
                                  itemId: x.shipmentItem.id,
                                },
                                'Accepted excess approved',
                              )
                            }
                          >
                            Approve excess
                          </button>
                        ) : (
                          x.item.excessApproved || '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <RelatedRecords
            session={s}
            records={[
              ...d.shipments
                .filter((shipment) => shipment.id === r.shipmentId)
                .map((shipment) => ({
                  page: 'shipments',
                  id: shipment.id,
                  label: shipment.number,
                })),
              ...affectedAssembly.map((order) => ({
                page: 'assembly-readiness',
                id: order.id,
                label: order.number,
              })),
            ]}
          />
          <History data={d} entity="goods-receipts" id={r.id} />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
export function Inventory({ data: d, query, open, close }: WorkspaceProps) {
  const [plant, setPlant] = useState(query.get('plant') ?? '');
  const [material, setMaterial] = useState(query.get('component') ?? '');
  const ids = new Set(d.stock.map((s) => s.plantId + '|' + s.componentId));
  for (const r of receiptLines(d))
    if (r.line) ids.add(r.shipment.plantId + '|' + r.line.componentId);
  const rows = [...ids]
    .map((id) => {
      const [plantId, componentId] = id.split('|');
      return {
        id,
        plantId,
        componentId,
        plant: d.plants.find((p) => p.id === plantId)?.city ?? '',
        component: d.components.find((c) => c.id === componentId)?.name ?? '',
        ...inventory(d, plantId, componentId),
      };
    })
    .filter(
      (r) =>
        (!plant || r.plantId === plant) &&
        (!material || r.componentId === material),
    );
  const record = rows.find((r) => r.id === query.get('record'));
  return (
    <>
      <PageTitle
        title="Inventory Availability"
        description="Review usable stock, reservations, quality holds, and expected inbound supply."
      />
      <div className="filter-panel">
        <Select
          label="Plant"
          value={plant}
          onChange={setPlant}
          options={entities(d.plants)}
          placeholder="All plants"
        />
        <Select
          label="Component"
          value={material}
          onChange={setMaterial}
          options={entities(d.components)}
          placeholder="All components"
        />
      </div>
      <div className="summary-strip">
        <div>
          <span>Available units</span>
          <strong>{number(sum(rows, (r) => r.available))}</strong>
        </div>
        <div>
          <span>Reserved units</span>
          <strong>{number(sum(rows, (r) => r.reserved))}</strong>
        </div>
        <div>
          <span>Expected incoming</span>
          <strong>{number(sum(rows, (r) => r.incoming))}</strong>
        </div>
      </div>
      {rows.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <Panel
            title="Inventory coverage breakdown"
            description="Available, reserved, and expected incoming units across components"
          >
            <div className="chart-body">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart
                  data={rows.slice(0, 8).map((r) => ({
                    name:
                      r.component.length > 15
                        ? r.component.slice(0, 14) + '…'
                        : r.component,
                    Available: r.available,
                    Reserved: r.reserved,
                    Incoming: r.incoming,
                  }))}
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
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="Available"
                    fill="#28926e"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Reserved"
                    fill="#e99a4d"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Incoming"
                    fill="#537ff2"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}
      <Table
        rows={rows}
        filename="inventory-availability"
        open={(r) => open(r.id)}
        columns={[
          { title: 'Component', value: (r) => r.component },
          { title: 'Plant', value: (r) => r.plant },
          { title: 'Opening', value: (r) => r.opening },
          { title: 'Accepted received', value: (r) => r.received },
          { title: 'Reserved', value: (r) => r.reserved },
          { title: 'Available', value: (r) => r.available },
          { title: 'Quality hold', value: (r) => r.hold },
          { title: 'Incoming', value: (r) => r.incoming },
          {
            title: 'Updated',
            value: (r) => r.updated,
            render: (r) => dateLabel(r.updated, 'dd MMM'),
          },
        ]}
      />
      {record && (
        <RecordDialog
          title={record.component}
          description={record.plant + ' · Inventory transactions'}
          close={close}
        >
          <Details
            items={[
              ['Opening stock', record.opening],
              ['Accepted receipts', record.received],
              ['Reserved', record.reserved],
              ['Quality hold', record.hold],
              ['Available', record.available],
              ['Expected inbound', record.incoming],
            ]}
          />
          <ol className="timeline">
            {receiptLines(d)
              .filter(
                (r) =>
                  r.line?.componentId === record.componentId &&
                  r.shipment.plantId === record.plantId &&
                  r.usable > 0,
              )
              .map((r) => (
                <li key={r.receipt.id + r.shipmentItem.id}>
                  <div>
                    <strong>
                      +{r.usable} accepted from {r.receipt.number}
                    </strong>
                    <small>{dateLabel(r.receipt.date)}</small>
                  </div>
                </li>
              ))}
            {d.reservations
              .filter(
                (r) =>
                  d.assemblies.find((a) => a.id === r.assemblyId)?.plantId ===
                  record.plantId,
              )
              .flatMap((r) =>
                r.items
                  .filter((i) => i.componentId === record.componentId)
                  .map((i) => (
                    <li key={r.id}>
                      <div>
                        <strong>
                          {i.quantity} reserved for{' '}
                          {
                            d.assemblies.find((a) => a.id === r.assemblyId)
                              ?.number
                          }
                        </strong>
                        <small>{dateLabel(r.date)}</small>
                      </div>
                    </li>
                  )),
              )}
            <li>
              <strong>{record.opening} opening units</strong>
            </li>
          </ol>
        </RecordDialog>
      )}
    </>
  );
}
