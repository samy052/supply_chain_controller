'use client';
import { create } from 'zustand';
import {
  persist,
  type PersistStorage,
  type StorageValue,
} from 'zustand/middleware';
import { execute, refreshRisks, validSession, type Command } from './commands';
import { customer, type Data, type Role, type Session } from './model';
import { isVendor } from './navigation';
import { seed, withCustomerAccounts } from './seed';
import { restoreLeads } from './sourcing';

export interface Store {
  data: Data;
  session: Session | null;
  theme: 'light' | 'dark';
  run: (command: Command) => void;
  signIn: (role: Role, password: string, accountId?: string) => void;
  switchRole: (role: Role, accountId?: string) => void;
  signOut: () => void;
  switchPlant: (plantId?: string) => void;
  switchVendor: (vendorId: string) => void;
  toggleTheme: () => void;
  replaceDemo: (data: Data, session: Session) => void;
}

type SavedWorkspace = Pick<Store, 'data' | 'theme' | 'session'>;
export const storageKey = 'virtual-it-control-tower';

// Open demo tabs share orders and notifications while keeping their own login.
// A new tab still starts with the last saved browser session.
const workspaceStorage: PersistStorage<SavedWorkspace> = {
  getItem(key) {
    const value = localStorage.getItem(key);
    if (!value) return null;
    const saved: StorageValue<SavedWorkspace> = JSON.parse(value);
    if (typeof window !== 'undefined') {
      const tab = sessionStorage.getItem(key);
      const session: Session | null = tab
        ? JSON.parse(tab)
        : saved.state.session;
      saved.state.session =
        session && validSession(saved.state.data, session) ? session : null;
      sessionStorage.setItem(key, JSON.stringify(saved.state.session));
    }
    return saved;
  },
  setItem(key, value) {
    if (typeof window !== 'undefined')
      sessionStorage.setItem(key, JSON.stringify(value.state.session));
    localStorage.setItem(key, JSON.stringify(value));
  },
  removeItem(key) {
    if (typeof window !== 'undefined') sessionStorage.removeItem(key);
    localStorage.removeItem(key);
  },
};

function sessionForRole(
  data: Data,
  role: Role,
  plantId?: string,
  accountId?: string,
): Session {
  const user = data.users.find(
    (u) =>
      u.active &&
      u.role === role &&
      (role !== customer || !accountId || u.id === accountId),
  );
  if (!user) throw new Error('No active demo user is assigned to this role.');
  const preferredVendorId = isVendor(role) ? accountId : undefined;
  const vendorId = isVendor(role)
    ? preferredVendorId &&
      user.vendorIds.includes(preferredVendorId) &&
      data.vendors.some(
        (v) =>
          v.id === preferredVendorId &&
          ['Active', 'Approved'].includes(v.status),
      )
      ? preferredVendorId
      : user.vendorIds.find((id) =>
          data.vendors.some(
            (v) => v.id === id && ['Active', 'Approved'].includes(v.status),
          ),
        )
    : undefined;
  const session = { role, userId: user.id, vendorId, plantId };
  if (!validSession(data, session))
    throw new Error('No active vendor is assigned to this user.');
  return session;
}

export const useTower = create<Store>()(
  persist(
    (set, get) => ({
      data: refreshRisks(seed('2026-12-11')),
      session: null,
      theme: 'light',
      run: (command) => {
        const { data, session } = get();
        if (!session) throw new Error('Sign in to continue.');
        const next = execute(data, session, command);
        set({
          data: next,
          session: validSession(next, session) ? session : null,
        });
      },
      signIn: (role, password, accountId) => {
        if (password !== '123')
          throw new Error('Incorrect password. Try again.');
        set({
          session: sessionForRole(get().data, role, undefined, accountId),
        });
      },
      switchRole: (role, accountId) => {
        const { data, session } = get();
        if (!session) throw new Error('Sign in to continue.');
        if (
          session.role !== role ||
          (accountId &&
            (role === customer ? session.userId : session.vendorId) !==
              accountId)
        )
          set({
            session: sessionForRole(data, role, session.plantId, accountId),
          });
      },
      signOut: () => set({ session: null }),
      switchPlant: (plantId) => {
        const { data, session } = get();
        if (
          session &&
          (!plantId || data.plants.some((p) => p.id === plantId && p.active))
        )
          set({ session: { ...session, plantId } });
      },
      switchVendor: (vendorId) => {
        const { data, session } = get();
        if (session && validSession(data, { ...session, vendorId }))
          set({ session: { ...session, vendorId } });
      },
      toggleTheme: () =>
        set({ theme: get().theme === 'light' ? 'dark' : 'light' }),
      replaceDemo: (data, session) => {
        if (!get().session) throw new Error('Sign in to continue.');
        if (validSession(data, session)) set({ data, session });
      },
    }),
    {
      name: storageKey,
      version: 4,
      migrate: (saved, version): SavedWorkspace => {
        const workspace = saved as SavedWorkspace;
        return {
          ...workspace,
          data: withCustomerAccounts(
            version < 3 ? restoreLeads(workspace.data) : workspace.data,
          ),
          session: version < 2 ? null : workspace.session,
        };
      },
      skipHydration: true,
      storage: workspaceStorage,
      partialize: ({ data, session, theme }) => ({ data, session, theme }),
    },
  ),
);
