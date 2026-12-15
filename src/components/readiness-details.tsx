'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, Bookmark, FlaskConical, RotateCcw } from 'lucide-react';
import {
  assemblyReadiness,
  type AssemblyReadinessResult,
  type ComponentReadiness,
  type ReadinessScenario,
  type ShortageCause,
} from '@/lib/assembly-readiness';
import { canAct } from '@/lib/commands';
import type { Data, Session } from '@/lib/model';
import {
  act,
  dateLabel,
  Empty,
  number,
  option,
  Panel,
  Select,
  Status,
} from './common';
import { receiptLines } from '@/lib/calculations';
import { RecordLink, RelatedRecords } from './record-tools';
import { Dialog } from './ui/dialog';
import styles from './assembly-readiness.module.css';

export function ReadinessProgress({
  value,
  label,
  projected = false,
}: {
  value: number;
  label: string;
  projected?: boolean;
}) {
  return (
    <div className={styles.progress}>
      <span>{label}</span>
      <strong>{value}%</strong>
      <progress
        aria-label={label}
        className={projected ? styles.forecast : undefined}
        value={value}
        max={100}
      />
    </div>
  );
}

export function MaterialDate({
  date,
  today,
}: {
  date?: string;
  today: string;
}) {
  return (
    <>
      {date === today
        ? 'Available today'
        : date
          ? dateLabel(date, 'dd MMM yyyy')
          : 'Unconfirmed'}
    </>
  );
}

function ComponentMatrix({
  rows,
  data,
}: {
  rows: ComponentReadiness[];
  data: Data;
}) {
  if (!rows.length) return <Empty title="No BOM components available" />;
  return (
    <div
      className={styles.matrixScroll}
      tabIndex={0}
      role="region"
      aria-label="Scrollable component availability matrix"
    >
      <table
        className={styles.matrix}
        aria-label="Component availability matrix"
      >
        <thead>
          <tr>
            <th scope="col">Component</th>
            <th scope="col">Demand</th>
            <th scope="col">Plant inventory</th>
            <th scope="col">Vendor pipeline</th>
            <th scope="col">Inbound</th>
            <th scope="col">Shortage</th>
            <th scope="col">Availability and risk</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.componentId}
              className={
                row.risk === 'Critical' ? styles.criticalRow : undefined
              }
            >
              <th scope="row">
                <strong>{row.component?.name ?? row.componentId}</strong>
                <small>{row.component?.code}</small>
                {!row.mandatory && <small>Optional</small>}
              </th>
              <td>
                <Quantities
                  items={[
                    [`Per finished product`, row.perUnit],
                    ['Total required', row.required],
                  ]}
                />
              </td>
              <td>
                <Quantities
                  items={[
                    [`Available inventory`, row.available],
                    ['Reserved for this order', row.reserved],
                  ]}
                />
              </td>
              <td>
                <Quantities
                  items={[
                    [`In production`, row.production],
                    ['Quality approved', row.approved],
                    ['Ready for dispatch', row.ready],
                  ]}
                />
              </td>
              <td>
                <Quantities
                  items={[
                    [`In transit`, row.transit],
                    ['Incoming by need-by', row.incoming],
                  ]}
                />
              </td>
              <td>
                <Quantities
                  items={[
                    [`Current shortage`, row.shortage],
                    ['Projected shortage', row.projectedShortage],
                  ]}
                />
              </td>
              <td>
                <Status value={row.risk} />
                <small>
                  <MaterialDate date={row.expected} today={data.day} />
                </small>
                <small>
                  {row.vendors
                    .map(
                      (id) =>
                        data.vendors.find((vendor) => vendor.id === id)?.name ??
                        id,
                    )
                    .join(', ') || 'Vendor unassigned'}
                </small>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Quantities({ items }: { items: [string, number][] }) {
  return (
    <dl className={styles.quantities}>
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{number(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function CauseLinks({ cause, data }: { cause: ShortageCause; data: Data }) {
  const sources = [
    {
      id: cause.vendorId,
      page: 'vendors',
      label: data.vendors.find((item) => item.id === cause.vendorId)?.name,
    },
    {
      id: cause.orderId,
      page: 'purchase-orders',
      label: data.orders.find((item) => item.id === cause.orderId)?.number,
    },
    {
      id: cause.batchId,
      page: 'production',
      label: data.batches.find((item) => item.id === cause.batchId)?.number,
    },
    {
      id: cause.qualityId,
      page: 'quality',
      label: data.inspections.find((item) => item.id === cause.qualityId)
        ?.number,
    },
    {
      id: cause.shipmentId,
      page: 'shipments',
      label: data.shipments.find((item) => item.id === cause.shipmentId)
        ?.number,
    },
  ];
  return (
    <div className={styles.links}>
      {sources.map(
        ({ id, page, label }) =>
          id && (
            <RecordLink key={`${page}/${id}`} id={id} page={page}>
              {label ?? id}
            </RecordLink>
          ),
      )}
    </div>
  );
}

function Recommendations({
  row,
  data,
  canSave,
}: {
  row: AssemblyReadinessResult;
  data: Data;
  canSave: boolean;
}) {
  const recommendations = new Map<string, { title: string; note: string }>();
  const add = (title: string, note: string) =>
    recommendations.set(`${title}/${note}`, { title, note });
  for (const component of row.blockers) {
    const name = component.component?.name ?? component.componentId;
    for (const cause of component.causes) {
      if (!cause.action) continue;
      const vendor = data.vendors.find(
        (record) => record.id === cause.vendorId,
      )?.name;
      const record =
        data.shipments.find((item) => item.id === cause.shipmentId)?.number ??
        data.batches.find((item) => item.id === cause.batchId)?.number;
      add(
        cause.action,
        `${[name, vendor, record].filter(Boolean).join(' · ')}. ${cause.reason}`,
      );
    }
    if (component.projectedShortage > 0 && component.vendors.length <= 1)
      add(
        'Review alternative supplier',
        `${name} has ${number(component.projectedShortage)} units uncovered by ${dateLabel(row.order.needBy)}.`,
      );
    if (component.risk === 'Critical')
      add(
        'Escalate critical shortage',
        `${name} affects ${number(component.affected)} assembly units, with ${number(component.projectedShortage)} component units uncovered by ${dateLabel(row.order.needBy)}.`,
      );
  }
  if (row.missingBom)
    add(
      'Review missing BOM components',
      `Review the BOM assigned to ${row.order.number} before releasing assembly.`,
    );
  return (
    <Panel
      title="Recommended corrective actions"
      description="Each follow-up is saved to the assembly order’s planning decisions."
    >
      {recommendations.size ? (
        <ul className={styles.actions}>
          {[...recommendations.values()].map(({ title, note }) => {
            const saved = row.order.decisions.some(
              (decision) => decision.type === title && decision.note === note,
            );
            return (
              <li key={`${title}/${note}`}>
                <div>
                  <strong>{title}</strong>
                  <p>{note}</p>
                </div>
                {canSave && (
                  <button
                    className="button"
                    disabled={saved}
                    onClick={() =>
                      act(
                        {
                          type: 'decision',
                          id: row.order.id,
                          label: title,
                          note,
                        },
                        'Follow-up recorded',
                      )
                    }
                  >
                    {saved ? 'Recorded' : 'Record follow-up'}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty title="No corrective actions needed" />
      )}
    </Panel>
  );
}

const blankScenario = {} as Omit<ReadinessScenario, 'orderId'>;

function WhatIf({
  result,
  data,
  canSave,
}: {
  result: AssemblyReadinessResult;
  data: Data;
  canSave: boolean;
}) {
  const [inputs, setInputs] = useState(blankScenario);
  const [note, setNote] = useState('');
  const [lastSaved, setLastSaved] = useState('');
  const { order, components } = result;
  const componentId =
    inputs.componentId ??
    components.find((item) => item.mandatory)?.componentId ??
    components[0]?.componentId;
  const component = components.find((item) => item.componentId === componentId);
  const shipments = [
    ...new Map(
      components
        .flatMap((item) => item.shipments)
        .map((shipment) => [shipment.id, shipment]),
    ).values(),
  ];
  const chosenShipment = shipments.find(
    (shipment) => shipment.id === inputs.shipmentId,
  );
  const arrival = inputs.arrival || data.day;
  const eta = chosenShipment ? inputs.eta || chosenShipment.eta : undefined;
  const active = Boolean(
    (inputs.quantity !== undefined && inputs.quantity !== order.quantity) ||
      (inputs.needBy && inputs.needBy !== order.needBy) ||
      (component && (inputs.extraStock || inputs.extraIncoming)) ||
      (chosenShipment && eta !== chosenShipment.eta),
  );
  const scenario = useMemo(
    () =>
      active
        ? (assemblyReadiness(data, {
            ...inputs,
            orderId: order.id,
            componentId,
            arrival,
            shipmentId: chosenShipment?.id,
            eta,
          }).find((row) => row.order.id === order.id) ?? result)
        : result,
    [
      active,
      data,
      inputs,
      order.id,
      componentId,
      arrival,
      chosenShipment?.id,
      eta,
      result,
    ],
  );
  const setField = <K extends keyof Omit<ReadinessScenario, 'orderId'>>(
    key: K,
    value: ReadinessScenario[K],
  ) => setInputs((old) => ({ ...old, [key]: value }));
  const qty = (
    key: 'quantity' | 'extraStock' | 'extraIncoming',
    title: string,
    min: number,
    fallback: number,
    disabled = false,
  ) => (
    <label className="filter-label">
      {title}
      <input
        type="number"
        min={min}
        step={1}
        value={inputs[key] ?? ''}
        placeholder={String(fallback)}
        disabled={disabled}
        onChange={(event) => {
          const value = event.target.valueAsNumber;
          setField(
            key,
            Number.isSafeInteger(value) && value >= min ? value : undefined,
          );
        }}
      />
    </label>
  );
  const reset = () => {
    setInputs(blankScenario);
    setNote('');
    setLastSaved('');
  };
  const decisionNote = [
    `${number(scenario.order.quantity)} planned units, need by ${dateLabel(scenario.order.needBy)}.`,
    component && inputs.extraStock
      ? `${component.component?.code ?? component.componentId} +${number(inputs.extraStock)} on hand.`
      : '',
    component && inputs.extraIncoming
      ? `${component.component?.code ?? component.componentId} +${number(inputs.extraIncoming)} inbound on ${dateLabel(arrival)}.`
      : '',
    chosenShipment && eta !== chosenShipment.eta
      ? `${chosenShipment.number} ETA revised to ${dateLabel(eta)}.`
      : '',
    `${number(scenario.current)} currently buildable, ${number(scenario.projected)} projected, ${number(scenario.blocked)} blocked. Readiness ${scenario.rate}% current and ${scenario.projectedRate}% projected.`,
    ...scenario.blockers.map(
      (item) =>
        `${item.component?.code ?? item.componentId} shortage ${number(item.shortage)} current, ${number(item.projectedShortage)} projected.`,
    ),
    note.trim(),
  ]
    .filter(Boolean)
    .join(' ');
  const compare = [
    ['Currently buildable', number(result.current), number(scenario.current)],
    [
      'Projected buildable',
      number(result.projected),
      number(scenario.projected),
    ],
    ['Blocked units', number(result.blocked), number(scenario.blocked)],
    ['Current readiness', `${result.rate}%`, `${scenario.rate}%`],
    [
      'Projected readiness',
      `${result.projectedRate}%`,
      `${scenario.projectedRate}%`,
    ],
  ];
  return (
    <Panel
      title="What-if analysis"
      description="Test a planning scenario against the live forecast. Saving records the scenario on the order."
      tools={<FlaskConical size={18} />}
    >
      <div className={styles.detailBody}>
        <div className={styles.simFields}>
          {qty('quantity', 'Simulated planned units', 1, order.quantity)}
          <label className="filter-label">
            Simulated assembly date
            <input
              type="date"
              value={inputs.needBy ?? order.needBy}
              onChange={(event) =>
                setField('needBy', event.target.value || undefined)
              }
            />
          </label>
          {components.length > 0 && (
            <Select
              label="Simulation component"
              value={componentId ?? ''}
              onChange={(id) =>
                setInputs((old) => ({
                  ...old,
                  componentId: id,
                  extraStock: undefined,
                  extraIncoming: undefined,
                  arrival: undefined,
                }))
              }
              options={components.map((item) =>
                option(
                  item.componentId,
                  item.component?.name ?? item.componentId,
                ),
              )}
            />
          )}
          {qty('extraStock', 'Additional on-hand units', 0, 0, !component)}
          {qty(
            'extraIncoming',
            'Hypothetical incoming units',
            0,
            0,
            !component,
          )}
          <label className="filter-label">
            Hypothetical arrival
            <input
              type="date"
              min={data.day}
              value={arrival}
              disabled={!component}
              onChange={(event) =>
                setField(
                  'arrival',
                  event.target.value >= data.day
                    ? event.target.value
                    : undefined,
                )
              }
            />
          </label>
          <Select
            label="Shipment to revise"
            value={chosenShipment?.id ?? ''}
            onChange={(id) =>
              setInputs((old) => ({
                ...old,
                shipmentId: id || undefined,
                eta: undefined,
              }))
            }
            options={shipments.map((shipment) =>
              option(shipment.id, shipment.number),
            )}
            placeholder="Select shipment"
          />
          <label className="filter-label">
            Revised shipment ETA
            <input
              type="date"
              min={data.day}
              value={eta ?? ''}
              disabled={!chosenShipment}
              onChange={(event) =>
                setField(
                  'eta',
                  event.target.value >= data.day
                    ? event.target.value
                    : undefined,
                )
              }
            />
          </label>
        </div>
        <div
          className={styles.simMetrics}
          aria-live="polite"
          aria-atomic="true"
        >
          {compare.map(([label, baseline, preview]) => (
            <div key={label}>
              <small>{label}</small>
              <strong>{preview}</strong>
              {active && <small>Live plan {baseline}</small>}
            </div>
          ))}
        </div>
        {scenario.components.some(
          (item) =>
            item.shortage ||
            result.blockers.some((old) => old.componentId === item.componentId),
        ) && (
          <div className={styles.matrixScroll}>
            <table
              className={styles.simTable}
              aria-label="Simulated component shortages"
            >
              <thead>
                <tr>
                  <th scope="col">Component</th>
                  <th scope="col">Current shortage</th>
                  <th scope="col">Projected shortage</th>
                </tr>
              </thead>
              <tbody>
                {scenario.components
                  .filter(
                    (item) =>
                      item.shortage ||
                      result.blockers.some(
                        (old) => old.componentId === item.componentId,
                      ),
                  )
                  .map((item) => (
                    <tr key={item.componentId}>
                      <th scope="row">
                        {item.component?.name ?? item.componentId}
                      </th>
                      <td>{number(item.shortage)}</td>
                      <td>{number(item.projectedShortage)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
        {canSave && (
          <label className="filter-label">
            Planning note
            <textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Optional context for this decision"
            />
          </label>
        )}
        <div className="record-actions">
          <button
            className="button"
            onClick={reset}
            disabled={!Object.keys(inputs).length && !note}
          >
            <RotateCcw size={15} /> Reset Simulation
          </button>
          {canSave && (
            <button
              className="button primary"
              disabled={(!active && !note.trim()) || lastSaved === decisionNote}
              onClick={() => {
                if (
                  act(
                    {
                      type: 'decision',
                      id: order.id,
                      label: 'Assembly readiness simulation',
                      note: decisionNote,
                    },
                    'Planning decision saved',
                  )
                )
                  setLastSaved(decisionNote);
              }}
            >
              <Bookmark size={15} /> Save Planning Decision
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}

export function ReadinessDetails({
  result,
  data,
  session,
  close,
  product,
  plant,
}: {
  result: AssemblyReadinessResult;
  data: Data;
  session: Session;
  close: () => void;
  product: string;
  plant: string;
}) {
  const { order, blockers } = result;
  const canSave = canAct(session, 'decision');
  return (
    <Dialog
      drawer
      title={`Readiness for ${order.number}`}
      description={`${product} · ${plant}`}
      onClose={close}
    >
      <div className="record-actions">
        <Status value={result.status} />
        <Status value={result.risk} />
        <span className="muted">
          {order.status} · {order.priority} priority · Need by{' '}
          {dateLabel(order.needBy)}
        </span>
      </div>
      <div className={styles.simMetrics}>
        {[
          ['Planned units', number(order.quantity)],
          ['Currently buildable', number(result.current)],
          ['Projected buildable', number(result.projected)],
          ['Blocked units', number(result.blocked)],
          ['Current readiness', `${result.rate}%`],
          ['Projected readiness', `${result.projectedRate}%`],
        ].map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <strong>{value}</strong>
          </div>
        ))}
      </div>
      <RelatedRecords
        session={session}
        records={[
          ...(data.customerOrders ?? [])
            .filter((demand) => demand.id === order.demandOrderId)
            .map((demand) => ({
              page: 'customer-orders',
              id: demand.id,
              label: demand.number,
            })),
          ...data.boms
            .filter((bom) => bom.id === order.bomId)
            .map((bom) => ({
              page: 'bom',
              id: bom.id,
              label: 'BOM revision ' + bom.revision,
            })),
          ...receiptLines(data)
            .filter(
              (row) =>
                row.usable > 0 &&
                row.shipment.plantId === order.plantId &&
                result.components.some(
                  (item) =>
                    item.mandatory &&
                    item.componentId === row.line?.componentId,
                ),
            )
            .map((row) => ({
              page: 'goods-receipts',
              id: row.receipt.id,
              label: row.receipt.number,
            })),
        ]}
      />
      <Panel
        title="Component availability matrix"
        description="Available stock includes this order’s reservation. Vendor stages show distinct quantities. Due-by inbound is the forecast allocated to this order."
      >
        <ComponentMatrix rows={result.components} data={data} />
      </Panel>
      <Panel
        title="Root cause and impact"
        description="Assembly impact is shown per component. The same assembly unit can be affected by several components."
      >
        {result.missingBom ? (
          <Empty
            title="Missing mandatory BOM components"
            text="Review the BOM assigned to the assembly order."
          />
        ) : blockers.length ? (
          <div className={styles.causes}>
            {blockers.map((component) => (
              <article key={component.componentId}>
                <div className={styles.causeHeading}>
                  <span className="exception-mark">
                    <AlertTriangle size={15} />
                  </span>
                  <div>
                    <strong>
                      {component.component?.name ?? component.componentId}
                    </strong>
                    <p>
                      {number(component.affected)} assembly units affected ·{' '}
                      <MaterialDate
                        date={component.expected}
                        today={data.day}
                      />
                    </p>
                  </div>
                  <Status value={component.risk} />
                </div>
                <ul>
                  {component.causes.map((cause, index) => (
                    <li key={index}>
                      <strong>{cause.type}</strong>
                      <p>
                        {cause.reason}{' '}
                        {cause.date && `Recorded ETA ${dateLabel(cause.date)}.`}
                      </p>
                      <CauseLinks cause={cause} data={data} />
                    </li>
                  ))}
                </ul>
                {(component.orders.length > 0 ||
                  component.shipments.length > 0) && (
                  <div className={styles.related}>
                    <small>Related supply records</small>
                    {component.orders.map((po) => (
                      <CauseLinks
                        key={po.id}
                        cause={{
                          type: '',
                          reason: '',
                          orderId: po.id,
                          vendorId: po.vendorId,
                        }}
                        data={data}
                      />
                    ))}
                    {component.batches.map((batch) => (
                      <CauseLinks
                        key={batch.id}
                        cause={{ type: '', reason: '', batchId: batch.id }}
                        data={data}
                      />
                    ))}
                    {component.shipments.map((shipment) => (
                      <CauseLinks
                        key={shipment.id}
                        cause={{
                          type: '',
                          reason: '',
                          shipmentId: shipment.id,
                        }}
                        data={data}
                      />
                    ))}
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty title="No blocking components" />
        )}
      </Panel>
      <WhatIf result={result} data={data} canSave={canSave} />
      <Recommendations row={result} data={data} canSave={canSave} />
      <Panel title="Planning decisions">
        {order.decisions.length ? (
          <ol className={styles.actions}>
            {[...order.decisions].reverse().map((decision) => (
              <li key={decision.id}>
                <div>
                  <strong>{decision.type}</strong>
                  <p>{decision.note}</p>
                </div>
                <small>{dateLabel(decision.date, 'dd MMM yyyy')}</small>
              </li>
            ))}
          </ol>
        ) : (
          <Empty title="No planning decisions recorded" />
        )}
      </Panel>
    </Dialog>
  );
}
