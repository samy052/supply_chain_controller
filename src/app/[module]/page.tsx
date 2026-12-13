import { Tower } from '@/components/tower';
import { modules } from '@/lib/navigation';
export const dynamicParams = false;
export function generateStaticParams() {
  return [...modules.map((m) => ({ module: m.key })), { module: 'login' }];
}
export default async function ModulePage({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  return <Tower page={(await params).module} />;
}
