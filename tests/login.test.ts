import assert from 'node:assert/strict';
import test from 'node:test';
import { validSession } from '../src/lib/commands';
import {
  admin,
  roles,
  vendorCoordinator,
  vendorProduction,
} from '../src/lib/model';
import {
  dashboardTitle,
  moduleLabel,
  workspaceName,
} from '../src/lib/navigation';
import { demoAdmin } from '../src/lib/seed';

test('dashboard branding follows the signed-in role', () => {
  for (const role of roles) {
    const vendor = role === vendorCoordinator || role === vendorProduction;
    assert.equal(
      workspaceName(role),
      vendor ? 'Vendor Portal' : 'Control Tower',
    );
    assert.equal(
      dashboardTitle(role),
      vendor ? 'Vendor Dashboard' : 'Control Tower Dashboard',
    );
    assert.equal(
      moduleLabel('dashboard', role),
      vendor ? 'Vendor Dashboard' : 'Control Tower',
    );
    assert.equal(moduleLabel('purchase-orders', role), 'Purchase Orders');
  }
});

test('demo login requires the shared password for every role', async (t) => {
  // Zustand looks up browser storage when the store module is loaded.
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const entries = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => entries.get(key) ?? null,
      setItem: (key: string, value: string) => entries.set(key, value),
      removeItem: (key: string) => entries.delete(key),
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });

  const { useTower } = await import('../src/lib/store');
  const { data, signIn, signOut, switchRole } = useTower.getState();
  assert.equal(useTower.getState().session, null);
  assert.throws(() => switchRole(admin), /Sign in/);

  for (const role of roles) {
    assert.throws(() => signIn(role, 'wrong'), /Incorrect password/);
    assert.equal(useTower.getState().session, null);
    signIn(role, '123');
    const { session } = useTower.getState();
    assert.ok(session && validSession(data, session));
    assert.equal(session.role, role);
    signOut();
    assert.equal(useTower.getState().session, null);
  }

  await t.test('upgrades keep data and clear automatic sign-in', async () => {
    const saved = { ...data, day: '2026-12-19' };
    const state = { data: saved, theme: 'dark', session: demoAdmin };
    entries.set(
      'virtual-it-control-tower',
      JSON.stringify({ version: 1, state }),
    );
    await useTower.persist.rehydrate();
    assert.equal(useTower.getState().session, null);
    assert.equal(useTower.getState().theme, 'dark');
    assert.equal(useTower.getState().data.day, saved.day);
  });
});
