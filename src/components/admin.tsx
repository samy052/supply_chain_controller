'use client';
import { useState } from 'react';
import { Cloud, FileUp, Link2, Plus, RefreshCw, Settings2 } from 'lucide-react';
import { canAct, uid } from '@/lib/commands';
import {
  admin,
  customer,
  roles,
  type Component,
  type Data,
  type Plant,
  type Product,
  type PurchaseOrder,
  type Severity,
  type Transporter,
  type User,
  type WorkflowRule,
} from '@/lib/model';
import { canRead, canWrite, modules, permissions } from '@/lib/navigation';
import { dateAt } from '@/lib/seed';
import {
  act,
  dateLabel,
  Details,
  field,
  Form,
  options,
  PageTitle,
  Panel,
  Select,
  selectField,
  Status,
  Table,
  useEditor,
  yesNo,
} from './common';
import { RecordDialog, TabBar, type WorkspaceProps } from './record-tools';

type MasterRecord = Component | Plant | Product | Transporter | User;
type MasterPage =
  | 'components'
  | 'plants'
  | 'products'
  | 'transporters'
  | 'users';
const masterConfig = {
  components: [
    'Component Master',
    'Manage component codes, revisions, units of measure and criticality.',
    'component',
  ],
  plants: [
    'Plants and Locations',
    'Manage manufacturing and receiving locations.',
    'plant',
  ],
  products: [
    'Product Master',
    'Manage manufactured products and assembly references.',
    'product',
  ],
  transporters: [
    'Transporter Master',
    'Manage carrier master records for dispatch planning.',
    'transporter',
  ],
  users: [
    'Users and Roles',
    'Manage demo users and review module and action permissions.',
    'user',
  ],
};
function MasterForm({
  d,
  page,
  row,
  end,
}: {
  d: Data;
  page: MasterPage;
  row?: MasterRecord;
  end: () => void;
}) {
  const [vendorIds, setVendors] = useState(
    row && 'vendorIds' in row ? row.vendorIds : [],
  );
  const [carrierIds, setCarriers] = useState(
    row && 'transporterIds' in row ? (row.transporterIds ?? []) : [],
  );
  const fields = [
    field('name', 'Name'),
    ...(page === 'users'
      ? [
          field('email', 'Email', 'email'),
          selectField('role', 'Role', options(roles)),
        ]
      : [field('code', 'Code')]),
    ...(page === 'plants' ? [field('city', 'City')] : []),
    ...(page === 'components'
      ? [
          field('category', 'Category'),
          field('revision', 'Revision'),
          field('unit', 'Unit of measure'),
          selectField('critical', 'Critical component', yesNo),
        ]
      : []),
    selectField('active', 'Active', yesNo),
  ];
  return (
    <Form
      fields={fields}
      initial={{
        ...row,
        active: row?.active === false ? 'No' : 'Yes',
        critical: row && 'critical' in row && row.critical ? 'Yes' : 'No',
        role: row && 'role' in row ? row.role : admin,
        unit: row && 'unit' in row ? row.unit : 'EA',
      }}
      onClose={end}
      onSave={(f) => {
        const base = {
          id: row?.id ?? uid(),
          name: f.name,
          active: f.active === 'Yes',
        };
        if (page === 'users')
          return act({
            type: 'master',
            kind: 'users',
            record: {
              ...base,
              email: f.email,
              role: f.role as User['role'],
              vendorIds,
              transporterIds: carrierIds.length ? carrierIds : undefined,
            },
          });
        const coded = { ...base, code: f.code };
        if (page === 'components')
          return act({
            type: 'master',
            kind: 'components',
            record: {
              ...coded,
              category: f.category,
              revision: f.revision,
              unit: f.unit,
              critical: f.critical === 'Yes',
            },
          });
        if (page === 'plants')
          return act({
            type: 'master',
            kind: 'plants',
            record: { ...coded, city: f.city },
          });
        if (page === 'products')
          return act({ type: 'master', kind: 'products', record: coded });
        return act({ type: 'master', kind: 'transporters', record: coded });
      }}
    >
      {page === 'users' && (
        <div className="form-grid form-section">
          <label className="form-field">
            Authorized vendor accounts
            <select
              multiple
              value={vendorIds}
              onChange={(e) =>
                setVendors(Array.from(e.target.selectedOptions, (x) => x.value))
              }
            >
              {d.vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label className="form-field">
            Assigned transporters
            <select
              multiple
              value={carrierIds}
              onChange={(e) =>
                setCarriers(
                  Array.from(e.target.selectedOptions, (x) => x.value),
                )
              }
            >
              {d.transporters.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <small>
              Logistics accounts with no selection can manage all carriers.
            </small>
          </label>
        </div>
      )}
    </Form>
  );
}
export function Master({
  data: d,
  session: s,
  query,
  open,
  close,
  page,
}: WorkspaceProps & { page: MasterPage }) {
  const editor = useEditor();
  const [status, setStatus] = useState('');
  const [tab, setTab] = useState('Users');
  const [role, setRole] = useState<User['role']>(admin);
  const [title, description, singular] = masterConfig[page];
  const records: MasterRecord[] = d[page];
  const r = records.find((r) => r.id === query.get('record'));
  const writable = canAct(s, 'master');
  const edit = (row?: MasterRecord) =>
    editor.show((row ? 'Edit ' : 'Add ') + singular, (end) => (
      <MasterForm d={d} page={page} row={row} end={end} />
    ));
  const flip = (r: MasterRecord) => {
    if ('role' in r)
      return act({
        type: 'master',
        kind: 'users',
        record: { ...r, active: !r.active },
      });
    if ('city' in r)
      return act({
        type: 'master',
        kind: 'plants',
        record: { ...r, active: !r.active },
      });
    if ('critical' in r)
      return act({
        type: 'master',
        kind: 'components',
        record: { ...r, active: !r.active },
      });
    return act({
      type: 'master',
      kind: page === 'products' ? 'products' : 'transporters',
      record: { ...r, active: !r.active },
    });
  };
  const secondary = (r: MasterRecord) =>
    'role' in r
      ? r.role
      : 'city' in r
        ? r.city
        : 'critical' in r
          ? r.category
          : '—';
  return (
    <>
      <PageTitle title={title} description={description}>
        {writable && (page !== 'users' || tab === 'Users') && (
          <button className="button primary" onClick={() => edit()}>
            <Plus size={16} /> Add {singular}
          </button>
        )}
      </PageTitle>
      {page === 'users' && (
        <TabBar
          tabs={['Users', 'Role permissions']}
          value={tab}
          onChange={setTab}
        />
      )}
      {page === 'users' && tab === 'Role permissions' ? (
        <>
          <div className="filter-panel">
            <Select
              label="Role"
              value={role}
              onChange={(r) => setRole(r as typeof role)}
              options={options(roles)}
            />
          </div>
          <div className="dashboard-main">
            <Panel title="Module access">
              <div className="operational-metrics">
                {modules.map((m) => (
                  <div key={m.key}>
                    <span>{m.label}</span>
                    <Status
                      value={canRead(role, m.key) ? 'Approved' : 'Restricted'}
                    />
                  </div>
                ))}
              </div>
            </Panel>
            <Panel title="Action permissions">
              <div className="operational-metrics">
                {permissions.map((a) => (
                  <div key={a}>
                    <span>{a[0].toUpperCase() + a.slice(1)}</span>
                    <Status
                      value={canWrite(role, a) ? 'Approved' : 'Restricted'}
                    />
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </>
      ) : (
        <Table
          filename={page}
          rows={records.filter(
            (r) => !status || r.active === (status === 'Active'),
          )}
          open={(r) => open(r.id)}
          controls={
            <Select
              label="Status"
              value={status}
              onChange={setStatus}
              options={options(['Active', 'Inactive'])}
              placeholder="All statuses"
            />
          }
          columns={[
            { title: 'Name', value: (r) => r.name },
            {
              title: page === 'users' ? 'Email' : 'Code',
              value: (r) => ('email' in r ? r.email : r.code),
            },
            ...(['users', 'components', 'plants'].includes(page)
              ? [
                  {
                    title:
                      page === 'users'
                        ? 'Role'
                        : page === 'plants'
                          ? 'City'
                          : 'Category',
                    value: secondary,
                  },
                ]
              : []),
            ...(page === 'components'
              ? [
                  {
                    title: 'Revision',
                    value: (r: MasterRecord) =>
                      'revision' in r ? r.revision : '',
                  },
                  {
                    title: 'Criticality',
                    value: (r: MasterRecord) =>
                      'critical' in r && r.critical ? 'Critical' : 'Standard',
                  },
                ]
              : []),
            {
              title: 'Status',
              value: (r) => (r.active ? 'Active' : 'Inactive'),
              render: (r) => (
                <Status value={r.active ? 'Active' : 'Inactive'} />
              ),
            },
          ]}
        />
      )}
      {r && !editor.dialog && (
        <RecordDialog title={r.name} description={title} close={close}>
          <div className="record-actions">
            <Status value={r.active ? 'Active' : 'Inactive'} />
            {writable && (
              <>
                <button className="button" onClick={() => edit(r)}>
                  Edit {singular}
                </button>
                <button className="button primary" onClick={() => flip(r)}>
                  {r.active ? 'Deactivate' : 'Activate'}
                </button>
              </>
            )}
          </div>
          <Details
            items={Object.entries(r)
              .filter(([k]) => !['id', 'name', 'active'].includes(k))
              .map(([k, v]) => [
                k === 'vendorIds'
                  ? 'Vendor allocations'
                  : k[0].toUpperCase() + k.slice(1),
                Array.isArray(v)
                  ? (k === 'transporterIds' ? d.transporters : d.vendors)
                      .filter((item) => v.includes(item.id))
                      .map((item) => item.name)
                      .join(', ')
                  : String(v),
              ])}
          />
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}
export function Workflow({
  data: d,
  query,
  open,
  close,
  page,
}: WorkspaceProps) {
  const editor = useEditor();
  const rules = d.settings.notificationRules;
  const selecting = query.get('record');
  const rule = rules.find((r) => r.id === selecting);
  const isRules = page === 'notification-rules';
  const settings = d.settings;
  const save = (settings: Data['settings']) =>
    act({ type: 'settings', settings }, 'Configuration saved');
  const ruleForm = (r?: WorkflowRule) =>
    editor.show(
      r ? 'Edit notification rule' : 'Add notification rule',
      (end) => (
        <Form
          fields={[
            field('name', 'Rule name'),
            selectField(
              'severity',
              'Minimum severity',
              options(['Information', 'Warning', 'High', 'Critical']),
            ),
            selectField(
              'recipient',
              'Escalation recipient',
              options(roles.filter((r) => r !== customer)),
            ),
            selectField('enabled', 'Enabled', yesNo),
            selectField('email', 'Simulate email delivery', yesNo),
            selectField('sms', 'Simulate SMS delivery', yesNo),
          ]}
          initial={{
            ...r,
            enabled: r?.enabled === false ? 'No' : 'Yes',
            email: r?.channels?.includes('Email') ? 'Yes' : 'No',
            sms: r?.channels?.includes('SMS') ? 'Yes' : 'No',
          }}
          onClose={end}
          onSave={(f) =>
            save({
              ...settings,
              notificationRules: rules
                .filter((x) => x.id !== r?.id)
                .concat({
                  id: r?.id ?? uid(),
                  name: f.name,
                  severity: f.severity as Severity,
                  recipient: f.recipient as User['role'],
                  enabled: f.enabled === 'Yes',
                  channels: [
                    ...(f.email === 'Yes' ? ['Email' as const] : []),
                    ...(f.sms === 'Yes' ? ['SMS' as const] : []),
                  ],
                }),
            })
          }
        />
      ),
    );
  const milestones = [...settings.milestones].sort(
    (a, b) => a.sequence - b.sequence,
  );
  const milestoneForm = (id?: string) => {
    const m = milestones.find((m) => m.id === id);
    editor.show(m ? 'Edit milestone' : 'Add milestone', (end) => (
      <Form
        fields={[
          field('name', 'Name'),
          field('sequence', 'Sequence', 'number'),
          selectField('mandatory', 'Mandatory', yesNo),
          selectField('enabled', 'Enabled', yesNo),
        ]}
        initial={{
          ...m,
          sequence: m?.sequence ?? milestones.length,
          mandatory: m?.mandatory ? 'Yes' : 'No',
          enabled: m?.enabled === false ? 'No' : 'Yes',
        }}
        onClose={end}
        onSave={(f) =>
          save({
            ...settings,
            milestones: milestones
              .filter((x) => x.id !== m?.id)
              .concat({
                id: m?.id ?? uid(),
                name: f.name,
                sequence: Number(f.sequence),
                mandatory: f.mandatory === 'Yes',
                enabled: f.enabled === 'Yes',
              }),
          })
        }
      />
    ));
  };
  return (
    <>
      <PageTitle
        title={isRules ? 'Notification Rules' : 'Workflow Configuration'}
        description={
          isRules
            ? 'Configure browser-local escalation severity and role recipients.'
            : 'Manage milestones, update thresholds, release gates and scorecard assumptions.'
        }
      >
        <button
          className="button primary"
          onClick={() => (isRules ? ruleForm() : milestoneForm())}
        >
          <Plus size={16} /> {isRules ? 'New rule' : 'New milestone'}
        </button>
      </PageTitle>
      {isRules ? (
        <Table
          filename="notification-rules"
          rows={rules}
          open={(r) => open(r.id)}
          columns={[
            { title: 'Rule', value: (r) => r.name },
            {
              title: 'Minimum severity',
              value: (r) => r.severity,
              render: (r) => <Status value={r.severity} />,
            },
            { title: 'Recipient role', value: (r) => r.recipient },
            {
              title: 'Status',
              value: (r) => (r.enabled ? 'Active' : 'Inactive'),
              render: (r) => (
                <Status value={r.enabled ? 'Active' : 'Inactive'} />
              ),
            },
          ]}
        />
      ) : (
        <>
          <div className="dashboard-main">
            <Panel
              title="Operational gates and thresholds"
              tools={
                <button
                  className="button"
                  onClick={() =>
                    editor.show('Edit operational settings', (end) => (
                      <Form
                        fields={[
                          field(
                            'updateDays',
                            'Vendor update frequency (days)',
                            'number',
                          ),
                          field(
                            'criticalDays',
                            'High delay threshold (days)',
                            'number',
                          ),
                          selectField(
                            'requireQuality',
                            'Require quality approval for dispatch',
                            yesNo,
                          ),
                          selectField(
                            'authorization',
                            'Require dispatch authorization',
                            yesNo,
                          ),
                        ]}
                        initial={{
                          ...settings,
                          requireQuality: settings.requireQuality
                            ? 'Yes'
                            : 'No',
                          authorization: settings.authorization ? 'Yes' : 'No',
                        }}
                        onClose={end}
                        onSave={(f) =>
                          save({
                            ...settings,
                            updateDays: Number(f.updateDays),
                            criticalDays: Number(f.criticalDays),
                            requireQuality: f.requireQuality === 'Yes',
                            authorization: f.authorization === 'Yes',
                          })
                        }
                      />
                    ))
                  }
                >
                  <Settings2 size={15} /> Edit gates
                </button>
              }
            >
              <Details
                items={[
                  ['Vendor update frequency', settings.updateDays + ' days'],
                  ['High threshold', settings.criticalDays + ' days'],
                  [
                    'Quality approval required',
                    settings.requireQuality ? 'Yes' : 'No',
                  ],
                  [
                    'Dispatch authorization required',
                    settings.authorization ? 'Yes' : 'No',
                  ],
                ]}
              />
            </Panel>
            <Panel
              title="Vendor score weights"
              description="Configurable POC business rules"
              tools={
                <button
                  className="button"
                  onClick={() =>
                    editor.show('Edit vendor score weights', (end) => (
                      <Form
                        fields={[
                          'Delivery',
                          'Quality',
                          'Milestones',
                          'Responsiveness',
                        ].map((key, i) =>
                          field('w' + i, key + ' (%)', 'number'),
                        )}
                        initial={Object.fromEntries(
                          settings.weights.map((w, i) => ['w' + i, w]),
                        )}
                        onClose={end}
                        onSave={(f) =>
                          save({
                            ...settings,
                            weights: [
                              Number(f.w0),
                              Number(f.w1),
                              Number(f.w2),
                              Number(f.w3),
                            ],
                          })
                        }
                      />
                    ))
                  }
                >
                  Edit weights
                </button>
              }
            >
              <Details
                items={[
                  'Delivery',
                  'Quality',
                  'Milestones',
                  'Responsiveness',
                ].map((key, i) => [key, settings.weights[i] + '%'])}
              />
            </Panel>
          </div>
          <Table
            filename="workflow-milestones"
            rows={milestones}
            open={(m) => milestoneForm(m.id)}
            columns={[
              { title: 'Milestone', value: (m) => m.name },
              { title: 'Sequence', value: (m) => m.sequence },
              {
                title: 'Mandatory',
                value: (m) => (m.mandatory ? 'Yes' : 'No'),
              },
              {
                title: 'Status',
                value: (m) => (m.enabled ? 'Active' : 'Inactive'),
                render: (m) => (
                  <Status value={m.enabled ? 'Active' : 'Inactive'} />
                ),
              },
            ]}
          />
        </>
      )}
      {rule && !editor.dialog && (
        <RecordDialog title={rule.name} close={close}>
          <Details
            items={[
              [
                'Status',
                <Status
                  key="rule-status"
                  value={rule.enabled ? 'Active' : 'Inactive'}
                />,
              ],
              ['Recipient', rule.recipient],
              ['Severity', rule.severity],
              [
                'Delivery channel',
                ['Local notification center', ...(rule.channels ?? [])].join(
                  ', ',
                ),
              ],
            ]}
          />
          <div className="record-actions">
            <button className="button primary" onClick={() => ruleForm(rule)}>
              Edit rule
            </button>
            <button
              className="button"
              onClick={() =>
                save({
                  ...settings,
                  notificationRules: rules.map((r) =>
                    r.id === rule.id ? { ...r, enabled: !r.enabled } : r,
                  ),
                })
              }
            >
              {rule.enabled ? 'Disable' : 'Enable'}
            </button>
          </div>
        </RecordDialog>
      )}
      {editor.dialog}
    </>
  );
}

const erpSamples = [
  [
    {
      key: 'sap-a01',
      vendorId: 'v0',
      plantId: 'p0',
      componentId: 'c0',
      quantity: 150,
    },
    {
      key: 'sap-a02',
      vendorId: 'v2',
      plantId: 'p0',
      componentId: 'c2',
      quantity: 175,
    },
    {
      key: 'sap-a03',
      vendorId: 'v4',
      plantId: 'p0',
      componentId: 'c4',
      quantity: 0,
    },
  ],
  [
    {
      key: 'oracle-b01',
      vendorId: 'v5',
      plantId: 'p1',
      componentId: 'c5',
      quantity: 120,
    },
    {
      key: 'oracle-b02',
      vendorId: 'v7',
      plantId: 'p2',
      componentId: 'c7',
      quantity: 165,
    },
  ],
];
function ERPImport({ data: d, end }: { data: Data; end: () => void }) {
  const [index, setIndex] = useState('0');
  const [checked, setChecked] = useState(false);
  const rows = erpSamples[Number(index)].map((r) => {
    const vendor = d.vendors.find(
      (v) =>
        v.id === r.vendorId &&
        v.plantIds.includes(r.plantId) &&
        v.componentIds.includes(r.componentId) &&
        ['Approved', 'Active'].includes(v.status),
    );
    const status = d.orders.some(
      (o) => o.id === r.key || o.number === 'ERP-' + r.key.toUpperCase(),
    )
      ? 'Duplicate'
      : !vendor ||
          !d.components.some((c) => c.id === r.componentId && c.active) ||
          !d.plants.some((p) => p.id === r.plantId && p.active) ||
          r.quantity <= 0
        ? 'Invalid row'
        : 'Valid';
    return { ...r, status };
  });
  const importable = rows.filter((r) => r.status === 'Valid');
  return (
    <>
      <Select
        label="Sample import file"
        value={index}
        onChange={(v) => {
          setIndex(v);
          setChecked(false);
        }}
        options={[
          { value: '0', label: 'SAP Purchase Orders.json' },
          { value: '1', label: 'Oracle Purchase Orders.json' },
        ]}
      />
      <Table
        rows={rows}
        exportable={false}
        columns={[
          { title: 'Source ID', value: (r) => r.key },
          {
            title: 'Vendor',
            value: (r) =>
              d.vendors.find((v) => v.id === r.vendorId)?.name ?? '',
          },
          {
            title: 'Component',
            value: (r) =>
              d.components.find((c) => c.id === r.componentId)?.name ?? '',
          },
          { title: 'Quantity', value: (r) => r.quantity },
          {
            title: 'Validation',
            value: (r) => (checked ? r.status : 'Pending'),
            render: (r) => <Status value={checked ? r.status : 'Pending'} />,
          },
        ]}
      />
      <div className="form-actions">
        <button className="button" onClick={end}>
          Cancel
        </button>
        <button className="button" onClick={() => setChecked(true)}>
          Validate rows
        </button>
        <button
          className="button primary"
          disabled={!checked || !importable.length}
          onClick={() => {
            const orders: PurchaseOrder[] = importable.map((r) => ({
              id: r.key,
              number: 'ERP-' + r.key.toUpperCase(),
              vendorId: r.vendorId,
              plantId: r.plantId,
              date: d.day,
              required: dateAt(d.day, 14),
              status: 'Issued',
              priority: 'Normal',
              notes: 'Imported from an example ERP file.',
              revisions: [],
              items: [
                {
                  id: r.key + '-1',
                  componentId: r.componentId,
                  quantity: r.quantity,
                  required: dateAt(d.day, 14),
                  schedules: [],
                },
              ],
            }));
            if (
              act(
                { type: 'import', orders },
                orders.length + ' orders imported',
              )
            )
              end();
          }}
        >
          Import valid rows
        </button>
      </div>
    </>
  );
}
export function Integrations({ data: d }: WorkspaceProps) {
  const editor = useEditor();
  return (
    <>
      <PageTitle
        title="Integration Settings"
        description="Simulate enterprise connections and import sample purchase orders."
      >
        <button
          className="button primary"
          onClick={() =>
            editor.show(
              'Simulated ERP import',
              (end) => <ERPImport data={d} end={end} />,
              true,
            )
          }
        >
          <FileUp size={16} /> Import sample POs
        </button>
      </PageTitle>
      <div className="integration-grid">
        {d.integrations.map((i) => (
          <Panel
            key={i.id}
            title={i.name}
            description={i.purpose}
            tools={
              <span className="metric-icon blue">
                <Cloud size={18} />
              </span>
            }
          >
            <div className="padded">
              <Status value={i.status} />
              <p className="muted">
                Demo synchronization {dateLabel(i.lastSync)}
              </p>
              {i.alias && <p>{i.alias}</p>}
              <div className="record-actions">
                <button
                  className="button"
                  onClick={() =>
                    editor.show('Configure ' + i.name, (end) => (
                      <Form
                        fields={[field('alias', 'Demo configuration name')]}
                        initial={{ alias: i.alias ?? i.name + ' sandbox' }}
                        onClose={end}
                        onSave={(f) =>
                          act({
                            type: 'integration',
                            id: i.id,
                            action: 'configure',
                            alias: f.alias,
                          })
                        }
                      />
                    ))
                  }
                >
                  <Settings2 size={14} /> Configure
                </button>
                <button
                  className="button"
                  onClick={() =>
                    act(
                      { type: 'integration', id: i.id, action: 'connect' },
                      'Demo connection established',
                    )
                  }
                >
                  <Link2 size={14} /> Connect
                </button>
                <button
                  className="button"
                  onClick={() =>
                    act(
                      { type: 'integration', id: i.id, action: 'sync' },
                      'Demo synchronization logged',
                    )
                  }
                >
                  <RefreshCw size={14} /> Sync
                </button>
              </div>
            </div>
          </Panel>
        ))}
      </div>
      <Panel title="Integration activity">
        <Table
          rows={d.audit.filter(
            (a) => a.entity === 'integrations' || a.action.includes('ERP'),
          )}
          filename="integration-activity"
          columns={[
            { title: 'Action', value: (a) => a.action },
            { title: 'Details', value: (a) => a.description },
            {
              title: 'Date',
              value: (a) => a.date,
              render: (a) => dateLabel(a.date),
            },
          ]}
        />
      </Panel>
      {editor.dialog}
    </>
  );
}
