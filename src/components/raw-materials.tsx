'use client';

import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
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
import { sum } from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type { RawMaterialBatch } from '@/lib/model';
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
import { RecordDialog, RecordLink, type WorkspaceProps } from './record-tools';

const qcStatuses = ['Passed', 'Pending', 'Failed'] as const;

export function RawMaterials({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [qc, setQc] = useState('');

  const list = useMemo(() => d.rawMaterials ?? [], [d.rawMaterials]);
  const rows = list.filter(
    (r) => (!vendor || r.vendorId === vendor) && (!qc || r.qualityStatus === qc),
  );
  const selected = list.find((r) => r.id === query.get('record'));

  const vendorName = (id: string) =>
    d.vendors.find((v) => v.id === id)?.name ?? '—';
  const compName = (id: string) =>
    d.components.find((c) => c.id === id)?.name ?? '—';

  const stockChart = rows.slice(0, 7).map((r) => ({
    name: r.materialCode,
    Available: r.available,
    Reserved: r.reserved,
    Consumed: r.consumed,
    Rejected: r.rejected,
  }));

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
      value: rows.filter((r) => r.qualityStatus === 'Failed').length,
      color: '#d75061',
    },
  ];

  const addBatch = (vals: Record<string, string>) => {
    const procured = Math.max(1, Number(vals.procured) || 100);
    const required = Math.max(1, Number(vals.required) || procured);
    const item: RawMaterialBatch = {
      id: uid(),
      batchNo: `RM-B-${401 + list.length}`,
      materialCode: vals.materialCode.trim() || `RM-MAT-${10 + list.length}`,
      materialName: vals.materialName.trim() || 'Industrial Raw Material',
      category: vals.category.trim() || 'Metals & Alloys',
      vendorId: vals.vendorId,
      componentId: vals.componentId,
      productionBatchId: d.batches[0]?.id,
      unit: (vals.unit as RawMaterialBatch['unit']) || 'kg',
      required,
      procured,
      available: procured,
      reserved: 0,
      consumed: 0,
      rejected: 0,
      qualityStatus: 'Pending',
      receivedDate: d.day,
    };
    useTower.setState((state) => ({
      data: {
        ...state.data,
        rawMaterials: [item, ...(state.data.rawMaterials ?? [])],
      },
    }));
  };

  const updateBatch = (id: string, patch: Partial<RawMaterialBatch>) => {
    useTower.setState((state) => ({
      data: {
        ...state.data,
        rawMaterials: (state.data.rawMaterials ?? []).map((item) =>
          item.id === id ? { ...item, ...patch } : item,
        ),
      },
    }));
  };

  return (
    <>
      <PageTitle
        title="Raw Material Management"
        description="Track vendor raw material procurement, batch quality inspection, consumption, and component traceability."
      >
        {(canAct(s, 'batch') || canAct(s, 'order')) && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Add raw material batch', (end) => (
                <Form
                  fields={[
                    field('materialCode', 'Material code', 'text'),
                    field('materialName', 'Material name', 'text'),
                    field('category', 'Category', 'text'),
                    selectField('vendorId', 'Vendor factory', entities(d.vendors)),
                    selectField(
                      'componentId',
                      'Target component',
                      entities(d.components),
                    ),
                    selectField(
                      'unit',
                      'Unit',
                      options(['kg', 'tonnes', 'metres', 'litres']),
                    ),
                    field('required', 'Required quantity', 'number'),
                    field('procured', 'Procured / received qty', 'number'),
                  ]}
                  initial={{
                    materialCode: `RM-MAT-${12 + list.length}`,
                    materialName: '',
                    category: 'Ferrous Metals',
                    vendorId: d.vendors[0]?.id ?? '',
                    componentId: d.components[0]?.id ?? '',
                    unit: 'kg',
                    required: '1000',
                    procured: '1000',
                  }}
                  onClose={end}
                  onSave={(f) => {
                    addBatch(f);
                    return true;
                  }}
                />
              ))
            }
          >
            <Plus size={16} /> Add material batch
          </button>
        )}
      </PageTitle>

      <div className="summary-strip">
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
        <div>
          <span>Shortage / QC failed</span>
          <strong>
            {number(
              rows.filter(
                (r) => r.procured < r.required || r.qualityStatus === 'Failed',
              ).length,
            )}
          </strong>
        </div>
      </div>

      <div className="chart-grid-2">
        <Panel
          title="Raw material stock health"
          description="Available, reserved, consumed, and rejected quantities by batch"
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
          {
            title: 'Available',
            value: (r) => `${number(r.available)} ${r.unit}`,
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
          {
            title: 'Shortage',
            value: (r) => (r.procured < r.required ? 'Shortage' : 'Covered'),
            render: (r) => (
              <Status
                value={r.procured < r.required ? 'At Risk' : 'On Track'}
              />
            ),
          },
        ]}
      />

      {selected && (
        <RecordDialog
          title={`${selected.batchNo} · ${selected.materialName}`}
          description={`${selected.materialCode} · ${selected.category}`}
          close={close}
        >
          <Details
            items={[
              ['Vendor factory', vendorName(selected.vendorId)],
              ['Target component', compName(selected.componentId)],
              [
                'Linked prod. batch',
                selected.productionBatchId ? (
                  <RecordLink
                    key="pb"
                    page="production"
                    id={selected.productionBatchId}
                  >
                    {d.batches.find((b) => b.id === selected.productionBatchId)
                      ?.number ?? selected.productionBatchId}
                  </RecordLink>
                ) : (
                  '—'
                ),
              ],
              ['Received on', dateLabel(selected.receivedDate)],
              ['Required qty', `${number(selected.required)} ${selected.unit}`],
              ['Procured qty', `${number(selected.procured)} ${selected.unit}`],
              ['Available qty', `${number(selected.available)} ${selected.unit}`],
              ['Reserved qty', `${number(selected.reserved)} ${selected.unit}`],
              ['Consumed qty', `${number(selected.consumed)} ${selected.unit}`],
              ['Rejected qty', `${number(selected.rejected)} ${selected.unit}`],
              [
                'Quality status',
                <Status key="qc" value={selected.qualityStatus} />,
              ],
            ]}
          />
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
            <button
              type="button"
              className="button primary"
              onClick={() =>
                updateBatch(selected.id, { qualityStatus: 'Passed' })
              }
            >
              Approve QC
            </button>
            <button
              type="button"
              className="button"
              onClick={() =>
                updateBatch(selected.id, { qualityStatus: 'Failed' })
              }
            >
              Flag QC Fail
            </button>
            {selected.available >= 50 && (
              <button
                type="button"
                className="button"
                onClick={() =>
                  updateBatch(selected.id, {
                    available: selected.available - 50,
                    consumed: selected.consumed + 50,
                  })
                }
              >
                Consume 50 {selected.unit}
              </button>
            )}
          </div>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
