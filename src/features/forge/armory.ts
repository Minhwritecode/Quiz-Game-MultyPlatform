import { z } from 'zod';
import { createStore } from 'zustand/vanilla';
import type { PreferenceStorage } from '@/features/preferences/domain/storage';
import { takeHit } from '@/features/study/domain/combatHealth';

export const swordSchema = z.object({
  id: z.string().uuid(),
  forged_at: z.number().int().positive().max(8640000000000000),
  marks: z.array(z.boolean()).length(3),
});
export type Sword = z.infer<typeof swordSchema>;
const cacheSchema = z.object({
  swords: z.array(swordSchema),
  equipped: z.string().uuid().nullable(),
  pending: z.array(z.string().uuid()),
  changed: z.boolean(),
});
type Cache = z.infer<typeof cacheSchema>;
export type ArmorySync = (owner: string, blades: Sword[], selection: string | null | undefined, known: readonly Sword[]) =>
  Promise<{ swords: Sword[]; equipped: string | null }>;

export function rankOf(sword: Sword) {
  return sword.marks.filter(Boolean).length;
}
export function guardPercent(sword: Sword) {
  return 10 + 5 * rankOf(sword);
}

// Apply the guard to the rolled damage before clamping it to the player's HP.
// Instant knockouts retain the same odds. Never reroll a resolved attack.
export function guardHit(hp: number, sword?: Sword, roll = Math.random()) {
  const hit = takeHit(100, roll);
  const protection = sword && hit.damage < 100 ? Math.round(hit.damage * guardPercent(sword) / 100) : 0;
  const damage = Math.min(hp, hit.damage - protection);
  return { remaining: hp - damage, damage, critical: hit.critical, blocked: Math.min(hp, hit.damage) - damage };
}

function union(local: Sword[], remote: Sword[]) {
  const values = new Map<string, Sword>();
  for (const item of [...local, ...remote]) values.set(item.id, item);
  return [...values.values()].sort((a, b) => b.forged_at - a.forged_at || a.id.localeCompare(b.id));
}

type State = Cache & {
  ready: boolean;
  syncing: boolean;
  offline: boolean;
  saveFailed: boolean;
  saving: boolean;
};
const fresh = (): Cache => ({ swords: [], equipped: null, pending: [], changed: false });

// Each store and its asynchronous work are permanently bound to a single owner.
export function createArmory(owner: string, storage: PreferenceStorage, cloud?: ArmorySync) {
  const key = 'papyrus.armory.v1.' + owner;
  const store = createStore<State>(() => ({
    ...fresh(), ready: false, syncing: false, offline: false, saveFailed: false, saving: false,
  }));
  const get = store.getState;
  const set = store.setState;
  let hydration: Promise<void> | undefined;
  let writes = Promise.resolve();
  let inFlight: Promise<void> | undefined;
  let selectionVersion = 0;
  let retrySync = false;
  let syncedAt = 0;

  function hydrate() {
    return hydration ??= (async () => {
      const raw = await storage.getItem(key);
      const cached = raw ? cacheSchema.parse(JSON.parse(raw)) : fresh();
      const swords = union([], cached.swords);
      set({ ...cached, swords, ready: true, saveFailed: false,
        equipped: swords.some(s => s.id === cached.equipped) ? cached.equipped : null });
    })().catch(() => {
      hydration = undefined;
      set({ saveFailed: true });
    });
  }

  function persist() {
    set({ saving: true });
    const task = writes.then(async () => {
      const { swords, equipped, changed, pending } = get();
      const serialized = JSON.stringify({ swords, equipped, changed, pending });
      await storage.setItem(key, serialized);
      // The preferences adapter can fall back to IndexedDB or swallow quota errors.
      if (await storage.getItem(key) !== serialized) throw new Error('armory_storage_full');
    }).then(() => set({ saveFailed: false }), () => set({ saveFailed: true }));
    writes = task;
    return task.then(() => { if (writes === task) set({ saving: false }); });
  }

  async function refresh(ifStale = false) {
    await hydrate();
    if (!get().ready || !cloud) return;
    if (inFlight) {
      if (!ifStale) retrySync = true;
      return inFlight;
    }
    const { offline, changed, pending } = get();
    if (ifStale && syncedAt && !offline && !changed && !pending.length && Date.now() - syncedAt < 30_000) return;
    const version = selectionVersion;
    const snapshot = get();
    const ids = new Set(snapshot.pending);
    set({ syncing: true });
    inFlight = (async () => {
      const remote = await cloud(owner, snapshot.swords.filter(s => ids.has(s.id)),
        snapshot.changed ? snapshot.equipped : undefined, snapshot.swords);
      const current = get();
      const swords = remote.swords.length ? union(current.swords, remote.swords) : current.swords;
      const newerChoice = version !== selectionVersion;
      const choice = newerChoice ? current.equipped : remote.equipped;
      const equipped = choice && swords.some(s => s.id === choice) ? choice : null;
      syncedAt = Date.now();
      const dirty = ids.size > 0 || snapshot.changed || remote.swords.length > 0 || equipped !== current.equipped;
      set({
        swords, equipped,
        changed: newerChoice, pending: current.pending.filter(id => !ids.has(id)), offline: false,
      });
      if (dirty) await persist();
    })().catch(() => set({ offline: true })).finally(() => {
      inFlight = undefined;
      set({ syncing: false });
      if (retrySync) { retrySync = false; void refresh(); }
    });
    return inFlight;
  }

  async function save(sword: Sword) {
    await hydrate();
    if (!get().ready) return;
    if (!get().swords.some(s => s.id === sword.id)) {
      set({ swords: union(get().swords, [swordSchema.parse(sword)]),
        pending: cloud ? [...get().pending, sword.id] : [] });
    }
    await persist();
    void refresh();
  }

  async function equip(id: string | null) {
    await hydrate();
    if (!get().ready || (id !== null && !get().swords.some(s => s.id === id))) return;
    selectionVersion++;
    set({ equipped: id, changed: !!cloud });
    await persist();
    void refresh();
  }

  async function retry() {
    if (get().ready && get().saveFailed) await persist();
    await refresh();
  }

  return { owner, store, refresh, refreshIfStale: () => refresh(true), retry, save, equip };
}

type Armory = ReturnType<typeof createArmory>;

// Drop inactive accounts once their writes have settled. A failed local save
// must remain in memory for retry, even when switching accounts.
export function inventoryCache(create: (owner: string) => Armory) {
  const inventories = new Map<string, Armory>();
  return (owner: string) => {
    for (const [id, entry] of inventories) {
      if (id === owner) continue;
      const state = entry.store.getState();
      if (state.ready && !state.saving && !state.syncing && !state.saveFailed) inventories.delete(id);
    }
    let entry = inventories.get(owner);
    if (!entry) {
      entry = create(owner);
      inventories.set(owner, entry);
    }
    return entry;
  };
}
