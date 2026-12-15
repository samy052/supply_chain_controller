'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FlaskConical, Plus, Trash2 } from 'lucide-react';
import {
  batchLink,
  customerOrderLines,
  readiness,
  type WhatIf,
} from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import type {
  AssemblyOrder,
  BillOfMaterials,
  BOMItem,
  CustomerOrder,
  Data,
} from '@/lib/model';
import { canRead, moduleLabel } from '@/lib/navigation';
import {
  act,
  dateLabel,
  entities,
  field,
  Form,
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
  nextCode,
  RecordDialog,
  RecordLink,
  Thread,
  type WorkspaceProps,
} from './record-tools';

const aStatuses = ['Planned', 'Released', 'Completed', 'Cancelled'] as const;
const finalAssemblyStatuses: readonly AssemblyOrder['status'][] = [
  'Released',
  'Completed',
];
const decisions = [
  'Request vendor follow-up',
  'Review alternative supplier',
  'Revise proposed assembly date',
  'Record shortage mitigation plan',
  'Escalate critical component risk',
];
function BomForm({
  d,
  b,
  revise,
  end,
}: {
  d: Data;
  b?: BillOfMaterials;
  revise?: boolean;
  end: () => void;
}) {
  const [items, setItems] = useState<BOMItem[]>(
    b?.items ?? [{ componentId: '', perUnit: 1, mandatory: true }],
  );
  const edit = (index: number, values: Partial<BOMItem>) =>
    setItems((old) =>
      old.map((i, j) => (index === j ? { ...i, ...values } : i)),
    );
  return (
    <Form
      fields={[
        selectField(
          'product',
          'Product',
          entities(d.products.filter((p) => p.active)),
        ),
        field('revision', 'BOM revision'),
      ]}
      initial={{
        product: b?.productId,
        revision: revise ? '' : (b?.revision ?? 'A'),
      }}
      onClose={end}
      onSave={(f) =>
        act({
          type: 'bom',
          record: {
            id: b && !revise ? b.id : uid(),
            productId: f.product,
            revision: f.revision,
            items,
          },
        })
      }
    >
      <div className="form-section">
        <div className="section-bar">
          <h3>Composition</h3>
          <button
            type="button"
            className="button"
            onClick={() =>
              setItems([
                ...items,
                { componentId: '', perUnit: 1, mandatory: true },
              ])
            }
          >
            <Plus size={15} /> Add component
          </button>
        </div>
        {items.map((i, j) => (
          <div className="inline-form bom-line" key={j}>
            <select
              required
              aria-label="BOM component"
              value={i.componentId}
              onChange={(e) => edit(j, { componentId: e.target.value })}
            >
              <option value="">Select component</option>
              {d.components
                .filter((c) => c.active)
                .map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <input
              type="number"
              min={1}
              required
              aria-label="Quantity per unit"
              value={i.perUnit || ''}
              onChange={(e) => edit(j, { perUnit: Number(e.target.value) })}
            />
            <label>
              <input
                type="checkbox"
                checked={i.mandatory}
                onChange={(e) => edit(j, { mandatory: e.target.checked })}
              />{' '}
              Mandatory
            </label>
            <button
              className="icon-button"
              type="button"
              aria-label="Remove component"
              disabled={items.length === 1}
              onClick={() => setItems(items.filter((_, index) => j !== index))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </div>
    </Form>
  );
}
export function Bom({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const b = d.boms.find((b) => b.id === query.get('record'));
  const write = canAct(s, 'bom');
  const product = (b: BillOfMaterials) =>
    d.products.find((p) => p.id === b.productId)?.name ?? '';
  return (
    <>
      <PageTitle
        title="Bill of Materials"
        description="Configure the mandatory and optional components required by each product revision."
      >
        {write && (
          <button
            className="button primary"
            onClick={() =>
              editor.show(
                'Create bill of materials',
                (end) => <BomForm d={d} end={end} />,
                true,
              )
            }
          >
            <Plus size={16} /> New BOM
          </button>
        )}
      </PageTitle>
      <Table
        filename="bill-of-materials"
        rows={d.boms}
        open={(b) => open(b.id)}
        columns={[
          { title: 'Product', value: product },
          { title: 'Revision', value: (b) => b.revision },
          { title: 'Components', value: (b) => b.items.length },
          {
            title: 'Mandatory',
            value: (b) => b.items.filter((i) => i.mandatory).length,
          },
          {
            title: 'Assembly orders',
            value: (b) => d.assemblies.filter((a) => a.bomId === b.id).length,
          },
        ]}
      />
      {b && !editor.dialog && (
        <RecordDialog
          title={product(b)}
          description={'BOM revision ' + b.revision}
          close={close}
        >
          <div className="record-actions">
            {write && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show(
                    'Create BOM revision',
                    (end) => <BomForm d={d} b={b} revise end={end} />,
                    true,
                  )
                }
              >
                New revision
              </button>
            )}
            {write && !d.assemblies.some((a) => a.bomId === b.id) && (
              <button
                className="button"
                onClick={() =>
                  editor.show(
                    'Edit bill of materials',
                    (end) => <BomForm d={d} b={b} end={end} />,
                    true,
                  )
                }
              >
                Edit BOM
              </button>
            )}
          </div>
          <Table
            filename={'bom-' + b.revision}
            rows={b.items}
            columns={[
              {
                title: 'Component',
                value: (i) =>
                  d.components.find((c) => c.id === i.componentId)?.name ?? '',
              },
              { title: 'Per finished unit', value: (i) => i.perUnit },
              {
                title: 'Mandatory',
                value: (i) => (i.mandatory ? 'Yes' : 'No'),
              },
              {
                title: 'Criticality',
                value: (i) =>
                  d.components.find((c) => c.id === i.componentId)?.critical
                    ? 'Critical'
                    : 'Standard',
              },
            ]}
          />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
function AssemblyForm({
  d,
  a,
  demand,
  end,
}: {
  d: Data;
  a?: AssemblyOrder;
  demand?: CustomerOrder;
  end: () => void;
}) {
  const product = demand ? customerOrderLines(demand)[0] : undefined;
  return (
    <Form
      fields={[
        field('number', 'Assembly order number'),
        selectField(
          'bomId',
          'Product / BOM revision',
          d.boms
            .filter((b) =>
              d.products.some((p) => p.id === b.productId && p.active),
            )
            .map((b) =>
              option(
                b.id,
                (d.products.find((p) => p.id === b.productId)?.name ?? '') +
                  ' · ' +
                  b.revision,
              ),
            ),
        ),
        selectField(
          'plantId',
          'Plant',
          entities(d.plants.filter((p) => p.active)),
        ),
        field('quantity', 'Planned units', 'number'),
        field('needBy', 'Assembly need-by date', 'date'),
        selectField(
          'priority',
          'Priority',
          options(['Normal', 'High', 'Critical']),
        ),
        selectField('status', 'Status', options(aStatuses)),
        selectField(
          'demandOrderId',
          'Source demand order',
          (d.customerOrders ?? []).map((order) =>
            option(order.id, order.number),
          ),
          false,
        ),
        field('notes', 'Notes', 'textarea', false),
      ]}
      initial={{
        number: nextCode('ASO-', d.assemblies, 1048),
        needBy: d.day,
        priority: 'Normal',
        status: 'Planned',
        ...(demand && {
          demandOrderId: demand.id,
          plantId: demand.plantId,
          needBy: demand.targetDate,
          quantity: product?.quantity,
          bomId: d.boms.find((bom) => bom.productId === product?.productId)?.id,
        }),
        ...a,
      }}
      onClose={end}
      onSave={(f) =>
        act({
          type: 'assembly',
          record: {
            id: a?.id ?? uid(),
            number: f.number,
            bomId: f.bomId,
            demandOrderId: f.demandOrderId || undefined,
            plantId: f.plantId,
            quantity: Number(f.quantity),
            needBy: f.needBy,
            priority: f.priority as AssemblyOrder['priority'],
            status: f.status as AssemblyOrder['status'],
            notes: f.notes,
            decisions: a?.decisions ?? [],
          },
        })
      }
    />
  );
}
const orderPriority = { Critical: 0, High: 1, Normal: 2 };
export function Assembly({
  data: d,
  session: s,
  query,
  open,
  close,
  page,
}: WorkspaceProps) {
  const editor = useEditor();
  const [plant, setPlant] = useState(query.get('plant') ?? '');
  const linkedDemand = d.customerOrders?.find(
    (order) => order.id === query.get('demand'),
  );
  const [status, setStatus] = useState('');
  const [what, setWhat] = useState<WhatIf>({});
  const [sim, setSim] = useState(false);
  const matrix = page === 'assembly-readiness';
  const finalAssembly = page === 'final-assembly';
  const assemblyOrders = finalAssembly
    ? d.assemblies.filter((order) =>
        finalAssemblyStatuses.includes(order.status),
      )
    : d.assemblies;
  const a = assemblyOrders.find((a) => a.id === query.get('record'));
  const selected = a ? readiness(d, a) : null;
  const projected = a ? readiness(d, a, what) : null;
  const product = (a: AssemblyOrder) =>
    d.products.find(
      (p) => p.id === d.boms.find((b) => b.id === a.bomId)?.productId,
    )?.name ?? '';
  const rows = assemblyOrders
    .filter(
      (a) =>
        (!linkedDemand || a.demandOrderId === linkedDemand.id) &&
        (!plant || a.plantId === plant) &&
        (!status || (matrix ? readiness(d, a).status : a.status) === status) &&
        (!query.get('component') ||
          d.boms
            .find((b) => b.id === a.bomId)
            ?.items.some((i) => i.componentId === query.get('component'))),
    )
    .sort(
      (a, b) =>
        orderPriority[a.priority] - orderPriority[b.priority] ||
        a.needBy.localeCompare(b.needBy) ||
        a.number.localeCompare(b.number),
    );
  const rowsWithReadiness = rows.map((a) => ({
    ...a,
    result: readiness(d, a),
  }));
  const openOrder = (id: string) => {
    setWhat({});
    setSim(false);
    open(id);
  };
  const numberField = (
    key: 'quantity' | 'onHand' | 'incoming',
    label: string,
  ) => (
    <label className="filter-label">
      {label}
      <input
        type="number"
        min={0}
        value={what[key] ?? ''}
        placeholder="Default"
        onChange={(e) =>
          setWhat({
            ...what,
            [key]: e.target.value === '' ? undefined : Number(e.target.value),
          })
        }
      />
    </label>
  );
  return (
    <>
      <PageTitle
        title={moduleLabel(page)}
        description={
          finalAssembly
            ? 'Review released and completed assembly orders by plant and status.'
            : matrix
              ? 'Find material constraints and compare current buildability with the inbound forecast.'
              : 'Set assembly demand and reserve component stock by production priority.'
        }
      >
        {finalAssembly && (
          <Link className="button" href="/assembly-orders/">
            Open Assembly Orders
          </Link>
        )}
        {!matrix && !finalAssembly && canAct(s, 'allocate-priority') && (
          <button
            className="button"
            onClick={() =>
              editor.show('Allocate stock by priority', (end) => (
                <>
                  <p className="muted">
                    Recalculate reservations for planned and released orders in
                    the current plant scope, starting with critical orders and
                    the earliest need-by dates.
                  </p>
                  <div className="form-actions">
                    <button className="button" onClick={end}>
                      Cancel
                    </button>
                    <button
                      className="button primary"
                      onClick={() => {
                        if (
                          act(
                            { type: 'allocate-priority' },
                            'Stock allocated by priority',
                          )
                        )
                          end();
                      }}
                    >
                      Allocate stock
                    </button>
                  </div>
                </>
              ))
            }
          >
            Allocate by priority
          </button>
        )}
        {!matrix && !finalAssembly && canAct(s, 'assembly') && (
          <button
            className="button primary"
            onClick={() =>
              editor.show('Create assembly order', (end) => (
                <AssemblyForm d={d} demand={linkedDemand} end={end} />
              ))
            }
          >
            <Plus size={16} /> New assembly order
          </button>
        )}
      </PageTitle>
      <div className="filter-panel">
        <Select
          label="Plant"
          value={plant}
          onChange={setPlant}
          options={entities(d.plants)}
          placeholder="All plants"
        />
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={options(
            matrix
              ? ['Ready', 'Partially Ready', 'Not Ready', 'At Risk', 'Blocked']
              : finalAssembly
                ? finalAssemblyStatuses
                : aStatuses,
          )}
          placeholder="All statuses"
        />
      </div>
      <Table
        rows={rowsWithReadiness}
        filename={page}
        open={(r) => openOrder(r.id)}
        columns={[
          { title: 'Assembly order', value: (r) => r.number },
          { title: 'Product', value: product },
          {
            title: 'Plant',
            value: (r) => d.plants.find((p) => p.id === r.plantId)?.city ?? '',
          },
          {
            title: 'Need by',
            value: (r) => r.needBy,
            render: (r) => dateLabel(r.needBy, 'dd MMM'),
          },
          {
            title: 'Priority',
            value: (r) => r.priority,
            render: (r) => <Status value={r.priority} />,
          },
          { title: 'Planned', value: (r) => r.quantity },
          { title: 'Currently buildable', value: (r) => r.result.current },
          { title: 'Projected', value: (r) => r.result.projected },
          { title: 'Blocked', value: (r) => r.result.blocked },
          {
            title: 'Readiness',
            value: (r) => r.result.rate,
            render: (r) => r.result.rate + '%',
          },
          {
            title: 'Status',
            value: (r) => (matrix ? r.result.status : r.status),
            render: (r) => (
              <Status value={matrix ? r.result.status : r.status} />
            ),
          },
        ]}
      />
      {a && selected && projected && !editor.dialog && (
        <RecordDialog
          title={a.number}
          description={
            product(a) +
            ' · ' +
            (d.plants.find((p) => p.id === a.plantId)?.city ?? '')
          }
          close={close}
        >
          <div className="record-actions">
            <Status value={finalAssembly ? a.status : selected.status} />
            {canAct(s, 'assembly') && (
              <button
                className="button"
                onClick={() =>
                  editor.show('Edit assembly order', (end) => (
                    <AssemblyForm d={d} a={a} end={end} />
                  ))
                }
              >
                Edit order
              </button>
            )}
            {canAct(s, 'reserve') && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show('Reserve component stock', (end) => (
                    <Form
                      fields={[
                        {
                          ...field(
                            'units',
                            'Assembly units to reserve',
                            'number',
                          ),
                          hint: 'Enter zero to release this order’s reservation.',
                        },
                      ]}
                      initial={{
                        units:
                          d.reservations.find((r) => r.assemblyId === a.id)
                            ?.units ?? selected.current,
                      }}
                      onClose={end}
                      onSave={(f) =>
                        act(
                          { type: 'reserve', id: a.id, units: Number(f.units) },
                          'Inventory reservation updated',
                        )
                      }
                    />
                  ))
                }
              >
                Reserve stock
              </button>
            )}
            {canAct(s, 'decision') && (
              <button
                className="button"
                onClick={() =>
                  editor.show('Record planning decision', (end) => (
                    <Form
                      fields={[
                        selectField('type', 'Decision', options(decisions)),
                        field('note', 'Planning note', 'textarea'),
                      ]}
                      onClose={end}
                      onSave={(f) =>
                        act({
                          type: 'decision',
                          id: a.id,
                          label: f.type,
                          note: f.note,
                        })
                      }
                    />
                  ))
                }
              >
                Record decision
              </button>
            )}
            <button className="button" onClick={() => setSim(!sim)}>
              <FlaskConical size={16} /> What-if analysis
            </button>
          </div>
          {canRead(s.role, 'customer-orders') &&
            (d.customerOrders ?? [])
              .filter((order) => order.id === a.demandOrderId)
              .map((order) => (
                <RecordLink key={order.id} page="customer-orders" id={order.id}>
                  {order.number}
                </RecordLink>
              ))}
          <div className="summary-strip">
            <div>
              <span>Planned</span>
              <strong>{selected.quantity}</strong>
            </div>
            <div>
              <span>Currently buildable</span>
              <strong>{selected.current}</strong>
            </div>
            <div>
              <span>Projected buildable</span>
              <strong>{selected.projected}</strong>
            </div>
            <div>
              <span>Blocked units</span>
              <strong>{selected.blocked}</strong>
            </div>
            <div>
              <span>Need by</span>
              <strong>{dateLabel(a.needBy, 'dd MMM')}</strong>
            </div>
          </div>
          <Panel
            title="Component readiness matrix"
            description="Current stock excludes other orders’ reservations. Expected supply uses the assembly need-by date."
          >
            <Table
              filename="component-readiness"
              rows={selected.rows}
              columns={[
                {
                  title: 'Component',
                  value: (r) =>
                    d.components.find((c) => c.id === r.componentId)?.name ??
                    '',
                },
                { title: 'Required', value: (r) => r.required },
                { title: 'Available', value: (r) => r.available },
                { title: 'Reserved', value: (r) => r.reserved },
                { title: 'In production', value: (r) => r.production },
                { title: 'Quality approved', value: (r) => r.approved },
                { title: 'Ready for dispatch', value: (r) => r.ready },
                { title: 'In transit', value: (r) => r.transit },
                { title: 'Due by need-by', value: (r) => r.incoming },
                { title: 'Current shortage', value: (r) => r.shortage },
                {
                  title: 'Projected shortage',
                  value: (r) => r.projectedShortage,
                },
                {
                  title: 'Risk',
                  value: (r) =>
                    r.projectedShortage > 0 && r.mandatory
                      ? 'Critical'
                      : r.shortage > 0
                        ? 'At Risk'
                        : 'Ready',
                  render: (r) => (
                    <Status
                      value={
                        r.projectedShortage > 0 && r.mandatory
                          ? 'Critical'
                          : r.shortage > 0
                            ? 'At Risk'
                            : 'Ready'
                      }
                    />
                  ),
                },
              ]}
            />
          </Panel>
          <Panel title="Supply dependencies">
            <div className="compact-list">
              {selected.rows
                .filter((r) => r.shortage > 0 && r.mandatory)
                .map((r) => {
                  const orders = d.orders.filter(
                    (p) =>
                      p.status !== 'Cancelled' &&
                      p.plantId === a.plantId &&
                      p.items.some((i) => i.componentId === r.componentId),
                  );
                  return (
                    <div key={r.componentId}>
                      <strong>
                        {d.components.find((c) => c.id === r.componentId)?.name}
                      </strong>
                      <span>
                        {r.shortage} short · {r.projectedShortage} projected
                        short
                      </span>
                      <div className="dependency-links">
                        {orders.slice(0, 4).map((p) => (
                          <RecordLink
                            key={p.id}
                            page="purchase-orders"
                            id={p.id}
                          >
                            {p.number} ·{' '}
                            {d.vendors.find((v) => v.id === p.vendorId)?.name}
                          </RecordLink>
                        ))}
                        {r.shipments.map((x) => (
                          <RecordLink
                            key={x.shipment.id}
                            page="shipments"
                            id={x.shipment.id}
                          >
                            {x.shipment.number} ·{' '}
                            {dateLabel(x.shipment.eta, 'dd MMM')}
                          </RecordLink>
                        ))}
                      </div>
                    </div>
                  );
                })}
              {!selected.rows.some((r) => r.shortage > 0 && r.mandatory) && (
                <div>No current shortages.</div>
              )}
            </div>
          </Panel>
          {sim && (
            <Panel
              title="What-if analysis"
              description="Preview a temporary change to demand, stock, or inbound dates."
            >
              <div className="filter-panel">
                {numberField('quantity', 'Planned units')}
                <label className="filter-label">
                  Assembly date
                  <input
                    type="date"
                    value={what.by ?? ''}
                    onChange={(e) => setWhat({ ...what, by: e.target.value })}
                  />
                </label>
                <Select
                  label="Component"
                  value={what.componentId ?? ''}
                  onChange={(v) => setWhat({ ...what, componentId: v })}
                  options={entities(
                    d.components.filter((c) =>
                      selected.rows.some((r) => r.componentId === c.id),
                    ),
                  )}
                  placeholder="Select component"
                />
                {numberField('onHand', 'Override available stock')}
                {numberField('incoming', 'Add hypothetical incoming')}
                <Select
                  label="Revise shipment ETA"
                  value={what.shipmentId ?? ''}
                  onChange={(v) => setWhat({ ...what, shipmentId: v })}
                  options={d.shipments
                    .filter(
                      (h) =>
                        h.plantId === a.plantId &&
                        h.items.some((i) =>
                          selected.rows.some(
                            (r) =>
                              r.componentId ===
                              batchLink(d, i.batchId).line?.componentId,
                          ),
                        ),
                    )
                    .map((h) => option(h.id, h.number))}
                  placeholder="No shipment override"
                />
                <label className="filter-label">
                  Arrival date
                  <input
                    type="date"
                    value={what.arrival ?? ''}
                    onChange={(e) =>
                      setWhat({ ...what, arrival: e.target.value })
                    }
                  />
                </label>
                <button className="button" onClick={() => setWhat({})}>
                  Clear scenario
                </button>
              </div>
              <div className="summary-strip">
                <div>
                  <span>Hypothetical on-hand buildable</span>
                  <strong>{projected.current}</strong>
                </div>
                <div>
                  <span>Hypothetical projected buildable</span>
                  <strong>{projected.projected}</strong>
                </div>
              </div>
            </Panel>
          )}
          <Panel title="Planning decisions">
            <div className="padded">
              <ol className="timeline">
                {a.decisions.map((x) => (
                  <li key={x.id}>
                    <div>
                      <strong>{x.type}</strong>
                      <small>{dateLabel(x.date)}</small>
                    </div>
                    <p>{x.note}</p>
                  </li>
                ))}
                {!a.decisions.length && (
                  <li>No planning decisions recorded.</li>
                )}
              </ol>
            </div>
          </Panel>
          <Thread data={d} session={s} entity="assembly-orders" id={a.id} />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
