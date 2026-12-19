-- Personal collection. Weapon effects apply to solo games only.
CREATE TABLE "public"."forge_loadouts" (
  "owner_id"    uuid NOT NULL,
  "equipped_id" uuid,
  CONSTRAINT "forge_loadouts_pkey" PRIMARY KEY (owner_id)
);

ALTER TABLE "public"."forge_loadouts"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."forge_loadouts" FROM public, anon, authenticated;

CREATE TABLE "public"."forge_weapons" (
  "owner_id"  uuid      NOT NULL,
  "id"        uuid      NOT NULL,
  "forged_at" bigint    NOT NULL,
  "marks"     boolean[] NOT NULL,
  CONSTRAINT "forge_weapons_forged_at_check" CHECK (((forged_at >= 1) AND (forged_at <= '8640000000000000'::bigint))),
  CONSTRAINT "forge_weapons_marks_check" CHECK (((array_ndims(marks) = 1) AND (cardinality(marks) = 3) AND (array_position(marks, NULL::boolean) IS NULL))),
  CONSTRAINT "forge_weapons_pkey" PRIMARY KEY (owner_id, id)
);

ALTER TABLE "public"."forge_weapons"
  ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "public"."forge_weapons" FROM public, anon, authenticated;

ALTER TABLE "public"."forge_loadouts"
  ADD CONSTRAINT "forge_loadouts_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."forge_weapons"
  ADD CONSTRAINT "forge_weapons_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE "public"."forge_loadouts"
  ADD CONSTRAINT "forge_loadouts_owner_id_equipped_id_fkey" FOREIGN KEY (owner_id, equipped_id) REFERENCES public.forge_weapons(owner_id, id) ON DELETE CASCADE;

CREATE INDEX forge_weapons_recent ON public.forge_weapons USING btree (owner_id, forged_at DESC, id);

CREATE POLICY "change_own_loadout" ON "public"."forge_loadouts"
  FOR UPDATE
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = owner_id))
  WITH CHECK ((( SELECT auth.uid() AS uid) = owner_id));

CREATE POLICY "create_own_loadout" ON "public"."forge_loadouts"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((( SELECT auth.uid() AS uid) = owner_id));

CREATE POLICY "read_own_loadout" ON "public"."forge_loadouts"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = owner_id));

CREATE POLICY "forge_own_blades" ON "public"."forge_weapons"
  FOR INSERT
  TO "authenticated"
  WITH CHECK ((( SELECT auth.uid() AS uid) = owner_id));

CREATE POLICY "read_own_blades" ON "public"."forge_weapons"
  FOR SELECT
  TO "authenticated"
  USING ((( SELECT auth.uid() AS uid) = owner_id));

create index forge_loadouts_weapon on public.forge_loadouts (owner_id, equipped_id);
grant select, insert on public.forge_weapons to authenticated;
grant select, insert, update on public.forge_loadouts to authenticated;
