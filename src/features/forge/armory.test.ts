import { createArmory, inventoryCache, guardHit, guardPercent, rankOf, swordSchema, type ArmorySync, type Sword } from './armory';
import { takeHit } from '@/features/study/domain/combatHealth';

const first: Sword = { id: '11111111-1111-4111-8111-111111111111', marks: [true, true, true], forged_at: 12 };
const second: Sword = { id: '22222222-2222-4222-8222-222222222222', marks: [true, false, true], forged_at: 15 };

function memory() {
  const values = new Map<string, string>();
  return {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, data: string) => { values.set(key, data); },
    removeItem: async (key: string) => { values.delete(key); },
  };
}

it('keeps all blades, including identical grades, and isolates owners and guests after reload', async () => {
  const storage = memory();
  const alice = createArmory('alice', storage);
  const bob = createArmory('bob', storage);
  const copy = { ...second, marks: [...first.marks] };
  await Promise.all([alice.save(first), alice.save(first), alice.save(copy), bob.save(first)]);
  await alice.equip(copy.id);
  await bob.equip(copy.id);
  expect(bob.store.getState()).toMatchObject({ equipped: null, swords: [first] });
  const guest = createArmory('guest', storage);
  await guest.refresh();
  expect(guest.store.getState().swords).toEqual([]);
  const restored = createArmory('alice', storage);
  await restored.refresh();
  expect(restored.store.getState()).toMatchObject({ swords: [copy, first], equipped: copy.id });
  await restored.equip(first.id);
  expect(restored.store.getState().equipped).toEqual(first.id);
  await restored.equip(null);
  const after = createArmory('alice', storage);
  await after.refresh();
  expect(after.store.getState()).toMatchObject({ swords: [copy, first], equipped: null });
});

it('saves a pending loadout locally and merges new remote blades on reconnect', async () => {
  const storage = memory();
  const a = createArmory('alice', storage, async () => { throw new Error('offline'); });
  await a.save(first);
  await a.equip(first.id);
  await a.refresh();
  expect(a.store.getState()).toMatchObject({ offline: true, pending: [first.id], changed: true });
  const cloud: ArmorySync = async (owner, blades, selection) => {
    expect(owner).toBe('alice');
    expect(blades).toEqual([first]);
    expect(selection).toBe(first.id);
    return { swords: [first, second], equipped: first.id };
  };
  const b = createArmory('alice', storage, cloud);
  await b.refresh();
  expect(b.store.getState()).toMatchObject({ swords: [second, first], equipped: first.id, offline: false, pending: [], changed: false });
});

it('a delayed download cannot undo a more recent equipment choice', async () => {
  let release!: () => void;
  const latch = new Promise<void>(resolve => { release = resolve; });
  const storage = memory();
  const local = createArmory('alice', storage);
  await local.save(first);
  await local.save(second);
  await local.equip(first.id);
  const selections: (string | null | undefined)[] = [];
  const a = createArmory('alice', storage, async (_, __, selection) => {
    selections.push(selection);
    await latch;
    return { swords: [first, second], equipped: selection ?? first.id };
  });
  const pending = a.refresh();
  await a.equip(second.id);
  release();
  await pending;
  expect(a.store.getState().equipped).toBe(second.id);
  expect(selections).toContain(second.id);
});

it('warns if local persistence silently failed and allows retry without duplicating the item', async () => {
  const storage = memory();
  jest.spyOn(storage, 'setItem').mockResolvedValueOnce(undefined);
  const a = createArmory('guest', storage);
  await a.save(first);
  expect(a.store.getState().saveFailed).toBe(true);
  await a.retry();
  expect(a.store.getState()).toMatchObject({ saveFailed: false, swords: [first] });
  expect(swordSchema.safeParse({ ...first, marks: [true] }).success).toBe(false);
});

it('keeps the original damage roll and instant knockout while guarding nonlethal damage before HP clamping', () => {
  const base = takeHit(100, .96);
  expect(guardHit(100, undefined, .96)).toEqual({ ...base, blocked: 0 });
  for (let rank = 0; rank <= 3; rank++) {
    const sword = { ...first, marks: [0, 1, 2].map(i => i < rank) };
    expect(rankOf(sword)).toBe(rank);
    expect(guardPercent(sword)).toBe(10 + rank * 5);
    expect(guardHit(100, sword, .96).blocked).toBe(Math.round(base.damage * (10 + rank * 5) / 100));
    expect(guardHit(100, sword, .99)).toEqual({ remaining: 0, damage: 100, critical: true, blocked: 0 });
  }
  expect(guardHit(32, first, .89)).toEqual({ remaining: 6, damage: 26, critical: true, blocked: 6 });
  expect(guardHit(3, first, .89)).toMatchObject({ remaining: 0, damage: 3, blocked: 0 });
});

it('coalesces focus refreshes but still forces a manual refresh without rewriting unchanged cache', async () => {
  const storage = memory();
  const persist = jest.spyOn(storage, 'setItem');
  const cloud = jest.fn(async () => ({ swords: [], equipped: null }));
  const a = createArmory('alice', storage, cloud);
  await Promise.all([a.refreshIfStale(), a.refreshIfStale()]);
  await a.refreshIfStale();
  expect(cloud).toHaveBeenCalledTimes(1);
  await a.retry();
  expect(cloud).toHaveBeenCalledTimes(2);
  expect(persist).not.toHaveBeenCalled();
});

it('evicts settled owners but preserves pending offline work and failed writes', async () => {
  const storage = memory();
  const inventories = inventoryCache(owner => createArmory(owner, storage, async () => { throw Error('offline'); }));
  const alice = inventories('alice');
  await alice.save(first);
  await alice.refresh();
  const bob = inventories('bob');
  jest.spyOn(storage, 'setItem').mockResolvedValueOnce(undefined);
  await bob.save(second);
  await bob.refresh();
  expect(bob.store.getState().saveFailed).toBe(true);
  const restored = inventories('alice');
  await restored.refresh();
  expect(restored).not.toBe(alice);
  expect(restored.store.getState()).toMatchObject({ swords: [first], pending: [first.id] });
  expect(inventories('bob')).toBe(bob);
  expect(bob.store.getState().swords).toEqual([second]);
});
