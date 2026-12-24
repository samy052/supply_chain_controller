'use client';
import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import { AdminFallback } from './workspace-fallback';
import { Integrations, Master, Workflow } from './admin';
import { Analytics, Performance, Reports } from './analytics';
import { AskAiPage } from './ask-ai';
import { AssemblyReadiness } from './assembly-readiness';
import { DemoCenter } from './demo-center';
import { Inventory, Receipts, Shipments } from './logistics';
import { FinishedGoods, Production, Quality } from './manufacturing';
import { OrderManagement } from './order-management';
import { CustomerNotifications, MyOrders } from './customer-portal';
import { customer } from '@/lib/model';
import { Activity, Exceptions, Notifications } from './operations';
import { Assembly, Bom } from './planning';
import { PurchaseOrders, Vendors } from './procurement';
import { QuoteRequests } from './quote-requests';
import { Leads } from './leads';
import { RawMaterials } from './raw-materials';
import { dashboardRecordView } from '@/lib/dashboard-filters';
import { useQuery } from './common';
import type { WorkspaceProps } from './record-tools';

function RoutedWorkspace({
  page,
  data,
  session,
}: Pick<WorkspaceProps, 'page' | 'data' | 'session'>) {
  const params = useSearchParams().toString();
  const query = useMemo(() => new URLSearchParams(params), [params]);
  const kpiKeys = [...query.keys()].filter((key) => key.startsWith('kpi.'));
  const kpiVendor = data.vendors.find((v) => v.id === query.get('kpi.vendor'));
  const kpiView = useMemo(() => {
    if (![...query.keys()].some((key) => key.startsWith('kpi.'))) return data;
    return dashboardRecordView(data, session, query, page);
  }, [data, session, query, page]);
  const { update } = useQuery();
  const props = {
    page,
    data: kpiView,
    session,
    query,
    open: (id: string) => update('record', id),
    close: () => update('record', ''),
  };
  const renderWorkspace = () => {
    switch (page) {
      case 'ask-ai':
        return <AskAiPage {...props} />;
      case 'customer-orders':
        return session.role === customer ? (
          <MyOrders {...props} />
        ) : (
          <OrderManagement {...props} />
        );
      case 'vendors':
        return <Vendors {...props} />;
      case 'leads':
        return <Leads {...props} />;
      case 'quote-requests':
        return <QuoteRequests {...props} />;
      case 'purchase-orders':
      case 'vendor-acknowledgment':
        return <PurchaseOrders {...props} />;
      case 'raw-materials':
        return <RawMaterials {...props} />;
      case 'production':
      case 'milestones':
        return <Production {...props} />;
      case 'quality':
        return <Quality {...props} />;
      case 'finished-goods':
        return <FinishedGoods {...props} />;
      case 'dispatch':
      case 'shipments':
        return <Shipments {...props} />;
      case 'goods-receipts':
        return <Receipts {...props} />;
      case 'inventory':
        return <Inventory {...props} />;
      case 'bom':
        return <Bom {...props} />;
      case 'assembly-orders':
      case 'final-assembly':
        return <Assembly {...props} />;
      case 'assembly-readiness':
        return <AssemblyReadiness {...props} />;
      case 'exceptions':
        return <Exceptions {...props} />;
      case 'audit-logs':
      case 'activity':
        return <Activity {...props} />;
      case 'notifications':
        return session.role === customer ? (
          <CustomerNotifications {...props} />
        ) : (
          <Notifications {...props} />
        );
      case 'components':
      case 'products':
      case 'transporters':
      case 'plants':
      case 'users':
        return <Master {...props} page={page} />;
      case 'workflow':
      case 'notification-rules':
        return <Workflow {...props} />;
      case 'integrations':
        return <Integrations {...props} />;
      case 'reports':
        return <Reports {...props} />;
      case 'vendor-performance':
        return <Performance {...props} />;
      case 'analytics':
        return <Analytics {...props} />;
      case 'demo':
        return <DemoCenter {...props} />;
      default:
        return <AdminFallback />;
    }
  };
  const clear = new URLSearchParams(query);
  kpiKeys.forEach((key) => clear.delete(key));
  return (
    <>
      {kpiKeys.length > 0 && (
        <div className="filter-panel">
          <span>
            {kpiVendor
              ? `Showing records for ${kpiVendor.name} with dashboard KPI filters applied.`
              : 'Showing records for the selected dashboard KPI filters.'}
          </span>
          <Link
            className="text-link"
            href={`/${page}/${clear.size ? '?' + clear : ''}`}
          >
            Clear KPI filters
          </Link>
        </div>
      )}
      {renderWorkspace()}
    </>
  );
}
export function Workspace(
  props: Pick<WorkspaceProps, 'page' | 'data' | 'session'>,
) {
  return (
    <Suspense fallback={null}>
      <RoutedWorkspace {...props} />
    </Suspense>
  );
}
