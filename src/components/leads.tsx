'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, Plus, Send } from 'lucide-react';
import { age, quoteDeliveryDate } from '@/lib/calculations';
import { canAct, uid } from '@/lib/commands';
import {
  quoteUnits,
  type CustomerOrder,
  type Lead,
  type QuoteRequest,
  type PurchaseOrder,
} from '@/lib/model';
import { leadProgress } from '@/lib/sourcing';
import {
  act,
  dateLabel,
  Details,
  Empty,
  number,
  PageTitle,
  Panel,
  Status,
  Table,
} from './common';
import { RecordDialog, type WorkspaceProps } from './record-tools';
import { Dialog } from './ui/dialog';

export const days = (count: number) => `${count} day${count === 1 ? '' : 's'}`;

export function NewLeadButton() {
  return (
    <Link className="button primary" href="/leads/?record=new">
      <Plus size={16} /> New lead
    </Link>
  );
}

export function DeliveryDays({
  day,
  target,
  initialDays,
}: {
  day: string;
  target?: string;
  initialDays?: number;
}) {
  const [value, setValue] = useState(initialDays?.toString() ?? '');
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

export function NewLead({
  data,
  session,
  close,
  demand,
}: Pick<WorkspaceProps, 'data' | 'session' | 'close'> & {
  demand?: CustomerOrder;
}) {
  const router = useRouter();
  const [unit, setUnit] = useState<QuoteRequest['unit']>('kg');
  const plants = data.plants.filter(
    (p) =>
      p.active &&
      (!session.plantId || session.plantId === p.id) &&
      (!demand || demand.plantId === p.id),
  );
  return (
    <Dialog
      title="New lead"
      description={
        demand
          ? 'Materials for ' + demand.number + ' · ' + demand.customer
          : 'Save the material requirement first. You can review it before requesting vendor quotes.'
      }
      onClose={close}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          const id = uid();
          if (
            act(
              {
                type: 'create-lead',
                id,
                demandOrderId: demand?.id,
                material: String(fields.get('material')),
                quantity: Number(fields.get('quantity')),
                unit,
                plantId: String(fields.get('plantId')),
                days: Number(fields.get('days')),
                specifications: String(fields.get('specifications')),
              },
              'Lead saved. Review it before requesting quotes.',
            )
          )
            router.replace('/leads/?record=' + id);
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
          <DeliveryDays
            day={data.day}
            initialDays={
              demand ? Math.max(0, age(data.day, demand.targetDate)) : undefined
            }
          />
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
            Save lead
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function SourcingSteps({
  lead,
  request,
  order,
}: {
  lead: Lead;
  request?: QuoteRequest;
  order?: PurchaseOrder;
}) {
  const steps = [
    { label: 'Lead', page: 'leads', id: lead.id, value: lead.number },
    {
      label: 'Quote',
      page: 'quote-requests',
      id: request?.id,
      value:
        order?.quotation?.quoteNumber ??
        (request?.quotes.length === 1
          ? request.quotes[0].number
          : request?.number),
    },
    {
      label: 'Purchase order',
      page: 'purchase-orders',
      id: order?.id,
      value: order?.number,
    },
  ];
  return (
    <nav aria-label="Lead to purchase order" className="sourcing-steps">
      {steps.map((step, i) => (
        <div key={step.page}>
          <strong>
            {i + 1}. {step.label}
          </strong>
          {step.id ? (
            <Link
              className="text-link"
              href={'/' + step.page + '/?record=' + step.id}
            >
              {step.value}
            </Link>
          ) : (
            <span>{request?.ordered ? 'Closed' : 'Pending'}</span>
          )}
        </div>
      ))}
    </nav>
  );
}

export function Leads({ data, session, query, open, close }: WorkspaceProps) {
  const admin = canAct(session, 'create-lead');
  const rows = (data.leads ?? []).map((lead) => leadProgress(data, lead));
  const current = rows.find(({ lead }) => lead.id === query.get('record'));
  const plant = (lead: Lead) =>
    data.plants.find((p) => p.id === lead.plantId)?.name ?? '—';
  return (
    <>
      <PageTitle
        title="Leads"
        description={
          admin
            ? 'Record a requirement, request quotes and issue a purchase order to your chosen vendor.'
            : 'Review leads shared with your company and follow your quotes and orders.'
        }
      >
        {admin && <NewLeadButton />}
      </PageTitle>
      <div className="summary-strip">
        <div>
          <span>Leads</span>
          <strong>{rows.length}</strong>
        </div>
        <div>
          <span>Awaiting quotes</span>
          <strong>
            {rows.filter((r) => r.status === 'Awaiting quotes').length}
          </strong>
        </div>
        <div>
          <span>Quoted</span>
          <strong>{rows.filter((r) => r.status === 'Quoted').length}</strong>
        </div>
        <div>
          <span>PO issued</span>
          <strong>{rows.filter((r) => r.status === 'PO issued').length}</strong>
        </div>
      </div>
      {rows.length ? (
        <Table
          filename="leads"
          rows={rows}
          open={({ lead }) => open(lead.id)}
          columns={[
            { title: 'Lead', value: ({ lead }) => lead.number },
            { title: 'Material', value: ({ lead }) => lead.material },
            {
              title: 'Quantity',
              value: ({ lead }) => number(lead.quantity) + ' ' + lead.unit,
            },
            { title: 'Plant', value: ({ lead }) => plant(lead) },
            {
              title: 'Deliver by',
              value: ({ lead }) => lead.required,
              render: ({ lead }) => dateLabel(lead.required),
            },
            {
              title: 'Stage',
              value: ({ status }) => status,
              render: ({ status }) => <Status value={status} />,
            },
            {
              title: 'Quotes',
              value: ({ request }) => request?.quotes.length ?? 0,
            },
            {
              title: 'Purchase order',
              value: ({ order }) => order?.number ?? '—',
              render: ({ order }) =>
                order ? (
                  <Link
                    className="text-link"
                    href={'/purchase-orders/?record=' + order.id}
                  >
                    {order.number}
                  </Link>
                ) : (
                  '—'
                ),
            },
          ]}
        />
      ) : (
        <Panel title="Lead register">
          <Empty
            title="No leads yet"
            text={
              admin
                ? 'Select New lead to record your first requirement.'
                : 'Leads will appear here when your company is invited to quote.'
            }
          />
        </Panel>
      )}
      {admin && query.get('record') === 'new' && (
        <NewLead
          data={data}
          session={session}
          close={close}
          demand={data.customerOrders?.find(
            (o) => o.id === query.get('demand'),
          )}
        />
      )}
      {current && (
        <RecordDialog
          title={current.lead.number + ' · ' + current.lead.material}
          description={current.status}
          close={close}
        >
          <SourcingSteps {...current} />
          {admin && current.lead.demandOrderId && (
            <Link
              className="text-link"
              href={'/customer-orders/?record=' + current.lead.demandOrderId}
            >
              View customer order <ArrowRight size={14} />
            </Link>
          )}
          <Details
            items={[
              ['Material', current.lead.material],
              [
                'Quantity',
                number(current.lead.quantity) + ' ' + current.lead.unit,
              ],
              ['Delivery plant', plant(current.lead)],
              ['Created', dateLabel(current.lead.date)],
              [
                'Delivery time',
                days(age(current.lead.date, current.lead.required)),
              ],
              ['Deliver by', dateLabel(current.lead.required)],
            ]}
          />
          {current.lead.specifications && (
            <div className="quote-notes">
              <strong>Specifications and instructions</strong>
              <p>{current.lead.specifications}</p>
            </div>
          )}
          {!current.request && admin && current.status !== 'Expired' && (
            <div className="notice blue">
              Only the administrator can see this lead. Request quotes to notify
              all active and approved vendors.
            </div>
          )}
          <div className="form-actions">
            {current.request ? (
              <Link
                className={current.order ? 'button' : 'button primary'}
                href={'/quote-requests/?record=' + current.request.id}
              >
                {admin
                  ? 'Review quotes (' + current.request.quotes.length + ')'
                  : current.status === 'Awaiting quotes'
                    ? 'Create quote'
                    : 'View quote request'}{' '}
                <ArrowRight size={15} />
              </Link>
            ) : (
              admin &&
              current.status !== 'Expired' && (
                <button
                  className="button primary"
                  onClick={() =>
                    act(
                      { type: 'request-quotes', leadId: current.lead.id },
                      'Quote request sent to all active and approved vendors',
                    )
                  }
                >
                  <Send size={15} /> Request quotes from all vendors
                </button>
              )
            )}
            {current.order && (
              <Link
                className="button primary"
                href={'/purchase-orders/?record=' + current.order.id}
              >
                View purchase order <ArrowRight size={15} />
              </Link>
            )}
          </div>
        </RecordDialog>
      )}
    </>
  );
}
