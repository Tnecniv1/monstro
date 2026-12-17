-- Consolidations : feuilles ajoutées au parcours d'un élève (plein écran
-- Parcours, « Ajouter une feuille »). Une consolidation se fait juste avant
-- l'étape qui était en cours au moment de l'ajout (avant_etape_id) ; s'il y
-- en a plusieurs, dans l'ordre d'ajout. Ni retrait ni réordonnancement.
-- Terminée : calculé à la lecture (tous ses exercices faits), pas stocké.
--
-- Écriture : uniquement par la route API serveur (client service role,
-- utilisateur identifié par sa session) ou par un admin. L'élève ne fait que
-- lire ses propres lignes.

create table public.parcours_eleve_consolidation (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  parcours_id uuid not null references public.parcours (id) on delete cascade,
  feuille_id uuid not null references public.feuille_entrainement (id) on delete cascade,
  -- Étape en cours au moment de l'ajout. Étape supprimée par un admin : null,
  -- la consolidation se place alors avant l'étape en cours.
  avant_etape_id uuid references public.parcours_etape (id) on delete set null,
  -- Ordre d'ajout, 1, 2, 3… par élève et par parcours.
  ordre integer not null check (ordre >= 1),
  ajoute_par text not null check (ajoute_par in ('eleve', 'admin')),
  created_at timestamptz not null default now(),
  -- Une feuille n'est ajoutée qu'une fois ; deux ajouts simultanés ne
  -- peuvent pas prendre le même ordre.
  unique (user_id, parcours_id, feuille_id),
  unique (user_id, parcours_id, ordre)
);

-- Lecture par élève et parcours : couverte par les deux contraintes unique.
-- Clés étrangères sans index (suppressions en cascade / set null).
create index parcours_eleve_consolidation_parcours_idx on public.parcours_eleve_consolidation (parcours_id);
create index parcours_eleve_consolidation_feuille_idx on public.parcours_eleve_consolidation (feuille_id);
create index parcours_eleve_consolidation_avant_etape_idx on public.parcours_eleve_consolidation (avant_etape_id);

alter table public.parcours_eleve_consolidation enable row level security;

-- Élève : lecture de ses lignes seulement. Aucune politique d'écriture.
create policy "eleve lit ses consolidations"
  on public.parcours_eleve_consolidation
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Admin : tout (même expression que les autres tables parcours_*).
create policy "admin consolidations"
  on public.parcours_eleve_consolidation
  for all
  to authenticated
  using (((select user_profile.role from public.user_profile where user_profile.id = (select auth.uid())))::text = 'admin')
  with check (((select user_profile.role from public.user_profile where user_profile.id = (select auth.uid())))::text = 'admin');
