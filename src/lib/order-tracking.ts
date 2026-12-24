import { customerOrderLines } from './calculations';
import {
  orderStages,
  type CustomerOrder,
  type Data,
  type OrderStage,
  type OrderUpdate,
} from './model';

export function nextOrderStage(
  status: CustomerOrder['status'],
): OrderStage | undefined {
  if (status === 'Draft') return 'Confirmed';
  if (status === 'Shortage Risk') return 'In Fulfillment';
  return orderStages[orderStages.indexOf(status) + 1];
}

export function isOutbound(status: CustomerOrder['status']) {
  return ['Dispatched', 'In Transit', 'Out for Delivery'].includes(status);
}

export function orderHistory(order: CustomerOrder): OrderUpdate[] {
  if (order.tracking?.length) return order.tracking;
  // Older records store the order date but no dates for subsequent stages.
  return [
    {
      status: order.status,
      date: order.status === 'Confirmed' ? order.orderDate : '',
    },
  ];
}

export const orderTime = () =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date());

// Only completed assemblies for the matching product count toward a finished order.
export function assemblyProgress(data: Data, order: CustomerOrder) {
  const linked = data.assemblies.filter(
    (a) =>
      a.demandOrderId === order.id &&
      a.plantId === order.plantId &&
      a.status !== 'Cancelled',
  );
  const required = new Map<string, number>();
  for (const line of customerOrderLines(order))
    required.set(
      line.productId,
      (required.get(line.productId) ?? 0) + line.quantity,
    );
  let total = 0;
  let completed = 0;
  for (const [productId, quantity] of required) {
    total += quantity;
    const done = linked
      .filter(
        (a) =>
          a.status === 'Completed' &&
          data.boms.some((b) => b.id === a.bomId && b.productId === productId),
      )
      .reduce((sum, a) => sum + a.quantity, 0);
    completed += Math.min(quantity, done);
  }
  return {
    linked: linked.length > 0,
    total,
    completed,
    complete: total > 0 && completed === total,
  };
}
