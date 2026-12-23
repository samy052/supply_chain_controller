import type { Data, Lead, PurchaseOrder, QuoteRequest } from './model';

export const nextCode = (
  prefix: string,
  records: { number: string }[],
  minimum: number,
) =>
  prefix +
  (Math.max(
    minimum - 1,
    ...records.map((x) =>
      x.number.startsWith(prefix)
        ? Number(x.number.slice(prefix.length)) || 0
        : 0,
    ),
  ) +
    1);

export const quoteNumber = (r: QuoteRequest, index: number) =>
  'QT-' +
  r.number.replace(/^RFQ-/, '') +
  '-' +
  String(index + 1).padStart(2, '0');

// Existing RFQs already went to vendors. Restore their lead without re-sending.
export function restoreLeads(data: Data): Data {
  const leads: Lead[] = [...(data.leads ?? [])];
  const quoteRequests = (data.quoteRequests ?? []).map((r) => {
    const leadId = r.leadId || 'lead-' + r.id;
    if (!leads.some((l) => l.id === leadId)) {
      leads.push({
        id: leadId,
        number: 'LEAD-' + r.number.replace(/^RFQ-/, ''),
        material: r.material,
        quantity: r.quantity,
        unit: r.unit,
        plantId: r.plantId,
        specifications: r.specifications,
        date: r.date,
        required: r.required,
      });
    }
    return {
      ...r,
      leadId,
      quotes: r.quotes.map((q, i) => ({
        ...q,
        number: q.number || quoteNumber(r, i),
      })),
    };
  });
  return { ...data, leads, quoteRequests };
}

// A vendor who did not win can see that quoting ended, but not who won.
export function orderStage(request?: QuoteRequest, order?: PurchaseOrder) {
  if (order) return order.status === 'Cancelled' ? 'PO cancelled' : 'PO issued';
  if (request?.ordered) return 'Closed';
}

export function leadProgress(data: Data, lead: Lead) {
  const request = data.quoteRequests?.find((r) => r.leadId === lead.id);
  const order = data.orders.find((o) => o.quotation?.leadId === lead.id);
  const status =
    orderStage(request, order) ??
    (request?.quotes.length
      ? 'Quoted'
      : lead.required < data.day
        ? 'Expired'
        : request
          ? 'Awaiting quotes'
          : 'New lead');
  return { lead, request, order, status };
}
