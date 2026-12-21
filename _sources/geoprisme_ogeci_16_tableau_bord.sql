-- OGECI : données du tableau de bord des dossiers techniques (une ligne par dossier de l'année)
-- Administrateur : tout. Expert : ses dossiers en clair ; ceux des confrères anonymisés (pas de numéro, pas d'expert, position arrondie à 500 m).
create or replace function public.ogeci_dt_tableau(p_annee int)
returns table (mien boolean, numero text, genere_le timestamptz, expert_nom text, expert_cabinet text, region text, nature text,
               lotissement text, surface_m2 numeric, x numeric, y numeric, systeme text, annule boolean, nb_verifications int)
language sql stable security definer set search_path = public as $$
  with v as (select private.ogeci_admin() as adm)
  select r.user_id = auth.uid(),
         case when v.adm or r.user_id = auth.uid() then r.numero end,
         r.genere_le,
         case when v.adm or r.user_id = auth.uid() then r.expert_nom else '(autres géomètres-experts)' end,
         case when v.adm or r.user_id = auth.uid() then r.expert_cabinet else '' end,
         r.region, r.nature, r.lotissement, r.surface_m2,
         case when v.adm or r.user_id = auth.uid() then r.x else round(r.x / 500) * 500 end,
         case when v.adm or r.user_id = auth.uid() then r.y else round(r.y / 500) * 500 end,
         r.systeme, r.annule_le is not null, r.nb_verifications
  from public.ogeci_dt_registre r, v
  where private.ogeci_actif() and extract(year from r.genere_le) in (p_annee, p_annee - 1)
  order by r.genere_le
$$;
revoke all on function public.ogeci_dt_tableau(int) from public, anon;
grant execute on function public.ogeci_dt_tableau(int) to authenticated;
select 'tableau de bord prêt' as etat;
