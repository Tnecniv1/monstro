-- Messagerie du Suivi : fil de conversation propre à chaque élève, numéros élèves normalisés,
-- et statut « ignore_numero_parent » des relances.
-- À exécuter une fois dans l'éditeur SQL Supabase, APRÈS 20261116_relances_whatsapp.sql (idempotent).

-- 1. Fil élève : un message qui porte un eleve_id est affiché dans le fil de cet élève, et non
--    dans celui du numéro (un élève partage souvent le numéro d'un parent).
alter table whatsapp_message
  add column if not exists eleve_id uuid references user_profile(id) on delete set null;

create index if not exists whatsapp_message_eleve_idx
  on whatsapp_message (eleve_id, created_at) where eleve_id is not null;

-- 2. Numéros des profils au format 33 + 9 chiffres (même règle que lib/telephone.ts).
--    Seuls les numéros français reconnus sont convertis ; tout autre format est laissé tel quel.
update user_profile
set telephone = '33' || substr(regexp_replace(telephone, '\D', '', 'g'), 2)
where regexp_replace(telephone, '\D', '', 'g') ~ '^0[1-9][0-9]{8}$';

update user_profile
set telephone = substr(regexp_replace(telephone, '\D', '', 'g'), 3)
where regexp_replace(telephone, '\D', '', 'g') ~ '^0033[1-9][0-9]{8}$';

update user_profile
set telephone = regexp_replace(telephone, '\D', '', 'g')
where telephone !~ '^33[1-9][0-9]{8}$'
  and regexp_replace(telephone, '\D', '', 'g') ~ '^33[1-9][0-9]{8}$';

-- 3. Relance élève non envoyée parce que son numéro est celui d'un de ses référents
alter table relance drop constraint if exists relance_statut_check;
alter table relance add constraint relance_statut_check check (statut in (
  'envoye', 'erreur', 'ignore_sans_telephone', 'ignore_sans_parcours',
  'ignore_sans_referent', 'ignore_mode_sms', 'ignore_numero_parent', 'dry_run'
));
