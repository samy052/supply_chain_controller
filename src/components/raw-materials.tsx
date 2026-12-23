'use client';

import { useMemo, useState } from 'react';
import { Plus, ShoppingCart } from 'lucide-react';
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
import { toast } from 'sonner';
import { materialBalances, sum } from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type { RawMaterialBatch } from '@/lib/model';
import { isVendor } from '@/lib/navigation';
import { useTower } from '@/lib/store';
import { chartAxisTick, ChartTooltip } from './charts';
import {
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  materialAmounts,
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
  const vendorView = isVendor(s.role);
  const [vendor, setVendor] = useState(
    vendorView ? s.vendorId ?? '' : query.get('vendor') ?? '',
  );
  const [qc, setQc] = useState('');

  const list = useMemo(() => {
    const all = d.rawMaterials ?? [];
    return vendorView && s.vendorId
      ? all.filter((r) => r.vendorId === s.vendorId)
      : all;
  }, [d.rawMaterials, vendorView, s.vendorId]);

  const rows = list.filter(
    (r) =>
      (!vendor || r.vendorId === vendor) &&
      (!qc || r.qualityStatus === qc),
  );
  const selected = list.find((r) => r.id === query.get('record'));
  const balances = materialBalances(rows);

  const vendorName = (id: string) =>
    d.vendors.find((v) => v.id === id)?.name ?? '—';
  const compName = (id: string) =>
    d.components.find((c) => c.id === id)?.name ?? '—';

  const vendorAvailability = useMemo(
    () =>
      d.vendors.map((v, idx) => {
        const vRows = list.filter((r) => r.vendorId === v.id);
        const available = sum(vRows, (r) => r.available);
        const reserved = sum(vRows, (r) => r.reserved);
        const consumed = sum(vRows, (r) => r.consumed);
        const ordered = sum(
          vRows.filter((r) => r.procured === 0 && r.required > 0),
          (r) => r.required,
        );
        const shortages = vRows.filter(
          (r) =>
            (r.procured > 0 && r.procured < r.required) ||
            r.qualityStatus === 'Failed',
        ).length;
        const rateRows = vRows.filter((r) => (r.unitRate ?? 0) > 0);
        const avgRate = rateRows.length
          ? Math.round(sum(rateRows, (r) => r.unitRate ?? 0) / rateRows.length)
          : 125 + idx * 18;
        const leadRows = vRows.filter((r) => (r.leadTimeDays ?? 0) > 0);
        const leadTimeDays = leadRows.length
          ? Math.round(
              sum(leadRows, (r) => r.leadTimeDays ?? 0) / leadRows.length,
            )
          : 2 + (idx % 4);
        return {
          vendor: v,
          batches: vRows.length,
          available,
          reserved,
          consumed,
          ordered,
          shortages,
          avgRate,
          leadTimeDays,
        };
      }),
    [d.vendors, list],
  );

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

  const addBatch = (vals: Record<string, string>, isAdminOrder = false) => {
    const targetVendor =
      vendorView && s.vendorId ? s.vendorId : vals.vendorId || d.vendors[0]?.id;
    const orderQty = Math.max(1, Number(vals.required) || 100);
    const procured = isAdminOrder
      ? 0
      : Math.max(1, Number(vals.procured) || orderQty);
    const required = orderQty;
    const item: RawMaterialBatch = {
      id: uid(),
      batchNo: `${isAdminOrder ? 'RM-ORD' : 'RM-B'}-${401 + (d.rawMaterials?.length ?? 0)}`,
      materialCode:
        vals.materialCode.trim() ||
        `RM-MAT-${10 + (d.rawMaterials?.length ?? 0)}`,
      materialName: vals.materialName.trim() || 'Industrial Raw Material',
      category: vals.category.trim() || 'Metals & Alloys',
      vendorId: targetVendor,
      componentId: vals.componentId,
      productionBatchId: d.batches[0]?.id,
      unit: (vals.unit as RawMaterialBatch['unit']) || 'kg',
      required,
      procured,
      available: procured,
      reserved: 0,
      consumed: 0,
      rejected: 0,
      qualityStatus: isAdminOrder ? 'Pending' : 'Passed',
      unitRate: Math.max(1, Number(vals.unitRate) || 140),
      leadTimeDays: Math.max(1, Number(vals.leadTimeDays) || 3),
      receivedDate: d.day,
    };
    useTower.setState((state) => ({
      data: {
        ...state.data,
        rawMaterials: [item, ...(state.data.rawMaterials ?? [])],
      },
    }));
    toast.success(
      isAdminOrder
        ? `Raw material order placed for ${vendorName(targetVendor)}`
        : `Added raw material batch ${item.batchNo}`,
    );
  };

  const openBatchModal = (prefillVendorId?: string, isAdminOrder = false) => {
    const fixedVendor =
      vendorView && s.vendorId
        ? s.vendorId
        : prefillVendorId || d.vendors[0]?.id || '';
    const fields = [
      field('materialCode', 'Material code', 'text'),
      field('materialName', 'Material name', 'text'),
      field('category', 'Category', 'text'),
      ...(!vendorView
        ? [selectField('vendorId', 'Vendor factory', entities(d.vendors))]
        : []),
      selectField('componentId', 'Target component', entities(d.components)),
      selectField(
        'unit',
        'Unit',
        options(['kg', 'tonnes', 'metres', 'litres']),
      ),
      field(
        'required',
        isAdminOrder ? 'Order quantity' : 'Required quantity',
        'number',
      ),
      ...(!isAdminOrder
        ? [field('procured', 'Procured / available qty', 'number')]
        : []),
      field('unitRate', 'Rate per unit (₹)', 'number'),
      field('leadTimeDays', 'Lead time (days)', 'number'),
    ];
    editor.show(
      isAdminOrder
        ? 'Order raw material for vendor'
        : 'Add raw material batch',
      (end) => (
        <Form
          fields={fields}
          initial={{
            materialCode: `RM-MAT-${12 + (d.rawMaterials?.length ?? 0)}`,
            materialName: '',
            category: 'Ferrous Metals',
            vendorId: fixedVendor,
            componentId: d.components[0]?.id ?? '',
            unit: 'kg',
            required: '1000',
            procured: '1000',
            unitRate: '145',
            leadTimeDays: '3',
          }}
          onClose={end}
          onSave={(f) => {
            addBatch(
              isAdminOrder ? { ...f, procured: f.required } : f,
              isAdminOrder,
            );
            return true;
          }}
        />
      ),
    );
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
        description={
          vendorView && s.vendorId
            ? `${vendorName(s.vendorId)} · Manage your factory raw material stock, QC status, and production consumption.`
            : 'Monitor vendor-wise raw material availability, place replenishment orders, and track batch traceability.'
        }
      >
        {vendorView
          ? (canAct(s, 'batch') || canAct(s, 'ship')) && (
              <button
                className="button primary"
                onClick={() => openBatchModal(s.vendorId, false)}
              >
                <Plus size={16} /> Add raw material
              </button>
            )
          : canAct(s, 'order') && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="button"
                  onClick={() => openBatchModal(undefined, false)}
                >
                  <Plus size={16} /> Add batch
                </button>
                <button
                  className="button primary"
                  onClick={() => openBatchModal(vendor || undefined, true)}
                >
                  <ShoppingCart size={16} /> Order raw material
                </button>
              </div>
            )}
      </PageTitle>

      <div className="summary-strip">
        <div>
          <span>Tracked batches</span>
          <strong>{number(rows.length)}</strong>
        </div>
        <div>
          <span>{vendorView ? 'Available · QC passed' : 'Available units'}</span>
          <strong>
            {vendorView
              ? materialAmounts(balances, 'available')
              : number(sum(rows, (r) => r.available))}
          </strong>
        </div>
        {vendorView && (
          <div>
            <span>Pending or failed QC</span>
            <strong>{materialAmounts(balances, 'held')}</strong>
          </div>
        )}
        <div>
          <span>Consumed units</span>
          <strong>
            {vendorView
              ? materialAmounts(balances, 'consumed')
              : number(sum(rows, (r) => r.consumed))}
          </strong>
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

      {!vendorView && (
        <div style={{ marginBottom: 14 }}>
          <Panel
            title="Vendor raw material availability"
            description="Compare available stock per vendor factory and place raw material replenishment orders directly"
          >
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      'Vendor',
                      'City',
                      'Batches',
                      'Available',
                      'Ordered',
                      'Rate (₹/unit)',
                      'Lead Time',
                      'Consumed',
                      'Status',
                      'Action',
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {vendorAvailability.map((va) => (
                    <tr key={va.vendor.id}>
                      <td>
                        <strong>{va.vendor.name}</strong>
                      </td>
                      <td>{va.vendor.city}</td>
                      <td>{va.batches}</td>
                      <td>
                        <strong>{number(va.available)}</strong>
                      </td>
                      <td>{number(va.ordered)}</td>
                      <td>
                        <strong>₹{va.avgRate.toLocaleString('en-IN')}</strong>
                      </td>
                      <td>{va.leadTimeDays} days</td>
                      <td>{number(va.consumed)}</td>
                      <td>
                        <Status
                          value={
                            va.shortages > 0 || va.available < 500
                              ? 'At Risk'
                              : 'On Track'
                          }
                        />
                      </td>
                      <td>
                        {canAct(s, 'order') && (
                          <button
                            type="button"
                            className="button"
                            onClick={() => openBatchModal(va.vendor.id, true)}
                          >
                            <ShoppingCart size={13} /> Order material
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}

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
        {!vendorView && (
          <Select
            label="Vendor"
            value={vendor}
            onChange={setVendor}
            options={entities(d.vendors)}
            placeholder="All vendors"
          />
        )}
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
            title: 'Rate (₹)',
            value: (r) => `₹${(r.unitRate ?? 140).toLocaleString('en-IN')}/${r.unit}`,
          },
          {
            title: 'Lead time',
            value: (r) => `${r.leadTimeDays ?? 3} days`,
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
              [
                'Unit rate',
                `₹${(selected.unitRate ?? 140).toLocaleString('en-IN')} / ${selected.unit}`,
              ],
              ['Lead time', `${selected.leadTimeDays ?? 3} days`],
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
          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              marginTop: 10,
            }}
          >
            {selected.procured === 0 && selected.required > 0 && (
              <button
                type="button"
                className="button primary"
                onClick={() => {
                  updateBatch(selected.id, {
                    procured: selected.required,
                    available: selected.required,
                    qualityStatus: 'Passed',
                  });
                  toast.success(
                    `Marked ${selected.required} ${selected.unit} received into available stock`,
                  );
                }}
              >
                Mark Received ({selected.required} {selected.unit})
              </button>
            )}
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
