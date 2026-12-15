'use client';

import Link from 'next/link';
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
import { batchLink, rawMaterialProduction, sum } from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type { Data, RawMaterialBatch } from '@/lib/model';
import { canRead } from '@/lib/navigation';
import { chartAxisTick, ChartTooltip } from './charts';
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
} from './common';
import {
  History,
  nextCode,
  RecordDialog,
  RecordLink,
  type WorkspaceProps,
} from './record-tools';

const qcStatuses = ['Passed', 'Pending', 'Failed'] as const;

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

  const stockChart = rows.slice(0, 7).map((r) => ({
    name: r.materialCode,
    Available: r.qualityStatus === 'Passed' ? r.available : 0,
    Held: r.qualityStatus !== 'Passed' ? r.available : 0,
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

  return (
    <>
      <PageTitle
        title="Raw Material Management"
        description="Track vendor raw material procurement, batch quality inspection, consumption, and component traceability."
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
