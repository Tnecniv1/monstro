-- Réglages des relances et du rapport du dimanche (lib/relances/relances.ts, lib/agora/envoiHebdo.ts).
-- À exécuter une fois dans l'éditeur SQL Supabase (idempotent), AVANT de déployer le code.

-- 1. Interrupteurs du profil élève (activés par défaut). Ils ne concernent que ce que reçoit
--    l'élève lui-même : jamais ce que reçoivent ses parents. L'élève peut les modifier.
alter table public.user_profile
  add column if not exists rappels_eleve_actifs boolean not null default true,
  add column if not exists rapport_eleve_actif boolean not null default true;

-- 2. Nouveaux motifs de non-envoi
--    ignore_desactive_par_eleve : relance J+2 non envoyée, l'élève a coupé ses rappels
alter table public.relance drop constraint if exists relance_statut_check;
alter table public.relance add constraint relance_statut_check check (statut in (
  'envoye', 'erreur', 'ignore_sans_telephone', 'ignore_sans_parcours',
  'ignore_sans_referent', 'ignore_mode_sms', 'ignore_numero_parent',
  'ignore_desactive_par_eleve', 'dry_run'
));
