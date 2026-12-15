'use client';
import { Suspense } from 'react';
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
import { Activity, Exceptions, Notifications } from './operations';
import { Assembly, Bom } from './planning';
import { PurchaseOrders, Vendors } from './procurement';
import { RawMaterials } from './raw-materials';
import { useQuery } from './common';
import type { WorkspaceProps } from './record-tools';

function RoutedWorkspace({
  page,
  data,
  session,
}: Pick<WorkspaceProps, 'page' | 'data' | 'session'>) {
  const query = useSearchParams();
  const { update } = useQuery();
  const props = {
    page,
    data,
    session,
    query: new URLSearchParams(query.toString()),
    open: (id: string) => update('record', id),
    close: () => update('record', ''),
  };
  switch (page) {
    case 'ask-ai':
      return <AskAiPage {...props} />;
    case 'customer-orders':
      return <OrderManagement {...props} />;
    case 'vendors':
      return <Vendors {...props} />;
    case 'purchase-orders':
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
      return <Assembly {...props} />;
    case 'assembly-readiness':
      return <AssemblyReadiness {...props} />;
    case 'exceptions':
      return <Exceptions {...props} />;
    case 'audit-logs':
    case 'activity':
      return <Activity {...props} />;
    case 'notifications':
      return <Notifications {...props} />;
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
