'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Command,
  Eye,
  EyeOff,
  Factory,
  Layers3,
  LockKeyhole,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Search,
  Shield,
  Sun,
  Truck,
  UserRound,
  Warehouse,
} from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { notificationsFor, refreshRisks } from '@/lib/commands';
import { exceptions, scoped } from '@/lib/calculations';
import {
  admin,
  customer,
  roles,
  type Data,
  type Role,
  type Session,
} from '@/lib/model';
import {
  canRead,
  isVendor,
  moduleLabel,
  modules,
  navigation,
  workspaceName,
} from '@/lib/navigation';
import { seed } from '@/lib/seed';
import { storageKey, useTower } from '@/lib/store';
import { Dashboard } from './dashboard';
import { FloatingAskAi } from './floating-ai';
import { Workspace } from './workspace';
import { dateLabel, Empty, PageTitle, Status } from './common';
import { Dialog } from './ui/dialog';

export function Brand({ name }: { name: string }) {
  return (
    <div className="brand">
      <span className="brand-mark">
        <Layers3 size={23} strokeWidth={2.1} />
      </span>
      <div>
        <strong>{name}</strong>
        <small>VIRTUAL IT SOLUTIONS</small>
      </div>
    </div>
  );
}
const shortRole = (r: Role) =>
  r === admin ? 'Administrator' : r.split(' / ')[0].replace(' User', '');
const initials = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((x) => x[0])
    .join('');
function Login() {
  const customers = useTower((s) => s.data.users).filter(
    (u) => u.active && u.role === customer,
  );
  const [customerId, setCustomerId] = useState(customers[0]?.id ?? '');
  const router = useRouter();
  const vendors = useTower((s) => s.data.vendors).filter((v) =>
    ['Active', 'Approved'].includes(v.status),
  );
  const [role, setRole] = useState<Role>(admin);
  const brand = workspaceName(role);
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? '');
  const password = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  return (
    <main className="login">
      <title>{`${brand} | Virtual IT Solutions`}</title>
      <div className="login-side">
        <Brand name={brand} />
        <div className="login-intro">
          <span className="eyebrow">Manufacturing operations</span>
          <h1>One view of your supply chain.</h1>
          <p>
            Connect supplier commitments, production, inbound logistics and
            assembly planning.
          </p>
          <div className="login-route" aria-hidden="true">
            <Factory />
            <i />
            <Truck />
            <i />
            <Warehouse />
          </div>
        </div>
        <small>Apex Automotive Manufacturing · Demo workspace</small>
      </div>
      <div className="login-panel">
        <div>
          <h2>Sign in to {brand}</h2>
          <p className="muted">Select your role and enter the demo password.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                useTower
                  .getState()
                  .signIn(
                    role,
                    password.current?.value ?? '',
                    role === customer
                      ? customerId
                      : isVendor(role)
                        ? vendorId || vendors[0]?.id
                        : undefined,
                  );
                router.replace('/dashboard/');
              } catch (err) {
                setError((err as Error).message);
                password.current?.focus();
                password.current?.select();
              }
            }}
          >
            <div className="form-field">
              <label htmlFor="username">Username</label>
              <div className="login-input">
                <UserRound size={17} aria-hidden="true" />
                <select
                  id="username"
                  name="username"
                  autoComplete="username"
                  value={role}
                  onChange={(e) => {
                    setRole(e.target.value as Role);
                    setError('');
                  }}
                >
                  {roles.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} aria-hidden="true" />
              </div>
            </div>
            {role === customer && (
              <div className="form-field">
                <label htmlFor="customer-account">Customer account</label>
                <div className="login-input">
                  <Building2 size={17} aria-hidden="true" />
                  <select
                    id="customer-account"
                    required
                    value={customerId}
                    onChange={(e) => {
                      setCustomerId(e.target.value);
                      setError('');
                    }}
                  >
                    {customers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </div>
              </div>
            )}
            {isVendor(role) && (
              <div className="form-field">
                <label htmlFor="vendor-account">Vendor account</label>
                <div className="login-input">
                  <Factory size={17} aria-hidden="true" />
                  <select
                    id="vendor-account"
                    value={vendorId || vendors[0]?.id || ''}
                    onChange={(e) => {
                      setVendorId(e.target.value);
                      setError('');
                    }}
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.city})
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} aria-hidden="true" />
                </div>
              </div>
            )}
            <div className="form-field">
              <label htmlFor="password">Password</label>
              <div className="login-input">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  id="password"
                  name="password"
                  ref={password}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  required
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? 'login-error' : undefined}
                  onChange={() => setError('')}
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((visible) => !visible)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
              {error && (
                <small id="login-error" className="error" role="alert">
                  {error}
                </small>
              )}
            </div>
            <button className="button primary" type="submit">
              Sign in <ArrowRight size={16} />
            </button>
          </form>
        </div>
      </div>
    </main>
  );
}
function Shell({
  page,
  data,
  session,
  children,
}: {
  page: string;
  data: Data;
  session: Session;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [profile, setProfile] = useState(false);
  const [roleOpen, setRoleOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const raw = useTower((s) => s.data);
  const theme = useTower((s) => s.theme);
  const user = raw.users.find((u) => u.id === session.userId);
  const brand = workspaceName(session.role);
  const customerView = session.role === customer;
  const labelFor = (key: string) => moduleLabel(key, session.role);
  const notices = notificationsFor(raw, session);
  const unread = notices.filter(
    (n) => !n.readBy.includes(session.userId),
  ).length;
  const alerts = useMemo(
    () =>
      customerView
        ? 0
        : exceptions(data).filter((e) => e.active && e.severity === 'Critical')
            .length,
    [data, customerView],
  );
  const current = modules.find((m) => m.key === page);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => ({
    'Component Requirements': true,
    'AI Assistant': true,
    ...(current?.group ? { [current.group]: true } : {}),
  }));
  useEffect(() => {
    if (current?.group) {
      setOpenGroups((prev) =>
        prev[current.group] ? prev : { ...prev, [current.group]: true },
      );
    }
  }, [current?.group]);
  const toggleGroup = (label: string) =>
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch('');
      }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);
  const q = (search ?? '').trim().toLowerCase();
  const results = [
    ...modules
      .filter((m) => canRead(session.role, m.key))
      .map((m) => ({
        title: labelFor(m.key),
        caption: customerView ? brand : m.group,
        path: '/' + m.key + '/',
      })),
    ...(q && canRead(session.role, 'customer-orders')
      ? (data.customerOrders ?? []).map((order) => ({
          title: order.number,
          caption: order.customer + ' · ' + order.status,
          path: '/customer-orders/?record=' + order.id,
        }))
      : []),
    ...(q && canRead(session.role, 'leads')
      ? (data.leads ?? []).map((lead) => ({
          title: lead.number,
          caption: 'Lead · ' + lead.material,
          path: '/leads/?record=' + lead.id,
        }))
      : []),
    ...(q && canRead(session.role, 'quote-requests')
      ? (data.quoteRequests ?? []).map((request) => ({
          title: request.number,
          caption: [
            request.material,
            ...request.quotes.map((quote) => quote.number),
          ].join(' · '),
          path: '/quote-requests/?record=' + request.id,
        }))
      : []),
    ...(q && canRead(session.role, 'purchase-orders')
      ? data.orders.map((o) => ({
          title: o.number,
          caption:
            'Purchase order · ' +
            (data.vendors.find((v) => v.id === o.vendorId)?.name ?? ''),
          path: '/purchase-orders/?record=' + o.id,
        }))
      : []),
    ...(q && canRead(session.role, 'vendors')
      ? data.vendors.map((v) => ({
          title: v.name,
          caption: v.code,
          path: '/vendors/?record=' + v.id,
        }))
      : []),
    ...(q && canRead(session.role, 'shipments')
      ? data.shipments.map((h) => ({
          title: h.number,
          caption: 'Shipment · ' + h.status,
          path: '/shipments/?record=' + h.id,
        }))
      : []),
  ]
    .filter((r) => (r.title + ' ' + r.caption).toLowerCase().includes(q))
    .slice(0, 10);
  function changeRole(role: Role) {
    try {
      useTower.getState().switchRole(role);
      setRoleOpen(false);
      if (!canRead(role, page) || role === customer || customerView)
        router.push('/dashboard/');
      toast.success('Switched to ' + shortRole(role));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }
  return (
    <div
      className={
        'shell ' + (collapsed ? 'collapsed ' : '') + (mobile ? 'nav-open' : '')
      }
    >
      <title>{`${brand} | Virtual IT Solutions`}</title>
      {mobile && (
        <button
          className="mobile-overlay"
          onClick={() => setMobile(false)}
          aria-label="Close navigation"
        />
      )}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <Link href="/dashboard/" aria-label={`${brand} home`}>
            <Brand name={brand} />
          </Link>
          <button
            className="collapse-toggle"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
        <div className="sidebar-workspace">
          <div className="workspace-avatar">
            <Building2 size={17} />
          </div>
          <div>
            <strong>{customerView ? user?.name : 'Apex Automotive'}</strong>
            <small>
              {customerView ? 'Customer account' : 'Manufacturing workspace'}
            </small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {navigation.map((group) => {
            const items = group.items
              .filter((m) => canRead(session.role, m.key))
              .map((m) => ({ ...m, label: labelFor(m.key) }));
            const standalone = customerView || group.standalone;
            const isOpen =
              standalone || collapsed || Boolean(openGroups[group.label]);
            return (
              items.length > 0 && (
                <div
                  key={group.label}
                  className={
                    standalone ? 'nav-group nav-standalone' : 'nav-group'
                  }
                >
                  {!standalone && (
                    <button
                      type="button"
                      className="nav-heading-btn"
                      onClick={() => toggleGroup(group.label)}
                      aria-expanded={isOpen}
                    >
                      <span>{group.label}</span>
                      {isOpen ? (
                        <ChevronDown size={13} />
                      ) : (
                        <ChevronRight size={13} />
                      )}
                    </button>
                  )}
                  {isOpen &&
                    items.map((m) => (
                      <Link
                        title={m.label}
                        key={m.key}
                        href={'/' + m.key + '/'}
                        onClick={() => setMobile(false)}
                        className={
                          'nav-item ' + (page === m.key ? 'active' : '')
                        }
                        aria-current={page === m.key ? 'page' : undefined}
                      >
                        <m.icon size={17} />
                        <span>{m.label}</span>
                        {m.key === 'exceptions' && alerts > 0 && (
                          <em>{alerts}</em>
                        )}
                      </Link>
                    ))}
                </div>
              )
            );
          })}
        </nav>
        <div className="sidebar-foot">
          {canRead(session.role, 'demo') && (
            <Link href="/demo/">
              <Play size={15} />
              <span>Demo Center</span>
              <ChevronRight size={14} />
            </Link>
          )}
          <div>
            <i /> Browser-local workspace
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="top-left">
            <button
              className="icon-button mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMobile(!mobile)}
            >
              <Menu size={21} />
            </button>
            <div className="breadcrumb">
              {(!current || current.group !== current.label) && (
                <>
                  <span>
                    {customerView ? brand : (current?.group ?? 'Overview')}
                  </span>
                  <ChevronRight size={14} />
                </>
              )}
              <strong>{labelFor(page)}</strong>
            </div>
          </div>
          <div className="top-tools">
            <button className="global-search" onClick={() => setSearch('')}>
              <Search size={17} />
              <span>Search anything…</span>
              <kbd>
                <Command size={11} /> K
              </kbd>
            </button>
            <label className="plant-select">
              <Building2 size={16} />
              <select
                aria-label="Switch plant"
                value={session.plantId ?? ''}
                onChange={(e) =>
                  useTower.getState().switchPlant(e.target.value || undefined)
                }
              >
                <option value="">All plants</option>
                {raw.plants
                  .filter((p) => p.active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.city}
                    </option>
                  ))}
              </select>
              <ChevronDown size={13} />
            </label>
            <button
              className="role-button"
              onClick={() => setRoleOpen(true)}
              title="Switch demo role"
            >
              <Shield size={15} />
              <span>{shortRole(session.role)}</span>
              <ChevronDown size={13} />
            </button>
            {isVendor(session.role) && (
              <label
                className="plant-select vendor-select"
                title="Switch vendor login"
              >
                <Factory size={15} />
                <select
                  aria-label="Switch vendor account"
                  value={session.vendorId ?? ''}
                  onChange={(e) => {
                    useTower.getState().switchVendor(e.target.value);
                    toast.success(
                      'Switched to ' +
                        (raw.vendors.find((v) => v.id === e.target.value)
                          ?.name ?? 'vendor'),
                    );
                  }}
                >
                  {raw.vendors
                    .filter((v) => ['Active', 'Approved'].includes(v.status))
                    .map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                </select>
                <ChevronDown size={13} />
              </label>
            )}
            {canRead(session.role, 'notifications') && (
              <button
                className="icon-button bell-button"
                aria-label={
                  'Notifications' + (unread ? ' (' + unread + ' unread)' : '')
                }
                onClick={() => setBellOpen(!bellOpen)}
              >
                <Bell size={20} />
                {unread > 0 && <i />}
              </button>
            )}
            <button
              className="avatar"
              aria-label="User profile"
              onClick={() => setProfile(!profile)}
            >
              {initials(user?.name ?? 'Demo User')}
            </button>
          </div>
          {profile && (
            <div className="popover profile-pop">
              <strong>{user?.name}</strong>
              <small>{session.role}</small>
              <button
                onClick={() => {
                  useTower.getState().toggleTheme();
                  setProfile(false);
                }}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}{' '}
                {theme === 'dark' ? 'Light theme' : 'Dark theme'}
              </button>
              <button
                onClick={() => {
                  useTower.getState().signOut();
                  router.push('/login/');
                }}
              >
                <LogOut size={16} /> Sign out
              </button>
            </div>
          )}
          {bellOpen && canRead(session.role, 'notifications') && (
            <div className="popover notification-pop">
              <strong>
                Notifications <span>{unread} unread</span>
              </strong>
              {notices.slice(0, 5).map((n) => (
                <button
                  className="notification-item"
                  key={n.id}
                  onClick={() => {
                    useTower.getState().run({ type: 'read', id: n.id });
                    setBellOpen(false);
                    router.push(
                      n.entity === 'quote-requests' ||
                        n.entity === 'customer-orders' ||
                        (n.entity === 'purchase-orders' && n.role === 'Vendors')
                        ? '/' + n.entity + '/?record=' + n.entityId
                        : '/notifications/?record=' + n.id,
                    );
                  }}
                >
                  <span>
                    <b>{n.title}</b>
                    <small>{n.description}</small>
                  </span>
                  <Status value={n.severity} />
                </button>
              ))}
              {!notices.length && (
                <Empty
                  title="All caught up"
                  text="New alerts will appear here."
                />
              )}
              <Link href="/notifications/" onClick={() => setBellOpen(false)}>
                View notification center <ArrowRight size={14} />
              </Link>
            </div>
          )}
        </header>
        {isVendor(session.role) && (
          <div className="vendor-banner">
            <Building2 size={16} /> Vendor workspace{' '}
            <select
              aria-label="Switch vendor"
              value={session.vendorId}
              onChange={(e) => useTower.getState().switchVendor(e.target.value)}
            >
              {raw.vendors
                .filter(
                  (v) =>
                    user?.vendorIds.includes(v.id) &&
                    ['Active', 'Approved'].includes(v.status),
                )
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        <main className="content">
          {children}
          <footer className="app-footer">
            <span>Virtual IT Solutions</span>
            <span>
              <CalendarDays size={13} /> Demo date · {dateLabel(data.day)}
            </span>
          </footer>
        </main>
      </div>
      {search !== null && (
        <Dialog title={`Search ${brand}`} onClose={() => setSearch(null)}>
          <label className="search-field large-search">
            <Search size={18} />
            <input
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                customerView
                  ? 'Find your orders…'
                  : 'Find pages, orders, vendors or shipments…'
              }
            />
          </label>
          <div className="search-results">
            {results.map((r) => (
              <Link key={r.path} href={r.path} onClick={() => setSearch(null)}>
                <div>
                  <strong>{r.title}</strong>
                  <small>{r.caption}</small>
                </div>
                <ChevronRight size={16} />
              </Link>
            ))}
            {!results.length && <Empty />}
          </div>
        </Dialog>
      )}
      {roleOpen && (
        <Dialog
          title="Switch demo role"
          description="Choose a role to open its permissions and workspace."
          onClose={() => setRoleOpen(false)}
        >
          <div className="role-list">
            {roles.map((role) => (
              <button
                key={role}
                className={role === session.role ? 'selected' : ''}
                onClick={() => changeRole(role)}
              >
                <Shield size={16} />
                <span>{role}</span>
                {role === session.role ? (
                  <Status value="Active" />
                ) : (
                  <ChevronRight size={15} />
                )}
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {canRead(session.role, 'ask-ai') && <FloatingAskAi data={data} />}
    </div>
  );
}
export function Tower({ page }: { page: string }) {
  const [ready, setReady] = useState(false);
  const data = useTower((s) => s.data);
  const session = useTower((s) => s.session);
  const theme = useTower((s) => s.theme);
  useEffect(() => {
    let mounted = true;
    const syncWorkspace = (event: StorageEvent) => {
      if (
        event.storageArea === localStorage &&
        event.key === storageKey &&
        event.newValue
      )
        void useTower.persist.rehydrate();
    };
    window.addEventListener('storage', syncWorkspace);
    const initialize = async () => {
      await useTower.persist.rehydrate();
      if (!localStorage.getItem(storageKey)) {
        useTower.setState({ data: refreshRisks(seed()) });
      } else {
        const currentData = useTower.getState().data;
        if (
          !currentData.customerOrders?.length ||
          !currentData.rawMaterials?.length
        ) {
          const fresh = seed(currentData.day);
          useTower.setState({
            data: {
              ...currentData,
              customerOrders: currentData.customerOrders?.length
                ? currentData.customerOrders
                : fresh.customerOrders,
              rawMaterials: currentData.rawMaterials?.length
                ? currentData.rawMaterials
                : fresh.rawMaterials,
            },
          });
        }
      }
      if (mounted) setReady(true);
    };
    void initialize();
    return () => {
      mounted = false;
      window.removeEventListener('storage', syncWorkspace);
    };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);
  const visible = useMemo(
    () => (session ? scoped(data, session) : data),
    [data, session],
  );
  if (!ready)
    return (
      <div className="initial-shell" aria-busy="true">
        <div />
        <title>Virtual IT Solutions</title>
        <span>Loading workspace…</span>
      </div>
    );
  return (
    <>
      <Toaster richColors closeButton position="bottom-right" theme={theme} />
      {page === 'login' || !session ? (
        <Login />
      ) : (
        <Shell page={page} data={visible} session={session}>
          {!canRead(session.role, page) ? (
            <>
              <PageTitle
                title="Workspace access"
                description="Switch to a role with access to this module."
              />
              <Link href="/dashboard/" className="button primary">
                Return to dashboard
              </Link>
            </>
          ) : page === 'dashboard' ? (
            <Dashboard data={visible} session={session} />
          ) : (
            <Workspace
              key={page + '-' + session.userId + '-' + session.vendorId}
              page={page}
              data={visible}
              session={session}
            />
          )}
        </Shell>
      )}
    </>
  );
}
