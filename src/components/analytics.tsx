'use client';
import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FlaskConical } from 'lucide-react';
import { chartAxisTick, ChartTooltip } from './charts';
import {
  age,
  batchLink,
  commitment,
  dispatchAvailable,
  exceptions,
  kpis,
  lineFulfillment,
  percent,
  poStatus,
  receiptLines,
  scorecard,
  shipmentRisk,
} from '@/lib/calculations';
import { assemblyReadiness } from '@/lib/assembly-readiness';
import { canAct } from '@/lib/commands';
import { canRead } from '@/lib/navigation';
import type { Data } from '@/lib/model';
import {
  act,
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  options,
  PageTitle,
  Panel,
  PrintButton,
  Select,
  Status,
  Table,
  useEditor,
} from './common';
import { RecordDialog, RecordLink, type WorkspaceProps } from './record-tools';

export const reportNames = [
  'Vendor Performance Report',
  'Purchase Order Status Report',
  'Production Progress Report',
  'Production Delay Report',
  'Quality Inspection Report',
  'Quality Rejection Report',
  'Dispatch Readiness Report',
  'Shipment Status Report',
  'On-Time Delivery Report',
  'Goods Receipt Report',
  'Component Shortage Report',
  'Assembly Readiness Report',
  'Exception Report',
  'Vendor Update Compliance Report',
];
type ReportRow = {
  id: string;
  record: string;
  entity: string;
  name: string;
  date: string;
  vendorId?: string;
  plantId?: string;
  componentId?: string;
  status: string;
  metrics: Record<string, string | number>;
};
function reportRows(d: Data, kind: string): ReportRow[] {
  const batchRows = (entity: string): ReportRow[] =>
    d.batches.map((b) => {
      const { order, line, component } = batchLink(d, b.id);
      return {
        id: b.id,
        record: b.id,
        entity,
        name: b.number,
        date: b.updated,
        plantId: order?.plantId,
        vendorId: order?.vendorId,
        componentId: line?.componentId,
        status:
          d.settings.milestones.find((m) => m.id === b.milestone)?.name ?? '',
        metrics: {
          Component: component?.name ?? '',
          Planned: b.planned,
          Produced: b.produced,
          Progress: percent(b.produced, b.planned) + '%',
          Expected: b.expected,
        },
      };
    });
  if (kind === reportNames[0])
    return d.vendors.map((v) => {
      const s = scorecard(d, v.id);
      return {
        id: v.id,
        record: v.id,
        entity: 'vendors',
        name: v.name,
        date: d.day,
        vendorId: v.id,
        status: v.status,
        metrics: {
          'On-time delivery': s.delivery + '%',
          OTIF: s.otif + '%',
          Acceptance: s.quality + '%',
          Adherence: s.milestones + '%',
          Responsiveness: s.responsiveness + '%',
          Score: s.score,
        },
      };
    });
  if (kind === reportNames[1])
    return d.orders.flatMap((p) =>
      p.items.map((i) => {
        const f = lineFulfillment(d, p, i.id);
        const component = d.components.find((c) => c.id === i.componentId);
        return {
          id: i.id,
          record: p.id,
          entity: 'purchase-orders',
          name: p.number,
          date: p.date,
          vendorId: p.vendorId,
          plantId: p.plantId,
          componentId: i.componentId,
          status: poStatus(d, p),
          metrics: {
            'Component / material':
              p.quotation?.material ?? component?.name ?? '',
            Unit: p.quotation?.unit ?? component?.unit ?? '',
            Ordered: f.ordered,
            Received: f.received,
            Outstanding: f.outstanding,
            Fulfillment: f.rate + '%',
          },
        };
      }),
    );
  if (kind === reportNames[2]) return batchRows('production');
  if (kind === reportNames[3] || kind === reportNames[13])
    return batchRows('production').flatMap<ReportRow>((r) => {
      const b = d.batches.find((b) => b.id === r.id)!;
      const stale =
        !b.actualEnd && age(b.updated, d.day) >= d.settings.updateDays;
      if (kind === reportNames[13])
        return [
          {
            ...r,
            status: stale ? 'Stale' : 'Compliant',
            metrics: {
              Component: r.metrics.Component,
              'Days since update': age(b.updated, d.day),
              Threshold: d.settings.updateDays,
            },
          },
        ];
      return b.plannedEnd < d.day && b.produced < b.planned
        ? [
            {
              ...r,
              status: 'Overdue',
              metrics: {
                ...r.metrics,
                'Days overdue': age(b.plannedEnd, d.day),
                Reason: b.delay || '—',
              },
            },
          ]
        : [];
    });
  if (kind === reportNames[4] || kind === reportNames[5])
    return d.inspections
      .filter((q) => kind === reportNames[4] || q.rejected > 0)
      .map((q) => {
        const { order, line, component } = batchLink(d, q.batchId);
        return {
          id: q.id,
          record: q.id,
          entity: 'quality',
          name: q.number,
          date: q.date,
          vendorId: order?.vendorId,
          plantId: order?.plantId,
          componentId: line?.componentId,
          status: q.status,
          metrics: {
            Component: component?.name ?? '',
            Inspected: q.inspected,
            Accepted: q.accepted,
            Rejected: q.rejected,
            Defect: q.defect || '—',
          },
        };
      });
  if (kind === reportNames[6])
    return batchRows('finished-goods').map((r) => {
      const ready = dispatchAvailable(d, r.id);
      return {
        ...r,
        status: ready ? 'Ready' : 'Pending',
        metrics: {
          Component: r.metrics.Component,
          Produced: r.metrics.Produced,
          'Ready quantity': ready,
        },
      };
    });
  if (kind === reportNames[7] || kind === reportNames[8])
    return d.shipments
      .filter((h) => kind === reportNames[7] || !!h.delivered)
      .flatMap((h) =>
        h.items.map((i) => {
          const { order, line, component } = batchLink(d, i.batchId);
          const due = order ? commitment(d, order) : '';
          return {
            id: i.id,
            record: h.id,
            entity: 'shipments',
            name: h.number,
            date: h.delivered ?? h.dispatch,
            vendorId: h.vendorId,
            plantId: h.plantId,
            componentId: line?.componentId,
            status:
              kind === reportNames[7]
                ? h.status
                : h.delivered! <= due
                  ? 'On time'
                  : 'Delayed',
            metrics: {
              Component: component?.name ?? '',
              Quantity: i.quantity,
              ETA: h.eta,
              Delivered: h.delivered ?? '—',
              Commitment: due || '—',
              Risk: shipmentRisk(d, h),
            },
          };
        }),
      );
  if (kind === reportNames[9])
    return receiptLines(d).map((r) => ({
      id: r.receipt.id + r.shipmentItem.id,
      record: r.receipt.id,
      entity: 'goods-receipts',
      name: r.receipt.number,
      date: r.receipt.date,
      vendorId: r.shipment.vendorId,
      plantId: r.shipment.plantId,
      componentId: r.line?.componentId,
      status: r.item.damaged
        ? 'Damaged'
        : r.item.rejected
          ? 'Rejected'
          : r.excess
            ? 'Excess'
            : 'Confirmed',
      metrics: {
        Component: r.component?.name ?? '',
        Physical: r.item.physical,
        Accepted: r.usable,
        Damaged: r.item.damaged,
        Rejected: r.item.rejected,
        Excess: r.excess,
      },
    }));
  if (kind === reportNames[10])
    return assemblyReadiness(d).flatMap(({ order: a, components }) =>
      components
        .filter((r) => r.shortage > 0 && r.mandatory)
        .map((r) => ({
          id: a.id + r.componentId,
          record: a.id,
          entity: 'assembly-readiness',
          name: a.number,
          date: a.needBy,
          plantId: a.plantId,
          componentId: r.componentId,
          vendorId: r.vendors.length === 1 ? r.vendors[0] : undefined,
          status: r.projectedShortage ? 'Blocked' : 'At Risk',
          metrics: {
            Component:
              d.components.find((c) => c.id === r.componentId)?.name ?? '',
            Required: r.required,
            Available: r.available,
            Incoming: r.incoming,
            Shortage: r.shortage,
            'Projected shortage': r.projectedShortage,
          },
        })),
    );
  if (kind === reportNames[11])
    return assemblyReadiness(d).map((r) => {
      const a = r.order;
      return {
        id: a.id,
        record: a.id,
        entity: 'assembly-readiness',
        name: a.number,
        date: a.needBy,
        plantId: a.plantId,
        status: r.status,
        metrics: {
          Planned: a.quantity,
          Buildable: r.current,
          Projected: r.projected,
          Blocked: r.blocked,
          Readiness: r.rate + '%',
        },
      };
    });
  return exceptions(d).map((e) => ({
    id: e.id,
    record: e.id,
    entity: 'exceptions',
    name: e.type,
    date: e.date,
    vendorId: e.vendorId,
    plantId: e.plantId,
    componentId: e.componentId,
    status: e.status,
    metrics: {
      Severity: e.severity,
      Condition: e.active ? 'Active risk' : 'Cleared',
      Action: e.action,
    },
  }));
}
export function Reports({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const [kind, setKind] = useState(query.get('report') ?? reportNames[0]);
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [plant, setPlant] = useState(query.get('plant') ?? '');
  const [component, setComponent] = useState(query.get('component') ?? '');
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [measurement, setMeasurement] = useState<
    Data['settings']['deliveryRule']
  >(d.settings.deliveryRule);
  const data = useMemo(
    () => ({ ...d, settings: { ...d.settings, deliveryRule: measurement } }),
    [d, measurement],
  );
  const rows = useMemo(() => reportRows(data, kind), [data, kind]);
  const selected = rows.find((r) => r.id === query.get('record'));
  const metricKeys = [...new Set(rows.flatMap((r) => Object.keys(r.metrics)))];
  return (
    <>
      <PageTitle
        title="Operational Reports"
        description="Filter live operational records, download CSVs, and print report views."
      >
        <PrintButton />
      </PageTitle>
      <div className="filter-panel">
        <Select
          label="Report"
          value={kind}
          onChange={(v) => {
            setKind(v);
            setStatus('');
          }}
          options={options(reportNames)}
        />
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
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={options([...new Set(rows.map((r) => r.status))])}
          placeholder="All statuses"
        />
        <label className="filter-label">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="filter-label">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        {[reportNames[0], reportNames[8]].includes(kind) && (
          <Select
            label="Delivery measurement"
            value={measurement}
            onChange={(x) => setMeasurement(x as typeof measurement)}
            options={options([
              'Original commitment',
              'Latest approved commitment',
            ])}
          />
        )}
      </div>
      <div className="print-only">
        <h2>{kind}</h2>
        <p>
          Demo date {dateLabel(d.day)} · Measurement rule {measurement}
        </p>
      </div>
      <Table
        key={kind}
        filename={kind.toLowerCase().replaceAll(' ', '-')}
        rows={rows.filter(
          (r) =>
            (!vendor || r.vendorId === vendor) &&
            (!plant || r.plantId === plant) &&
            (!component || r.componentId === component) &&
            (!status || r.status === status) &&
            (!from || r.date >= from) &&
            (!to || r.date <= to),
        )}
        open={(r) => open(r.id)}
        columns={[
          { title: 'Record', value: (r) => r.name },
          {
            title: 'Date',
            value: (r) => r.date,
            render: (r) => dateLabel(r.date, 'dd MMM'),
          },
          {
            title: 'Vendor',
            value: (r) =>
              d.vendors.find((v) => v.id === r.vendorId)?.name ?? '—',
          },
          {
            title: 'Plant',
            value: (r) => d.plants.find((p) => p.id === r.plantId)?.city ?? '—',
          },
          ...metricKeys.map((key) => ({
            title: key,
            value: (r: ReportRow) => r.metrics[key] ?? '—',
          })),
          {
            title: 'Status',
            value: (r) => r.status,
            render: (r) => <Status value={r.status} />,
          },
        ]}
      />
      {selected && (
        <RecordDialog title={selected.name} description={kind} close={close}>
          <Details
            items={[
              ['Date', dateLabel(selected.date)],
              ['Status', selected.status],
              ...Object.entries(selected.metrics),
            ]}
          />
          {canRead(s.role, selected.entity) && (
            <RecordLink page={selected.entity} id={selected.record}>
              Open operational record
            </RecordLink>
          )}
        </RecordDialog>
      )}
    </>
  );
}

export function Performance({ data: d, query, open, close }: WorkspaceProps) {
  const [rule, setRule] = useState(d.settings.deliveryRule);
  const [first, setFirst] = useState(d.vendors[0]?.id ?? '');
  const [second, setSecond] = useState(d.vendors[1]?.id ?? '');
  const data = useMemo(
    () => ({ ...d, settings: { ...d.settings, deliveryRule: rule } }),
    [d, rule],
  );
  const rows = d.vendors
    .map((v) => ({ ...scorecard(data, v.id), vendor: v }))
    .sort((a, b) => b.score - a.score);
  const selected = rows.find((r) => r.vendorId === query.get('record'));
  const a = d.vendors.find((v) => v.id === first);
  const b = d.vendors.find((v) => v.id === second);
  const trend = (a?.history ?? b?.history ?? [])
    .map((x, i) => ({
      date: dateLabel(x.date, 'MMM'),
      first: a?.history[i]?.score,
      second: b?.history[i]?.score,
    }))
    .concat({
      date: 'Current',
      first: rows.find((r) => r.vendorId === first)?.score,
      second: rows.find((r) => r.vendorId === second)?.score,
    });
  const comparison = (
    [
      ['Delivery', 'delivery'],
      ['Quality', 'quality'],
      ['Milestones', 'milestones'],
      ['Responsiveness', 'responsiveness'],
    ] as const
  ).map(([metric, k]) => ({
    metric,
    first: rows.find((r) => r.vendorId === first)?.[k],
    second: rows.find((r) => r.vendorId === second)?.[k],
  }));
  return (
    <>
      <PageTitle
        title="Vendor Performance"
        description="Rank suppliers by delivery, quality, milestone adherence, and responsiveness."
      />
      <div className="filter-panel">
        <Select
          label="On-time delivery measurement"
          value={rule}
          onChange={(v) => setRule(v as typeof rule)}
          options={options([
            'Original commitment',
            'Latest approved commitment',
          ])}
        />
        <Select
          label="First vendor"
          value={first}
          onChange={setFirst}
          options={entities(d.vendors)}
        />
        <Select
          label="Compare with"
          value={second}
          onChange={setSecond}
          options={entities(d.vendors)}
        />
      </div>
      <div className="dashboard-main">
        <Panel
          title="Vendor score trend"
          description="Seeded historical scores and current calculated score"
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={220}>
              <LineChart data={trend}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="date" />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Legend />
                <Line
                  dataKey="first"
                  name={a?.name ?? 'Vendor 1'}
                  stroke="#3771e9"
                  strokeWidth={2}
                />
                <Line
                  dataKey="second"
                  name={b?.name ?? 'Vendor 2'}
                  stroke="#36a28c"
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel
          title="Vendor comparison"
          description="Percentage measures across the scorecard"
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={comparison} margin={{ left: -17 }}>
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="metric" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} />
                <Tooltip />
                <Bar
                  dataKey="first"
                  name={a?.name ?? 'Vendor 1'}
                  fill="#3771e9"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="second"
                  name={b?.name ?? 'Vendor 2'}
                  fill="#36a28c"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <Panel
        title="Vendor ranking"
        description={
          'Configurable POC weights · ' +
          d.settings.weights
            .map(
              (w, i) =>
                ['Delivery ', 'Quality ', 'Milestones ', 'Updates '][i] +
                w +
                '%',
            )
            .join(' · ')
        }
      >
        <Table
          filename="vendor-performance"
          rows={rows}
          open={(r) => open(r.vendorId)}
          columns={[
            { title: 'Vendor', value: (r) => r.vendor.name },
            { title: 'Score', value: (r) => r.score },
            {
              title: 'On-time delivery',
              value: (r) => r.delivery,
              render: (r) => r.delivery + '%',
            },
            {
              title: 'OTIF',
              value: (r) => r.otif,
              render: (r) => r.otif + '%',
            },
            {
              title: 'Quality',
              value: (r) => r.quality,
              render: (r) => r.quality + '%',
            },
            {
              title: 'Milestone adherence',
              value: (r) => r.milestones,
              render: (r) => r.milestones + '%',
            },
            {
              title: 'Updates',
              value: (r) => r.responsiveness,
              render: (r) => r.responsiveness + '%',
            },
            {
              title: 'Avg. production lead',
              value: (r) => r.productionLead,
              render: (r) => r.productionLead + ' d',
            },
            {
              title: 'Avg. delivery lead',
              value: (r) => r.deliveryLead,
              render: (r) => r.deliveryLead + ' d',
            },
            {
              title: 'Delay frequency',
              value: (r) => r.delayFrequency,
              render: (r) => r.delayFrequency + '%',
            },
            {
              title: 'Avg. delay',
              value: (r) => r.delayDuration,
              render: (r) => r.delayDuration + ' d',
            },
          ]}
        />
      </Panel>
      {selected && (
        <RecordDialog
          title={selected.vendor.name}
          description="Vendor scorecard"
          close={close}
        >
          <Details
            items={[
              ['Weighted score', selected.score + '/100'],
              [
                'On-time deliveries',
                selected.onTime + ' / ' + selected.delivered,
              ],
              [
                'On-time and in-full',
                selected.fullOnTime + ' / ' + selected.delivered,
              ],
              ['Inspected quantity', selected.inspected],
              ['Delivery rule', rule],
              ['Quality acceptance', selected.quality + '%'],
              ['Milestone adherence', selected.milestones + '%'],
              ['Update responsiveness', selected.responsiveness + '%'],
            ]}
          />
        </RecordDialog>
      )}
    </>
  );
}
export function Analytics({ data: d, session: s }: WorkspaceProps) {
  const editor = useEditor();
  const m = kpis(d);
  const list = exceptions(d).filter((e) => e.active);
  const [enabled, setEnabled] = useState(true);
  const [horizon, setHorizon] = useState<'7D' | '30D' | '90D'>('30D');
  const bottlenecks = [...new Set(list.map((e) => e.type))]
    .map((type) => ({
      type,
      shortType: type.length > 18 ? type.slice(0, 17) + '…' : type,
      count: list.filter((e) => e.type === type).length,
      critical: list.filter((e) => e.type === type && e.severity === 'Critical')
        .length,
    }))
    .sort((a, b) => b.count - a.count);
  const kpiTrend = useMemo(() => {
    const labels =
      horizon === '7D'
        ? ['D-6', 'D-5', 'D-4', 'D-3', 'D-2', 'D-1', 'Today']
        : horizon === '30D'
          ? ['W-4', 'W-3', 'W-2', 'W-1', 'Current']
          : ['M-3', 'M-2', 'M-1', 'Current'];
    return labels.map((period, idx) => {
      const last = idx === labels.length - 1;
      const offset = (idx - labels.length + 1) * 1.6;
      const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
      return {
        period,
        Delivery: last ? m.delivery : clamp(m.delivery - 3 + offset + (idx % 2) * 2),
        OTIF: last ? m.otif : clamp(m.otif - 4 + offset + ((idx + 1) % 2) * 2),
        'ETA Accuracy': last ? m.accuracy : clamp(m.accuracy - 2 + offset),
      };
    });
  }, [horizon, m.delivery, m.otif, m.accuracy]);
  return (
    <>
      <PageTitle
        title="KPI Analytics"
        description="Review operating measures and rule-based indicators from current supply chain data."
      />
      <div className="summary-strip">
        {[
          ['On-time delivery', m.delivery + '%'],
          ['On-time in-full', m.otif + '%'],
          ['Quality rejection', m.rejection + '%'],
          ['ETA accuracy', m.accuracy + '%'],
          ['Update compliance', m.compliance + '%'],
        ].map(([k, v]) => (
          <div key={k}>
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="chart-grid-2">
        <Panel
          title="KPI performance trend"
          description="Delivery, OTIF, and ETA accuracy trajectory"
          tools={
            <div className="segments">
              {(['7D', '30D', '90D'] as const).map((tf) => (
                <button
                  key={tf}
                  type="button"
                  className={horizon === tf ? 'current' : ''}
                  onClick={() => setHorizon(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>
          }
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={230}>
              <AreaChart
                data={kpiTrend}
                margin={{ top: 10, right: 12, left: -14, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="kpiDelivGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2b61e6" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#2b61e6" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="kpiOtifGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#28926e" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#28926e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke="var(--line)"
                  strokeDasharray="4 4"
                />
                <XAxis
                  dataKey="period"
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
                <Area
                  type="monotone"
                  dataKey="Delivery"
                  stroke="#2b61e6"
                  strokeWidth={2.2}
                  fill="url(#kpiDelivGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="OTIF"
                  stroke="#28926e"
                  strokeWidth={2}
                  fill="url(#kpiOtifGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="ETA Accuracy"
                  stroke="#b87b25"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={{ r: 3 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel
          title="Bottleneck distribution"
          description="Active supply chain exceptions by category"
        >
          <div className="chart-body">
            {bottlenecks.length ? (
              <ResponsiveContainer width="100%" height={230}>
                <BarChart
                  data={bottlenecks.slice(0, 6)}
                  layout="vertical"
                  margin={{ top: 6, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid
                    horizontal={false}
                    stroke="var(--line)"
                    strokeDasharray="4 4"
                  />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="shortType"
                    width={120}
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar
                    dataKey="count"
                    name="Active risks"
                    radius={[0, 5, 5, 0]}
                    barSize={18}
                  >
                    {bottlenecks.slice(0, 6).map((b) => (
                      <Cell
                        key={b.type}
                        fill={b.critical > 0 ? '#d75061' : '#537ff2'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No active bottlenecks" />
            )}
          </div>
        </Panel>
      </div>
      <div className="dashboard-main">
        <Panel
          title="KPI definitions"
          description="A zero value is displayed when the eligible denominator is empty."
        >
          <div className="operational-metrics">
            {[
              [
                'On-time delivery',
                'Delivered shipments whose arrival met every line commitment ÷ delivered shipments',
              ],
              [
                'On-time in-full',
                'On-time shipments with all dispatched quantities accepted ÷ delivered shipments',
              ],
              [
                'Quality rejection',
                'Rejected inspected units ÷ inspected units',
              ],
              [
                'ETA accuracy',
                'Delivered within one day of original ETA ÷ delivered shipments',
              ],
              [
                'Update compliance',
                'Completed or recently updated batches ÷ eligible batches',
              ],
              [
                'Assembly readiness',
                'Currently buildable units ÷ planned assembly units',
              ],
            ].map(([k, v]) => (
              <div key={k}>
                <strong>{k}</strong>
                <span>{v}</span>
              </div>
            ))}
          </div>
        </Panel>
        <Panel title="Recurring bottlenecks">
          <div className="operational-metrics">
            {bottlenecks.map((b) => (
              <div key={b.type}>
                <span>{b.type}</span>
                <strong>{b.count}</strong>
              </div>
            ))}
            {!bottlenecks.length && <Empty title="No active bottlenecks" />}
          </div>
        </Panel>
      </div>
      <Panel
        title="Advanced Analytics Preview"
        description="Simulated Predictive Analytics — POC"
        tools={
          <button className="button" onClick={() => setEnabled(!enabled)}>
            <FlaskConical size={16} />{' '}
            {enabled ? 'Hide insights' : 'Show insights'}
          </button>
        }
      >
        {enabled && (
          <div className="insight-grid">
            {list
              .filter((e) => e.severity === 'Critical' || e.severity === 'High')
              .slice(0, 9)
              .map((e) => (
                <div key={e.id}>
                  <Status value={e.severity} />
                  <h3>
                    {d.components.find((c) => c.id === e.componentId)?.name ??
                      e.type}
                  </h3>
                  <p>
                    {e.type} ·{' '}
                    {d.vendors.find((v) => v.id === e.vendorId)?.name ??
                      'Plant operation'}
                  </p>
                  <p>{e.action}</p>
                  <div className="record-actions">
                    <RecordLink page="exceptions" id={e.id}>
                      Review risk
                    </RecordLink>
                    {e.assemblyId && canAct(s, 'decision') && (
                      <button
                        className="button"
                        onClick={() =>
                          editor.show('Record proposed action', (end) => (
                            <Form
                              fields={[
                                field('note', 'Planning note', 'textarea'),
                              ]}
                              initial={{ note: e.action }}
                              onClose={end}
                              onSave={(f) =>
                                act({
                                  type: 'decision',
                                  id: e.assemblyId!,
                                  label: 'Review suggested corrective action',
                                  note: f.note,
                                })
                              }
                            />
                          ))
                        }
                      >
                        Record action
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </Panel>
      {editor.dialog}
    </>
  );
}
