-- OGECI : le tableau de l'Ordre (édition janvier 2024) devient la référence des identités
create table if not exists public.ogeci_tableau (
  rang int primary key, region text not null, geometre text not null unique, cabinet text not null default '', actif boolean not null default true);
alter table public.ogeci_tableau enable row level security;
drop policy if exists "tableau lecture" on public.ogeci_tableau;
drop policy if exists "tableau admin" on public.ogeci_tableau;
create policy "tableau lecture" on public.ogeci_tableau for select to authenticated using (true);
create policy "tableau admin" on public.ogeci_tableau for all to authenticated using (private.ogeci_admin()) with check (private.ogeci_admin());
grant select, insert, update, delete on public.ogeci_tableau to authenticated;
insert into public.ogeci_tableau (rang, region, geometre, cabinet) values
  (1, 'Abengourou-Aboisso', 'AGAMAN DONGO', 'BETOGEC'),
  (2, 'Abengourou-Aboisso', 'N''GBABA AKE PIERRE', 'CGEA2TF'),
  (3, 'Abengourou-Aboisso', 'SOTTI N''GUESSAN ALEXIS', 'CGE-SOTTI'),
  (4, 'Abengourou-Aboisso', 'KONAN KOUASSI BONIFACE', 'CGE-KKB'),
  (5, 'Abengourou-Aboisso', 'BEHIRA ANA GERMAINE', 'CGE-BEHIRA'),
  (6, 'Abengourou-Aboisso', 'KANATE ABOU', 'CGE-KA'),
  (7, 'Agboville-Adzopé', 'FADIGA SORY IBRAHIM', 'C.E.F.E.T.'),
  (8, 'Agboville-Adzopé', 'ADAMA CISSE', 'GEOCAD'),
  (9, 'Agboville-Adzopé', 'KONGO SAMUEL K. JASMIN', 'CGE KONGO'),
  (10, 'Agboville-Adzopé', 'GUEDE BOTE FRANCK', 'CGE GUEDE'),
  (11, 'Bondoukou-Bouna', 'KOFFI BERTRAND', 'Entreprise KOFFI'),
  (12, 'Bondoukou-Bouna', 'SOUMAHORO LAMINE', 'CGE-SOLAM'),
  (13, 'Bondoukou-Bouna', 'BROU JOSUE ETTIEN', 'CGE-BJE'),
  (14, 'Bondoukou-Bouna', 'KOUASSI YAO', 'CGE-KOUASSI'),
  (15, 'Bouaké-Katiola', 'KOUAME N''GUESSAN', 'K. N''GUESSAN'),
  (16, 'Bouaké-Katiola', 'ABOUBACAR YACOUBA SANOGO', 'BETRASATE INTER'),
  (17, 'Bouaké-Katiola', 'KOUADIO KOKO', 'C.K.T.T.F.'),
  (18, 'Bouaké-Katiola', 'COULIBALY LAMINE', 'CGE-CO'),
  (19, 'Bouaké-Katiola', 'KEITA KOUROUKAN', 'CGE-KOUROUKAN'),
  (20, 'Bouaké-Katiola', 'DOHOULOU DENEHAUD MARIUS', 'CDGE'),
  (21, 'Daloa-Bouaflé', 'DJESSAN DJOHOUEHI ANTOINE', 'DJESSAN'),
  (22, 'Daloa-Bouaflé', 'KOTOKOU KOUAKOU URBAIN', 'ATK'),
  (23, 'Daloa-Bouaflé', 'SORO NANGA ZIESSOUHE', 'CGE-SN'),
  (24, 'Daloa-Bouaflé', 'DIALLO SEKOU', 'CGEDS'),
  (25, 'Daloa-Bouaflé', 'DIAH FREDERIC', 'CGE-FRED'),
  (26, 'Daloa-Bouaflé', 'TRAORE ABOU', 'CGE ABOU.T'),
  (27, 'Dimbokro-Daoukro', 'VEGLANO TOUDONOU KOFFI ALPHONSE', 'IVOIRE-TOPO'),
  (28, 'Dimbokro-Daoukro', 'ELIAS AIME YAPO', 'C.Y.G.E.'),
  (29, 'Dimbokro-Daoukro', 'KOUAKOU YAO', 'CGE-K'),
  (30, 'Dimbokro-Daoukro', 'YEDESSE EDDIE MARC ESSO', 'CGE-YED'),
  (31, 'Dimbokro-Daoukro', 'KASSI KOUAME RICHARD', 'CGE-KASSI RICHARD'),
  (32, 'Dimbokro-Daoukro', 'BILE JOSEPH SIANHA', 'CGE-BILE'),
  (33, 'Gagnoa-Divo', 'N''GUESSAN BERNARD', 'ATELIER BENCAT'),
  (34, 'Gagnoa-Divo', 'SORO NANGA DIDIER', 'CGE-SND'),
  (35, 'Gagnoa-Divo', 'TRAORE ABOUDRAMANE', 'CGE-TTA'),
  (36, 'Gagnoa-Divo', 'SAKO BRAHIMA', 'CGE-SAKO'),
  (37, 'Korhogo-Ferkessédougou-Boundiali', 'BRAHIMA TRAORE', 'ETRA-TOPO'),
  (38, 'Korhogo-Ferkessédougou-Boundiali', 'DAGNOKO LASSANA', 'C.I.T.R.A.T'),
  (39, 'Korhogo-Ferkessédougou-Boundiali', 'KOUAMELAN AHOULOU JOSEPH', 'CABINET KOUAMELAN'),
  (40, 'Korhogo-Ferkessédougou-Boundiali', 'DAGNOKO HAMED YACOUBA', 'C.I.T.R.A.T'),
  (41, 'Korhogo-Ferkessédougou-Boundiali', 'TRAORE YELAKAN MICHEL', 'CGE-TY'),
  (42, 'Korhogo-Ferkessédougou-Boundiali', 'COULIBALY KICOUN ALPHONSE', 'CGE-KICOUN'),
  (43, 'Man-Duékoué-Guiglo', 'MAMADOU SOUMAHORO', 'E.S.O.F.T'),
  (44, 'Man-Duékoué-Guiglo', 'TOURE APANAN', 'C.A.G.E.'),
  (45, 'Man-Duékoué-Guiglo', 'KOFFI KOUAME FLORENTIN', 'CFK-GE'),
  (46, 'Man-Duékoué-Guiglo', 'KASSI JOSEPH', 'CABINET KASSI'),
  (47, 'Man-Duékoué-Guiglo', 'AYE KOKOLA IVES', 'CGE-AYE'),
  (48, 'Man-Duékoué-Guiglo', 'OUATTARA YACOUBA', 'CGE-YOU'),
  (49, 'Odienné-Touba-Minignan', 'DJESSA KOPE FERDINAND', 'CGE-FD'),
  (50, 'Odienné-Touba-Minignan', 'YEDAGNE AKMEL ALEX DANIEL', 'CGE YEDAGNE'),
  (51, 'Odienné-Touba-Minignan', 'OUATTARA TIEBA', 'CGE-T.'),
  (52, 'Odienné-Touba-Minignan', 'N''GUESSAN KOUAKOU YACINTHE', 'CGE N''GUESSAN'),
  (53, 'San-Pédro-Sassandra-Soubré', 'KOKOH ADJOUMANY EMILE', 'EFTG'),
  (54, 'San-Pédro-Sassandra-Soubré', 'KOFFI BAH BENOIT', 'C.GE-BKGEF'),
  (55, 'San-Pédro-Sassandra-Soubré', 'KOUMAN KOUAME ANANI MICHEL', 'CGE-KM'),
  (56, 'San-Pédro-Sassandra-Soubré', 'KOFFI KOUADIO FRANCOIS', 'CGE 2KF'),
  (57, 'San-Pédro-Sassandra-Soubré', 'KLA BLEY CYRILLE', 'SCP-GEK & Associés'),
  (58, 'San-Pédro-Sassandra-Soubré', 'KONE MAMADOU', 'CGEKOM'),
  (59, 'San-Pédro-Sassandra-Soubré', 'DAO ISSA', 'CGEDI'),
  (60, 'Séguéla-Mankono', 'ANE JEAN FERNAND BOSSON', 'CGE-AB'),
  (61, 'Séguéla-Mankono', 'KONAN AMANI NOEL', 'CGEIK SARL'),
  (62, 'Séguéla-Mankono', 'YATIE DIOMANDE', 'YATIE. GEOMETRE EXPERT'),
  (63, 'Séguéla-Mankono', 'COCO KOUAKOU HABIB', 'CGE COCO HABIB')
on conflict (rang) do update set region = excluded.region, geometre = excluded.geometre, cabinet = excluded.cabinet;

-- une identité = un nom du tableau, pris par un seul compte
create unique index if not exists ogeci_comptes_experts_nom on public.ogeci_comptes_experts (upper(expert_nom));
create or replace function private.ogeci_controle_identite() returns trigger
language plpgsql security definer set search_path = public as $$
declare t public.ogeci_tableau;
begin
  select * into t from public.ogeci_tableau where upper(geometre) = upper(trim(new.expert_nom)) and actif;
  if not found then raise exception 'Ce nom ne figure pas au tableau de l''Ordre : choisissez votre nom dans la liste officielle.'; end if;
  if exists (select 1 from public.ogeci_comptes_experts c where upper(c.expert_nom) = upper(t.geometre) and c.user_id <> new.user_id) then
    raise exception 'Ce géomètre-expert est déjà rattaché à un autre compte. Contactez l''administrateur de l''Ordre.';
  end if;
  new.expert_nom := t.geometre; new.expert_cabinet := t.cabinet; new.region := t.region;
  return new;
end $$;
drop trigger if exists trg_ogeci_identite on public.ogeci_comptes_experts;
create trigger trg_ogeci_identite before insert or update on public.ogeci_comptes_experts for each row execute function private.ogeci_controle_identite();

select (select count(*) from public.ogeci_tableau) as tableau, (select count(*) from public.ogeci_comptes_experts) as comptes;
