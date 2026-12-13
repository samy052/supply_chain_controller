'use client';
import { useMemo, useState } from 'react';
import { AlertTriangle, Bell, CheckCheck, Filter } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { chartAxisTick, ChartTooltip } from './charts';
import { canAct, notificationsFor } from '@/lib/commands';
import { exceptions } from '@/lib/calculations';
import { canRead, moduleLabel } from '@/lib/navigation';
import { useTower } from '@/lib/store';
import {
  act,
  dateLabel,
  Details,
  Empty,
  entities,
  field,
  Form,
  number,
  options,
  PageTitle,
  Panel,
  Select,
  selectField,
  Status,
  Table,
  useEditor,
} from './common';
import {
  History,
  RecordDialog,
  RecordLink,
  type WorkspaceProps,
} from './record-tools';

const severities = options(['Information', 'Warning', 'High', 'Critical']);
export function Exceptions({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const editor = useEditor();
  const [severity, setSeverity] = useState(query.get('risk') ?? '');
  const [vendor, setVendor] = useState(query.get('vendor') ?? '');
  const [status, setStatus] = useState(query.get('status') ?? '');
  const list = useMemo(() => exceptions(d), [d]);
  const e = list.find((x) => x.id === query.get('record'));
  const rows = list.filter(
    (e) =>
      (!severity || e.severity === severity) &&
      (!vendor || e.vendorId === vendor) &&
      (!status ||
        (status === 'Production'
          ? /production/i.test(e.type)
          : e.status === status)) &&
      (!query.get('plant') || e.plantId === query.get('plant')) &&
      (!query.get('component') || e.componentId === query.get('component')),
  );
  const vendorName = (id?: string) =>
    d.vendors.find((v) => v.id === id)?.name ?? '—';
  const material = (id?: string) =>
    d.components.find((c) => c.id === id)?.name ?? '—';
  const severityCounts = useMemo(() => {
    const palette: Record<string, string> = {
      Critical: '#d75061',
      High: '#e99a4d',
      Warning: '#f1c25a',
      Information: '#6a96fb',
    };
    return ['Critical', 'High', 'Warning', 'Information'].map((name) => ({
      name,
      value: list.filter((x) => x.active && x.severity === name).length,
      color: palette[name],
    }));
  }, [list]);
  const typeCounts = useMemo(() => {
    const active = list.filter((x) => x.active);
    return [...new Set(active.map((x) => x.type))]
      .map((type) => ({
        name: type.length > 16 ? type.slice(0, 15) + '…' : type,
        count: active.filter((x) => x.type === type).length,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
  }, [list]);
  return (
    <>
      <PageTitle
        title="Exception Center"
        description="Prioritize supply risks, assign owners, and track corrective actions."
      />
      <div className="summary-strip">
        <div>
          <span>Active conditions</span>
          <strong>{number(list.filter((e) => e.active).length)}</strong>
        </div>
        <div>
          <span>Critical risks</span>
          <strong>
            {number(
              list.filter((e) => e.active && e.severity === 'Critical').length,
            )}
          </strong>
        </div>
        <div>
          <span>In progress</span>
          <strong>
            {number(list.filter((e) => e.status === 'In Progress').length)}
          </strong>
        </div>
        <div>
          <span>Resolved with active risk</span>
          <strong>
            {number(
              list.filter((e) => e.status === 'Resolved' && e.active).length,
            )}
          </strong>
        </div>
      </div>
      <div className="chart-grid-2">
        <Panel
          title="Active risks by severity"
          description="Live severity mix across open exceptions"
        >
          <div className="donut-wrap">
            <div className="donut-center-wrap">
              <ResponsiveContainer width="100%" height={164}>
                <PieChart>
                  <Pie
                    data={severityCounts}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={44}
                    outerRadius={66}
                    stroke="var(--surface)"
                    paddingAngle={3}
                  >
                    {severityCounts.map((s) => (
                      <Cell key={s.name} fill={s.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<ChartTooltip />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center-label">
                <strong>{list.filter((x) => x.active).length}</strong>
                <span>Active</span>
              </div>
            </div>
            <div className="legend">
              {severityCounts.map((s) => (
                <div key={s.name}>
                  <i style={{ background: s.color }} />
                  <span>{s.name}</span>
                  <strong>{s.value}</strong>
                </div>
              ))}
            </div>
          </div>
        </Panel>
        <Panel
          title="Exceptions by category"
          description="Top active operational bottlenecks"
        >
          <div className="chart-body">
            {typeCounts.length ? (
              <ResponsiveContainer width="100%" height={164}>
                <BarChart
                  data={typeCounts}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--line)"
                    strokeDasharray="4 4"
                  />
                  <XAxis
                    dataKey="name"
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={chartAxisTick}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip content={<ChartTooltip />} />
                  <Bar
                    dataKey="count"
                    name="Exceptions"
                    fill="#2b61e6"
                    radius={[5, 5, 0, 0]}
                    barSize={26}
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <Empty title="No active exceptions" />
            )}
          </div>
        </Panel>
      </div>
      <div className="filter-panel">
        <Select
          label="Severity"
          value={severity}
          onChange={setSeverity}
          options={severities}
          placeholder="All severities"
        />
        <Select
          label="Vendor"
          value={vendor}
          onChange={setVendor}
          options={entities(d.vendors)}
          placeholder="All vendors"
        />
        <Select
          label="Status"
          value={status}
          onChange={setStatus}
          options={options([
            'Open',
            'Acknowledged',
            'In Progress',
            'Resolved',
            'Production',
          ])}
          placeholder="All statuses"
        />
      </div>
      <Table
        filename="exceptions"
        rows={rows}
        open={(e) => open(e.id)}
        columns={[
          { title: 'Exception', value: (e) => e.type },
          {
            title: 'Severity',
            value: (e) => e.severity,
            render: (e) => <Status value={e.severity} />,
          },
          { title: 'Supplier', value: (e) => vendorName(e.vendorId) },
          { title: 'Component', value: (e) => material(e.componentId) },
          {
            title: 'Purchase order',
            value: (e) =>
              d.orders.find((p) => p.id === e.orderId)?.number ?? '—',
          },
          {
            title: 'Assembly order',
            value: (e) =>
              d.assemblies.find((p) => p.id === e.assemblyId)?.number ?? '—',
          },
          {
            title: 'Created',
            value: (e) => e.date,
            render: (e) => dateLabel(e.date, 'dd MMM'),
          },
          {
            title: 'Owner',
            value: (e) =>
              d.users.find((u) => u.id === e.owner)?.name ?? 'Unassigned',
          },
          {
            title: 'Status',
            value: (e) => e.status,
            render: (e) => <Status value={e.status} />,
          },
          {
            title: 'Condition',
            value: (e) => (e.active ? 'Active risk' : 'Cleared'),
            render: (e) => <Status value={e.active ? 'At Risk' : 'Resolved'} />,
          },
        ]}
      />
      {e && !editor.dialog && (
        <RecordDialog title={e.type} description={e.id} close={close}>
          <div className="record-actions">
            <Status value={e.severity} />
            <Status value={e.status} />
            {canAct(s, 'exception') && (
              <button
                className="button primary"
                onClick={() =>
                  editor.show('Update exception', (end) => (
                    <Form
                      fields={[
                        selectField(
                          'status',
                          'Status',
                          options([
                            'Open',
                            'Acknowledged',
                            'In Progress',
                            'Resolved',
                          ]),
                        ),
                        selectField(
                          'owner',
                          'Assigned owner',
                          entities(d.users.filter((u) => u.active)),
                          false,
                        ),
                        field(
                          'notes',
                          'Notes and corrective action',
                          'textarea',
                          false,
                        ),
                      ]}
                      initial={{ ...e }}
                      onClose={end}
                      onSave={(f) =>
                        act({
                          type: 'exception',
                          id: e.id,
                          status: f.status as typeof e.status,
                          owner: f.owner,
                          notes: f.notes,
                        })
                      }
                    />
                  ))
                }
              >
                Manage exception
              </button>
            )}
          </div>
          {e.active && (
            <div className="notice amber">
              <AlertTriangle size={17} />{' '}
              {e.status === 'Resolved'
                ? 'This case is marked resolved. The underlying supply condition is still active.'
                : 'The underlying supply condition is active.'}
            </div>
          )}
          <Details
            items={[
              ['Vendor', vendorName(e.vendorId)],
              ['Component', material(e.componentId)],
              [
                'Purchase order',
                d.orders.find((p) => p.id === e.orderId)?.number,
              ],
              [
                'Affected assembly',
                d.assemblies.find((a) => a.id === e.assemblyId)?.number,
              ],
              ['Created', dateLabel(e.date)],
              [
                'Owner',
                d.users.find((u) => u.id === e.owner)?.name ?? 'Unassigned',
              ],
              ['Recommended action', e.action],
              ['Corrective action', e.notes || '—'],
            ]}
          />
          <div className="record-actions">
            {canRead(s.role, e.entity) && (
              <RecordLink page={e.entity} id={e.entityId}>
                Open related record
              </RecordLink>
            )}
          </div>
          <Panel title="Exception history">
            <div className="padded">
              <History data={d} entity="exceptions" id={e.id} />
            </div>
          </Panel>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
export function Activity({
  data: d,
  session: s,
  query,
  open,
  close,
  page,
}: WorkspaceProps) {
  const [entity, setEntity] = useState('');
  const [actor, setActor] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const e = d.audit.find((x) => x.id === query.get('record'));
  const rows = d.audit.filter(
    (a) =>
      (!entity || a.entity === entity) &&
      (!actor || a.user === actor) &&
      (!from || a.date.slice(0, 10) >= from) &&
      (!to || a.date.slice(0, 10) <= to),
  );
  return (
    <>
      <PageTitle
        title={page === 'audit-logs' ? 'Audit Logs' : 'Activity Feed'}
        description={
          page === 'audit-logs'
            ? 'Inspect browser-local audit records and historical values.'
            : 'Follow changes recorded across the supply chain workspace.'
        }
      />
      <div className="filter-panel">
        <Select
          label="Entity"
          value={entity}
          onChange={setEntity}
          options={[...new Set(d.audit.map((a) => a.entity))].map((v) => ({
            value: v,
            label: moduleLabel(v),
          }))}
          placeholder="All entities"
        />
        <Select
          label="User"
          value={actor}
          onChange={setActor}
          options={entities(d.users)}
          placeholder="All users"
        />
        <label className="filter-label">
          From
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="filter-label">
          To
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
      </div>
      <Table
        filename={page}
        rows={rows}
        open={(a) => open(a.id)}
        columns={[
          { title: 'Action', value: (a) => a.action },
          { title: 'Entity type', value: (a) => moduleLabel(a.entity) },
          { title: 'Description', value: (a) => a.description },
          {
            title: 'User',
            value: (a) => d.users.find((u) => u.id === a.user)?.name ?? '',
          },
          { title: 'Role', value: (a) => a.role },
          {
            title: 'Timestamp',
            value: (a) => a.date,
            render: (a) =>
              dateLabel(
                a.date,
                a.date.includes('T') ? 'dd MMM yyyy, HH:mm' : 'dd MMM yyyy',
              ),
          },
        ]}
      />
      {e && (
        <RecordDialog
          title={e.action}
          description={'Audit event ' + e.id}
          close={close}
        >
          <Details
            items={[
              ['Entity', moduleLabel(e.entity)],
              ['Record ID', e.entityId],
              ['Performed by', d.users.find((u) => u.id === e.user)?.name],
              ['Role', e.role],
              [
                'Time',
                dateLabel(
                  e.date,
                  e.date.includes('T') ? 'dd MMM yyyy, HH:mm' : 'dd MMM yyyy',
                ),
              ],
              ['Description', e.description],
            ]}
          />
          {canRead(s.role, e.entity) && (
            <RecordLink page={e.entity} id={e.entityId}>
              Open source record
            </RecordLink>
          )}
          <div className="form-grid form-section">
            <div>
              <h3>Previous value</h3>
              <pre>{JSON.stringify(e.before ?? null, null, 2)}</pre>
            </div>
            <div>
              <h3>New value</h3>
              <pre>{JSON.stringify(e.after ?? null, null, 2)}</pre>
            </div>
          </div>
        </RecordDialog>
      )}
    </>
  );
}
export function Notifications({
  data: d,
  session: s,
  query,
  open,
  close,
}: WorkspaceProps) {
  const raw = useTower((x) => x.data);
  const notifications = notificationsFor(raw, s);
  const [filter, setFilter] = useState('');
  const [severity, setSeverity] = useState('');
  const [category, setCategory] = useState('');
  const [showLog, setShowLog] = useState(false);
  const e = notifications.find((n) => n.id === query.get('record'));
  const rows = notifications.filter(
    (n) =>
      (!filter || (filter === 'Read') === n.readBy.includes(s.userId)) &&
      (!severity || n.severity === severity) &&
      (!category || n.entity === category),
  );
  const unread = notifications.filter(
    (n) => !n.readBy.includes(s.userId),
  ).length;
  return (
    <>
      <PageTitle
        title="Notification Center"
        description="Review alerts and simulated escalation delivery history."
      >
        <button className="button" onClick={() => setShowLog(!showLog)}>
          {showLog ? 'Hide delivery log' : 'Delivery log'}
        </button>
        <button
          className="button primary"
          disabled={!unread}
          onClick={() => act({ type: 'read' }, 'Notifications marked as read')}
        >
          <CheckCheck size={16} /> Mark all as read
        </button>
      </PageTitle>
      <div className="summary-strip">
        <div>
          <span>Unread</span>
          <strong>{unread}</strong>
        </div>
        <div>
          <span>Critical</span>
          <strong>
            {notifications.filter((n) => n.severity === 'Critical').length}
          </strong>
        </div>
        <div>
          <span>Browser-local deliveries</span>
          <strong>{notifications.length}</strong>
        </div>
      </div>
      <Table
        filename="notifications"
        rows={rows}
        open={(n) => {
          if (!n.readBy.includes(s.userId))
            useTower.getState().run({ type: 'read', id: n.id });
          open(n.id);
        }}
        controls={
          <>
            <Filter size={16} />
            <Select
              label="Read status"
              value={filter}
              onChange={setFilter}
              options={options(['Unread', 'Read'])}
              placeholder="All"
            />
            <Select
              label="Severity"
              value={severity}
              onChange={setSeverity}
              options={severities}
              placeholder="All severities"
            />
            <Select
              label="Category"
              value={category}
              onChange={setCategory}
              options={[...new Set(notifications.map((n) => n.entity))].map(
                (v) => ({ value: v, label: moduleLabel(v) }),
              )}
              placeholder="All categories"
            />
          </>
        }
        columns={[
          { title: 'Notification', value: (n) => n.title },
          { title: 'Details', value: (n) => n.description },
          {
            title: 'Severity',
            value: (n) => n.severity,
            render: (n) => <Status value={n.severity} />,
          },
          {
            title: 'Received',
            value: (n) => n.date,
            render: (n) => dateLabel(n.date),
          },
          {
            title: 'Vendor',
            value: (n) =>
              d.vendors.find((v) => v.id === n.vendorId)?.name ?? '—',
          },
          {
            title: 'Status',
            value: (n) => (n.readBy.includes(s.userId) ? 'Read' : 'Unread'),
          },
          { title: 'Recipient', value: (n) => n.role ?? 'Workspace' },
          {
            title: 'Resolution',
            value: (n) => {
              const related = Object.values(d.exceptions).find(
                (e) => e.entityId === n.entityId && e.type === n.title,
              );
              return related?.status ?? '—';
            },
          },
        ]}
      />
      {showLog && (
        <Panel title="Simulated notification delivery log">
          <Table
            filename="notification-delivery-log"
            rows={rows.flatMap((n) =>
              ['In-app', ...(n.channels ?? [])].map((channel) => ({
                n,
                channel,
              })),
            )}
            columns={[
              { title: 'Notification', value: (r) => r.n.title },
              { title: 'Recipient', value: (r) => r.n.role ?? 'Workspace' },
              { title: 'Channel', value: (r) => r.channel },
              { title: 'Date', value: (r) => r.n.date },
              {
                title: 'Delivery status',
                value: (r) =>
                  r.channel === 'In-app'
                    ? 'Delivered locally'
                    : 'Simulated delivery',
              },
            ]}
          />
        </Panel>
      )}
      {e && (
        <RecordDialog title={e.title} description={e.description} close={close}>
          <div className="notice blue">
            <Bell size={18} /> Delivered to the browser-local notification
            center
          </div>
          <Details
            items={[
              ['Severity', <Status key="severity" value={e.severity} />],
              ['Recipient', e.role ?? 'Workspace'],
              ['Received', dateLabel(e.date)],
              ['Read status', e.readBy.includes(s.userId) ? 'Read' : 'Unread'],
            ]}
          />
          {canRead(s.role, e.entity) && (
            <RecordLink page={e.entity} id={e.entityId}>
              Open related record
            </RecordLink>
          )}
        </RecordDialog>
      )}
    </>
  );
}
