'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, FileText, Plus, Send } from 'lucide-react';
import { age, quoteDeliveryDate, quoteTotal } from '@/lib/calculations';
import { canAct } from '@/lib/commands';
import {
  quoteUnits,
  type Data,
  type QuoteRequest,
  type VendorQuote,
} from '@/lib/model';
import { canRead, isVendor } from '@/lib/navigation';
import {
  act,
  dateLabel,
  Details,
  Empty,
  number,
  PageTitle,
  Panel,
  Table,
} from './common';
import { RecordDialog, type WorkspaceProps } from './record-tools';
import { Dialog } from './ui/dialog';

const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
});
const amount = (r: QuoteRequest) => `${number(r.quantity)} ${r.unit}`;
const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;
const plantName = (d: Data, r: QuoteRequest) =>
  d.plants.find((p) => p.id === r.plantId)?.name ?? '—';
const pending = (r: QuoteRequest, day: string) =>
  !r.quotes.length && r.required >= day;
const status = (r: QuoteRequest, day: string, vendor: boolean) => {
  if (vendor && r.quotes.length) return 'Quote sent';
  if (r.required < day) return 'Closed';
  if (vendor) return 'Awaiting your quote';
  return r.quotes.length === r.vendorIds.length
    ? 'All quotes received'
    : 'Open';
};

export function RequestQuotesButton() {
  return (
    <Link className="button primary" href="/quote-requests/?record=new">
      <Plus size={16} /> Request quotes
    </Link>
  );
}

export function QuoteInbox({
  data,
  session,
}: Pick<WorkspaceProps, 'data' | 'session'>) {
  if (!canRead(session.role, 'quote-requests')) return null;
  const vendor = isVendor(session.role);
  const requests = data.quoteRequests ?? [];
  if (!vendor && !requests.length) return null;
  const waiting = requests.filter((r) => pending(r, data.day));
  const rows = vendor
    ? [...waiting, ...requests.filter((r) => !pending(r, data.day))]
    : requests;
  return (
    <Panel
      className="quote-inbox"
      title={vendor ? 'Quote requests' : 'Vendor quotations'}
      description={
        vendor
          ? waiting.length
            ? `${waiting.length} awaiting your quote`
            : 'No requests awaiting your quote.'
          : 'Review responses to your latest requests.'
      }
      tools={
        <Link className="text-link" href="/quote-requests/">
          View all <ArrowRight size={14} />
        </Link>
      }
    >
      {rows.slice(0, 3).map((r) => {
        const action = vendor && pending(r, data.day);
        return (
          <div key={r.id} className="quote-row">
            <FileText size={18} aria-hidden="true" />
            <div>
              <strong>
                {r.material} · {amount(r)}
              </strong>
              <small>
                {r.number} · {plantName(data, r)} · Deliver by{' '}
                {dateLabel(r.required)} ({days(age(r.date, r.required))})
              </small>
            </div>
            <span>
              {vendor
                ? status(r, data.day, true)
                : `${r.quotes.length} of ${r.vendorIds.length} quotes`}
            </span>
            <Link
              className={action ? 'button primary' : 'button'}
              href={'/quote-requests/?record=' + r.id}
            >
              {action
                ? 'Create quote'
                : vendor
                  ? 'View details'
                  : 'View quotes'}
            </Link>
          </div>
        );
      })}
    </Panel>
  );
}

function DeliveryDays({ day, target }: { day: string; target?: string }) {
  const [value, setValue] = useState('');
  const delivery =
    value !== '' ? quoteDeliveryDate(day, Number(value)) : undefined;
  const late = delivery && target ? age(target, delivery) : 0;
  return (
    <label className="form-field">
      <span>
        {target
          ? 'Your delivery time (days)'
          : 'Delivery required within (days)'}
      </span>
      <input
        type="number"
        name="days"
        min="0"
        required
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. 7"
      />
      <small aria-live="polite" className={late > 0 ? 'error' : ''}>
        {delivery
          ? `${dateLabel(delivery)}${late > 0 ? ' · ' + days(late) + ' late' : ''}`
          : 'Counting from ' + dateLabel(day)}
      </small>
    </label>
  );
}

function NewRequest({
  data,
  session,
  close,
}: Pick<WorkspaceProps, 'data' | 'session' | 'close'>) {
  const [unit, setUnit] = useState<QuoteRequest['unit']>('kg');
  const plants = data.plants.filter(
    (p) => p.active && (!session.plantId || session.plantId === p.id),
  );
  return (
    <Dialog
      title="Request vendor quotes"
      description="All active and approved vendors will receive this request in their dashboard and notifications."
      onClose={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          if (
            act(
              {
                type: 'request-quotes',
                material: String(fields.get('material')),
                quantity: Number(fields.get('quantity')),
                unit,
                plantId: String(fields.get('plantId')),
                days: Number(fields.get('days')),
                specifications: String(fields.get('specifications')),
              },
              'Quote request sent to all active and approved vendors',
            )
          )
            close();
        }}
      >
        <div className="form-grid">
          <label className="form-field span-2">
            Material or item
            <input
              name="material"
              required
              placeholder="e.g. Stainless steel sheets"
            />
          </label>
          <label className="form-field">
            Quantity
            <input
              type="number"
              name="quantity"
              required
              placeholder="e.g. 500"
              min={unit === 'pieces' ? 1 : 0.001}
              step={unit === 'pieces' ? 1 : 0.001}
            />
          </label>
          <label className="form-field">
            Unit
            <select
              name="unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value as QuoteRequest['unit'])}
            >
              {quoteUnits.map((u) => (
                <option key={u}>{u}</option>
              ))}
            </select>
          </label>
          <label className="form-field quote-destination">
            Delivery plant
            <select
              name="plantId"
              required
              defaultValue={plants.length === 1 ? plants[0].id : ''}
            >
              <option value="">Choose a plant</option>
              {plants.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <DeliveryDays day={data.day} />
          <label className="form-field span-2">
            Specifications and instructions (optional)
            <textarea
              name="specifications"
              rows={3}
              placeholder="Grade, dimensions, packaging, quality requirements and delivery instructions"
            />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="button" onClick={close}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            <Send size={15} /> Send to all vendors
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function QuoteForm({
  request,
  day,
  close,
}: {
  request: QuoteRequest;
  day: string;
  close: () => void;
}) {
  const [rate, setRate] = useState('');
  const total = quoteTotal(request.quantity, Number(rate));
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        if (
          act(
            {
              type: 'submit-quote',
              id: request.id,
              unitRate: Number(rate),
              days: Number(fields.get('days')),
              terms: String(fields.get('terms')),
            },
            'Quote sent to the administrator',
          )
        )
          close();
      }}
    >
      <h3 className="quote-form-title">Your quote for {amount(request)}</h3>
      <div className="form-grid">
        <label className="form-field">
          Rate per unit (₹/{request.unit})
          <input
            name="unitRate"
            type="number"
            min="0.01"
            step="0.01"
            required
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            placeholder="0.00"
          />
        </label>
        <DeliveryDays day={day} target={request.required} />
        <label className="form-field span-2">
          Terms and notes (optional)
          <textarea
            name="terms"
            rows={3}
            placeholder="Taxes, freight, payment terms and quote validity"
          />
        </label>
      </div>
      <div className="form-actions">
        <output className="quote-total">
          Total {total > 0 ? money.format(total) : '—'}
        </output>
        <button type="button" className="button" onClick={close}>
          Cancel
        </button>
        <button type="submit" className="button primary">
          <Send size={15} /> Send quote
        </button>
      </div>
    </form>
  );
}

function QuoteComparison({
  request,
  vendor,
}: {
  request: QuoteRequest;
  vendor: boolean;
}) {
  const rows = [...request.quotes].sort(
    (a, b) => a.unitRate - b.unitRate || a.delivery.localeCompare(b.delivery),
  );
  const timing = (q: VendorQuote) => {
    const late = age(request.required, q.delivery);
    return late > 0 ? days(late) + ' late' : 'On time';
  };
  return (
    <Panel
      title={
        vendor
          ? 'Your submitted quote'
          : `Quotes received · ${rows.length} of ${request.vendorIds.length}`
      }
      description={
        !vendor && rows.length > 1
          ? 'Lowest total first. Delivery time starts on the quote date.'
          : undefined
      }
    >
      {rows.length ? (
        <div className="table-scroll">
          <table className="quote-comparison">
            <thead>
              <tr>
                <th>Vendor</th>
                <th>Rate / {request.unit}</th>
                <th>Total</th>
                <th>Delivery</th>
                <th>Terms and notes</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.vendorId}>
                  <td>
                    {q.vendorName}
                    <small className="quote-caption">
                      Sent {dateLabel(q.date)}
                    </small>
                  </td>
                  <td data-label={'Rate / ' + request.unit}>
                    {money.format(q.unitRate)}
                  </td>
                  <td data-label="Total">
                    <strong>
                      {money.format(quoteTotal(request.quantity, q.unitRate))}
                    </strong>
                  </td>
                  <td data-label="Delivery">
                    {dateLabel(q.delivery)}
                    <small className="quote-caption">
                      {days(age(q.date, q.delivery))} · {timing(q)}
                    </small>
                  </td>
                  <td className="quote-notes" data-label="Terms and notes">
                    {q.terms || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="padded muted">No quotes received.</p>
      )}
    </Panel>
  );
}

export function QuoteRequests({
  data,
  session,
  query,
  open,
  close,
}: WorkspaceProps) {
  const vendor = isVendor(session.role);
  const create = canAct(session, 'request-quotes');
  const requests = data.quoteRequests ?? [];
  const id = query.get('record');
  const selected = requests.find((r) => r.id === id);
  return (
    <>
      <PageTitle
        title="Quote Requests"
        description={
          vendor
            ? 'Review material requirements and send your price and delivery time.'
            : 'Send requirements to all active and approved vendors and compare their quotes.'
        }
      >
        {create && <RequestQuotesButton />}
      </PageTitle>
      {!requests.length ? (
        <Panel title="Requests">
          <Empty
            title="No quote requests yet"
            text={
              vendor
                ? 'New requests will also appear on your dashboard and in notifications.'
                : 'Select Request quotes to send your first material requirement.'
            }
          />
        </Panel>
      ) : (
        <Table
          rows={requests}
          filename="quote-requests"
          open={(r) => open(r.id)}
          columns={[
            { title: 'Request', value: (r) => r.number },
            { title: 'Material', value: (r) => r.material },
            { title: 'Quantity', value: amount },
            { title: 'Delivery plant', value: (r) => plantName(data, r) },
            {
              title: 'Deliver by',
              value: (r) => r.required,
              render: (r) => dateLabel(r.required),
            },
            { title: 'Status', value: (r) => status(r, data.day, vendor) },
            {
              title: vendor ? 'Your quote' : 'Responses',
              value: (r) =>
                vendor
                  ? r.quotes.length
                    ? money.format(quoteTotal(r.quantity, r.quotes[0].unitRate))
                    : '—'
                  : `${r.quotes.length} of ${r.vendorIds.length}`,
              render: (r) => (
                <button className="text-link" onClick={() => open(r.id)}>
                  {vendor
                    ? pending(r, data.day)
                      ? 'Create quote'
                      : 'View details'
                    : `${r.quotes.length} of ${r.vendorIds.length} · View quotes`}
                </button>
              ),
            },
          ]}
        />
      )}
      {id === 'new' && create && (
        <NewRequest data={data} session={session} close={close} />
      )}
      {selected && (
        <RecordDialog
          key={selected.id}
          title={selected.number + ' · ' + selected.material}
          description={
            data.manufacturer.name + ' · ' + status(selected, data.day, vendor)
          }
          close={close}
        >
          <Details
            items={[
              ['Quantity', amount(selected)],
              ['Delivery plant', plantName(data, selected)],
              ['Requested on', dateLabel(selected.date)],
              ['Delivery within', days(age(selected.date, selected.required))],
              ['Deliver by', dateLabel(selected.required)],
              ['Material', selected.material],
            ]}
          />
          {selected.specifications && (
            <div className="quote-notes">
              <strong>Specifications and instructions</strong>
              <p>{selected.specifications}</p>
            </div>
          )}
          {vendor && !selected.quotes.length ? (
            pending(selected, data.day) ? (
              <QuoteForm request={selected} day={data.day} close={close} />
            ) : (
              <p className="muted">The requested delivery date has passed.</p>
            )
          ) : (
            <QuoteComparison request={selected} vendor={vendor} />
          )}
        </RecordDialog>
      )}
    </>
  );
}
