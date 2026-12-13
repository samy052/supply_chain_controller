'use client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { execute, refreshRisks, validSession, type Command } from './commands';
import { type Data, type Role, type Session } from './model';
import { isVendor } from './navigation';
import { demoAdmin, seed } from './seed';

export interface Store {
  data: Data;
  session: Session | null;
  theme: 'light' | 'dark';
  run: (command: Command) => void;
  signIn: (role: Role, userId?: string, vendorId?: string) => void;
  signOut: () => void;
  switchPlant: (plantId?: string) => void;
  switchVendor: (vendorId: string) => void;
  toggleTheme: () => void;
  replaceDemo: (data: Data, session: Session) => void;
}
export const useTower = create<Store>()(
  persist(
    (set, get) => ({
      data: refreshRisks(seed('2026-12-11')),
      session: demoAdmin,
      theme: 'light',
      run: (command) => {
        const { data, session } = get();
        if (!session) throw new Error('Sign in to continue.');
        const next = execute(data, session, command);
        set({
          data: next,
          session: validSession(next, session) ? session : demoAdmin,
        });
      },
      signIn: (role, userId, vendorId) => {
        const { data, session } = get();
        const user = data.users.find(
          (u) => u.active && u.role === role && (!userId || u.id === userId),
        );
        if (!user)
          throw new Error('No active demo user is assigned to this role.');
        const vendor = isVendor(role)
          ? (vendorId ??
            user.vendorIds.find((id) =>
              data.vendors.some(
                (v) => v.id === id && ['Active', 'Approved'].includes(v.status),
              ),
            ))
          : undefined;
        const next = {
          role,
          userId: user.id,
          vendorId: vendor,
          plantId: session?.plantId,
        };
        if (!validSession(data, next))
          throw new Error('Choose an authorized active vendor.');
        set({ session: next });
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
        if (validSession(data, session)) set({ data, session });
      },
    }),
    {
      name: 'virtual-it-control-tower',
      version: 1,
      skipHydration: true,
      storage: createJSONStorage(() => localStorage),
      partialize: ({ data, session, theme }) => ({ data, session, theme }),
    },
  ),
);
