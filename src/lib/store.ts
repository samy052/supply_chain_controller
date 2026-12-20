'use client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { execute, refreshRisks, validSession, type Command } from './commands';
import { type Data, type Role, type Session } from './model';
import { isVendor } from './navigation';
import { seed } from './seed';

export interface Store {
  data: Data;
  session: Session | null;
  theme: 'light' | 'dark';
  run: (command: Command) => void;
  signIn: (role: Role, password: string, vendorId?: string) => void;
  switchRole: (role: Role, vendorId?: string) => void;
  signOut: () => void;
  switchPlant: (plantId?: string) => void;
  switchVendor: (vendorId: string) => void;
  toggleTheme: () => void;
  replaceDemo: (data: Data, session: Session) => void;
}

type SavedWorkspace = Pick<Store, 'data' | 'theme' | 'session'>;

function sessionForRole(
  data: Data,
  role: Role,
  plantId?: string,
  preferredVendorId?: string,
): Session {
  const user = data.users.find((u) => u.active && u.role === role);
  if (!user) throw new Error('No active demo user is assigned to this role.');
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
      signIn: (role, password, vendorId) => {
        if (password !== '123') throw new Error('Incorrect password. Try again.');
        set({ session: sessionForRole(get().data, role, undefined, vendorId) });
      },
      switchRole: (role, vendorId) => {
        const { data, session } = get();
        if (!session) throw new Error('Sign in to continue.');
        if (session.role !== role || (vendorId && session.vendorId !== vendorId))
          set({
            session: sessionForRole(data, role, session.plantId, vendorId),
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
      name: 'virtual-it-control-tower',
      version: 2,
      // Older workspaces started signed in automatically. Keep their data and theme.
      migrate: (saved): SavedWorkspace => ({
        ...(saved as SavedWorkspace),
        session: null,
      }),
      skipHydration: true,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ data, session, theme }) => ({ data, session, theme }),
    },
  ),
);
