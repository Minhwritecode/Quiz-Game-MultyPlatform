import { supabase } from '@/core/network/supabase';
import { swordSchema, type ArmorySync, type Sword } from '../armory';

type Page = { swords: Sword[]; count: number | null };
type ReadPage = (cursor: Sword | undefined, limit: number) => Promise<Page>;

// Weapons are immutable and insert-only. Use the live row count rather than
// assuming offline weapons uploaded by a second device have newer timestamps.
export async function readNewSwords(known: readonly Sword[], readPage: ReadPage) {
  const seen = new Set(known.map(sword => sword.id));
  const additions: Sword[] = [];
  let expected: number | null = null;
  let cursor: Sword | undefined;
  for (;;) {
    const limit = !cursor && known.length ? 20 : 250;
    const page = await readPage(cursor, limit);
    if (!cursor) expected = page.count;
    for (const sword of page.swords) {
      if (!seen.has(sword.id)) additions.push(sword);
      seen.add(sword.id);
    }
    if (page.swords.length < limit || (expected !== null && seen.size === expected)) break;
    cursor = page.swords.at(-1);
  }
  return additions;
}

export function armorySync(currentOwner: () => string | undefined): ArmorySync {
  return async (owner, blades, selection, known) => {
    const db = supabase;
    const assertOwner = () => {
      if (currentOwner() !== owner) throw new Error('armory_account_changed');
    };
    if (!db) throw new Error('armory_offline');
    assertOwner();
    if (blades.length) {
      const { error } = await db.from('forge_weapons')
        .upsert(blades.map(s => ({ ...s, owner_id: owner })), { onConflict: 'owner_id,id', ignoreDuplicates: true });
      if (error) throw error;
    }
    if (selection !== undefined) {
      assertOwner();
      const { error } = await db.from('forge_loadouts').upsert({ owner_id: owner, equipped_id: selection });
      if (error) throw error;
    }
    assertOwner();
    const loadout = await db.from('forge_loadouts').select('equipped_id').eq('owner_id', owner).maybeSingle();
    if (loadout.error) throw loadout.error;
    const swords = await readNewSwords(known, async (cursor, limit) => {
      assertOwner();
      let query = db.from('forge_weapons').select('id,marks,forged_at', cursor ? {} : { count: 'exact' })
        .eq('owner_id', owner).order('forged_at', { ascending: false }).order('id').limit(limit);
      if (cursor) {
        query = query.or(`forged_at.lt.${cursor.forged_at},and(forged_at.eq.${cursor.forged_at},id.gt.${cursor.id})`);
      }
      const { data, count, error } = await query;
      if (error) throw error;
      return { swords: swordSchema.array().parse(data), count };
    });
    assertOwner();
    return { swords, equipped: loadout.data?.equipped_id ?? null };
  };
}
