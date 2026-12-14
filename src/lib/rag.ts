import {
  exceptions,
  kpis,
  percent,
  readiness,
  scorecard,
  shipmentRisk,
  sum,
} from './calculations';
import type { Data } from './model';

export interface RagSource {
  title: string;
  module: string;
  href: string;
  tag: string;
}

export interface RagAnswer {
  answer: string;
  bullets: string[];
  sources: RagSource[];
}

interface IndexedDoc {
  id: string;
  title: string;
  module: string;
  href: string;
  tag: string;
  keywords: string;
  summary: string;
}

export function indexWorkspaceDocs(d: Data): IndexedDoc[] {
  const docs: IndexedDoc[] = [];
  const m = kpis(d);
  const activeRisks = exceptions(d).filter((e) => e.active);

  docs.push({
    id: 'kpi-overview',
    title: 'Control Tower KPIs',
    module: 'Dashboard',
    href: '/dashboard/',
    tag: 'KPIs',
    keywords:
      'kpi summary overview delivery otif readiness score vendors orders production transit delayed',
    summary: `On-Time Delivery is ${m.delivery}%, OTIF is ${m.otif}%, Assembly Readiness is ${m.readiness}%, Average Vendor Score is ${m.score}/100. There are ${m.critical} critical exceptions and ${m.transit} shipments in transit.`,
  });

  for (const e of activeRisks.slice(0, 12)) {
    const comp = d.components.find((c) => c.id === e.componentId)?.name;
    const vendor = d.vendors.find((v) => v.id === e.vendorId)?.name;
    docs.push({
      id: `exc-${e.id}`,
      title: `${e.type}${comp ? ` · ${comp}` : ''}`,
      module: 'Exception Center',
      href: `/exceptions/?record=${e.id}`,
      tag: e.severity,
      keywords: `exception risk alert delay shortage quality hold critical ${e.type} ${e.severity} ${comp ?? ''} ${vendor ?? ''} ${e.action}`,
      summary: `[${e.severity}] ${e.type}${comp ? ` for ${comp}` : ''}${vendor ? ` (${vendor})` : ''}: ${e.action}`,
    });
  }

  for (const s of d.shipments) {
    const risk = shipmentRisk(d, s);
    const vendor = d.vendors.find((v) => v.id === s.vendorId)?.name ?? '';
    const plant = d.plants.find((p) => p.id === s.plantId)?.city ?? '';
    const units = sum(s.items, (i) => i.quantity);
    docs.push({
      id: `shp-${s.id}`,
      title: `${s.number} (${s.source} → ${plant})`,
      module: 'Shipment Tracking',
      href: `/shipments/?record=${s.id}`,
      tag: risk,
      keywords: `shipment transit delivery eta logistics delay route ${s.number} ${s.status} ${risk} ${s.source} ${plant} ${vendor}`,
      summary: `Shipment ${s.number} from ${s.source} to ${plant} (${vendor}) has ${units} units, status "${s.status}", risk "${risk}", ETA ${s.eta}.`,
    });
  }

  for (const rm of d.rawMaterials ?? []) {
    const vendor = d.vendors.find((v) => v.id === rm.vendorId)?.name ?? '';
    const shortage = rm.procured < rm.required;
    docs.push({
      id: `rm-${rm.id}`,
      title: `${rm.batchNo} · ${rm.materialName}`,
      module: 'Raw Material Management',
      href: `/raw-materials/?record=${rm.id}`,
      tag: shortage ? 'Shortage' : rm.qualityStatus,
      keywords: `raw material batch stock inventory shortage qc quality ${rm.batchNo} ${rm.materialCode} ${rm.materialName} ${rm.qualityStatus} ${vendor} ${shortage ? 'shortage' : ''}`,
      summary: `Raw material ${rm.materialName} (${rm.batchNo}) at ${vendor}: ${rm.available} ${rm.unit} available, ${rm.consumed} ${rm.unit} consumed, QC ${rm.qualityStatus}${shortage ? ` (SHORTAGE: procured ${rm.procured} vs required ${rm.required} ${rm.unit})` : ''}.`,
    });
  }

  for (const co of d.customerOrders ?? []) {
    const lines = co.items?.length
      ? co.items
      : [{ productId: co.productId, quantity: co.quantity }];
    const prodNames = lines
      .map((l) => d.products.find((p) => p.id === l.productId)?.name ?? '')
      .filter(Boolean)
      .join(', ');
    const totalQty = sum(lines, (l) => l.quantity);
    const plant = d.plants.find((p) => p.id === co.plantId)?.city ?? '';
    docs.push({
      id: `co-${co.id}`,
      title: `${co.number} · ${co.customer}`,
      module: 'Order Management',
      href: `/customer-orders/?record=${co.id}`,
      tag: co.status,
      keywords: `order customer demand bom fulfillment ${co.number} ${co.customer} ${co.type} ${co.status} ${prodNames} ${plant}`,
      summary: `${co.type} ${co.number} for ${co.customer}: ${totalQty} units (${prodNames}) at ${plant}, priority ${co.priority}, status "${co.status}", target ${co.targetDate}.`,
    });
  }

  for (const a of d.assemblies) {
    const r = readiness(d, a);
    const bom = d.boms.find((b) => b.id === a.bomId);
    const prod =
      d.products.find((p) => p.id === bom?.productId)?.name ?? 'Assembly';
    docs.push({
      id: `asm-${a.id}`,
      title: `${a.number} · ${prod}`,
      module: 'Assembly Readiness',
      href: `/assembly-readiness/?record=${a.id}`,
      tag: r.status,
      keywords: `assembly readiness buildable blocked shortage plan ${a.number} ${prod} ${r.status}`,
      summary: `Assembly ${a.number} (${prod}): ${r.current}/${r.quantity} buildable now (${percent(r.current, r.quantity)}%), ${r.blocked} blocked, status "${r.status}".`,
    });
  }

  for (const v of d.vendors) {
    const sc = scorecard(d, v.id);
    docs.push({
      id: `vnd-${v.id}`,
      title: `${v.name} (Score ${sc.score})`,
      module: 'Vendor Performance',
      href: `/vendor-performance/?vendor=${v.id}`,
      tag: `${sc.score}/100`,
      keywords: `vendor supplier performance score delivery otif quality ${v.name} ${v.city} ${v.category}`,
      summary: `Vendor ${v.name} (${v.city}): Overall score ${sc.score}/100 — On-Time Delivery ${sc.delivery}%, OTIF ${sc.otif}%, Quality ${sc.quality}%, Responsiveness ${sc.responsiveness}%.`,
    });
  }

  return docs;
}

export function querySupplyChainRag(d: Data, rawQuery: string): RagAnswer {
  const q = rawQuery.trim().toLowerCase();
  const docs = indexWorkspaceDocs(d);
  const tokens = q
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);

  const scored = docs
    .map((doc) => {
      let score = 0;
      const hay = `${doc.title} ${doc.keywords} ${doc.summary}`.toLowerCase();
      for (const tok of tokens) {
        if (hay.includes(tok)) score += 3;
        if (doc.title.toLowerCase().includes(tok)) score += 2;
      }
      if (/delay|risk|late|critical|exception|problem|issue/.test(q)) {
        if (doc.tag === 'Critical' || doc.tag === 'Delayed' || doc.tag === 'At Risk') {
          score += 4;
        }
      }
      if (/raw|material|shortage|qc|fail/.test(q) && doc.module === 'Raw Material Management') {
        score += 4;
      }
      if (/order|demand|customer|bom/.test(q) && doc.module === 'Order Management') {
        score += 4;
      }
      if (/vendor|supplier|score|performance/.test(q) && doc.module === 'Vendor Performance') {
        score += 4;
      }
      if (/assembly|ready|readiness|build/.test(q) && doc.module === 'Assembly Readiness') {
        score += 4;
      }
      if (/ship|transit|logistics|eta|truck/.test(q) && doc.module === 'Shipment Tracking') {
        score += 4;
      }
      return { doc, score };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored.filter((s) => s.score > 0).slice(0, 4).map((s) => s.doc);
  const fallback = top.length ? top : docs.slice(0, 4);

  const m = kpis(d);
  let headline = `Based on ${docs.length} live supply chain records (Delivery ${m.delivery}%, Assembly Readiness ${m.readiness}%, ${m.critical} critical risks):`;
  if (/ship|transit|eta|delay/.test(q) && !/raw|vendor/.test(q)) {
    const delayed = d.shipments.filter((s) =>
      ['Delayed', 'Exception', 'At Risk'].includes(shipmentRisk(d, s)),
    );
    headline = `Found ${delayed.length} delayed or at-risk shipment(s) out of ${d.shipments.length} total shipments (On-Time Delivery: ${m.delivery}%).`;
  } else if (/raw|material/.test(q)) {
    const rms = d.rawMaterials ?? [];
    const failed = rms.filter((r) => r.qualityStatus === 'Failed' || r.procured < r.required);
    headline = `Tracking ${rms.length} raw material batches across vendor factories — ${failed.length} batch(es) have a shortage or failed QC.`;
  } else if (/order|demand|bom/.test(q)) {
    const cos = d.customerOrders ?? [];
    const riskOrders = cos.filter((o) => o.status === 'Shortage Risk');
    headline = `There are ${cos.length} active customer & internal demand orders (${sum(cos, (o) => o.quantity)} total units), with ${riskOrders.length} flagged for component shortage risk.`;
  } else if (/vendor|supplier|score/.test(q)) {
    const topVendor = d.vendors
      .map((v) => ({ v, sc: scorecard(d, v.id) }))
      .sort((a, b) => b.sc.score - a.sc.score)[0];
    headline = `Average vendor score is ${m.score}/100.${topVendor ? ` Top performer is ${topVendor.v.name} (${topVendor.sc.score}/100).` : ''}`;
  }

  return {
    answer: headline,
    bullets: fallback.map((doc) => doc.summary),
    sources: fallback.map((doc) => ({
      title: doc.title,
      module: doc.module,
      href: doc.href,
      tag: doc.tag,
    })),
  };
}
