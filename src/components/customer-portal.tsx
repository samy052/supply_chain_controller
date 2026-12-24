'use client';

import Link from 'next/link';
import {
  ArrowRight,
  CarFront,
  ChevronRight,
  Plus,
  ShoppingBag,
} from 'lucide-react';
import { customerOrderLines, sum } from '@/lib/calculations';
import type { CustomerOrder, Data } from '@/lib/model';
import { dashboardTitle } from '@/lib/navigation';
import { useTower } from '@/lib/store';
import {
  dateLabel,
  Empty,
  number,
  PageTitle,
  Panel,
  Status,
  Table,
} from './common';
import { DemandOrderForm, OrderSummary } from './order-management';
import { deliveryLabel } from './order-tracking';
import { isOutbound } from '@/lib/order-tracking';
import { RecordDialog, type WorkspaceProps } from './record-tools';
import { Dialog } from './ui/dialog';
import styles from './customer-portal.module.css';

const newOrder = '/customer-orders/?record=new';
export function CustomerNotifications({
  data,
  session,
}: Pick<WorkspaceProps, 'data' | 'session'>) {
  const unread = data.notifications.filter(
    (n) => !n.readBy.includes(session.userId),
  );
  return (
    <>
      <PageTitle
        title="Order notifications"
        description="Open an update to track the order."
      >
        <button
          className="button"
          disabled={!unread.length}
          onClick={() => useTower.getState().run({ type: 'read' })}
        >
          Mark all as read
        </button>
      </PageTitle>
      {data.notifications.length ? (
        <Table
          filename="order-updates"
          rows={data.notifications}
          columns={[
            {
              title: 'Order update',
              value: (n) => n.title,
              render: (n) => (
                <Link
                  className="text-link"
                  href={'/customer-orders/?record=' + n.entityId}
                  onClick={() =>
                    useTower.getState().run({ type: 'read', id: n.id })
                  }
                >
                  {n.title}
                </Link>
              ),
            },
            { title: 'Details', value: (n) => n.description },
            {
              title: 'Date',
              value: (n) => n.date,
              render: (n) => dateLabel(n.date),
            },
            {
              title: 'Status',
              value: (n) =>
                n.readBy.includes(session.userId) ? 'Read' : 'Unread',
            },
          ]}
        />
      ) : (
        <Panel title="Updates">
          <Empty
            title="No updates yet"
            text="Updates about your orders will appear here."
          />
        </Panel>
      )}
    </>
  );
}
const units = (order: CustomerOrder) =>
  sum(customerOrderLines(order), (line) => line.quantity);
const plant = (data: Data, id: string) =>
  data.plants.find((p) => p.id === id)?.city ?? '—';
const products = (data: Data, order: CustomerOrder) =>
  customerOrderLines(order)
    .map((item) => {
      const name =
        data.products.find((p) => p.id === item.productId)?.name ?? '—';
      return name + ' × ' + number(item.quantity);
    })
    .join(' · ');

function NewOrderButton() {
  return (
    <Link className="button primary" href={newOrder}>
      <Plus size={16} /> New order
    </Link>
  );
}

export function CustomerOrderInbox({
  data,
  own = false,
}: {
  data: Data;
  own?: boolean;
}) {
  const orders = (data.customerOrders ?? []).filter(
    (order) => order.type === 'Customer Order',
  );
  return (
    <Panel
      className={styles.inbox}
      title={own ? 'Recent orders' : 'Customer orders'}
      description="Select an order to view tracking and delivery updates."
      tools={
        <Link
          className="text-link"
          href={
            own ? '/customer-orders/' : '/customer-orders/?type=Customer+Order'
          }
        >
          View all <ArrowRight size={14} />
        </Link>
      }
    >
      {!orders.length && (
        <Empty
          title="No customer orders yet"
          text={
            own
              ? 'Choose a product or select New order to get started.'
              : 'New orders will appear here for the selected plant.'
          }
        />
      )}
      {orders.slice(0, 3).map((order) => (
        <Link
          key={order.id}
          className={styles.order}
          href={'/customer-orders/?record=' + order.id}
        >
          <span className="metric-icon">
            <ShoppingBag size={16} />
          </span>
          <div className={styles.description}>
            <strong>
              {order.number}
              {!own && ' · ' + order.customer}
            </strong>
            <small>{products(data, order)}</small>
          </div>
          <div className={styles.delivery}>
            <strong>
              {number(units(order))} {units(order) === 1 ? 'unit' : 'units'} ·{' '}
              {plant(data, order.plantId)}
            </strong>
            <small>
              {deliveryLabel(order)} · {order.priority}
            </small>
            {isOutbound(order.status) && order.tracking?.at(-1)?.location && (
              <small>Last reported · {order.tracking.at(-1)?.location}</small>
            )}
          </div>
          <Status value={order.status} />
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ))}
    </Panel>
  );
}

export function CustomerDashboard({
  data,
  session,
}: Pick<WorkspaceProps, 'data' | 'session'>) {
  const account = data.users.find((u) => u.id === session.userId);
  const orders = data.customerOrders ?? [];
  const open = orders.filter(
    (o) => o.status !== 'Delivered' && o.status !== 'Draft',
  );
  const catalog = data.products.filter((product) => product.active);
  return (
    <>
      <PageTitle
        eyebrow={account?.name}
        title={dashboardTitle(session.role)}
        description={'Place and track orders with ' + data.manufacturer.name}
      >
        <NewOrderButton />
      </PageTitle>
      <div className="summary-strip">
        <div>
          <span>Total orders</span>
          <strong>{number(orders.length)}</strong>
        </div>
        <div>
          <span>Open orders</span>
          <strong>{number(open.length)}</strong>
        </div>
        <div>
          <span>Units on open orders</span>
          <strong>{number(sum(open, units))}</strong>
        </div>
        <div>
          <span>In delivery</span>
          <strong>
            {number(orders.filter((o) => isOutbound(o.status)).length)}
          </strong>
        </div>
        <div>
          <span>Delivered</span>
          <strong>
            {number(orders.filter((o) => o.status === 'Delivered').length)}
          </strong>
        </div>
      </div>
      <CustomerOrderInbox data={data} own />
      <Panel title="Order by product">
        <div className={styles.catalog}>
          {catalog.map((product) => (
            <Link
              key={product.id}
              className={styles.product}
              href={newOrder + '&product=' + encodeURIComponent(product.id)}
            >
              <span className="metric-icon">
                <CarFront size={19} />
              </span>
              <div>
                <small>{product.code}</small>
                <strong>{product.name}</strong>
              </div>
              <span className="text-link">
                Order <ArrowRight size={14} />
              </span>
            </Link>
          ))}
        </div>
        {!catalog.length && (
          <Empty
            title="No products available"
            text="Contact the administrator to check product availability."
          />
        )}
      </Panel>
    </>
  );
}

export function MyOrders({
  data,
  session,
  query,
  open,
  close,
}: WorkspaceProps) {
  const orders = data.customerOrders ?? [];
  const id = query.get('record');
  const selected = orders.find((order) => order.id === id);
  const account = data.users.find((u) => u.id === session.userId);
  return (
    <>
      <PageTitle
        title="My Orders"
        description={'Order history for ' + account?.name}
      >
        <NewOrderButton />
      </PageTitle>
      {orders.length ? (
        <Table
          rows={orders}
          filename="my-orders"
          open={(o) => open(o.id)}
          columns={[
            { title: 'Order no.', value: (o) => o.number },
            {
              title: 'Tracking',
              value: deliveryLabel,
              render: (o) => (
                <button
                  type="button"
                  className="text-link"
                  onClick={() => open(o.id)}
                >
                  Track order
                </button>
              ),
            },
            { title: 'Products', value: (o) => products(data, o) },
            { title: 'Units', value: units },
            { title: 'Delivery plant', value: (o) => plant(data, o.plantId) },
            {
              title: 'Ordered on',
              value: (o) => o.orderDate,
              render: (o) => dateLabel(o.orderDate),
            },
            {
              title: 'Delivery',
              value: deliveryLabel,
            },
            { title: 'Priority', value: (o) => o.priority },
            {
              title: 'Status',
              value: (o) => o.status,
              render: (o) => <Status value={o.status} />,
            },
          ]}
        />
      ) : (
        <Panel title="Orders">
          <Empty
            title="No orders yet"
            text="Select New order to place your first order for this plant."
          />
        </Panel>
      )}
      {id === 'new' && (
        <Dialog
          title="New order"
          description={'Ordering for ' + account?.name}
          onClose={close}
        >
          {data.products.some((p) => p.active) &&
          data.plants.some((p) => p.active) ? (
            <DemandOrderForm
              d={data}
              plantId={session.plantId}
              productId={query.get('product') ?? undefined}
              customerView
              close={close}
            />
          ) : (
            <Empty
              title="Ordering unavailable"
              text="Contact the administrator to check active products and plants."
            />
          )}
        </Dialog>
      )}
      {selected && (
        <RecordDialog
          title={selected.number}
          description={selected.customer}
          close={close}
        >
          <OrderSummary data={data} session={session} order={selected} />
        </RecordDialog>
      )}
    </>
  );
}
