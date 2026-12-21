-- GéoPrisme · Logistique SIKANY : inventaire du matériel de l'école SIKANY géré par GéoPrisme, sorties et retours
create table if not exists public.sik_materiel (
  id bigint generated always as identity primary key,
  code text unique,
  designation text not null,
  categorie text not null default 'autre',
  marque text not null default '',
  modele text not null default '',
  numero_serie text not null default '',
  quantite int not null default 1 check (quantite >= 0),
  emplacement text not null default '',
  etat text not null default 'bon' check (etat in ('bon', 'a_reparer', 'maintenance', 'hors_service', 'perdu')),
  date_acquisition date,
  valeur numeric(14,0),
  notes text not null default '',
  cree_le timestamptz not null default now()
);
create or replace function public.sik_numeroter_materiel() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then new.code := old.code; return new; end if;
  new.code := 'SIK-' || lpad(new.id::text, 3, '0'); return new;
end $$;
drop trigger if exists trg_sik_numero on public.sik_materiel;
create trigger trg_sik_numero before insert or update on public.sik_materiel for each row execute function public.sik_numeroter_materiel();

create table if not exists public.sik_mouvements (
  id bigint generated always as identity primary key,
  numero text unique,
  materiel_id bigint not null references public.sik_materiel(id) on delete restrict,
  quantite int not null default 1 check (quantite > 0),
  beneficiaire text not null,
  type_beneficiaire text not null default 'etudiant' check (type_beneficiaire in ('etudiant', 'formateur', 'classe', 'personnel', 'externe')),
  promotion text not null default '',
  telephone text not null default '',
  motif text not null default '',
  date_sortie date not null default current_date,
  retour_prevu date,
  retour_le date,
  quantite_rendue int,
  etat_retour text check (etat_retour in ('bon', 'a_reparer', 'hors_service', 'perdu')),
  observation text not null default '',
  cree_par uuid default auth.uid(),
  cree_le timestamptz not null default now()
);
create index if not exists sik_mouvements_mat on public.sik_mouvements (materiel_id) where retour_le is null;

-- numéro de bon et contrôle de la quantité disponible
create or replace function public.sik_controle_sortie() returns trigger language plpgsql security definer set search_path = public as $$
declare an text := to_char(coalesce(new.date_sortie, current_date), 'YYYY'); n int; m public.sik_materiel; dehors int;
begin
  select * into m from public.sik_materiel where id = new.materiel_id;
  if tg_op = 'INSERT' then
    if m.etat in ('maintenance', 'hors_service', 'perdu') then raise exception 'Ce matériel n''est pas disponible (état : %).', m.etat; end if;
    select coalesce(sum(quantite), 0) into dehors from public.sik_mouvements where materiel_id = new.materiel_id and retour_le is null;
    if dehors + new.quantite > m.quantite then raise exception 'Quantité insuffisante : % disponible(s) sur %.', m.quantite - dehors, m.quantite; end if;
    perform pg_advisory_xact_lock(hashtext('sik-' || an));
    select coalesce(max(substring(numero from 11)::int), 0) + 1 into n from public.sik_mouvements where numero like 'SIK-' || an || '-%';
    new.numero := 'SIK-' || an || '-' || lpad(n::text, 4, '0');
    new.cree_par := auth.uid(); new.retour_le := null; new.etat_retour := null; new.quantite_rendue := null;
  else
    new.numero := old.numero; new.materiel_id := old.materiel_id; new.cree_par := old.cree_par; new.cree_le := old.cree_le;
    if old.retour_le is not null and not public.est_admin() then raise exception 'Retour déjà enregistré : seul un administrateur peut le corriger.'; end if;
    if new.retour_le is not null and old.retour_le is null then
      new.quantite_rendue := coalesce(new.quantite_rendue, new.quantite);
      if new.quantite_rendue > new.quantite then raise exception 'La quantité rendue dépasse la quantité sortie.'; end if;
      -- matériel endommagé ou perdu : l'état de l'article suit
      if new.etat_retour in ('a_reparer', 'hors_service') then
        update public.sik_materiel set etat = new.etat_retour where id = new.materiel_id and etat = 'bon' and quantite <= 1;
        update public.sik_materiel set notes = concat_ws(E'\n', nullif(notes, ''), to_char(current_date, 'DD/MM/YYYY') || ' : ' || new.quantite_rendue || ' rendu(s) ' || case new.etat_retour when 'a_reparer' then 'à réparer' else 'hors service' end || ', bon ' || new.numero)
          where id = new.materiel_id and quantite > 1;
      end if;
      if new.quantite_rendue < new.quantite or new.etat_retour = 'perdu' then
        update public.sik_materiel set quantite = greatest(0, quantite - (new.quantite - case when new.etat_retour = 'perdu' then 0 else new.quantite_rendue end)),
          notes = concat_ws(E'\n', nullif(notes, ''), to_char(current_date, 'DD/MM/YYYY') || ' : ' || (new.quantite - case when new.etat_retour = 'perdu' then 0 else new.quantite_rendue end) || ' non rendu(s), bon ' || new.numero)
          where id = new.materiel_id;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_sik_sortie on public.sik_mouvements;
create trigger trg_sik_sortie before insert or update on public.sik_mouvements for each row execute function public.sik_controle_sortie();

alter table public.sik_materiel enable row level security;
alter table public.sik_mouvements enable row level security;
drop policy if exists "sik materiel lecture" on public.sik_materiel;
drop policy if exists "sik materiel admin" on public.sik_materiel;
drop policy if exists "sik mouvements lecture" on public.sik_mouvements;
drop policy if exists "sik mouvements saisie" on public.sik_mouvements;
drop policy if exists "sik mouvements maj" on public.sik_mouvements;
drop policy if exists "sik mouvements suppression" on public.sik_mouvements;
create policy "sik materiel lecture" on public.sik_materiel for select to authenticated using (exists (select 1 from public.profils p where p.id = auth.uid() and p.actif));
create policy "sik materiel admin" on public.sik_materiel for all to authenticated using (public.est_admin()) with check (public.est_admin());
create policy "sik mouvements lecture" on public.sik_mouvements for select to authenticated using (exists (select 1 from public.profils p where p.id = auth.uid() and p.actif));
create policy "sik mouvements saisie" on public.sik_mouvements for insert to authenticated with check (public.peut_ecrire());
create policy "sik mouvements maj" on public.sik_mouvements for update to authenticated using (public.peut_ecrire()) with check (public.peut_ecrire());
create policy "sik mouvements suppression" on public.sik_mouvements for delete to authenticated using (public.est_admin());
revoke all on public.sik_materiel, public.sik_mouvements from anon;
grant select, insert, update, delete on public.sik_materiel, public.sik_mouvements to authenticated;

select 'logistique SIKANY prête' as etat, (select count(*) from pg_policies where tablename like 'sik_%') as politiques;
