'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Boxes,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  MapPin,
  PackageCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  age,
  batchLink,
  hasRawMaterialHold,
  percent,
  quotePending,
  rawMaterialShortage,
  sum,
} from '@/lib/calculations';
import type {
  Data,
  QuoteRequest,
  RawMaterialBatch,
  Session,
} from '@/lib/model';
import { canRead, dashboardTitle } from '@/lib/navigation';
import { orderStage } from '@/lib/sourcing';
import { vendorOverview } from '@/lib/vendor-overview';
import {
  dateLabel,
  Empty,
  materialAmounts,
  number,
  Panel,
  Status,
} from './common';
import styles from './vendor-dashboard.module.css';

const countLabel = (count: number, one: string, many = one + 's') =>
  `${number(count)} ${count === 1 ? one : many}`;

function Metric({
  title,
  value,
  caption,
  icon: Icon,
  href,
  tone,
}: {
  title: string;
  value: string;
  caption: string;
  icon: LucideIcon;
  href: string;
  tone: 'teal' | 'blue' | 'amber' | 'purple';
}) {
  return (
    <Link href={href} className={`${styles.metric} ${styles[tone]}`}>
      <span>
        <i>
          <Icon size={17} />
        </i>
        {title}
        <ArrowUpRight size={15} />
      </span>
      <strong>{value}</strong>
      <small>{caption}</small>
    </Link>
  );
}

function ViewAll({ href }: { href: string }) {
  return (
    <Link className="text-link" href={href}>
      View all <ArrowRight size={14} />
    </Link>
  );
}

function MaterialRow({ lot }: { lot: RawMaterialBatch }) {
  const shortage = rawMaterialShortage(lot);
  const passed = lot.qualityStatus === 'Passed';
  const parts = [
    {
      label: passed ? 'Available' : 'On hold',
      value: lot.available,
      color: passed ? '#109b81' : '#dc9336',
    },
    { label: 'Reserved', value: lot.reserved, color: '#4f7cec' },
    { label: 'Consumed', value: lot.consumed, color: '#a8b7d1' },
    { label: 'Rejected', value: lot.rejected, color: '#de6478' },
  ];
  return (
    <Link className={styles.row} href={'/raw-materials/?record=' + lot.id}>
      <div className={styles.line}>
        <strong>{lot.materialName}</strong>
        <span className={passed ? styles.available : styles.warning}>
          {number(lot.available)} {lot.unit}
          {!passed && ' on hold'}
        </span>
      </div>
      <div className={styles.meta}>
        {lot.batchNo} · QC {lot.qualityStatus.toLowerCase()}
        {shortage > 0 && (
          <b className={styles.warning}>
            {' '}
            · {number(shortage)} {lot.unit} short
          </b>
        )}
      </div>
      <div className={styles.bar} aria-hidden="true">
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <i
              key={p.label}
              style={{ flex: p.value, backgroundColor: p.color }}
            />
          ))}
      </div>
      <div className={styles.legend}>
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span key={p.label}>
              <i style={{ backgroundColor: p.color }} />
              {p.label} {number(p.value)} {lot.unit}
            </span>
          ))}
      </div>
    </Link>
  );
}

function VendorQuotes({
  data,
  pending,
}: {
  data: Data;
  pending: QuoteRequest[];
}) {
  const newest = data.quoteRequests?.[0];
  const requests = pending.length ? pending : newest ? [newest] : [];
  return (
    <Panel
      className={`quote-inbox ${styles.inbox}`}
      title="Quote requests"
      tools={<ViewAll href="/quote-requests/" />}
    >
      {!requests.length ? (
        <Empty
          title="No quote requests yet"
          text="New requests from the administrator will appear here."
        />
      ) : (
        <div className={styles.requests}>
          {requests.map((r) => {
            const daysLeft = age(data.day, r.required);
            const sent = r.quotes[0];
            const open = quotePending(r, data.day);
            const lead = data.leads?.find((l) => l.id === r.leadId);
            const order = data.orders.find(
              (p) => p.quotation?.requestId === r.id,
            );
            return (
              <article
                key={r.id}
                className={open ? styles.request : styles.history}
              >
                <div className={styles.line}>
                  <strong>
                    {lead && lead.number + ' · '}
                    {r.number}
                  </strong>
                  <Status
                    value={
                      orderStage(r, order) ??
                      (sent ? 'Quote sent' : open ? 'Pending quote' : 'Closed')
                    }
                  />
                </div>
                <h3>
                  {r.material} · {number(r.quantity)} {r.unit}
                </h3>
                <p>
                  <MapPin size={14} />
                  {data.plants.find((p) => p.id === r.plantId)?.name}
                </p>
                <p>
                  <CalendarDays size={14} />
                  Deliver by {dateLabel(r.required)}
                  {open &&
                    (daysLeft === 0
                      ? ' · Today'
                      : ' · ' + countLabel(daysLeft, 'day') + ' left')}
                </p>
                {r.specifications && (
                  <p className={styles.specs}>{r.specifications}</p>
                )}
                <div className={styles.line}>
                  <small>
                    {sent
                      ? `Quoted ₹${number(sent.unitRate)}/${r.unit}`
                      : 'Requested ' + dateLabel(r.date, 'dd MMM')}
                  </small>
                  <Link
                    className={open ? 'button primary' : 'button'}
                    href={
                      order
                        ? '/purchase-orders/?record=' + order.id
                        : '/quote-requests/?record=' + r.id
                    }
                  >
                    {order ? 'View PO' : open ? 'Create quote' : 'View details'}{' '}
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

export function VendorDashboard({
  data,
  session,
}: {
  data: Data;
  session: Session;
}) {
  const summary = useMemo(() => vendorOverview(data), [data]);
  const {
    balances,
    pending,
    sent,
    orders,
    overdue,
    production,
    ready,
    inspections,
  } = summary;
  const lots = data.rawMaterials ?? [];
  const coordinator = canRead(session.role, 'finished-goods');
  const issued = orders.filter((p) => p.status === 'Issued').length;
  const orderCaption = [
    overdue ? `${overdue} overdue` : '',
    coordinator && issued ? `${issued} to acknowledge` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const held = balances.some((row) => row.held > 0);
  return (
    <div className={styles.dashboard}>
      <header className={styles.heading}>
        <h1>{dashboardTitle(session.role)}</h1>
        <span>
          <CalendarDays size={15} /> As of {dateLabel(data.day)}
        </span>
      </header>
      <section aria-label="Vendor summary" className={styles.metrics}>
        <Metric
          icon={Boxes}
          title="Available material"
          tone="teal"
          value={materialAmounts(balances, 'available')}
          caption={
            held
              ? materialAmounts(balances, 'held') + ' on QC hold'
              : lots.length
                ? 'QC-passed stock'
                : 'No material recorded'
          }
          href="/raw-materials/"
        />
        <Metric
          icon={FileText}
          title="Pending quotes"
          tone={pending.length ? 'amber' : 'blue'}
          value={number(pending.length)}
          caption={countLabel(sent, 'quote') + ' sent'}
          href={
            pending.length ? '/quote-requests/?pending=1' : '/quote-requests/'
          }
        />
        <Metric
          icon={ClipboardList}
          title="Open orders"
          tone="blue"
          value={number(orders.length)}
          caption={orderCaption || 'No overdue orders'}
          href="/purchase-orders/?status=Open"
        />
        {coordinator ? (
          <Metric
            icon={PackageCheck}
            title="Ready to dispatch"
            tone="purple"
            value={countLabel(
              sum(ready, (units) => units),
              'unit',
            )}
            caption={countLabel(ready.length, 'batch', 'batches') + ' ready'}
            href="/finished-goods/?status=Ready"
          />
        ) : (
          <Metric
            icon={ClipboardCheck}
            title="Pending inspections"
            tone="purple"
            value={number(inspections)}
            caption="Production quality checks"
            href="/quality/?status=Pending+inspections"
          />
        )}
      </section>

      <div className={styles.panels}>
        <Panel
          title="Material availability"
          tools={<ViewAll href="/raw-materials/" />}
        >
          {lots.length ? (
            <div className={styles.list}>
              {lots.map((lot) => (
                <MaterialRow key={lot.id} lot={lot} />
              ))}
            </div>
          ) : (
            <Empty
              title="No material batches"
              text="Use Raw Material Management to record incoming stock."
            />
          )}
        </Panel>
        <VendorQuotes data={data} pending={pending} />
        <Panel
          title="Open purchase orders"
          tools={<ViewAll href="/purchase-orders/?status=Open" />}
        >
          {!orders.length && (
            <Empty
              title="No open orders"
              text="Issued purchase orders will appear here."
            />
          )}
          {orders.slice(0, 5).map(({ order, due, status, outstanding }) => (
            <Link
              key={order.id}
              className={styles.order}
              href={'/purchase-orders/?record=' + order.id}
            >
              <div>
                <strong>{order.number}</strong>
                <div className={styles.meta}>
                  {data.plants.find((p) => p.id === order.plantId)?.city} ·{' '}
                  {order.quotation
                    ? number(outstanding) + ' ' + order.quotation.unit
                    : countLabel(outstanding, 'unit')}{' '}
                  outstanding
                </div>
              </div>
              <div>
                <Status value={status} />
                <div className={due < data.day ? styles.overdue : styles.meta}>
                  {due < data.day ? 'Overdue' : 'Due'} ·{' '}
                  {dateLabel(due, 'dd MMM')}
                </div>
              </div>
              <ChevronRight size={15} />
            </Link>
          ))}
        </Panel>
        <Panel
          title="Production progress"
          tools={<ViewAll href="/production/" />}
        >
          {!production.length && (
            <Empty
              title="No unfinished batches"
              text="Production for open orders will appear here."
            />
          )}
          {production.slice(0, 4).map((b) => {
            const { component } = batchLink(data, b.id);
            const progress = percent(b.produced, b.planned);
            return (
              <Link
                key={b.id}
                className={styles.row}
                href={'/production/?record=' + b.id}
              >
                <div className={styles.line}>
                  <strong>{component?.name ?? b.number}</strong>
                  <b>{progress}%</b>
                </div>
                <div className={styles.bar}>
                  <i style={{ width: progress + '%' }} />
                </div>
                <div className={styles.meta}>
                  {b.number} · {number(b.produced)} of {number(b.planned)}{' '}
                  produced
                  {hasRawMaterialHold(data, b.id) ? (
                    <b className={styles.warning}> · Material hold</b>
                  ) : (
                    ' · Expected ' + dateLabel(b.expected, 'dd MMM')
                  )}
                </div>
              </Link>
            );
          })}
        </Panel>
      </div>
    </div>
  );
}
