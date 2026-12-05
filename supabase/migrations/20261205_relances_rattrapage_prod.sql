-- Rattrapage : reproduit dans le dépôt trois changements déjà appliqués en production à la main.
-- Idempotente : passe sans erreur sur la production, où tout existe déjà.
-- À exécuter dans l'éditeur SQL Supabase seulement pour une base qui n'a pas encore ces changements.

-- 1. Motifs de non-envoi des relances (lib/relances/relances.ts)
--    ignore_echange_recent : présent en production, utilisé par aucun code du dépôt pour l'instant
--    ignore_boucle_recente : message élève J=2 sauté, boucle déjà ouverte cette semaine
--                            (motif lisible dans relance.erreur)
alter table public.relance drop constraint if exists relance_statut_check;
alter table public.relance add constraint relance_statut_check check (statut in (
  'envoye', 'erreur', 'ignore_sans_telephone', 'ignore_sans_parcours',
  'ignore_sans_referent', 'ignore_mode_sms', 'ignore_numero_parent',
  'ignore_desactive_par_eleve', 'dry_run', 'ignore_echange_recent', 'ignore_boucle_recente'
));

-- 2. Horodatage d'enregistrement des sessions. Colonne ajoutée SANS valeur par défaut, pour que
--    les sessions existantes restent à NULL ; la valeur par défaut ne vaut que pour les suivantes.
alter table public.session add column if not exists created_at timestamptz;
alter table public.session alter column created_at set default now();
comment on column public.session.created_at is
  'Horodatage d''enregistrement de la session (NULL pour les sessions antérieures au 03/12/2026).';

-- 3. Modèle Twilio envoyé (rotation v1/v2/v3 des relances)
alter table public.relance add column if not exists modele text;
comment on column public.relance.modele is
  'Content SID Twilio (HX...) du modèle envoyé ; NULL pour les relances antérieures au 04/12/2026.';
