'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CalendarClock,
  CircleCheck,
  Factory,
  PackageX,
  RotateCcw,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  assemblyReadiness,
  readinessStatuses,
  riskLevels,
  type AssemblyReadinessResult,
  type ComponentReadiness,
  type ShortageCause,
} from '@/lib/assembly-readiness';
import { percent, sum } from '@/lib/calculations';
import {
  dateLabel,
  Empty,
  entities,
  number,
  option,
  options,
  PageTitle,
  Panel,
  Select,
  Status,
} from './common';
import { chartAxisTick, ChartTooltip } from './charts';
import {
  MaterialDate,
  ReadinessDetails,
  ReadinessProgress,
} from './readiness-details';
import type { WorkspaceProps } from './record-tools';
import styles from './assembly-readiness.module.css';

const colors = {
  blue: '#426ee3',
  green: '#28926e',
  amber: '#c88a30',
  red: '#d75061',
  indigo: '#766bd6',
  muted: '#8492a9',
};

function totals(rows: AssemblyReadinessResult[]) {
  const planned = sum(rows, (row) => row.order.quantity);
  const current = sum(rows, (row) => row.current);
  return {
    planned,
    current,
    projected: sum(rows, (row) => row.projected),
    blocked: planned - current,
    rate: percent(current, planned),
  };
}

function Analytics({
  rows,
  plants,
}: {
  rows: AssemblyReadinessResult[];
  plants: {
    name: string;
    label: string;
    planned: number;
    current: number;
    projected: number;
    rate: number;
  }[];
}) {
  const [dimension, setDimension] = useState('Plant');
  const distribution = readinessStatuses
    .map((name, index) => ({
      name,
      value: rows.filter((row) => row.status === name).length,
      fill: [
        colors.green,
        colors.blue,
        colors.amber,
        colors.indigo,
        colors.red,
      ][index],
    }))
    .filter((item) => item.value);
  const shortages = new Map<
    string,
    { name: string; projected: number; covered: number }
  >();
  for (const row of rows)
    for (const component of row.blockers.filter(
      (item) => item.risk === 'Critical',
    )) {
      const item = shortages.get(component.componentId) ?? {
        name: component.component?.code ?? component.componentId,
        projected: 0,
        covered: 0,
      };
      item.projected += component.projectedShortage;
      item.covered += component.incoming;
      shortages.set(component.componentId, item);
    }
  const byComponent = [...shortages.values()]
    .sort((a, b) => b.projected - a.projected)
    .slice(0, 8);
  const buildable =
    dimension === 'Plant'
      ? plants
      : rows.map((row) => ({
          name: row.order.number,
          label: row.order.number,
          current: row.current,
          projected: row.projected,
        }));
  return (
    <div className={styles.analytics}>
      <Panel
        title="Current vs projected buildable units"
        description="Finished units supported by material on hand and due by each order’s need-by date."
        tools={
          <Select
            label="Compare by"
            value={dimension}
            onChange={setDimension}
            options={options(['Plant', 'Assembly order'])}
          />
        }
      >
        {buildable.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={buildable}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={chartAxisTick}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={53}
                  tick={chartAxisTick}
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={<ChartTooltip />}
                  labelFormatter={(_, payload) =>
                    payload[0]?.payload.name ?? ''
                  }
                />
                <Legend />
                <Bar
                  name="Currently buildable"
                  dataKey="current"
                  fill={colors.blue}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={38}
                />
                <Bar
                  name="Projected buildable"
                  dataKey="projected"
                  fill={colors.indigo}
                  radius={[4, 4, 0, 0]}
                  maxBarSize={38}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty title="No assembly demand in this view" />
        )}
      </Panel>
      <Panel
        title="Assembly readiness distribution"
        description="Active assembly orders by material readiness status."
      >
        {distribution.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie
                  data={distribution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="46%"
                  outerRadius="75%"
                  paddingAngle={3}
                  stroke="var(--surface)"
                >
                  {distribution.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip suffix=" orders" />} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty title="No assembly orders in this view" />
        )}
      </Panel>
      <Panel
        title="Critical component shortages"
        description="Up to eight components with the largest critical shortfalls by need-by date."
      >
        {byComponent.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={byComponent}
                margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid stroke="var(--line)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={chartAxisTick}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  width={53}
                  tick={chartAxisTick}
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<ChartTooltip />} />
                <Legend />
                <Bar
                  name="Covered by inbound"
                  dataKey="covered"
                  stackId="shortage"
                  fill={colors.amber}
                  maxBarSize={46}
                />
                <Bar
                  name="Uncovered shortage"
                  dataKey="projected"
                  stackId="shortage"
                  fill={colors.red}
                  maxBarSize={46}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty title="No critical component shortages" />
        )}
      </Panel>
      <Panel
        title="Plant readiness comparison"
        description="Percentage of planned units buildable now and by need-by date."
      >
        {plants.length ? (
          <div className={styles.chart}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart
                data={plants}
                layout="vertical"
                margin={{ top: 8, right: 24, left: 5, bottom: 4 }}
              >
                <CartesianGrid stroke="var(--line)" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(value) => `${value}%`}
                  tick={chartAxisTick}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={85}
                  tick={chartAxisTick}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={<ChartTooltip suffix="%" />}
                  labelFormatter={(_, payload) =>
                    payload[0]?.payload.name ?? ''
                  }
                />
                <Legend />
                <Bar
                  name="Current readiness"
                  dataKey="rate"
                  fill={colors.blue}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={20}
                />
                <Bar
                  name="Projected readiness"
                  dataKey="projectedRate"
                  fill={colors.indigo}
                  radius={[0, 4, 4, 0]}
                  maxBarSize={20}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <Empty title="No plants with matching assembly demand" />
        )}
      </Panel>
    </div>
  );
}

const filtersInitial = {
  plant: '',
  product: '',
  order: '',
  vendor: '',
  component: '',
  priority: '',
  status: '',
  risk: '',
  from: '',
  through: '',
};
const priorityOptions = ['Critical', 'High', 'Normal'];

function ExceptionList({
  rows,
  open,
}: {
  rows: AssemblyReadinessResult[];
  open: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const exceptions = rows
    .flatMap<{
      row: AssemblyReadinessResult;
      component?: ComponentReadiness;
      cause: ShortageCause;
    }>((row) =>
      row.missingBom
        ? [
            {
              row,
              cause: {
                type: 'Missing components',
                reason: 'The assembly order has no mandatory BOM components.',
              },
            },
          ]
        : row.blockers.flatMap((component) =>
            component.causes.map((cause) => ({ row, component, cause })),
          ),
    )
    .sort(
      (a, b) =>
        riskLevels.indexOf(b.component?.risk ?? b.row.risk) -
        riskLevels.indexOf(a.component?.risk ?? a.row.risk),
    );
  return (
    <Panel
      title="Critical exceptions"
      description="Material issues affecting assembly orders in this view."
      tools={
        exceptions.length > 6 ? (
          <button
            className="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Show fewer' : `Show all ${exceptions.length}`}
          </button>
        ) : undefined
      }
    >
      {exceptions.length ? (
        <ul className={styles.exceptions}>
          {(expanded ? exceptions : exceptions.slice(0, 6)).map(
            ({ row, component, cause }, index) => (
              <li key={`${row.order.id}/${component?.componentId}/${index}`}>
                <span className="exception-mark">
                  <AlertTriangle size={15} />
                </span>
                <div className={styles.exceptionInfo}>
                  <strong>{cause.type}</strong>
                  <p>{cause.reason}</p>
                  <small>
                    {[row.order.number, component?.component?.name]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </div>
                <Status value={component?.risk ?? row.risk} />
                <button className="button" onClick={() => open(row.order.id)}>
                  View order <ArrowRight size={14} />
                </button>
              </li>
            ),
          )}
        </ul>
      ) : (
        <Empty title="No assembly exceptions" />
      )}
    </Panel>
  );
}

function componentName(row: ComponentReadiness) {
  return row.component?.name ?? row.componentId;
}

export function AssemblyReadiness({
  data,
  session,
  query,
  open,
  close,
}: WorkspaceProps) {
  const [filters, setFilters] = useState(() => ({
    ...filtersInitial,
    plant: query.get('plant') ?? '',
    component: query.get('component') ?? '',
  }));
  const setFilter = (key: keyof typeof filters, value: string) =>
    setFilters((old) => ({ ...old, [key]: value }));
  const all = useMemo(() => assemblyReadiness(data), [data]);
  const selected = all.find((row) => row.order.id === query.get('record'));
  const rows = all.filter(
    (row) =>
      (!filters.plant || row.order.plantId === filters.plant) &&
      (!filters.product || row.productId === filters.product) &&
      (!filters.order || row.order.id === filters.order) &&
      (!filters.vendor ||
        row.components.some((item) => item.vendors.includes(filters.vendor))) &&
      (!filters.component ||
        row.components.some(
          (item) => item.componentId === filters.component,
        )) &&
      (!filters.priority || row.order.priority === filters.priority) &&
      (!filters.status || row.status === filters.status) &&
      (!filters.risk || row.risk === filters.risk) &&
      (!filters.from || row.order.needBy >= filters.from) &&
      (!filters.through || row.order.needBy <= filters.through),
  );
  const summary = totals(rows);
  const plants = data.plants
    .filter((plant) => rows.some((row) => row.order.plantId === plant.id))
    .map((plant) => {
      const values = totals(
        rows.filter((row) => row.order.plantId === plant.id),
      );
      return {
        id: plant.id,
        label: plant.city,
        name: plant.name,
        ...values,
        projectedRate: percent(values.projected, values.planned),
      };
    });
  const critical = new Set(
    rows.flatMap((row) =>
      row.blockers
        .filter((item) => item.risk === 'Critical')
        .map((item) => `${row.order.plantId}/${item.componentId}`),
    ),
  ).size;
  const cards = [
    {
      name: 'Total planned assembly units',
      value: summary.planned,
      icon: Boxes,
      color: '',
      note: `${number(rows.length)} planned or released orders`,
    },
    {
      name: 'Currently buildable units',
      value: summary.current,
      icon: CircleCheck,
      color: 'green',
      note: 'With usable inventory',
    },
    {
      name: 'Projected buildable units',
      value: summary.projected,
      icon: Truck,
      color: 'indigo',
      note: 'By order need-by dates',
    },
    {
      name: 'Blocked units',
      value: summary.blocked,
      icon: PackageX,
      color: 'amber',
      note: 'Short on material today',
    },
    {
      name: 'Overall assembly readiness',
      value: summary.rate,
      icon: Activity,
      color: '',
      note: 'Current buildable ÷ planned',
      suffix: '%',
    },
    {
      name: 'Critical component shortages',
      value: critical,
      icon: AlertTriangle,
      color: 'red',
      note: 'Distinct components per plant',
    },
    {
      name: 'Assembly orders at risk',
      value: rows.filter((row) => row.blocked).length,
      icon: CalendarClock,
      color: 'amber',
      note: 'Orders with a current shortfall',
    },
  ];
  const select = (
    key: keyof typeof filters,
    label: string,
    choices: ReturnType<typeof options>,
    placeholder: string,
  ) => (
    <Select
      label={label}
      value={filters[key]}
      options={choices}
      placeholder={placeholder}
      onChange={(value) => setFilter(key, value)}
    />
  );
  const productName = (row: AssemblyReadinessResult) =>
    data.products.find((item) => item.id === row.productId)?.name ??
    'Product unavailable';
  const plantName = (row: AssemblyReadinessResult) =>
    data.plants.find((item) => item.id === row.order.plantId)?.name ??
    'Plant unavailable';
  return (
    <div className={styles.page}>
      <PageTitle
        title="Assembly Readiness"
        description="Assess production feasibility, identify material shortages, and evaluate recovery options."
      />
      <Panel
        title="Planning filters"
        tools={
          <button
            className="button"
            onClick={() => setFilters(filtersInitial)}
            disabled={!Object.values(filters).some(Boolean)}
          >
            <RotateCcw size={14} /> Clear filters
          </button>
        }
      >
        <div className={styles.filters}>
          {select('plant', 'Plant', entities(data.plants), 'All plants')}
          {select(
            'product',
            'Product',
            entities(data.products),
            'All products',
          )}
          {select(
            'order',
            'Assembly order',
            all.map((row) => option(row.order.id, row.order.number)),
            'All orders',
          )}
          {select('vendor', 'Vendor', entities(data.vendors), 'All vendors')}
          {select(
            'component',
            'Component',
            entities(data.components),
            'All components',
          )}
          {select(
            'priority',
            'Priority',
            options(priorityOptions),
            'All priorities',
          )}
          {select(
            'status',
            'Readiness status',
            options(readinessStatuses),
            'All statuses',
          )}
          {select(
            'risk',
            'Risk severity',
            options(riskLevels),
            'All severities',
          )}
          <label className="filter-label">
            Need-by from
            <input
              type="date"
              value={filters.from}
              max={filters.through || undefined}
              onChange={(event) => setFilter('from', event.target.value)}
            />
          </label>
          <label className="filter-label">
            Need-by through
            <input
              type="date"
              value={filters.through}
              min={filters.from || undefined}
              onChange={(event) => setFilter('through', event.target.value)}
            />
          </label>
        </div>
      </Panel>
      <section className={styles.kpis} aria-label="Readiness summary">
        {cards.map(({ name, value, icon: Icon, color, note, suffix }) => (
          <article className={`kpi-card ${styles.kpi}`} key={name}>
            <div className="kpi-top">
              <span className={`metric-icon ${color}`}>
                <Icon size={16} />
              </span>
            </div>
            <div className="kpi-value">
              {number(value)}
              {suffix && <span>{suffix}</span>}
            </div>
            <div className="kpi-title">{name}</div>
            <small>{note}</small>
          </article>
        ))}
      </section>
      <Panel
        title="Plant-wise readiness"
        description="Select a plant to filter the dashboard."
      >
        {plants.length ? (
          <div className={styles.plants}>
            {plants.map((plant) => (
              <article key={plant.id} className={styles.plant}>
                <button
                  className={styles.plantButton}
                  aria-pressed={filters.plant === plant.id}
                  onClick={() =>
                    setFilter(
                      'plant',
                      filters.plant === plant.id ? '' : plant.id,
                    )
                  }
                >
                  <span className="metric-icon">
                    <Factory size={16} />
                  </span>
                  <strong>{plant.name}</strong>
                  <ArrowRight size={15} />
                </button>
                <ReadinessProgress
                  value={plant.rate}
                  label="Current readiness"
                />
                <dl className={styles.plantMetrics}>
                  <div>
                    <dt>Planned</dt>
                    <dd>{number(plant.planned)}</dd>
                  </div>
                  <div>
                    <dt>Buildable</dt>
                    <dd>{number(plant.current)}</dd>
                  </div>
                  <div>
                    <dt>Blocked</dt>
                    <dd>{number(plant.blocked)}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No plants with matching assembly demand" />
        )}
      </Panel>
      <Analytics rows={rows} plants={plants} />
      <Panel
        title="Assembly readiness by order"
        description="Reservations are protected. Remaining supply is assigned by priority and need-by date before filters are applied."
      >
        {rows.length ? (
          <table
            className={styles.orderTable}
            aria-label="Assembly readiness by order"
          >
            <thead>
              <tr>
                <th scope="col">Assembly order</th>
                <th scope="col">Demand</th>
                <th scope="col">Current and projected</th>
                <th scope="col">Blocking components</th>
                <th scope="col">Risk and availability</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.order.id}>
                  <td data-label="Assembly order">
                    <strong>{row.order.number}</strong>
                    <small>{productName(row)}</small>
                    <small>{plantName(row)}</small>
                  </td>
                  <td data-label="Demand">
                    <strong>{number(row.order.quantity)} planned</strong>
                    <small>{number(row.blocked)} blocked</small>
                    <small>
                      Need by {dateLabel(row.order.needBy, 'dd MMM')}
                    </small>
                    <small>{row.order.priority} priority</small>
                  </td>
                  <td data-label="Readiness">
                    <ReadinessProgress
                      label={`Current · ${number(row.current)} units`}
                      value={row.rate}
                    />
                    <ReadinessProgress
                      label={`Projected · ${number(row.projected)} units`}
                      value={row.projectedRate}
                      projected
                    />
                  </td>
                  <td data-label="Blocking components">
                    {row.missingBom ? (
                      'Mandatory BOM components missing'
                    ) : row.blockers.length ? (
                      <>
                        <span>
                          {row.blockers.map(componentName).join(', ')}
                        </span>
                        <small>
                          {row.critical} critical{' '}
                          {row.critical === 1 ? 'shortage' : 'shortages'}
                        </small>
                      </>
                    ) : (
                      <small>All required components available</small>
                    )}
                  </td>
                  <td data-label="Risk and availability">
                    <Status value={row.risk} />
                    <small>{row.status}</small>
                    <small>
                      <MaterialDate date={row.expected} today={data.day} />
                    </small>
                  </td>
                  <td data-label="Details">
                    <button
                      className="button"
                      aria-label={`View Readiness Details for ${row.order.number}`}
                      onClick={() => open(row.order.id)}
                    >
                      View details <ArrowRight size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title="No assembly orders match the filters" />
        )}
      </Panel>
      <ExceptionList rows={rows} open={open} />
      {selected && (
        <ReadinessDetails
          key={selected.order.id}
          result={selected}
          data={data}
          session={session}
          close={close}
          product={productName(selected)}
          plant={plantName(selected)}
        />
      )}
    </div>
  );
}
