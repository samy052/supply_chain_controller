'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Plus,
  TriangleAlert,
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
  batchLink,
  rawMaterialProduction,
  rawMaterialShortage,
  sum,
} from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type { Data, RawMaterialBatch } from '@/lib/model';
import { canRead } from '@/lib/navigation';
import { chartAxisTick, ChartTooltip } from './charts';
import {
  act,
  type Column,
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
} from './common';
import {
  History,
  nextCode,
  RecordDialog,
  RecordLink,
  type WorkspaceProps,
} from './record-tools';

const qcStatuses = ['Passed', 'Pending', 'Failed'] as const;

const shortageColumn = {
  title: 'Shortage',
  value: (lot) => `${number(rawMaterialShortage(lot))} ${lot.unit}`,
  render: (lot) => {
    const shortage = rawMaterialShortage(lot);
    return shortage > 0 ? (
      <span className="status amber">
        {number(shortage)} {lot.unit} short
      </span>
    ) : (
      <span className="status green">Covered</span>
    );
  },
} satisfies Column<RawMaterialBatch>;

const rawQuantity = (key: string, label: string) => ({
  ...field(key, label, 'number'),
  step: 0.001,
});

function RawMaterialForm({
  data,
  batchId,
  close,
}: {
  data: Data;
  batchId?: string;
  close: () => void;
}) {
  const { batch, order, line } = batchLink(data, batchId ?? '');
  const suppliers = data.vendors.filter(
    (vendor) =>
      ['Active', 'Approved'].includes(vendor.status) &&
      (!order || order.vendorId === vendor.id),
  );
  const [vendorId, setVendor] = useState(suppliers[0]?.id ?? '');
  const vendor = suppliers.find((item) => item.id === vendorId);
  const components = data.components.filter(
    (item) =>
      item.active &&
      vendor?.componentIds.includes(item.id) &&
      (!line || line.componentId === item.id),
  );
  const batchNo = nextCode(
    'RM-B-',
    (data.rawMaterials ?? []).map((lot) => ({ number: lot.batchNo })),
    401,
  );
  return (
    <Form
      fields={[
        field('materialCode', 'Material code'),
        field('materialName', 'Material name'),
        field('category', 'Category'),
        selectField('vendorId', 'Vendor factory', entities(suppliers)),
        selectField('componentId', 'Target component', entities(components)),
        selectField(
          'unit',
          'Unit',
          options(['kg', 'tonnes', 'metres', 'litres']),
        ),
        rawQuantity('required', 'Required quantity'),
        rawQuantity('procured', 'Received quantity'),
      ]}
      initial={{
        vendorId,
        componentId: line?.componentId ?? components[0]?.id,
        unit: 'kg',
      }}
      onSelect={(key, value) => {
        if (key === 'vendorId') setVendor(value);
      }}
      onClose={close}
      label="Receive material lot"
      onSave={(values) =>
        act(
          {
            type: 'raw-material',
            record: {
              id: uid(),
              batchNo,
              materialCode: values.materialCode,
              materialName: values.materialName,
              category: values.category,
              vendorId: values.vendorId,
              componentId: values.componentId,
              productionBatchId: batch?.id,
              unit: values.unit as RawMaterialBatch['unit'],
              required: Number(values.required),
              procured: Number(values.procured),
              available: 0,
              reserved: 0,
              consumed: 0,
              rejected: 0,
              qualityStatus: 'Pending',
              receivedDate: data.day,
            },
          },
          'Raw material lot received',
        )
      }
    />
  );
}

function MaterialShortages({
  lots,
  vendorName,
  open,
  suspended,
}: {
  lots: RawMaterialBatch[];
  vendorName: (id: string) => string;
  open: WorkspaceProps['open'];
  suspended: boolean;
}) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = lots.length;
  const lot = lots[index];
  const next = index + 1 < count ? index + 1 : 0;

  useEffect(() => {
    if (count < 2 || paused || suspended) return;
    const timer = window.setTimeout(() => setIndex(next), 3000);
    return () => window.clearTimeout(timer);
  }, [count, next, paused, suspended]);

  return (
    <Panel
      className="material-shortages"
      title="Raw material shortages"
      tools={
        count > 1 && (
          <div className="shortage-controls">
            <span>
              {index + 1} of {count}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Previous shortage"
              onClick={() => setIndex((index + count - 1) % count)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={paused ? 'Resume rotation' : 'Pause rotation'}
              onClick={() => setPaused((value) => !value)}
            >
              {paused ? <Play size={15} /> : <Pause size={15} />}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Next shortage"
              onClick={() => setIndex(next)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )
      }
    >
      {lot ? (
        <div className="shortage-batch" aria-live={paused ? 'polite' : 'off'}>
          <div className="shortage-material">
            <h3>{lot.materialName}</h3>
            <button
              type="button"
              className="text-link"
              onClick={() => open(lot.id)}
            >
              {lot.batchNo}
            </button>
            <span>{vendorName(lot.vendorId)}</span>
          </div>
          <div className="shortage-coverage">
            <div>
              <span>
                Received <b>{number(lot.procured)} {lot.unit}</b>
              </span>
              <span>
                Required <b>{number(lot.required)} {lot.unit}</b>
              </span>
            </div>
            <div className="shortage-bar" aria-hidden="true">
              <i style={{ width: `${(lot.procured / lot.required) * 100}%` }} />
            </div>
          </div>
          <strong>
            <TriangleAlert size={18} aria-hidden="true" />
            {number(rawMaterialShortage(lot))} {lot.unit} short
          </strong>
        </div>
      ) : (
        <p className="muted padded">No raw material shortages in this view.</p>
      )}
    </Panel>
  );
}

export function RawMaterials({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [qc, setQc] = useState(query.get('qc') ?? '');
  const productionFilter = query.get('production');

  const list = useMemo(() => d.rawMaterials ?? [], [d.rawMaterials]);
  const rows = list.filter(
    (r) =>
      (!vendor || r.vendorId === vendor) &&
      (!qc || r.qualityStatus === qc) &&
      (!productionFilter ||
        rawMaterialProduction(d, r)?.batch.id === productionFilter),
  );
  const shortages = rows.filter((lot) => rawMaterialShortage(lot) > 0);
  const selected = list.find((r) => r.id === query.get('record'));

  const production = selected ? rawMaterialProduction(d, selected) : undefined;
  const matchingBatches = selected
    ? d.batches.filter((batch) => {
        const { order, line } = batchLink(d, batch.id);
        return (
          order?.vendorId === selected.vendorId &&
          line?.componentId === selected.componentId &&
          !['Cancelled', 'Closed'].includes(order.status)
        );
      })
    : [];

  const vendorName = (id: string) =>
    d.vendors.find((v) => v.id === id)?.name ?? '—';
  const compName = (id: string) =>
    d.components.find((c) => c.id === id)?.name ?? '—';

  const showShortages = () =>
    editor.show(
      'Raw material shortages',
      (end) => (
        <Table
          filename="raw-material-shortages"
          rows={shortages}
          open={(lot) => {
            end();
            open(lot.id);
          }}
          columns={[
            { title: 'Batch no.', value: (lot) => lot.batchNo },
            shortageColumn,
            { title: 'Material', value: (lot) => lot.materialName },
            { title: 'Vendor', value: (lot) => vendorName(lot.vendorId) },
            {
              title: 'Required',
              value: (lot) => `${number(lot.required)} ${lot.unit}`,
            },
            {
              title: 'Received',
              value: (lot) => `${number(lot.procured)} ${lot.unit}`,
            },
          ]}
        />
      ),
      true,
    );

  const stockChart = rows.slice(0, 7).map((r) => ({
    name: r.materialCode,
    Available: r.qualityStatus === 'Passed' ? r.available : 0,
    Held: r.qualityStatus !== 'Passed' ? r.available : 0,
    Reserved: r.reserved,
    Consumed: r.consumed,
    Rejected: r.rejected,
  }));

  const failedCount = rows.filter((r) => r.qualityStatus === 'Failed').length;
  const qcMix = [
    {
      name: 'Passed',
      value: rows.filter((r) => r.qualityStatus === 'Passed').length,
      color: '#28926e',
    },
    {
      name: 'Pending',
      value: rows.filter((r) => r.qualityStatus === 'Pending').length,
      color: '#e99a4d',
    },
    {
      name: 'Failed',
      value: failedCount,
      color: '#d75061',
    },
  ];

  return (
    <>
      <PageTitle
        title="Raw Material Management"
        description="Track raw material receipts, shortages, quality checks, and consumption by vendor and batch."
      >
        {canAct(s, 'raw-material') && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Receive raw material', (end) => (
                <RawMaterialForm
                  data={d}
                  batchId={productionFilter ?? undefined}
                  close={end}
                />
              ))
            }
          >
            <Plus size={16} /> Add material lot
          </button>
        )}
      </PageTitle>

      <div className="summary-strip material-summary">
        <div>
          <span>Tracked batches</span>
          <strong>{number(rows.length)}</strong>
        </div>
        <div>
          <span>Available units</span>
          <strong>{number(sum(rows, (r) => r.available))}</strong>
        </div>
        <div>
          <span>Consumed units</span>
          <strong>{number(sum(rows, (r) => r.consumed))}</strong>
        </div>
        <button
          type="button"
          className="shortage-summary"
          aria-haspopup="dialog"
          disabled={!shortages.length}
          onClick={showShortages}
        >
          <span>Shortages</span>
          <strong>{number(shortages.length)}</strong>
          {shortages.length > 0 && <ChevronRight size={16} aria-hidden="true" />}
        </button>
        <div>
          <span>QC failed</span>
          <strong>{number(failedCount)}</strong>
        </div>
      </div>

      <div className="chart-grid-2">
        <Panel
          title="Raw material stock health"
          description="Available, QC-held, reserved, consumed, and rejected quantities by batch"
        >
          <div className="chart-body">
            {stockChart.length ? (
              <ResponsiveContainer width="100%" height={180}>
                <BarChart
                  data={stockChart}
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
                  <Bar dataKey="Available" stackId="rm" fill="#28926e" />
                  <Bar dataKey="Held" stackId="rm" fill="#8552d1" />
                  <Bar dataKey="Reserved" stackId="rm" fill="#e99a4d" />
                  <Bar dataKey="Consumed" stackId="rm" fill="#2b61e6" />
                  <Bar
                    dataKey="Rejected"
                    stackId="rm"
                    fill="#d75061"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No raw material batches" />
            )}
          </div>
        </Panel>

        <Panel
          title="Incoming material quality mix"
          description="Batch inspection outcomes at vendor factories"
        >
          <div className="donut-wrap">
            <div className="donut-center-wrap">
              <ResponsiveContainer width="100%" height={164}>
                <PieChart>
                  <Pie
                    data={qcMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={66}
                    stroke="var(--surface)"
                    paddingAngle={3}
                  >
                    {qcMix.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-label">
                <strong>{rows.length}</strong>
                <span>Batches</span>
              </div>
            </div>
            <div className="legend">
              {qcMix.map((entry) => (
                <div key={entry.name}>
                  <i style={{ background: entry.color }} />
                  <span>{entry.name}</span>
                  <strong>{entry.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>

      <MaterialShortages
        key={shortages.map((lot) => lot.id).join(',')}
        lots={shortages}
        vendorName={vendorName}
        open={open}
        suspended={Boolean(selected || editor.dialog)}
      />

      <div className="filter-panel">
        <Select
          label="Vendor"
          value={vendor}
          onChange={setVendor}
          options={entities(d.vendors)}
          placeholder="All vendors"
        />
        <Select
          label="Quality status"
          value={qc}
          onChange={setQc}
          options={options([...qcStatuses])}
          placeholder="All QC statuses"
        />
      </div>

      <Table
        filename="raw-materials"
        rows={rows}
        open={(r) => open(r.id)}
        columns={[
          { title: 'Batch no.', value: (r) => r.batchNo },
          { title: 'Material', value: (r) => r.materialName },
          { title: 'Vendor', value: (r) => vendorName(r.vendorId) },
          { title: 'Component', value: (r) => compName(r.componentId) },
          {
            title: 'Required',
            value: (r) => `${number(r.required)} ${r.unit}`,
          },
          shortageColumn,
          {
            title: 'Available',
            value: (r) =>
              `${number(r.qualityStatus === 'Passed' ? r.available : 0)} ${r.unit}`,
          },
          {
            title: 'Consumed',
            value: (r) => `${number(r.consumed)} ${r.unit}`,
          },
          {
            title: 'QC Status',
            value: (r) => r.qualityStatus,
            render: (r) => <Status value={r.qualityStatus} />,
          },
        ]}
      />

      {selected && !editor.dialog && (
        <RecordDialog
          title={`${selected.batchNo} · ${selected.materialName}`}
          description={`${selected.materialCode} · ${selected.category}`}
          close={close}
        >
          <Details
            items={[
              [
                'Vendor factory',
                canRead(s.role, 'vendors') ? (
                  <RecordLink page="vendors" id={selected.vendorId}>
                    {vendorName(selected.vendorId)}
                  </RecordLink>
                ) : (
                  vendorName(selected.vendorId)
                ),
              ],
              ['Target component', compName(selected.componentId)],
              [
                'Linked prod. batch',
                production ? (
                  canRead(s.role, 'production') ? (
                    <RecordLink page="production" id={production.batch.id}>
                      {production.batch.number}
                    </RecordLink>
                  ) : (
                    production.batch.number
                  )
                ) : (
                  'Unassigned'
                ),
              ],
              ['Received on', dateLabel(selected.receivedDate)],
              ['Required qty', `${number(selected.required)} ${selected.unit}`],
              ['Procured qty', `${number(selected.procured)} ${selected.unit}`],
              ['Shortage', shortageColumn.render(selected)],
              [
                selected.qualityStatus === 'Passed'
                  ? 'Available qty'
                  : 'QC-held qty',
                `${number(selected.available)} ${selected.unit}`,
              ],
              ['Reserved qty', `${number(selected.reserved)} ${selected.unit}`],
              ['Consumed qty', `${number(selected.consumed)} ${selected.unit}`],
              ['Rejected qty', `${number(selected.rejected)} ${selected.unit}`],
              [
                'Quality status',
                <Status key="qc" value={selected.qualityStatus} />,
              ],
            ]}
          />
          <div className="record-actions">
            {canAct(s, 'raw-material-link') &&
              matchingBatches.length > 0 &&
              (!production || !selected.consumed) && (
                <button
                  className="button"
                  onClick={() =>
                    editor.show('Link production batch', (end) => (
                      <Form
                        fields={[
                          selectField(
                            'batchId',
                            'Production batch',
                            matchingBatches.map((batch) =>
                              option(batch.id, batch.number),
                            ),
                          ),
                        ]}
                        initial={{ batchId: production?.batch.id }}
                        onClose={end}
                        onSave={(values) =>
                          act({
                            type: 'raw-material-link',
                            id: selected.id,
                            batchId: values.batchId,
                          })
                        }
                      />
                    ))
                  }
                >
                  Link Production Batch
                </button>
              )}
            {canAct(s, 'raw-material-quality') &&
              selected.qualityStatus !== 'Passed' && (
                <button
                  type="button"
                  className="button primary"
                  onClick={() =>
                    act({
                      type: 'raw-material-quality',
                      id: selected.id,
                      status: 'Passed',
                    })
                  }
                >
                  Approve QC
                </button>
              )}
            {canAct(s, 'raw-material-quality') &&
              selected.qualityStatus !== 'Failed' && (
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    act({
                      type: 'raw-material-quality',
                      id: selected.id,
                      status: 'Failed',
                    })
                  }
                >
                  Flag QC Fail
                </button>
              )}
            {canAct(s, 'raw-material-consume') &&
              production &&
              selected.qualityStatus === 'Passed' &&
              selected.available > 0 && (
                <button
                  type="button"
                  className="button"
                  onClick={() =>
                    editor.show('Record material consumption', (end) => (
                      <Form
                        fields={[
                          rawQuantity(
                            'quantity',
                            `Quantity consumed (${selected.unit})`,
                          ),
                        ]}
                        onClose={end}
                        onSave={(values) =>
                          act({
                            type: 'raw-material-consume',
                            id: selected.id,
                            quantity: Number(values.quantity),
                          })
                        }
                      />
                    ))
                  }
                >
                  Record Consumption
                </button>
              )}
            {production && canRead(s.role, 'quality') && (
              <Link
                className="button"
                href={`/quality/?batch=${production.batch.id}`}
              >
                Finished Component QC
              </Link>
            )}
          </div>
          <History data={d} entity="raw-materials" id={selected.id} />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
