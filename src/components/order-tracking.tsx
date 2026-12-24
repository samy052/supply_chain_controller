'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Check, ChevronDown, MapPin, PackageCheck, Truck } from 'lucide-react';
import { activeDemand } from '@/lib/calculations';
import { canAct } from '@/lib/commands';
import {
  type CustomerOrder,
  type OrderStage,
  type OrderUpdate,
} from '@/lib/model';
import {
  assemblyProgress,
  isOutbound,
  nextOrderStage,
  orderHistory,
} from '@/lib/order-tracking';
import { act, dateLabel, number, Status } from './common';
import type { WorkspaceProps } from './record-tools';
import styles from './order-tracking.module.css';

type Props = Pick<WorkspaceProps, 'data' | 'session'> & {
  order: CustomerOrder;
};

const actions: Record<OrderStage, string> = {
  Confirmed: 'Confirm order',
  'In Fulfillment': 'Start fulfillment',
  'Ready for Assembly': 'Mark ready for assembly',
  'In Assembly': 'Start assembly',
  'Ready to Dispatch': 'Complete assembly',
  Dispatched: 'Dispatch order',
  'In Transit': 'Mark in transit',
  'Out for Delivery': 'Mark out for delivery',
  Delivered: 'Mark delivered',
};
const milestones = [
  { label: 'Confirmed', stages: ['Confirmed'] },
  { label: 'Fulfillment', stages: ['In Fulfillment', 'Shortage Risk'] },
  {
    label: 'Assembly',
    stages: ['Ready for Assembly', 'In Assembly', 'Ready to Dispatch'],
  },
  { label: 'Dispatched', stages: ['Dispatched'] },
  { label: 'In transit', stages: ['In Transit', 'Out for Delivery'] },
  { label: 'Delivered', stages: ['Delivered'] },
];

function when(update: OrderUpdate) {
  if (!update.date) return 'Existing record';
  return (
    dateLabel(update.date) + (update.time ? ' · ' + update.time + ' IST' : '')
  );
}

export function deliveryLabel(order: CustomerOrder) {
  const last = order.tracking?.at(-1);
  if (order.status === 'Delivered') {
    const day = order.tracking?.find(
      (entry) => entry.status === 'Delivered',
    )?.date;
    return day ? 'Delivered ' + dateLabel(day) : 'Delivered';
  }
  return last?.eta
    ? 'ETA ' + dateLabel(last.eta)
    : 'Target ' + dateLabel(order.targetDate);
}

type Mode = 'next' | 'update' | 'receipt';
function TrackingForm({
  order,
  data,
  mode,
  close,
}: Pick<Props, 'data' | 'order'> & { mode: Mode; close: () => void }) {
  const status = mode === 'next' ? nextOrderStage(order.status) : undefined;
  const dispatch = status === 'Dispatched';
  const receipt = mode === 'receipt' || status === 'Delivered';
  const last = order.tracking?.at(-1);
  const eta = last?.eta ?? order.targetDate;
  const label =
    mode === 'receipt'
      ? 'Confirm delivery'
      : status
        ? actions[status]
        : 'Post update';
  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const read = (name: string) => String(fields.get(name) ?? '').trim();
        const receivedBy = read('receivedBy');
        const ok =
          mode === 'receipt'
            ? act(
                { type: 'confirm-delivery', id: order.id, receivedBy },
                'Delivery confirmed. The administrator has been notified.',
              )
            : act(
                {
                  type: 'update-customer-order',
                  id: order.id,
                  from: order.status,
                  status,
                  note: read('note'),
                  eta: read('eta'),
                  location: read('location'),
                  carrier: read('carrier'),
                  reference: read('reference'),
                  receivedBy,
                },
                'Order tracking updated',
              );
        if (ok) close();
      }}
    >
      <strong>
        {mode === 'receipt'
          ? 'Confirm you received all products in this order'
          : status
            ? 'Next status · ' + status
            : 'Update the customer without changing the order stage'}
      </strong>
      <div className="form-grid">
        {dispatch && (
          <>
            <label className="form-field">
              Carrier
              <input name="carrier" required placeholder="Transport company" />
            </label>
            <label className="form-field">
              Tracking number
              <input
                name="reference"
                required
                placeholder="Waybill or tracking ID"
              />
            </label>
          </>
        )}
        {receipt ? (
          <label className="form-field span-2">
            Received by
            <input name="receivedBy" required placeholder="Recipient name" />
          </label>
        ) : (
          <>
            <label className="form-field">
              Expected delivery{!dispatch && ' (optional)'}
              <input
                type="date"
                name="eta"
                required={dispatch}
                min={data.day}
                defaultValue={dispatch && eta >= data.day ? eta : ''}
              />
            </label>
            {isOutbound(status ?? order.status) && (
              <label className="form-field">
                Current location
                <input name="location" placeholder="City or delivery hub" />
              </label>
            )}
          </>
        )}
        {mode !== 'receipt' && (
          <label className="form-field span-2">
            Customer-visible note
            <input
              name="note"
              maxLength={350}
              placeholder="Add progress or a reason for a delay"
            />
          </label>
        )}
      </div>
      <div className="form-actions">
        <button type="button" className="button" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="button primary">
          {label}
        </button>
      </div>
    </form>
  );
}

export function OrderTracking({ data, session, order }: Props) {
  const [mode, setMode] = useState<Mode>();
  const history = orderHistory(order);
  const latest = history.at(-1)!;
  const current = milestones.findIndex((m) => m.stages.includes(order.status));
  const next = nextOrderStage(order.status);
  const admin = canAct(session, 'update-customer-order');
  const delivered = order.status === 'Delivered';
  const confirm =
    canAct(session, 'confirm-delivery') &&
    !latest.customerConfirmed &&
    (isOutbound(order.status) || delivered);
  const assembly = admin ? assemblyProgress(data, order) : undefined;
  const waiting =
    assembly?.linked &&
    !assembly.complete &&
    (next === 'Ready to Dispatch' || next === 'Dispatched');
  const delayed =
    !delivered &&
    ((latest.eta ?? order.targetDate) < data.day ||
      (latest.eta && latest.eta > order.targetDate));
  return (
    <section className={styles.tracker} aria-label="Order tracking">
      <div className={styles.header} aria-live="polite">
        <div>
          <div className={styles.title}>
            <h3>Order tracking</h3>
            <Status value={order.status} />
          </div>
          <small>Last update · {when(latest)}</small>
        </div>
        <div className={styles.estimate}>
          <strong>{deliveryLabel(order)}</strong>
          {delayed && (
            <small className={styles.late}>
              {(latest.eta ?? order.targetDate) < data.day
                ? 'Delivery overdue'
                : 'Later than requested'}
            </small>
          )}
        </div>
      </div>
      <ol className={styles.steps}>
        {milestones.map((step, i) => (
          <li
            key={step.label}
            data-state={
              i < current || delivered
                ? 'done'
                : i === current
                  ? 'current'
                  : 'pending'
            }
            aria-current={i === current ? 'step' : undefined}
          >
            <span>
              {i < current || delivered ? <Check size={13} /> : i + 1}
            </span>
            {step.label}
          </li>
        ))}
      </ol>
      {(latest.carrier || latest.location || latest.receivedBy) && (
        <div className={styles.shipping}>
          {latest.carrier && (
            <span>
              <Truck size={15} />
              {latest.carrier} · {latest.reference}
            </span>
          )}
          {latest.location && (
            <span>
              <MapPin size={15} />
              Last reported · {latest.location}
            </span>
          )}
          {latest.receivedBy && (
            <span>
              <PackageCheck size={15} />
              Received by {latest.receivedBy}
            </span>
          )}
        </div>
      )}
      {latest.note && <p>{latest.note}</p>}
      {assembly?.linked && !delivered && (
        <p>
          {number(assembly.completed)} of {number(assembly.total)} units
          assembled.{' '}
          {waiting && 'Complete all linked product quantities before dispatch.'}
        </p>
      )}
      <details className={styles.history}>
        <summary>
          <ChevronDown size={15} />
          Tracking history ({history.length})
        </summary>
        <ol className="timeline">
          {[...history].reverse().map((update, i) => (
            <li key={history.length - i}>
              <div>
                <strong>{update.status}</strong>
                <small>{when(update)}</small>
              </div>
              <p>
                {[
                  update.note,
                  update.location,
                  update.eta &&
                    update.status !== 'Delivered' &&
                    'ETA ' + dateLabel(update.eta),
                  update.receivedBy && 'Received by ' + update.receivedBy,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </li>
          ))}
        </ol>
      </details>
      {mode ? (
        <TrackingForm
          order={order}
          data={data}
          mode={mode}
          close={() => setMode(undefined)}
        />
      ) : (
        ((admin && next) || confirm) && (
          <div className={styles.actions}>
            {admin && next && (
              <>
                {!waiting && (
                  <button
                    className="button primary"
                    onClick={() => setMode('next')}
                  >
                    {actions[next]}
                  </button>
                )}
                <button className="button" onClick={() => setMode('update')}>
                  Post update
                </button>
                {activeDemand(order) && (
                  <Link
                    className="button"
                    href={'/leads/?record=new&demand=' + order.id}
                  >
                    New lead for order
                  </Link>
                )}
                {waiting && (
                  <Link
                    className="button"
                    href={'/assembly-orders/?demand=' + order.id}
                  >
                    View assembly orders
                  </Link>
                )}
              </>
            )}
            {confirm && (
              <button
                className="button primary"
                onClick={() => setMode('receipt')}
              >
                Confirm receipt
              </button>
            )}
          </div>
        )
      )}
    </section>
  );
}
