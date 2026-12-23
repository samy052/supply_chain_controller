'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, FileText, Send } from 'lucide-react';
import {
  age,
  quotePending,
  quoteRecipients,
  quoteTotal,
} from '@/lib/calculations';
import { useRouter } from 'next/navigation';
import { canAct, uid } from '@/lib/commands';
import {
  days,
  DeliveryDays,
  NewLead,
  NewLeadButton,
  SourcingSteps,
} from './leads';
import { leadProgress, orderStage } from '@/lib/sourcing';
import {
  type Lead,
  type PurchaseOrder,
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
  money,
  number,
  PageTitle,
  Panel,
  Table,
} from './common';
import { RecordDialog, type WorkspaceProps } from './record-tools';

const amount = (r: Lead) => `${number(r.quantity)} ${r.unit}`;
const plantName = (d: Data, r: Lead) =>
  d.plants.find((p) => p.id === r.plantId)?.name ?? '—';
const status = (
  r: QuoteRequest,
  day: string,
  vendor: boolean,
  order?: PurchaseOrder,
) => {
  const stage = orderStage(r, order);
  if (stage) return stage;
  if (vendor && r.quotes.length) return 'Quote sent';
  if (r.required < day)
    return r.quotes.some((q) => q.delivery >= day) ? 'Review quotes' : 'Closed';
  if (vendor) return 'Awaiting your quote';
  return r.quotes.length === r.vendorIds.length
    ? 'All quotes received'
    : 'Open';
};

export function QuoteInbox({
  data,
  session,
}: Pick<WorkspaceProps, 'data' | 'session'>) {
  if (!canRead(session.role, 'quote-requests')) return null;
  const leads = data.leads ?? [];
  if (!leads.length) return null;
  return (
    <Panel
      className="quote-inbox"
      title="Leads & quotes"
      description="Follow your latest requirements through to purchase orders."
      tools={
        <Link className="text-link" href="/leads/">
          View all <ArrowRight size={14} />
        </Link>
      }
    >
      {leads.slice(0, 3).map((r) => {
        const { request, order, status } = leadProgress(data, r);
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
              {request && !order
                ? `${request.quotes.length} of ${request.vendorIds.length} quotes`
                : status}
            </span>
            <Link
              className="button"
              href={
                order
                  ? '/purchase-orders/?record=' + order.id
                  : request
                    ? '/quote-requests/?record=' + request.id
                    : '/leads/?record=' + r.id
              }
            >
              {order ? 'View PO' : request ? 'View quotes' : 'View lead'}
            </Link>
          </div>
        );
      })}
    </Panel>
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
  order,
  canIssue,
  data,
}: {
  request: QuoteRequest;
  vendor: boolean;
  order?: PurchaseOrder;
  canIssue: boolean;
  data: Data;
}) {
  const router = useRouter();
  const [selectedId, select] = useState<string>();
  const chosen =
    !request.ordered && canIssue
      ? request.quotes.find((q) => q.vendorId === selectedId)
      : undefined;
  const rows = [...request.quotes].sort(
    (a, b) => a.unitRate - b.unitRate || a.delivery.localeCompare(b.delivery),
  );
  const timing = (q: VendorQuote) => {
    const late = age(request.required, q.delivery);
    return late > 0 ? days(late) + ' late' : 'On time';
  };
  const action = (q: VendorQuote) => {
    if (order?.vendorId === q.vendorId) return <strong>Selected</strong>;
    if (request.ordered || !canIssue) return '—';
    if (q.delivery < data.day) return 'Date passed';
    if (!data.plants.some((p) => p.id === request.plantId && p.active))
      return 'Inactive plant';
    const supplier = quoteRecipients(data.vendors).find(
      (v) => v.id === q.vendorId,
    );
    if (!supplier) return 'Unavailable';
    if (!supplier.plantIds.includes(request.plantId)) return 'Plant unassigned';
    return (
      <button className="button" onClick={() => select(q.vendorId)}>
        Create PO
      </button>
    );
  };
  if (chosen) {
    const issue = () => {
      const id = uid();
      if (
        act(
          {
            type: 'issue-quote-order',
            id,
            requestId: request.id,
            vendorId: chosen.vendorId,
          },
          'Purchase order issued to ' + chosen.vendorName,
        )
      )
        router.push('/purchase-orders/?record=' + id);
    };
    return (
      <section className="quote-review">
        <h3>Review purchase order</h3>
        <Details
          items={[
            ['Vendor', chosen.vendorName],
            ['Selected quote', chosen.number],
            ['Delivery', dateLabel(chosen.delivery) + ' · ' + timing(chosen)],
            ['Quantity', amount(request)],
            ['Rate / ' + request.unit, money.format(chosen.unitRate)],
            [
              'Order total',
              <strong key="total">
                {money.format(quoteTotal(request.quantity, chosen.unitRate))}
              </strong>,
            ],
          ]}
        />
        {chosen.terms && (
          <div className="quote-notes">
            <strong>Terms and notes</strong>
            <p>{chosen.terms}</p>
          </div>
        )}
        <p className="muted">
          Issuing this order will close the request and notify only{' '}
          {chosen.vendorName}.
        </p>
        <div className="form-actions">
          <button className="button" onClick={() => select(undefined)}>
            Back to quotes
          </button>
          <button className="button primary" onClick={issue}>
            Issue purchase order
          </button>
        </div>
      </section>
    );
  }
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
      tools={
        order && (
          <Link
            className="button"
            href={'/purchase-orders/?record=' + order.id}
          >
            View purchase order <ArrowRight size={15} />
          </Link>
        )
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
                {!vendor && <th>Purchase order</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((q) => (
                <tr key={q.vendorId}>
                  <td>
                    {q.vendorName}
                    <small className="quote-caption">
                      {q.number} · {dateLabel(q.date)}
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
                  {!vendor && <td data-label="Purchase order">{action(q)}</td>}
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
  const create = canAct(session, 'create-lead');
  const waitingOnly = vendor && query.get('pending') === '1';
  const requests = (data.quoteRequests ?? []).filter(
    (r) => !waitingOnly || quotePending(r, data.day),
  );
  const id = query.get('record');
  const selected = requests.find((r) => r.id === id);
  const leadFor = (r: QuoteRequest) =>
    data.leads?.find((l) => l.id === r.leadId);
  const orderFor = (r: QuoteRequest) =>
    data.orders.find((p) => p.quotation?.requestId === r.id);
  const lead = selected && leadFor(selected);
  const order = selected && orderFor(selected);
  return (
    <>
      <PageTitle
        title={waitingOnly ? 'Pending Quote Requests' : 'Quote Requests'}
        description={
          vendor
            ? 'Review material requirements and send your price and delivery time.'
            : 'Compare vendor quotes for each lead and issue a purchase order for the selected offer.'
        }
      >
        {create && <NewLeadButton />}
        {waitingOnly && (
          <Link className="button" href="/quote-requests/">
            View all requests
          </Link>
        )}
      </PageTitle>
      {!requests.length ? (
        <Panel title="Requests">
          <Empty
            title={
              waitingOnly ? 'No pending requests' : 'No quote requests yet'
            }
            text={
              vendor
                ? 'New requests will also appear on your dashboard and in notifications.'
                : 'Create a lead, then request quotes from the lead details.'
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
            { title: 'Lead', value: (r) => leadFor(r)?.number ?? '—' },
            { title: 'Material', value: (r) => r.material },
            { title: 'Quantity', value: amount },
            { title: 'Delivery plant', value: (r) => plantName(data, r) },
            {
              title: 'Deliver by',
              value: (r) => r.required,
              render: (r) => dateLabel(r.required),
            },
            {
              title: 'Status',
              value: (r) => status(r, data.day, vendor, orderFor(r)),
            },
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
                    ? quotePending(r, data.day)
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
        <NewLead data={data} session={session} close={close} />
      )}
      {selected && (
        <RecordDialog
          key={selected.id}
          title={selected.number + ' · ' + selected.material}
          description={
            data.manufacturer.name +
            ' · ' +
            status(selected, data.day, vendor, order)
          }
          close={close}
        >
          {lead && (
            <SourcingSteps lead={lead} request={selected} order={order} />
          )}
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
            quotePending(selected, data.day) ? (
              <QuoteForm request={selected} day={data.day} close={close} />
            ) : (
              <p className="muted">
                {selected.ordered
                  ? 'This request is closed.'
                  : 'The requested delivery date has passed.'}
              </p>
            )
          ) : (
            <QuoteComparison
              request={selected}
              vendor={vendor}
              order={order}
              data={data}
              canIssue={canAct(session, 'issue-quote-order')}
            />
          )}
        </RecordDialog>
      )}
    </>
  );
}
