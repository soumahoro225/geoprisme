-- Logistique SIKANY : inventaire d'école (niveau maternelle / primaire / secondaire / tous niveaux)
alter table public.sik_materiel add column if not exists niveau text not null default 'commun';
alter table public.sik_materiel drop constraint if exists sik_materiel_niveau_check;
alter table public.sik_materiel add constraint sik_materiel_niveau_check check (niveau in ('maternelle', 'primaire', 'secondaire', 'commun'));
select 'niveau ajouté' as etat, (select count(*) from public.sik_materiel) as articles;
