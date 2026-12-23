'use client';
import Link from 'next/link';
import { useState } from 'react';
import { CheckCircle2, Columns3, List, Plus, ShieldCheck } from 'lucide-react';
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
import { chartAxisTick, ChartTooltip } from './charts';
import {
  allocated,
  approved,
  batchLink,
  dispatchAvailable,
  dispatched,
  inspectable,
  percent,
  rawMaterialProduction,
  released,
  sum,
} from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import { canRead } from '@/lib/navigation';
import {
  qualityStatuses,
  type Data,
  type ProductionBatch,
  type QualityInspection,
} from '@/lib/model';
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
  Select,
  selectField,
  Status,
  Table,
  useEditor,
  yesNo,
} from './common';
import {
  Documents,
  History,
  nextCode,
  RecordDialog,
  RecordLink,
  RelatedRecords,
  Thread,
  type WorkspaceProps,
} from './record-tools';

const milestone = (d: Data, id: string) =>
  d.settings.milestones.find((m) => m.id === id)?.name ?? id;
const progress = (b: ProductionBatch) => percent(b.produced, b.planned);
function Meter({ value }: { value: number }) {
  return (
    <div className="meter">
      <div>
        <i style={{ width: value + '%' }} />
      </div>
      <span>{value}%</span>
    </div>
  );
}
function BatchForm({
  d,
  b,
  close,
}: {
  d: Data;
  b?: ProductionBatch;
  close: () => void;
}) {
  const [documents, setDocs] = useState(b?.documents ?? []);
  const lines = d.orders
    .filter(
      (o) =>
        !o.quotation &&
        !['Issued', 'Draft', 'Cancelled', 'Closed'].includes(o.status),
    )
    .flatMap((o) =>
      o.items.map((i) => ({
        value: o.id + '|' + i.id,
        label:
          o.number +
          ' · ' +
          d.components.find((c) => c.id === i.componentId)?.name +
          ' (' +
          i.quantity +
          ')',
      })),
    );
  return (
    <Form
      fields={[
        ...(!b ? [selectField('line', 'Purchase order line', lines)] : []),
        field('number', 'Batch number'),
        selectField(
          'milestone',
          'Milestone',
          d.settings.milestones
            .filter((m) => m.enabled || m.id === b?.milestone)
            .sort((a, b) => a.sequence - b.sequence)
            .map((m) => option(m.id, m.name)),
        ),
        field('planned', 'Planned quantity', 'number'),
        field('produced', 'Produced quantity', 'number'),
        field('rejected', 'Rejected quantity', 'number'),
        field('rework', 'Rework quantity', 'number'),
        field('plannedStart', 'Planned start', 'date'),
        field('plannedEnd', 'Planned completion', 'date'),
        field('expected', 'Expected completion', 'date'),
        field('delay', 'Delay reason', 'text', false),
        field('note', 'Update comment', 'textarea', false),
      ]}
      initial={{
        number: nextCode('BAT-', d.batches, 3000),
        milestone: 'm4',
        produced: 0,
        rejected: 0,
        rework: 0,
        plannedStart: d.day,
        plannedEnd: d.day,
        expected: d.day,
        ...b,
      }}
      onClose={close}
      label={b ? 'Update production' : 'Create batch'}
      onSave={(f) => {
        const [orderId, itemId] = b ? [b.orderId, b.itemId] : f.line.split('|');
        return act({
          type: 'batch',
          record: {
            id: b?.id ?? uid(),
            number: f.number,
            orderId,
            itemId,
            planned: Number(f.planned),
            produced: Number(f.produced),
            rejected: Number(f.rejected),
            rework: Number(f.rework),
            milestone: f.milestone,
            plannedStart: f.plannedStart,
            plannedEnd: f.plannedEnd,
            expected: f.expected,
            delay: f.delay,
            updates: b?.updates ?? [],
            updated: d.day,
            updatedBy: '',
            documents,
          },
          note: f.note,
        });
      }}
    >
      <Documents
        documents={documents}
        change={(docs) => setDocs([...documents, ...docs])}
      />
    </Form>
  );
}
export function Production({
  data: d,
  session: s,
  query,
  open,
  close,
  page,
}: WorkspaceProps) {
  const editor = useEditor();
  const [view, setView] = useState(page === 'milestones' ? 'board' : 'table');
  const [stage, setStage] = useState(query.get('status') ?? '');
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [component, setComponent] = useState(query.get('component') ?? '');
  const b = d.batches.find((b) => b.id === query.get('record'));
  const materialLots = b
    ? (d.rawMaterials ?? []).filter(
        (lot) => rawMaterialProduction(d, lot)?.batch.id === b.id,
      )
    : [];
  const rows = d.batches.filter((b) => {
    const { order, line } = batchLink(d, b.id);
    return (
      (!stage || milestone(d, b.milestone) === stage) &&
      (!vendor || order?.vendorId === vendor) &&
      (!component || line?.componentId === component) &&
      (!query.get('plant') || order?.plantId === query.get('plant'))
    );
  });
  const names = (batch: ProductionBatch) => batchLink(d, batch.id);
  const batchChart = rows.slice(0, 8).map((batch) => ({
    name: batch.number,
    Planned: batch.planned,
    Produced: batch.produced,
  }));
  const stageChart = d.settings.milestones.map((m) => ({
    name: m.name.length > 14 ? m.name.slice(0, 13) + '…' : m.name,
    Batches: rows.filter((x) => x.milestone === m.id).length,
  }));
  return (
    <>
      <PageTitle
        title={
          page === 'milestones'
            ? 'Production Milestones'
            : 'Production Tracking'
        }
        description="Monitor batch progress, planned completions, and vendor updates."
      >
        {canAct(s, 'batch') && (
          <button
            className="button primary"
            onClick={() =>
              editor.show(
                'Create production batch',
                (end) => <BatchForm d={d} close={end} />,
                true,
              )
            }
          >
            <Plus size={16} /> New batch
          </button>
        )}
      </PageTitle>
      <div className="chart-grid-2">
        <Panel
          title="Batch output vs planned"
          description="Units produced against planned batch target"
        >
          <div className="chart-body">
            {batchChart.length ? (
              <ResponsiveContainer width="100%" height={190}>
                <BarChart
                  data={batchChart}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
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
                    dataKey="Planned"
                    fill="#b8cef9"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="Produced"
                    fill="#2b61e6"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No batches in scope" />
            )}
          </div>
        </Panel>
        <Panel
          title="Milestone stage distribution"
          description="Active production batches per stage"
        >
          <div className="chart-body">
            <ResponsiveContainer width="100%" height={190}>
              <BarChart
                data={stageChart}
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
                  dataKey="Batches"
                  fill="#28926e"
                  radius={[5, 5, 0, 0]}
                  barSize={24}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="filter-panel">
        <Select
          label="Vendor"
          value={vendor}
          onChange={setVendor}
          options={entities(d.vendors)}
          placeholder="All vendors"
        />
        <Select
          label="Component"
          value={component}
          onChange={setComponent}
          options={entities(d.components)}
          placeholder="All components"
        />
        <Select
          label="Milestone"
          value={stage}
          onChange={setStage}
          options={options(d.settings.milestones.map((m) => m.name))}
          placeholder="All milestones"
        />
        <div className="segments">
          <button
            className={view === 'table' ? 'current' : ''}
            onClick={() => setView('table')}
          >
            <List size={15} /> Table
          </button>
          <button
            className={view === 'board' ? 'current' : ''}
            onClick={() => setView('board')}
          >
            <Columns3 size={15} /> Board
          </button>
        </div>
      </div>
      <div className="summary-strip">
        <div>
          <span>Planned units</span>
          <strong>{number(sum(rows, (b) => b.planned))}</strong>
        </div>
        <div>
          <span>Produced units</span>
          <strong>{number(sum(rows, (b) => b.produced))}</strong>
        </div>
        <div>
          <span>Overdue batches</span>
          <strong>
            {
              rows.filter((b) => b.plannedEnd < d.day && b.produced < b.planned)
                .length
            }
          </strong>
        </div>
        <div>
          <span>Eligible for inspection</span>
          <strong>{number(sum(rows, (b) => inspectable(d, b.id)))}</strong>
        </div>
      </div>
      {view === 'table' ? (
        <Table
          filename="production-batches"
          rows={rows}
          open={(b) => open(b.id)}
          columns={[
            { title: 'Batch', value: (b) => b.number },
            {
              title: 'Purchase order',
              value: (b) => names(b).order?.number ?? '',
            },
            {
              title: 'Component',
              value: (b) => names(b).component?.name ?? '',
            },
            {
              title: 'Vendor',
              value: (b) =>
                d.vendors.find((v) => v.id === names(b).order?.vendorId)
                  ?.name ?? '',
            },
            { title: 'Planned', value: (b) => b.planned },
            { title: 'Produced', value: (b) => b.produced },
            { title: 'Pending', value: (b) => b.planned - b.produced },
            {
              title: 'Progress',
              value: progress,
              render: (b) => <Meter value={progress(b)} />,
            },
            {
              title: 'Milestone',
              value: (b) => milestone(d, b.milestone),
              render: (b) => <Status value={milestone(d, b.milestone)} />,
            },
            {
              title: 'Expected',
              value: (b) => b.expected,
              render: (b) => dateLabel(b.expected, 'dd MMM'),
            },
            {
              title: 'Updated',
              value: (b) => b.updated,
              render: (b) => dateLabel(b.updated, 'dd MMM'),
            },
          ]}
        />
      ) : (
        <div className="kanban">
          {d.settings.milestones
            .filter((m) => m.enabled || rows.some((b) => b.milestone === m.id))
            .sort((a, b) => a.sequence - b.sequence)
            .map((m) => (
              <section key={m.id}>
                <h3>
                  {m.name}{' '}
                  <span>{rows.filter((b) => b.milestone === m.id).length}</span>
                </h3>
                {rows
                  .filter((b) => b.milestone === m.id)
                  .map((b) => (
                    <button key={b.id} onClick={() => open(b.id)}>
                      <strong>{b.number}</strong>
                      <small>{names(b).component?.name}</small>
                      <Meter value={progress(b)} />
                      <small>Due {dateLabel(b.expected, 'dd MMM')}</small>
                    </button>
                  ))}
              </section>
            ))}
        </div>
      )}
      {b && !editor.dialog && (
        <RecordDialog
          title={b.number}
          description={
            names(b).component?.name + ' · ' + names(b).order?.number
          }
          close={close}
        >
          <div className="record-actions">
            <Status value={milestone(d, b.milestone)} />
            {canAct(s, 'batch') && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show(
                    'Update production',
                    (end) => <BatchForm d={d} b={b} close={end} />,
                    true,
                  )
                }
              >
                Update production
              </button>
            )}
            {canAct(s, 'request') &&
              inspectable(d, b.id) > 0 &&
              !d.inspections.some(
                (q) => q.batchId === b.id && q.status.startsWith('Inspection'),
              ) && (
                <button
                  className="button"
                  onClick={() =>
                    act(
                      { type: 'request', batchId: b.id },
                      'Inspection requested',
                    )
                  }
                >
                  Request inspection
                </button>
              )}
          </div>
          <Details
            items={[
              [
                'Order',
                <RecordLink key="order" page="purchase-orders" id={b.orderId}>
                  {names(b).order?.number}
                </RecordLink>,
              ],
              ['Ordered', names(b).line?.quantity],
              ['Planned', b.planned],
              ['Produced', b.produced],
              ['Pending', b.planned - b.produced],
              ['Rejected', b.rejected],
              ['Rework', b.rework],
              ['Planned start', dateLabel(b.plannedStart)],
              ['Actual start', dateLabel(b.actualStart)],
              ['Planned completion', dateLabel(b.plannedEnd)],
              ['Expected completion', dateLabel(b.expected)],
              ['Actual completion', dateLabel(b.actualEnd)],
              ['Last updated', dateLabel(b.updated)],
              ['Updated by', d.users.find((u) => u.id === b.updatedBy)?.name],
              ['Delay reason', b.delay || '—'],
            ]}
          />
          <Panel title="Incoming raw materials">
            {materialLots.some((lot) => lot.qualityStatus !== 'Passed') && (
              <p className="muted">
                Production is on material hold until linked lots pass incoming
                QC.
              </p>
            )}
            <div className="compact-list">
              {materialLots.map((lot) => (
                <div key={lot.id}>
                  {canRead(s.role, 'raw-materials') ? (
                    <RecordLink page="raw-materials" id={lot.id}>
                      {lot.batchNo} · {lot.materialName}
                    </RecordLink>
                  ) : (
                    <span>
                      {lot.batchNo} · {lot.materialName}
                    </span>
                  )}
                  <Status value={lot.qualityStatus} />
                  <small>
                    {number(lot.consumed)} {lot.unit} consumed
                  </small>
                </div>
              ))}
            </div>
            {canRead(s.role, 'raw-materials') && (
              <Link
                className="button"
                href={`/raw-materials/?production=${b.id}`}
              >
                Open Batch Materials
              </Link>
            )}
          </Panel>
          <RelatedRecords
            session={s}
            records={d.inspections
              .filter((inspection) => inspection.batchId === b.id)
              .map((inspection) => ({
                page: 'quality',
                id: inspection.id,
                label: inspection.number,
              }))}
          />
          <Panel title="Production milestone history">
            <div className="padded">
              <ol className="timeline">
                {b.updates.map((u, i) => (
                  <li key={i}>
                    <div>
                      <strong>
                        {milestone(d, u.milestone)} · {u.produced} produced
                      </strong>
                      <small>{dateLabel(u.date)}</small>
                    </div>
                    <p>
                      {u.note || d.users.find((x) => x.id === u.user)?.name}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </Panel>
          <Documents documents={b.documents} />
          <Thread data={d} session={s} entity="production" id={b.id} />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
function InspectionForm({
  d,
  q,
  close,
}: {
  d: Data;
  q: QualityInspection;
  close: () => void;
}) {
  const [documents, setDocs] = useState(q.documents);
  return (
    <Form
      fields={[
        selectField('status', 'Result status', options(qualityStatuses)),
        field('date', 'Inspection date', 'date'),
        field('inspected', 'Inspected quantity', 'number'),
        field('accepted', 'Accepted quantity', 'number'),
        field('rejected', 'Rejected quantity', 'number'),
        field('defect', 'Defect type', 'text', false),
        field('notes', 'Inspection notes', 'textarea', false),
      ]}
      initial={{
        ...q,
        inspected:
          q.inspected || inspectable(d, q.batchId, q.id, q.reinspectionOf),
        status: q.status.startsWith('Inspection') ? 'Passed' : q.status,
      }}
      onClose={close}
      label="Save inspection result"
      onSave={(f) =>
        act({
          type: 'inspect',
          record: {
            ...q,
            documents,
            status: f.status as QualityInspection['status'],
            date: f.date,
            inspected: Number(f.inspected),
            accepted: Number(f.accepted),
            rejected: Number(f.rejected),
            defect: f.defect,
            notes: f.notes,
          },
        })
      }
    >
      <Documents
        documents={documents}
        change={(docs) => setDocs([...documents, ...docs])}
        label="Attach inspection report"
      />
    </Form>
  );
}
export function Quality({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [status, setStatus] = useState(query.get('status') ?? '');
  const q = d.inspections.find((q) => q.id === query.get('record'));
  const links = (q: QualityInspection) => batchLink(d, q.batchId);
  const rows = d.inspections.filter((q) => {
    const { order, line } = links(q);
    return (
      (!query.get('batch') || q.batchId === query.get('batch')) &&
      (!status ||
        q.status === status ||
        (status === 'Pending inspections' && q.status.startsWith('Inspection'))) &&
      (!query.get('vendor') || order?.vendorId === query.get('vendor')) &&
      (!query.get('plant') || order?.plantId === query.get('plant')) &&
      (!query.get('component') || line?.componentId === query.get('component'))
    );
  });
  const lock =
    q &&
    (d.releases.some((r) => r.inspectionId === q.id) ||
      d.inspections.some((x) => x.reinspectionOf === q.id));
  const defects = [
    ...new Set(rows.filter((q) => q.defect).map((q) => q.defect)),
  ];
  return (
    <>
      <PageTitle
        title="Quality Inspection"
        description="Inspect eligible batches, record defects, and release accepted quantities."
      >
        {canRead(s.role, 'raw-materials') && (
          <Link className="button" href="/raw-materials/?qc=Pending">
            Incoming Material QC
          </Link>
        )}
        {canAct(s, 'request') && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Request quality inspection', (end) => (
                <Form
                  fields={[
                    selectField(
                      'batch',
                      'Eligible production batch',
                      d.batches
                        .filter(
                          (b) =>
                            inspectable(d, b.id) > 0 &&
                            !d.inspections.some(
                              (q) =>
                                q.batchId === b.id &&
                                q.status.startsWith('Inspection'),
                            ),
                        )
                        .map((b) =>
                          option(
                            b.id,
                            b.number +
                              ' · ' +
                              links({ batchId: b.id } as QualityInspection)
                                .component?.name,
                          ),
                        ),
                    ),
                  ]}
                  onClose={end}
                  label="Request inspection"
                  onSave={(f) => act({ type: 'request', batchId: f.batch })}
                />
              ))
            }
          >
            <Plus size={16} /> Request inspection
          </button>
        )}
      </PageTitle>
      <div className="summary-strip">
        <div>
          <span>Acceptance rate</span>
          <strong>
            {percent(
              sum(rows, (q) => q.accepted),
              sum(rows, (q) => q.inspected),
            )}
            %
          </strong>
        </div>
        <div>
          <span>Rejection rate</span>
          <strong>
            {percent(
              sum(rows, (q) => q.rejected),
              sum(rows, (q) => q.inspected),
            )}
            %
          </strong>
        </div>
        <div>
          <span>Pending inspections</span>
          <strong>
            {rows.filter((q) => q.status.startsWith('Inspection')).length}
          </strong>
        </div>
        <div>
          <span>Rework units</span>
          <strong>
            {sum(
              rows.filter((q) => q.status === 'Rework Required'),
              (q) => q.rejected,
            )}
          </strong>
        </div>
      </div>
      <div className="chart-grid-2">
        <Panel
          title="Inspection yield by lot"
          description="Accepted vs rejected quantities per inspection"
        >
          <div className="chart-body">
            {rows.length ? (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart
                  data={rows.slice(0, 8).map((item) => ({
                    name: item.number,
                    Accepted: item.accepted,
                    Rejected: item.rejected,
                  }))}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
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
                    dataKey="Accepted"
                    stackId="q"
                    fill="#28926e"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="Rejected"
                    stackId="q"
                    fill="#d75061"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No inspection records" />
            )}
          </div>
        </Panel>
        <Panel
          title="Inspection status mix"
          description="Distribution across quality outcomes"
        >
          <div className="donut-wrap">
            {(() => {
              const palette = ['#28926e', '#537ff2', '#e99a4d', '#d75061', '#8fb2ff'];
              const statusMix = qualityStatuses
                .map((st, idx) => ({
                  name: st,
                  value: rows.filter((x) => x.status === st).length,
                  color: palette[idx % palette.length],
                }))
                .filter((x) => x.value > 0);
              return (
                <>
                  <div className="donut-center-wrap">
                    <ResponsiveContainer width="100%" height={164}>
                      <PieChart>
                        <Pie
                          data={statusMix}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={44}
                          outerRadius={66}
                          stroke="var(--surface)"
                          paddingAngle={3}
                        >
                          {statusMix.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip content={<ChartTooltip />} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="donut-center-label">
                      <strong>{rows.length}</strong>
                      <span>Lots</span>
                    </div>
                  </div>
                  <div className="legend">
                    {statusMix.map((entry) => (
                      <div key={entry.name}>
                        <i style={{ background: entry.color }} />
                        <span>{entry.name}</span>
                        <strong>{entry.value}</strong>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </Panel>
      </div>
      <Table
        filename="quality-inspections"
        rows={rows}
        controls={
          <Select
            label="Status"
            value={status}
            onChange={setStatus}
            options={options(['Pending inspections', ...qualityStatuses])}
            placeholder="All statuses"
          />
        }
        open={(q) => open(q.id)}
        columns={[
          { title: 'Inspection', value: (q) => q.number },
          {
            title: 'Purchase order',
            value: (q) => links(q).order?.number ?? '',
          },
          { title: 'Batch', value: (q) => links(q).batch?.number ?? '' },
          { title: 'Component', value: (q) => links(q).component?.name ?? '' },
          { title: 'Inspected', value: (q) => q.inspected },
          { title: 'Accepted', value: (q) => q.accepted },
          { title: 'Rejected', value: (q) => q.rejected },
          {
            title: 'Released',
            value: (q) =>
              d.releases.find((x) => x.inspectionId === q.id)?.quantity ?? 0,
          },
          {
            title: 'Status',
            value: (q) => q.status,
            render: (q) => <Status value={q.status} />,
          },
          {
            title: 'Date',
            value: (q) => q.date,
            render: (q) => dateLabel(q.date, 'dd MMM'),
          },
        ]}
      />
      <div className="dashboard-main dashboard-secondary">
        <Panel title="Defect distribution">
          <div className="operational-metrics">
            {defects.map((x) => (
              <div key={x}>
                <span>{x}</span>
                <strong>
                  {sum(
                    rows.filter((q) => q.defect === x),
                    (q) => q.rejected,
                  )}
                </strong>
              </div>
            ))}
            {!defects.length && <Empty title="No defects in this view" />}
          </div>
        </Panel>
        <Panel title="Vendor quality">
          <div className="operational-metrics">
            {d.vendors.map((v) => {
              const own = rows.filter((q) => links(q).order?.vendorId === v.id);
              return (
                own.length > 0 && (
                  <div key={v.id}>
                    <span>{v.name}</span>
                    <strong>
                      {percent(
                        sum(own, (q) => q.accepted),
                        sum(own, (q) => q.inspected),
                      )}
                      %
                    </strong>
                  </div>
                )
              );
            })}
          </div>
        </Panel>
      </div>
      {q && !editor.dialog && (
        <RecordDialog
          title={q.number}
          description={
            links(q).batch?.number + ' · ' + links(q).component?.name
          }
          close={close}
        >
          <div className="record-actions">
            <Status value={q.status} />
            {canAct(s, 'inspect') && !lock && (
              <>
                {q.status.startsWith('Inspection') &&
                  q.status !== 'Inspection In Progress' && (
                    <button
                      className="button"
                      onClick={() =>
                        act({
                          type: 'inspect',
                          record: { ...q, status: 'Inspection In Progress' },
                        })
                      }
                    >
                      Start inspection
                    </button>
                  )}
                <button
                  className="button primary"
                  onClick={() =>
                    editor.show('Record inspection result', (end) => (
                      <InspectionForm d={d} q={q} close={end} />
                    ))
                  }
                >
                  Record result
                </button>
              </>
            )}
            {(canAct(s, 'request') || canAct(s, 'inspect')) &&
              inspectable(d, q.batchId, undefined, q.id) > 0 &&
              !d.inspections.some(
                (x) =>
                  x.reinspectionOf === q.id &&
                  x.status.startsWith('Inspection'),
              ) && (
                <button
                  className="button"
                  onClick={() =>
                    act(
                      { type: 'request', batchId: q.batchId, parentId: q.id },
                      'Reinspection requested',
                    )
                  }
                >
                  Request reinspection
                </button>
              )}
            {canAct(s, 'release') &&
              ['Passed', 'Conditional Release'].includes(q.status) &&
              (d.releases.find((r) => r.inspectionId === q.id)?.quantity ?? 0) <
                q.accepted && (
                <button
                  className="button primary"
                  onClick={() =>
                    editor.show('Release for dispatch', (end) => (
                      <Form
                        fields={[
                          field(
                            'quantity',
                            'Total quantity to release',
                            'number',
                          ),
                        ]}
                        initial={{ quantity: q.accepted }}
                        onClose={end}
                        label="Release accepted units"
                        onSave={(f) =>
                          act(
                            {
                              type: 'release',
                              id: q.id,
                              quantity: Number(f.quantity),
                            },
                            'Accepted quantity released',
                          )
                        }
                      />
                    ))
                  }
                >
                  <ShieldCheck size={16} /> Release for dispatch
                </button>
              )}
          </div>
          <Details
            items={[
              ['Purchase order', links(q).order?.number],
              ['Produced', links(q).batch?.produced],
              ['Inspected', q.inspected],
              ['Accepted', q.accepted],
              ['Rejected', q.rejected],
              [
                'Pending inspection',
                inspectable(d, q.batchId, undefined, q.reinspectionOf),
              ],
              [
                'Reinspection of',
                d.inspections.find((x) => x.id === q.reinspectionOf)?.number,
              ],
              ['Defect', q.defect || '—'],
              ['Inspector', d.users.find((u) => u.id === q.inspector)?.name],
              ['Date', dateLabel(q.date)],
              ['Notes', q.notes || '—'],
            ]}
          />
          <RelatedRecords
            session={s}
            records={[
              ...(d.rawMaterials ?? [])
                .filter(
                  (lot) =>
                    rawMaterialProduction(d, lot)?.batch.id === q.batchId,
                )
                .map((lot) => ({
                  page: 'raw-materials',
                  id: lot.id,
                  label: lot.batchNo,
                })),
              ...d.batches
                .filter((batch) => batch.id === q.batchId)
                .flatMap((batch) => [
                  { page: 'production', id: batch.id, label: batch.number },
                  ...(released(d, batch.id) > 0
                    ? [
                        {
                          page: 'finished-goods',
                          id: batch.id,
                          label: 'Finished goods · ' + batch.number,
                        },
                      ]
                    : []),
                ]),
            ]}
          />
          <Documents documents={q.documents} />
          <Thread data={d} session={s} entity="quality" id={q.id} />
          <Panel title="Quality activity">
            <div className="padded">
              <History data={d} entity="quality" id={q.id} />
            </div>
          </Panel>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
export function FinishedGoods({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [status, setStatus] = useState(query.get('status') ?? '');
  const b = d.batches.find((b) => b.id === query.get('record'));
  const f = d.finished.find((f) => f.batchId === b?.id);
  const state = (id: string) =>
    dispatchAvailable(d, id) > 0
      ? 'Ready'
      : d.finished.find((f) => f.batchId === id)?.hold
        ? 'Dispatch hold'
        : allocated(d, id) > 0
          ? 'Allocated'
          : 'Pending';
  const rows = d.batches.filter((b) => {
    const { order, line } = batchLink(d, b.id);
    return (
      b.produced > 0 &&
      (!status || state(b.id) === status) &&
      (!query.get('vendor') || order?.vendorId === query.get('vendor')) &&
      (!query.get('plant') || order?.plantId === query.get('plant')) &&
      (!query.get('component') || line?.componentId === query.get('component'))
    );
  });
  return (
    <>
      <PageTitle
        title="Finished Goods Readiness"
        description="Confirm packaging, labeling, and dispatch authorization for released stock."
      />
      <Table
        rows={rows}
        filename="finished-goods"
        open={(b) => open(b.id)}
        controls={
          <Select
            label="Readiness"
            value={status}
            onChange={setStatus}
            options={options([
              'Ready',
              'Dispatch hold',
              'Allocated',
              'Pending',
            ])}
            placeholder="All statuses"
          />
        }
        columns={[
          { title: 'Batch', value: (b) => b.number },
          {
            title: 'Component',
            value: (b) => batchLink(d, b.id).component?.name ?? '',
          },
          { title: 'Produced', value: (b) => b.produced },
          { title: 'Quality approved', value: (b) => approved(d, b.id) },
          { title: 'Released', value: (b) => released(d, b.id) },
          {
            title: 'Packaging',
            value: (b) =>
              d.finished.find((f) => f.batchId === b.id)?.packed
                ? 'Confirmed'
                : 'Pending',
          },
          {
            title: 'Labeling',
            value: (b) =>
              d.finished.find((f) => f.batchId === b.id)?.labeled
                ? 'Confirmed'
                : 'Pending',
          },
          { title: 'Dispatched', value: (b) => dispatched(d, b.id) },
          { title: 'Ready quantity', value: (b) => dispatchAvailable(d, b.id) },
          {
            title: 'Status',
            value: (b) => state(b.id),
            render: (b) => <Status value={state(b.id)} />,
          },
        ]}
      />
      {b && !editor.dialog && (
        <RecordDialog
          title={b.number}
          description={batchLink(d, b.id).component?.name}
          close={close}
        >
          <div className="record-actions">
            <Status value={state(b.id)} />
            {canAct(s, 'ship') &&
              canRead(s.role, 'dispatch') &&
              dispatchAvailable(d, b.id) > 0 && (
                <Link className="button" href={`/dispatch/?batch=${b.id}`}>
                  Plan Dispatch
                </Link>
              )}
            {canAct(s, 'finish') && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show('Confirm finished goods', (end) => (
                    <Form
                      fields={[
                        selectField('packed', 'Packaging confirmed', yesNo),
                        selectField('labeled', 'Labeling confirmed', yesNo),
                        selectField('authorized', 'Dispatch authorized', yesNo),
                        field(
                          'hold',
                          'Dispatch hold reason',
                          'textarea',
                          false,
                        ),
                      ]}
                      initial={{
                        packed: f?.packed ? 'Yes' : 'No',
                        labeled: f?.labeled ? 'Yes' : 'No',
                        authorized: f?.authorized ? 'Yes' : 'No',
                        hold: f?.hold,
                      }}
                      onClose={end}
                      onSave={(r) =>
                        act({
                          type: 'finish',
                          record: {
                            batchId: b.id,
                            packed: r.packed === 'Yes',
                            labeled: r.labeled === 'Yes',
                            authorized: r.authorized === 'Yes',
                            hold: r.hold,
                          },
                        })
                      }
                    />
                  ))
                }
              >
                <CheckCircle2 size={16} /> Confirm readiness
              </button>
            )}
          </div>
          <Details
            items={[
              ['Produced', b.produced],
              ['Approved', approved(d, b.id)],
              ['Released', released(d, b.id)],
              ['Ready for dispatch', dispatchAvailable(d, b.id)],
              ['Allocated', allocated(d, b.id)],
              ['Dispatched', dispatched(d, b.id)],
              ['Packaging', f?.packed ? 'Confirmed' : 'Pending'],
              ['Labeling', f?.labeled ? 'Confirmed' : 'Pending'],
              ['Authorization', f?.authorized ? 'Authorized' : 'Pending'],
              ['Hold reason', f?.hold || '—'],
            ]}
          />
          <RelatedRecords
            session={s}
            records={[
              ...d.inspections
                .filter((inspection) => inspection.batchId === b.id)
                .map((inspection) => ({
                  page: 'quality',
                  id: inspection.id,
                  label: inspection.number,
                })),
              ...d.shipments
                .filter((shipment) =>
                  shipment.items.some((item) => item.batchId === b.id),
                )
                .map((shipment) => ({
                  page: 'shipments',
                  id: shipment.id,
                  label: shipment.number,
                })),
            ]}
          />
          <History data={d} entity="finished-goods" id={b.id} />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
