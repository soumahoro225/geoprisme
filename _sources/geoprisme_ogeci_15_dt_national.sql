-- OGECI : registre national des dossiers techniques montés par les géomètres-experts sur la plateforme
-- 1) identité de géomètre-expert de chaque compte ; 2) registre des dossiers (numéro, code QR) ; 3) vérification publique ; 4) statistiques annuelles

-- 1) identité déclarée par chaque compte
create table if not exists public.ogeci_comptes_experts (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  expert_nom text not null check (length(trim(expert_nom)) > 2),
  expert_cabinet text not null default '',
  region text not null default '',
  numero_oge text not null default '',
  adresse text not null default '',
  declare_le timestamptz not null default now()
);
alter table public.ogeci_comptes_experts enable row level security;
drop policy if exists "experts lecture" on public.ogeci_comptes_experts;
drop policy if exists "experts declaration" on public.ogeci_comptes_experts;
drop policy if exists "experts modification" on public.ogeci_comptes_experts;
create policy "experts lecture" on public.ogeci_comptes_experts for select to authenticated using (user_id = auth.uid() or private.ogeci_admin());
create policy "experts declaration" on public.ogeci_comptes_experts for insert to authenticated with check (user_id = auth.uid() and private.ogeci_actif());
create policy "experts modification" on public.ogeci_comptes_experts for update to authenticated using (user_id = auth.uid() or private.ogeci_admin()) with check (user_id = auth.uid() or private.ogeci_admin());
revoke all on table public.ogeci_comptes_experts from anon;
grant select, insert, update on table public.ogeci_comptes_experts to authenticated;

-- 2) registre national
create table if not exists public.ogeci_dt_registre (
  id bigint generated always as identity primary key,
  code text not null unique,
  numero text unique,
  nature text not null default 'MORCELLEMENT',
  centre text not null default '',
  lotissement text not null default '',
  ilot text not null default '',
  lot text not null default '',
  surface_m2 numeric(14,3),
  nb_bornes int,
  systeme text not null default '',
  x numeric(14,3),
  y numeric(14,3),
  demandeurs text not null default '',
  empreinte text not null,
  user_id uuid references auth.users(id) on delete set null,
  expert_nom text not null default '',
  expert_cabinet text not null default '',
  region text not null default '',
  genere_le timestamptz not null default now(),
  annule_le timestamptz,
  annule_par uuid,
  motif_annulation text,
  nb_verifications int not null default 0,
  derniere_verification timestamptz
);
create index if not exists ogeci_dt_empreinte on public.ogeci_dt_registre (empreinte);
create index if not exists ogeci_dt_date on public.ogeci_dt_registre (genere_le);
create index if not exists ogeci_dt_user on public.ogeci_dt_registre (user_id);

create or replace function private.ogeci_numeroter_dt() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare an text := to_char(now(), 'YYYY'); n int; alpha text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; b bytea; c text; i int; e public.ogeci_comptes_experts;
begin
  select * into e from public.ogeci_comptes_experts where user_id = auth.uid();
  if not found then raise exception 'Déclarez d''abord votre identité de géomètre-expert.'; end if;
  perform pg_advisory_xact_lock(hashtext('ogeci-dt-' || an));
  select coalesce(max(substring(numero from 15)::int), 0) + 1 into n from public.ogeci_dt_registre where numero like 'OGECI-DT-' || an || '-%';
  new.numero := 'OGECI-DT-' || an || '-' || lpad(n::text, 5, '0');
  loop
    b := gen_random_bytes(8); c := '';
    for i in 0..7 loop c := c || substr(alpha, (get_byte(b, i) % 32) + 1, 1); end loop;
    c := substr(c, 1, 4) || '-' || substr(c, 5, 4);
    exit when not exists (select 1 from public.ogeci_dt_registre where code = c);
  end loop;
  new.code := c;
  new.user_id := auth.uid(); new.genere_le := now();
  new.expert_nom := e.expert_nom; new.expert_cabinet := e.expert_cabinet; new.region := e.region;
  new.annule_le := null; new.annule_par := null; new.motif_annulation := null;
  new.nb_verifications := 0; new.derniere_verification := null;
  return new;
end $$;
drop trigger if exists trg_ogeci_numero_dt on public.ogeci_dt_registre;
create trigger trg_ogeci_numero_dt before insert on public.ogeci_dt_registre for each row execute function private.ogeci_numeroter_dt();

-- registre immuable : seule l'annulation (avec motif) ou son retrait, par l'expert auteur ou un administrateur
create or replace function private.ogeci_proteger_dt() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('gp.verif', true) = 'oui' then
    new := old; new.nb_verifications := old.nb_verifications + 1; new.derniere_verification := now(); return new;
  end if;
  if not (old.user_id = auth.uid() or private.ogeci_admin()) then raise exception 'Seul l''expert auteur ou un administrateur peut annuler ce dossier.'; end if;
  new.id := old.id; new.code := old.code; new.numero := old.numero; new.nature := old.nature; new.centre := old.centre;
  new.lotissement := old.lotissement; new.ilot := old.ilot; new.lot := old.lot; new.surface_m2 := old.surface_m2;
  new.nb_bornes := old.nb_bornes; new.systeme := old.systeme; new.x := old.x; new.y := old.y; new.demandeurs := old.demandeurs;
  new.empreinte := old.empreinte; new.user_id := old.user_id; new.genere_le := old.genere_le;
  new.expert_nom := old.expert_nom; new.expert_cabinet := old.expert_cabinet; new.region := old.region;
  new.nb_verifications := old.nb_verifications; new.derniere_verification := old.derniere_verification;
  if new.annule_le is not null and old.annule_le is null then
    if coalesce(trim(new.motif_annulation), '') = '' then raise exception 'Indiquez le motif de l''annulation.'; end if;
    new.annule_le := now(); new.annule_par := auth.uid();
  elsif new.annule_le is null and old.annule_le is not null then
    new.annule_par := null; new.motif_annulation := null;
  else
    new.annule_le := old.annule_le; new.annule_par := old.annule_par; new.motif_annulation := old.motif_annulation;
  end if;
  return new;
end $$;
drop trigger if exists trg_ogeci_proteger_dt on public.ogeci_dt_registre;
create trigger trg_ogeci_proteger_dt before update on public.ogeci_dt_registre for each row execute function private.ogeci_proteger_dt();

alter table public.ogeci_dt_registre enable row level security;
drop policy if exists "ogeci dt lecture" on public.ogeci_dt_registre;
drop policy if exists "ogeci dt creation" on public.ogeci_dt_registre;
drop policy if exists "ogeci dt annulation" on public.ogeci_dt_registre;
create policy "ogeci dt lecture" on public.ogeci_dt_registre for select to authenticated using (user_id = auth.uid() or private.ogeci_admin());
create policy "ogeci dt creation" on public.ogeci_dt_registre for insert to authenticated with check (private.ogeci_actif());
create policy "ogeci dt annulation" on public.ogeci_dt_registre for update to authenticated using (user_id = auth.uid() or private.ogeci_admin()) with check (true);
revoke all on table public.ogeci_dt_registre from anon;
grant select, insert, update on table public.ogeci_dt_registre to authenticated;

-- 3) vérification publique (QR code) : pas de demandeur, mais l'expert et son cabinet
create or replace function public.verifier_dt_ogeci(p_code text)
returns table (numero text, nature text, centre text, lotissement text, ilot text, lot text, surface_m2 numeric,
               nb_bornes int, genere_le timestamptz, annule boolean, annule_le timestamptz, expert_nom text, expert_cabinet text)
language plpgsql volatile security definer set search_path = public as $$
declare c text := upper(regexp_replace(coalesce(p_code, ''), '[^0-9A-Za-z]', '', 'g'));
begin
  if length(c) <> 8 then return; end if;
  c := substr(c, 1, 4) || '-' || substr(c, 5, 4);
  perform set_config('gp.verif', 'oui', true);
  update public.ogeci_dt_registre r set nb_verifications = r.nb_verifications + 1 where r.code = c;
  perform set_config('gp.verif', 'non', true);
  return query select r.numero, r.nature, r.centre, r.lotissement, r.ilot, r.lot, r.surface_m2, r.nb_bornes, r.genere_le,
                      r.annule_le is not null, r.annule_le, r.expert_nom, r.expert_cabinet
               from public.ogeci_dt_registre r where r.code = c;
end $$;
revoke all on function public.verifier_dt_ogeci(text) from public;
grant execute on function public.verifier_dt_ogeci(text) to anon, authenticated;

-- 4) statistiques : un administrateur voit chaque expert ; un expert voit ses chiffres et le total national
create or replace function public.ogeci_dt_stats(p_annee int)
returns table (expert_nom text, expert_cabinet text, region text, mois int, nb bigint, nb_annules bigint, surface numeric)
language sql stable security definer set search_path = public as $$
  select case when private.ogeci_admin() or r.user_id = auth.uid() then r.expert_nom else '(autres géomètres-experts)' end,
         case when private.ogeci_admin() or r.user_id = auth.uid() then r.expert_cabinet else '' end,
         case when private.ogeci_admin() or r.user_id = auth.uid() then r.region else '' end,
         extract(month from r.genere_le)::int,
         count(*) filter (where r.annule_le is null), count(*) filter (where r.annule_le is not null),
         coalesce(sum(r.surface_m2) filter (where r.annule_le is null), 0)
  from public.ogeci_dt_registre r
  where private.ogeci_actif() and extract(year from r.genere_le) = p_annee
  group by 1, 2, 3, 4
$$;
revoke all on function public.ogeci_dt_stats(int) from public, anon;
grant execute on function public.ogeci_dt_stats(int) to authenticated;

select 'registre national prêt' as etat,
  (select count(*) from pg_policies where tablename in ('ogeci_dt_registre', 'ogeci_comptes_experts')) as politiques;
