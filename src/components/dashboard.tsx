'use client';
import Link from 'next/link';
import { memo, useCallback, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckSquare,
  ChevronRight,
  ClipboardList,
  Clock,
  Factory,
  Gauge,
  PackageCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
  UserRound,
  Users,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  clientNames,
  customerOrderLines,
  exceptions,
  kpis,
  matchesDemandFilters,
  percent,
  pipeline,
  poStatus,
  scorecard,
  shipmentRisk,
  sum,
} from '@/lib/calculations';
import { assemblyReadiness } from '@/lib/assembly-readiness';
import {
  dashboardFilterDefaults as defaults,
  filterDashboardData,
} from '@/lib/dashboard-filters';
import { canRead, dashboardTitle, isVendor } from '@/lib/navigation';
import { canAct } from '@/lib/commands';
import { QuoteInbox, RequestQuotesButton } from './quote-requests';
import { dateAt } from '@/lib/seed';
import type { Data, Session } from '@/lib/model';
import {
  buildTrendSeries,
  InteractiveSparkline,
  type SparklineTimeFrame,
} from './charts';
import {
  dateLabel,
  Empty,
  entities,
  number,
  options,
  PageTitle,
  Panel,
  Select,
  Status,
} from './common';

const palette = [
  '#8fb2ff',
  '#6a96fb',
  '#537ff2',
  '#3470f2',
  '#6892ff',
  '#3b9e90',
  '#4569e9',
  '#43a78b',
];
const xTick = { fontSize: 11, fill: '#6f7f95' };
function ChartTip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: readonly {
    name?: string;
    value?: string | number;
    color?: string;
  }[];
  label?: string | number;
}) {
  return active && payload?.length ? (
    <div className="chart-tip">
      <strong>{label}</strong>
      {payload.map((p, i) => (
        <div key={i}>
          <span style={{ color: p.color }}>{p.name}</span>
          <b>{typeof p.value === 'number' ? number(p.value) : p.value}</b>
        </div>
      ))}
    </div>
  ) : null;
}
function dashboardLink(
  session: Session,
  path: string,
  fallback = 'dashboard',
  filters?: Record<string, string>,
) {
  const [module, query] = path.split('?');
  if (!canRead(session.role, module)) return `/${fallback}/`;
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(filters ?? {})) {
    if (value) params.set(key, value);
  }
  return `/${module}/${params.size ? '?' + params.toString() : ''}`;
}

export function Dashboard({ data, session }: { data: Data; session: Session }) {
  const [filterValues, setFilters] = useState(defaults);
  const [audience, setAudience] = useState<'vendors' | 'clients'>('vendors');
  const [selectedClient, setSelectedClient] = useState('');
  const canViewClients = canRead(session.role, 'customer-orders');
  const clients = audience === 'clients' && canViewClients;
  const [advanced, setAdvanced] = useState(false);
  const [sparkFrame, setSparkFrame] = useState<SparklineTimeFrame>('7D');
  const [dateRange, setDateRange] = useState('');
  const vendorLogin = isVendor(session.role);
  const workspaceVendorId = vendorLogin ? session.vendorId : undefined;
  const filters = useMemo(() => {
    const vendor =
      !workspaceVendorId && data.vendors.some((v) => v.id === filterValues.vendor)
        ? filterValues.vendor
        : '';
    const po = data.orders.find((o) => o.id === filterValues.po);
    return {
      ...filterValues,
      vendor,
      po: po && (!vendor || po.vendorId === vendor) ? po.id : '',
    };
  }, [data.orders, data.vendors, filterValues, workspaceVendorId]);
  const activeVendorId = workspaceVendorId || filters.vendor;
  const isVendorView = Boolean(activeVendorId);
  const kpiPlant = session.plantId || filters.plant;
  const kpiData = useMemo(
    () => (clients ? data : filterDashboardData(data, filters, session)),
    [clients, data, filters, session],
  );
  const metrics = useMemo(() => kpis(kpiData), [kpiData]);
  const vendorScore = activeVendorId
    ? scorecard(kpiData, activeVendorId)
    : null;
  const kpiInventoryTotal =
    metrics.production +
    metrics.ready +
    (isVendorView
      ? 0
      : sum(kpiData.stock, (stock) => stock.opening) +
        sum(kpiData.reservations, (reservation) =>
          sum(reservation.items, (item) => item.quantity),
        ));
  const kpiProduced = sum(kpiData.batches, (batch) => batch.produced);
  const vendorCards = [
    {
      key: 'inventory',
      title: 'Active Inventory & Supply',
      value: number(kpiInventoryTotal),
      delta: '+8.4%',
      up: true,
      sub: isVendorView
        ? 'Vendor WIP & ready units'
        : 'On-hand, WIP & ready units',
      color: 'blue' as const,
      sparkColor: '#2b61e6',
      icon: PackageCheck,
      path: isVendorView ? 'finished-goods' : 'inventory',
      series: buildTrendSeries(
        kpiInventoryTotal,
        1,
        sparkFrame === '7D'
          ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
          : ['W-4', 'W-3', 'W-2', 'W-1', 'Curr'],
      ),
    },
    {
      key: 'production',
      title: 'Production Output',
      value: number(kpiProduced),
      delta: '+12.7%',
      up: true,
      sub: `${number(metrics.production)} units pending`,
      color: 'green' as const,
      sparkColor: '#16a34a',
      icon: Factory,
      path: 'production',
      series: buildTrendSeries(
        kpiProduced,
        2,
        sparkFrame === '7D'
          ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
          : ['W-4', 'W-3', 'W-2', 'W-1', 'Curr'],
      ),
    },
    {
      key: 'delivery',
      title: 'On-Time Delivery',
      value: `${metrics.delivery}%`,
      delta: metrics.delivery >= 90 ? '+2.1pp' : '-3.4pp',
      up: metrics.delivery >= 90,
      sub: 'Delivered within commitment',
      color: 'purple' as const,
      sparkColor: '#7c3aed',
      icon: Clock,
      path: 'shipments',
      series: buildTrendSeries(
        metrics.delivery,
        3,
        sparkFrame === '7D'
          ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
          : ['W-4', 'W-3', 'W-2', 'W-1', 'Curr'],
        true,
      ),
    },
    {
      key: 'readiness',
      title: isVendorView ? 'Vendor Score' : 'Assembly Readiness',
      value: isVendorView
        ? `${vendorScore?.score ?? metrics.score}/100`
        : `${metrics.readiness}%`,
      delta: isVendorView
        ? `${vendorScore?.quality ?? 0}% QC`
        : metrics.readiness >= 75
          ? '+4.6%'
          : '-2.8%',
      up: isVendorView
        ? (vendorScore?.score ?? 0) >= 80
        : metrics.readiness >= 75,
      sub: `${metrics.critical} critical risks active`,
      color: 'indigo' as const,
      sparkColor: '#4f46e5',
      icon: Gauge,
      path: isVendorView ? 'purchase-orders' : 'assembly-readiness',
      series: buildTrendSeries(
        isVendorView
          ? (vendorScore?.score ?? metrics.score)
          : metrics.readiness,
        4,
        sparkFrame === '7D'
          ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
          : ['W-4', 'W-3', 'W-2', 'W-1', 'Curr'],
        true,
      ),
    },
  ];
  const audienceOptions = clients
    ? options(clientNames(data.customerOrders))
    : entities(data.vendors).sort((a, b) => a.label.localeCompare(b.label));
  const clientFilters = {
    type: 'Customer Order',
    customer: clients && audienceOptions.some((o) => o.value === selectedClient)
      ? selectedClient
      : '',
    plant: kpiPlant,
    product: filters.product,
    from: filters.from,
    to: filters.to,
  };
  const clientOrders = clients
    ? (data.customerOrders ?? []).filter((order) =>
        matchesDemandFilters(order, clientFilters),
      )
    : [];
  const clientPath = 'customer-orders?type=Customer+Order';
  const clientCards = [
    {
      key: 'orders',
      title: 'Client Orders',
      value: clientOrders.length,
      sub: 'Customer orders in this view',
      icon: ClipboardList,
      color: 'blue',
      path: clientPath,
    },
    {
      key: 'units',
      title: 'Finished Product Units Ordered',
      value: sum(clientOrders, (order) =>
        sum(
          customerOrderLines(order).filter(
            (line) => !filters.product || line.productId === filters.product,
          ),
          (line) => line.quantity,
        ),
      ),
      sub: 'Units requested by clients',
      icon: PackageCheck,
      color: 'green',
      path: clientPath,
    },
    {
      key: 'dispatched',
      title: 'Dispatched Client Orders',
      value: clientOrders.filter((order) => order.status === 'Dispatched')
        .length,
      sub: 'Orders marked dispatched',
      icon: Truck,
      color: 'purple',
      path: clientPath + '&status=Dispatched',
    },
    {
      key: 'risk',
      title: 'Client Orders at Shortage Risk',
      value: clientOrders.filter((order) => order.status === 'Shortage Risk')
        .length,
      sub: 'Orders flagged for a shortage',
      icon: AlertTriangle,
      color: 'indigo',
      path: clientPath + '&status=Shortage+Risk',
    },
  ].map((card) => ({
    ...card,
    value: number(card.value),
    delta: undefined,
    up: false,
    series: undefined,
    sparkColor: '',
  }));
  const heroCards = clients ? clientCards : vendorCards;
  const set = (key: keyof typeof defaults, value: string) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const selectVendor = (vendor: string) => {
    const po = data.orders.find((order) => order.id === filters.po);
    setFilters({
      ...filters,
      vendor,
      po: vendor && po?.vendorId !== vendor ? '' : filters.po,
    });
  };
  const selectKpiPlant = useCallback((plant: string) => {
    setFilters((current) => ({ ...current, plant }));
  }, []);
  const kpiLink = (path: string) =>
    dashboardLink(
      session,
      path,
      'dashboard',
      clients
        ? clientFilters
        : Object.fromEntries(
            Object.entries({ ...filters, plant: kpiPlant }).map(
              ([key, value]) => ['kpi.' + key, value],
            ),
          ),
    );
  return (
    <>
      <PageTitle
        eyebrow="OPERATIONS OVERVIEW"
        title={dashboardTitle(session.role)}
        description={
          vendorLogin
            ? 'Track your purchase orders, materials, production, and quality checks.'
            : 'Monitor supplier commitments, inbound logistics, and assembly readiness.'
        }
      >
        {canAct(session, 'request-quotes') && <RequestQuotesButton />}
        <span className="live-pill">
          <i /> Demo workspace
        </span>
      </PageTitle>
      <QuoteInbox data={data} session={session} />
      <section className="dashboard-kpis" aria-labelledby="dashboard-kpi-title">
        <div className="dashboard-kpi-heading">
          <div>
            <h2 id="dashboard-kpi-title">KPI Summary</h2>
            <p>Filters apply only to the four cards in this section.</p>
          </div>
          <span className="dashboard-date">
            <span className="mini-dot" /> As of {dateLabel(data.day)}
          </span>
        </div>
        <div className="dashboard-toolbar">
          <div className="toolbar-filter">
            <CalendarDays size={16} />
            <select
              aria-label="Required delivery date range"
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setFilters((f) => ({
                  ...f,
                  from: e.target.value
                    ? dateAt(data.day, -Number(e.target.value))
                    : '',
                  to: e.target.value ? data.day : '',
                }));
              }}
            >
              <option value="">All delivery dates</option>
              <option value="7">Delivery due in past 7 days</option>
              <option value="30">Delivery due in past 30 days</option>
              <option value="90">Delivery due in past 90 days</option>
            </select>
          </div>
          <div className="toolbar-filter">
            <Building2 size={16} />
            <select
              aria-label="KPI plant"
              value={kpiPlant}
              disabled={Boolean(session.plantId)}
              onChange={(e) => set('plant', e.target.value)}
            >
              <option value="">All plants</option>
              {data.plants
                .filter((p) => !session.plantId || p.id === session.plantId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.city}
                  </option>
                ))}
            </select>
          </div>
          <div className="dashboard-audience">
            <div className="toolbar-filter">
              <Users size={16} />
              <select
                aria-label="KPI audience"
                value={clients ? 'clients' : 'vendors'}
                onChange={(e) => {
                  setAudience(e.target.value === 'clients' ? 'clients' : 'vendors');
                  setSelectedClient('');
                  setFilters((current) => ({
                    ...defaults,
                    plant: current.plant,
                    from: current.from,
                    to: current.to,
                    product: current.product,
                  }));
                }}
              >
                <option value="vendors">Vendors</option>
                <option value="clients" disabled={!canViewClients}>
                  Clients
                </option>
              </select>
            </div>
            <div className="toolbar-filter dashboard-entity">
              {clients ? <UserRound size={16} /> : <Factory size={16} />}
              <select
                aria-label={clients ? 'KPI client' : 'KPI vendor'}
                value={clients ? clientFilters.customer : activeVendorId}
                disabled={Boolean(workspaceVendorId)}
                onChange={(e) =>
                  clients
                    ? setSelectedClient(e.target.value)
                    : selectVendor(e.target.value)
                }
              >
                {!workspaceVendorId && (
                  <option value="">{clients ? 'All clients' : 'All vendors'}</option>
                )}
                {audienceOptions.map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            className="button"
            type="button"
            aria-expanded={advanced}
            onClick={() => setAdvanced((open) => !open)}
          >
            <SlidersHorizontal size={16} /> More filters
            {(clientFilters.customer || Object.values(filters).some(Boolean)) && (
              <span className="filter-dot" />
            )}
          </button>
          {!clients && (
            <div
              className="segments dashboard-kpi-timeframe"
              role="group"
              aria-label="KPI trend timeframe"
            >
              {(['7D', '14D', '30D'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={sparkFrame === tf ? 'current' : ''}
                  aria-pressed={sparkFrame === tf}
                  onClick={() => setSparkFrame(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>
          )}
        </div>
        {advanced && (
          <div className="filter-panel">
            {!clients && (
              <Select
                label="Component"
                value={filters.component}
                onChange={(v) => set('component', v)}
                options={entities(data.components)}
                placeholder="All components"
              />
            )}
            <Select
              label="Product"
              value={filters.product}
              onChange={(v) => set('product', v)}
              options={entities(data.products)}
              placeholder="All products"
            />
            {!clients && (
              <>
                <Select
                  label="Purchase order"
                  value={filters.po}
                  onChange={(v) => set('po', v)}
                  options={data.orders
                    .filter((o) => !activeVendorId || o.vendorId === activeVendorId)
                    .map((o) => ({ value: o.id, label: o.number }))}
                  placeholder="All purchase orders"
                />
                <Select
                  label="Order status"
                  value={filters.status}
                  onChange={(v) => set('status', v)}
                  options={options([
                    'Draft',
                    'Issued',
                    'Acknowledged',
                    'In Progress',
                    'Partially Fulfilled',
                    'Fulfilled',
                    'Closed',
                    'Cancelled',
                  ])}
                  placeholder="All statuses"
                />
                <Select
                  label="Risk severity"
                  value={filters.risk}
                  onChange={(v) => set('risk', v)}
                  options={options([
                    'Information',
                    'Warning',
                    'High',
                    'Critical',
                  ])}
                  placeholder="All severities"
                />
              </>
            )}
            <label className="filter-label">
              Required delivery from
              <input
                type="date"
                value={filters.from}
                onChange={(e) => {
                  setDateRange('');
                  set('from', e.target.value);
                }}
              />
            </label>
            <label className="filter-label">
              Required delivery to
              <input
                type="date"
                value={filters.to}
                onChange={(e) => {
                  setDateRange('');
                  set('to', e.target.value);
                }}
              />
            </label>
            <button
              className="button"
              onClick={() => {
                setFilters(defaults);
                setSelectedClient('');
                setDateRange('');
              }}
            >
              Clear filters
            </button>
          </div>
        )}
        <div className="exec-kpi-grid">
          {heroCards.map((c) => (
            <Link className="exec-kpi-card" href={kpiLink(c.path)} key={c.key}>
              <div className="exec-kpi-head">
                <div>
                  <div className="exec-kpi-title">{c.title}</div>
                  <div className="exec-kpi-metric-row">
                    <span className="exec-kpi-value">{c.value}</span>
                    {c.delta && (
                      <span className={`exec-kpi-delta ${c.up ? 'up' : 'down'}`}>
                        {c.up ? '↑' : '↓'} {c.delta}
                      </span>
                    )}
                  </div>
                  <div className="exec-kpi-sub">{c.sub}</div>
                </div>
                <span className={`exec-kpi-icon ${c.color}`}>
                  <c.icon size={18} />
                </span>
              </div>
              {c.series && (
                <InteractiveSparkline
                  data={c.series}
                  color={c.sparkColor}
                  height={36}
                />
              )}
            </Link>
          ))}
        </div>
      </section>

      <DashboardOverview
        data={data}
        session={session}
        onSelectPlant={selectKpiPlant}
      />
    </>
  );
}

const DashboardOverview = memo(function DashboardOverview({
  data: d,
  session,
  onSelectPlant,
}: {
  data: Data;
  session: Session;
  onSelectPlant: (plant: string) => void;
}) {
  const [mode, setMode] = useState<'quantity' | 'orders'>('quantity');
  const [scenario, setScenario] = useState<'Base' | 'High' | 'Low'>('Base');
  const [period, setPeriod] = useState<'all' | 'today' | 'tomorrow'>('all');
  const assemblyRows = useMemo(() => assemblyReadiness(d), [d]);
  const m = useMemo(() => kpis(d), [d]);
  const flows = useMemo(() => pipeline(d), [d]);
  const risks = useMemo(() => exceptions(d).filter((e) => e.active), [d]);
  const isVendorView = isVendor(session.role) && Boolean(session.vendorId);
  const totalStock = isVendorView ? 0 : sum(d.stock, (s) => s.opening);
  const totalProduced = sum(d.batches, (b) => b.produced);
  const totalReserved = isVendorView
    ? 0
    : sum(d.reservations, (r) => sum(r.items, (i) => i.quantity));
  const vendorHold = sum(
    d.inspections.filter(
      (q) => !['Quality Passed', 'Released'].includes(q.status),
    ),
    (q) => Math.max(0, q.inspected - q.accepted),
  );
  const totalPipelineUnits = sum(flows, (f) => f[mode]);
  const inventoryMix = isVendorView
    ? [
        { name: 'WIP Production', value: m.production, color: '#16a34a' },
        { name: 'Finished Ready', value: m.ready, color: '#7c3aed' },
        { name: 'QC Pending / Hold', value: vendorHold, color: '#eab308' },
      ]
    : [
        { name: 'On-Hand Stock', value: totalStock, color: '#2b61e6' },
        { name: 'WIP Production', value: m.production, color: '#16a34a' },
        { name: 'Finished Ready', value: m.ready, color: '#7c3aed' },
        { name: 'Reserved', value: totalReserved, color: '#eab308' },
      ];
  const inventoryTotal = isVendorView
    ? m.production + m.ready
    : sum(inventoryMix, (x) => x.value);
  const inTransitCount = d.shipments.filter(
    (s) => !['Delivered', 'Cancelled'].includes(s.status),
  ).length;
  const delayedCount = d.shipments.filter((s) =>
    ['Delayed', 'Exception'].includes(shipmentRisk(d, s)),
  ).length;
  const atRiskCount = d.shipments.filter(
    (s) => shipmentRisk(d, s) === 'At Risk',
  ).length;
  const onTimeShipCount = Math.max(
    0,
    d.shipments.length - delayedCount - atRiskCount,
  );
  const deliveryMix = [
    { name: 'On-Time', value: m.delivery, color: '#16a34a' },
    {
      name: 'Delayed',
      value: Math.min(100 - m.delivery, percent(delayedCount, Math.max(1, d.shipments.length))),
      color: '#ef4444',
    },
    {
      name: 'In Transit',
      value: Math.max(
        0,
        100 -
          m.delivery -
          Math.min(100 - m.delivery, percent(delayedCount, Math.max(1, d.shipments.length))),
      ),
      color: '#2b61e6',
    },
  ];
  const forecastSeries = useMemo(() => {
    const base = Math.max(120, totalProduced + m.ready);
    const weeks = [
      'W-4',
      'W-3',
      'W-2',
      'W-1',
      'Current',
      'W+1',
      'W+2',
      'W+3',
      'W+4',
    ];
    return weeks.map((wk, idx) => {
      const isHist = idx <= 4;
      const histVal = Math.round(base * (0.76 + idx * 0.06));
      const fBase = Math.round(
        base * (1 + (idx - 4) * (scenario === 'High' ? 0.08 : scenario === 'Low' ? 0.02 : 0.05)),
      );
      return {
        week: wk,
        Historical: isHist ? histVal : null,
        Forecast: idx >= 4 ? (idx === 4 ? histVal : fBase) : null,
        'High Scenario': idx >= 4 ? (idx === 4 ? histVal : Math.round(fBase * 1.14)) : null,
        'Low Scenario': idx >= 4 ? (idx === 4 ? histVal : Math.round(fBase * 0.86)) : null,
      };
    });
  }, [totalProduced, m.ready, scenario]);
  const delayReasons = useMemo(() => {
    const colors = ['#7c3aed', '#2b61e6', '#3b82f6', '#16a34a', '#94a3b8'];
    const grouped = [...new Set(risks.map((r) => r.type))]
      .map((type) => ({
        name: type,
        count: risks.filter((r) => r.type === type).length,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
    const total = Math.max(1, sum(grouped, (g) => g.count));
    return grouped.map((g, i) => ({
      ...g,
      pct: Math.round((g.count / total) * 100),
      color: colors[i % colors.length],
    }));
  }, [risks]);
  const topRisk = risks.find((r) => r.severity === 'Critical') ?? risks[0];
  const scored = d.vendors
    .map((v) => ({ ...scorecard(d, v.id), vendor: v }))
    .sort((a, b) => b.score - a.score);
  const allUpcoming = d.shipments
    .filter(
      (s) =>
        !['Delivered', 'Cancelled'].includes(s.status) &&
        s.eta >= d.day &&
        s.eta <= dateAt(d.day, 7),
    )
    .sort((a, b) => a.eta.localeCompare(b.eta));
  const upcoming = allUpcoming.filter(
    (s) =>
      period === 'all' || s.eta === dateAt(d.day, period === 'today' ? 0 : 1),
  );
  const link = (path: string, fallback?: string) => dashboardLink(session, path, fallback);
  return (
    <>
      {/* Row 2: Inventory Overview | Demand & Supply Forecast | Delivery Performance */}
      <div className="exec-row-3">
        <Panel title="Inventory Overview">
          <div className="donut-wrap">
            <div className="donut-center-wrap">
              <ResponsiveContainer width="100%" height={164}>
                <PieChart>
                  <Pie
                    data={inventoryMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={67}
                    stroke="var(--surface)"
                    paddingAngle={3}
                  >
                    {inventoryMix.map((row) => (
                      <Cell key={row.name} fill={row.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-label">
                <strong>{number(inventoryTotal)}</strong>
                <span>Total Units</span>
              </div>
            </div>
            <div className="legend">
              {inventoryMix.map((row) => (
                <div key={row.name}>
                  <i style={{ background: row.color }} />
                  <span>{row.name}</span>
                  <strong>
                    {number(row.value)} (
                    {percent(row.value, Math.max(1, inventoryTotal))}%)
                  </strong>
                </div>
              ))}
            </div>
          </div>
          <div className="exec-card-foot">
            <span>As of {dateLabel(d.day)}</span>
            <span className="exec-kpi-delta up">↑ 8.4%</span>
          </div>
        </Panel>

        <Panel
          title="Demand & Supply Forecast"
          tools={
            <div className="segments">
              {(['Base', 'High', 'Low'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  className={scenario === sc ? 'current' : ''}
                  onClick={() => setScenario(sc)}
                >
                  {sc} Scenario
                </button>
              ))}
            </div>
          }
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={205}>
              <LineChart
                data={forecastSeries}
                margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
              >
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="week"
                  tick={xTick}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis tick={xTick} axisLine={false} tickLine={false} />
                <Tooltip content={<ChartTip />} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line
                  type="monotone"
                  dataKey="Historical"
                  stroke="#2b61e6"
                  strokeWidth={2.3}
                  dot={{ r: 2.5 }}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="Forecast"
                  stroke="#2b61e6"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="High Scenario"
                  stroke="#16a34a"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  dataKey="Low Scenario"
                  stroke="#ef4444"
                  strokeWidth={1.8}
                  strokeDasharray="4 4"
                  dot={false}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Delivery Performance">
          <div className="donut-wrap">
            <div className="donut-center-wrap">
              <ResponsiveContainer width="100%" height={164}>
                <PieChart>
                  <Pie
                    data={deliveryMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={67}
                    stroke="var(--surface)"
                    paddingAngle={3}
                  >
                    {deliveryMix.map((row) => (
                      <Cell key={row.name} fill={row.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-label">
                <strong>{m.delivery}%</strong>
                <span>On-Time</span>
              </div>
            </div>
            <div className="legend">
              {deliveryMix.map((row) => (
                <div key={row.name}>
                  <i style={{ background: row.color }} />
                  <span>{row.name}</span>
                  <strong>{row.value}%</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="exec-card-foot">
            <span>OTIF: {m.otif}%</span>
            <span className={`exec-kpi-delta ${m.delivery >= 90 ? 'up' : 'down'}`}>
              {m.delivery >= 90 ? '↑ On Target' : '↓ Below Target'}
            </span>
          </div>
        </Panel>
      </div>

      {/* Row 3: Logistics Snapshot | Top Delay Reasons | Supply Chain Pipeline */}
      <div className="exec-row-mid">
        <Panel title="Logistics Snapshot">
          <div className="exec-mini-stats">
            <div className="exec-mini-stat">
              <span>In Transit</span>
              <strong>{inTransitCount}</strong>
              <small>Shipments</small>
            </div>
            <div className="exec-mini-stat">
              <span>On-Time</span>
              <strong>{onTimeShipCount}</strong>
              <small>{percent(onTimeShipCount, Math.max(1, d.shipments.length))}%</small>
            </div>
            <div className="exec-mini-stat">
              <span>Delayed</span>
              <strong>{delayedCount}</strong>
              <small>{percent(delayedCount, Math.max(1, d.shipments.length))}%</small>
            </div>
            <div className="exec-mini-stat">
              <span>At Risk</span>
              <strong>{atRiskCount}</strong>
              <small>{percent(atRiskCount, Math.max(1, d.shipments.length))}%</small>
            </div>
          </div>
          <div className="exec-map-box">
            <svg viewBox="0 0 360 112" width="100%" height="106" aria-hidden="true">
              <defs>
                <linearGradient id="routeArc" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#2b61e6" />
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="360" height="112" rx="8" fill="transparent" />
              <path
                d="M 28 76 Q 110 18 184 52 T 326 36"
                fill="none"
                stroke="url(#routeArc)"
                strokeWidth="2"
                strokeDasharray="4 3"
              />
              <path
                d="M 54 38 Q 145 86 242 44 T 326 76"
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.6"
                strokeDasharray="3 3"
              />
              {[
                { x: 28, y: 76, label: 'Vendor Hub A' },
                { x: 54, y: 38, label: 'Vendor Hub B' },
                { x: 184, y: 52, label: 'Transit Port' },
                { x: 242, y: 44, label: 'Regional DC' },
                { x: 326, y: 36, label: d.plants[0]?.city ?? 'Plant 1' },
                { x: 326, y: 76, label: d.plants[1]?.city ?? 'Plant 2' },
              ].map((pt) => (
                <g key={pt.label}>
                  <circle cx={pt.x} cy={pt.y} r="7" fill="#2b61e6" fillOpacity="0.16" />
                  <circle cx={pt.x} cy={pt.y} r="3.5" fill="#2b61e6" />
                  <text
                    x={pt.x}
                    y={pt.y + 15}
                    textAnchor="middle"
                    fontSize="8.5"
                    fill="var(--muted)"
                  >
                    {pt.label}
                  </text>
                </g>
              ))}
            </svg>
          </div>
          <Link className="panel-link" href={link('shipments')}>
            View all shipments <ArrowRight size={14} />
          </Link>
        </Panel>

        <Panel title="Top Delay Reasons">
          <div className="exec-delay-list">
            {delayReasons.length ? (
              delayReasons.map((r) => (
                <div className="exec-delay-row" key={r.name}>
                  <span title={r.name}>{r.name}</span>
                  <div className="exec-delay-track">
                    <div
                      className="exec-delay-fill"
                      style={{
                        width: `${Math.max(8, r.pct)}%`,
                        background: r.color,
                      }}
                    />
                  </div>
                  <strong>{r.pct}%</strong>
                </div>
              ))
            ) : (
              <Empty
                title="No active delays"
                text="All monitored shipments and batches are on track."
              />
            )}
          </div>
          <Link className="panel-link" href={link('analytics')}>
            View delay analytics <ArrowRight size={14} />
          </Link>
        </Panel>

        <Panel
          title="Supply Chain Pipeline"
          tools={
            <div className="segments">
              <button
                className={mode === 'quantity' ? 'current' : ''}
                onClick={() => setMode('quantity')}
              >
                Units
              </button>
              <button
                className={mode === 'orders' ? 'current' : ''}
                onClick={() => setMode('orders')}
              >
                Orders
              </button>
            </div>
          }
        >
          <div className="donut-wrap">
            <div className="donut-center-wrap">
              <ResponsiveContainer width="100%" height={164}>
                <PieChart>
                  <Pie
                    data={flows}
                    dataKey={mode}
                    nameKey="name"
                    innerRadius={45}
                    outerRadius={67}
                    stroke="var(--surface)"
                    paddingAngle={2}
                  >
                    {flows.map((f, i) => (
                      <Cell key={f.name} fill={palette[i % palette.length]} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-label">
                <strong>{number(totalPipelineUnits)}</strong>
                <span>{mode === 'quantity' ? 'Units' : 'Orders'}</span>
              </div>
            </div>
            <div className="legend">
              {flows.slice(0, 5).map((f, i) => (
                <div key={f.name}>
                  <i style={{ background: palette[i % palette.length] }} />
                  <span>{f.name}</span>
                  <strong>{number(f[mode])}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="exec-card-foot">
            <span>Active lifecycle stages</span>
            <span>{flows.length} stages</span>
          </div>
        </Panel>
      </div>

      {/* Row 4: Alerts & Notifications | AI Insights | Recommended Actions */}
      <div className="exec-row-bottom">
        <Panel
          title="Alerts & Notifications"
          tools={
            <Link className="text-link" href="/exceptions/">
              View all alerts <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="exec-alerts-grid">
            {risks.slice(0, 3).map((e) => (
              <Link
                className="exec-alert-item"
                href={link('exceptions?record=' + e.id)}
                key={e.id}
              >
                <div>
                  <Status value={e.severity} />
                  <strong>
                    {d.components.find((c) => c.id === e.componentId)?.name ??
                      e.type}
                  </strong>
                  <small>{e.action}</small>
                </div>
                <div className="exec-alert-foot">
                  <span>{e.type}</span>
                  <ChevronRight size={14} />
                </div>
              </Link>
            ))}
            {!risks.length && (
              <Empty
                title="No active alerts"
                text="Conditions are operating within normal limits."
              />
            )}
          </div>
        </Panel>

        <div className="exec-ai-card">
          <div>
            <div className="exec-ai-head">
              <Sparkles size={16} color="#7c3aed" />
              <span>AI Insights</span>
            </div>
            <p className="exec-ai-body">
              {topRisk
                ? `Prioritize ${
                    d.components.find((c) => c.id === topRisk.componentId)
                      ?.name ?? topRisk.type
                  } (${topRisk.type}): ${topRisk.action}`
                : 'All supply chain lanes are operating smoothly. Maintain current safety stock buffers and vendor cadence.'}
            </p>
          </div>
          <Link className="exec-ai-btn" href={link('analytics')}>
            View recommendation <ArrowRight size={14} />
          </Link>
        </div>

        <Panel
          title="Recommended Actions"
          tools={
            <Link className="text-link" href={link('exceptions')}>
              View all <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="exec-actions-list">
            <Link className="exec-action-row" href={link('shipments')}>
              <span className="exec-action-left">
                <CheckSquare size={15} color="#2b61e6" />
                <span>Review {delayedCount} delayed shipment(s)</span>
              </span>
              <ChevronRight size={15} />
            </Link>
            <Link className="exec-action-row" href={link('assembly-readiness')}>
              <span className="exec-action-left">
                <CheckSquare size={15} color="#2b61e6" />
                <span>Verify assembly readiness ({m.readiness}%)</span>
              </span>
              <ChevronRight size={15} />
            </Link>
            <Link className="exec-action-row" href={link('vendor-performance')}>
              <span className="exec-action-left">
                <CheckSquare size={15} color="#2b61e6" />
                <span>Audit underperforming suppliers</span>
              </span>
              <ChevronRight size={15} />
            </Link>
          </div>
        </Panel>
      </div>
      <div className="dashboard-main">
        <Panel
          title="Assembly readiness"
          description="Current and projected buildable units"
          tools={
            <Link className="text-link" href={link('assembly-readiness')}>
              Readiness matrix <ArrowRight size={14} />
            </Link>
          }
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'Order',
                    'Need by',
                    'Planned',
                    'Buildable',
                    'Projected',
                    'Blocked',
                    'Status',
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {assemblyRows.slice(0, 6).map((r) => {
                  const a = r.order;
                  return (
                    <tr key={a.id}>
                      <td>
                        <Link
                          className="text-link"
                          href={link('assembly-readiness?record=' + a.id)}
                        >
                          {a.number}
                        </Link>
                      </td>
                      <td>{dateLabel(a.needBy, 'dd MMM')}</td>
                      <td>{a.quantity}</td>
                      <td>{r.current}</td>
                      <td>{r.projected}</td>
                      <td>{r.blocked}</td>
                      <td>
                        <Status value={r.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!assemblyRows.length && (
            <Empty title="No assembly orders in this view" />
          )}
        </Panel>
        <Panel
          title="Upcoming deliveries"
          description="Inbound schedule over the next seven days"
        >
          <div className="delivery-tabs segments">
            {(['all', 'today', 'tomorrow'] as const).map((p) => (
              <button
                className={period === p ? 'current' : ''}
                key={p}
                onClick={() => setPeriod(p)}
              >
                {p === 'all' ? '7 days' : p === 'today' ? 'Today' : 'Tomorrow'}
              </button>
            ))}
          </div>
          <div className="compact-list">
            {upcoming.slice(0, 5).map((h) => (
              <Link key={h.id} href={link('shipments?record=' + h.id)}>
                <span className="metric-icon blue">
                  <Truck size={16} />
                </span>
                <div>
                  <strong>{h.number}</strong>
                  <small>
                    {d.vendors.find((v) => v.id === h.vendorId)?.name}
                  </small>
                </div>
                <span>{dateLabel(h.eta, 'dd MMM')}</span>
              </Link>
            ))}
            {!upcoming.length && (
              <Empty
                title="No deliveries scheduled"
                text="Select another period to see inbound shipments."
              />
            )}
          </div>
        </Panel>
      </div>
      <div className="dashboard-main">
        <Panel
          title="Vendor performance"
          description={'On-time delivery rule · ' + d.settings.deliveryRule}
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    'Vendor',
                    'Delivery',
                    'Quality',
                    'Updates',
                    'Risk',
                    'Score',
                  ].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scored.slice(0, 7).map((s) => {
                  const risk = risks.filter((r) => r.vendorId === s.vendorId);
                  return (
                    <tr key={s.vendorId}>
                      <td>
                        <Link
                          className="text-link"
                          href={link('vendors?record=' + s.vendorId)}
                        >
                          {s.vendor.name}
                        </Link>
                      </td>
                      <td>{s.delivery}%</td>
                      <td>{s.quality}%</td>
                      <td>{s.responsiveness}%</td>
                      <td>
                        <Status
                          value={
                            risk.some((r) => r.severity === 'Critical')
                              ? 'Critical'
                              : risk.length
                                ? 'At Risk'
                                : 'On Track'
                          }
                        />
                      </td>
                      <td>
                        <strong>{s.score}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          title="Recent activity"
          description="Latest updates across the workspace"
        >
          <div className="compact-list">
            {d.audit.slice(0, 5).map((a) => (
              <Link
                key={a.id}
                href={link(a.entity + '?record=' + a.entityId, 'activity')}
              >
                <span className="metric-icon indigo">
                  <Activity size={15} />
                </span>
                <div>
                  <strong>{a.action}</strong>
                  <small>{a.description}</small>
                </div>
                <span>{dateLabel(a.date, 'dd MMM')}</span>
              </Link>
            ))}
          </div>
          <Link href="/activity/" className="panel-link">
            Open activity feed <ArrowRight size={15} />
          </Link>
        </Panel>
      </div>
      <div className="dashboard-main">
        <Panel
          title="Vendor risk heatmap"
          description="Active exceptions by supplier and cause"
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {['Vendor', 'Delays', 'Quality', 'Stale updates'].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.vendors.map((v) => (
                  <tr key={v.id}>
                    <td>{v.name}</td>
                    {[/delay|overdue/i, /quality/i, /stale/i].map((r, i) => {
                      const n = risks.filter(
                        (e) => e.vendorId === v.id && r.test(e.type),
                      ).length;
                      return (
                        <td key={i}>
                          <Link
                            className={
                              'heat ' + (n > 2 ? 'red' : n ? 'amber' : 'green')
                            }
                            href={link('exceptions?vendor=' + v.id)}
                          >
                            {n}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel
          title="Plant overview"
          description="Open orders and active exceptions by location"
        >
          <div className="compact-list">
            {d.plants.map((p) => (
              <button
                key={p.id}
                onClick={() => onSelectPlant(p.id)}
                disabled={Boolean(session.plantId)}
              >
                <span className="metric-icon blue">
                  <Building2 size={15} />
                </span>
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {
                      d.orders.filter(
                        (o) =>
                          o.plantId === p.id &&
                          !['Fulfilled', 'Closed', 'Cancelled'].includes(
                            poStatus(d, o),
                          ),
                      ).length
                    }{' '}
                    open orders
                  </small>
                </div>
                <Status
                  value={
                    risks.some(
                      (e) => e.plantId === p.id && e.severity === 'Critical',
                    )
                      ? 'Critical'
                      : 'On Track'
                  }
                />
              </button>
            ))}
          </div>
          <div className="operational-metrics">
            {[
              ['Pending inspections', m.pending],
              ['Vendor update compliance', m.compliance + '%'],
              ['Quality rejection rate', m.rejection + '%'],
              ['On-time in-full', m.otif + '%'],
              ['ETA accuracy', m.accuracy + '%'],
              ['Outstanding order quantity', number(m.outstanding)],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </>
  );
});
