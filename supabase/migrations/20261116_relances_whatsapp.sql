-- Relances WhatsApp automatiques (bienvenue, relance élève J+2, alerte parents J+3, reprise).
-- À exécuter une fois dans l'éditeur SQL Supabase (idempotent).

-- 1. Journal des décisions de relance : une ligne par message envoyé, ignoré ou simulé.
create table if not exists relance (
  id uuid primary key default gen_random_uuid(),
  eleve_id uuid not null references user_profile(id) on delete cascade,
  referent_id uuid references referent(id) on delete set null,
  type text not null check (type in ('bienvenue', 'relance_eleve', 'alerte_parents', 'reprise_parents')),
  -- Date (Paris) de la dernière session qui ouvre l'épisode d'absence ; null pour la bienvenue
  episode_debut date,
  statut text not null check (statut in (
    'envoye', 'erreur', 'ignore_sans_telephone', 'ignore_sans_parcours',
    'ignore_sans_referent', 'ignore_mode_sms', 'dry_run'
  )),
  twilio_sid text,
  erreur text,
  created_at timestamptz not null default now(),
  check ((type = 'bienvenue') = (episode_debut is null))
);

-- Anti-doublon : même élève, même type, même épisode, même destinataire (null compris).
-- Deux index partiels : les lignes « dry_run » ne doivent jamais bloquer les vrais envois une
-- fois le mode simulation désactivé, mais une simulation relancée ne doit pas non plus se dupliquer.
create unique index if not exists relance_unique_reel
  on relance (eleve_id, type, episode_debut, referent_id) nulls not distinct
  where statut <> 'dry_run';
create unique index if not exists relance_unique_dry_run
  on relance (eleve_id, type, episode_debut, referent_id) nulls not distinct
  where statut = 'dry_run';

create index if not exists relance_eleve_idx on relance (eleve_id, created_at desc);

alter table relance enable row level security;

drop policy if exists "admin_all_relance" on relance;
create policy "admin_all_relance" on relance
  for all using (
    exists (select 1 from user_profile where id = auth.uid() and role = 'admin')
  );

-- 2. Inscription : le téléphone (déjà normalisé côté formulaire, 33 + 9 chiffres) est recopié
--    depuis les métadonnées. Un format inattendu est ignoré plutôt que de bloquer l'inscription.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $function$
begin
  insert into public.user_profile (id, pseudo, nom, prenom, niveau_scolaire, niveau, telephone)
  values (
    new.id,
    new.raw_user_meta_data->>'pseudo',
    new.raw_user_meta_data->>'nom',
    new.raw_user_meta_data->>'prenom',
    nullif(new.raw_user_meta_data->>'niveau_scolaire', ''),
    nullif(new.raw_user_meta_data->>'niveau', ''),
    case
      when new.raw_user_meta_data->>'telephone' ~ '^33[1-9][0-9]{8}$'
        then new.raw_user_meta_data->>'telephone'
    end
  );
  return new;
end;
$function$;
