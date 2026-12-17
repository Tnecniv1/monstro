-- Déjà appliqué en production le 14/12/2026 — ne pas rejouer (contient la reprise des anciens messages).
-- ACT-127 — Conversations élève ↔ Vincent
-- APPLIQUÉ le 14 déc. 2026 (migration fil_message_schema + reprise : 228 messages). Nom fil_message car conversation_message existe déjà (onglet socratique).
-- À exécuter dans l'éditeur SQL de Supabase, bloc par bloc, dans l'ordre.
-- Les anciennes tables forum_tickets / forum_messages / forum_lecture ne sont pas touchées
-- (elles restent en lecture tant que le web et le mobile n'ont pas basculé).


-- 1. Table ------------------------------------------------------------------

create table public.fil_message (
  id               uuid primary key default gen_random_uuid(),
  eleve_id         uuid not null references public.user_profile(id) on delete cascade,  -- propriétaire du fil
  auteur_id        uuid not null references public.user_profile(id),
  feuille_id       uuid references public.feuille_entrainement(id),
  numero_exercice  integer,                                     -- feuille + numéro null = bloc Général
  contenu          text not null default '',
  image_urls       text[] not null default '{}',
  client_id        uuid not null unique,                        -- anti-doublon : généré par l'app avant l'envoi
  lu_at            timestamptz,                                 -- vu par le destinataire
  publie_at        timestamptz,                                 -- publié sous l'énoncé
  created_at       timestamptz not null default now(),
  ancien_ticket_id uuid,                                        -- trace de la reprise des tickets
  constraint fil_ref_complete
    check ((feuille_id is null) = (numero_exercice is null)),
  constraint fil_non_vide
    check (length(trim(contenu)) > 0 or cardinality(image_urls) > 0)
);

create index fil_message_fil_idx    on public.fil_message (eleve_id, created_at);
create index fil_message_publie_idx on public.fil_message (feuille_id, numero_exercice)
  where publie_at is not null;


-- 2. Sécurité (RLS) ---------------------------------------------------------

alter table public.fil_message enable row level security;

-- Lecture : son propre fil, tout pour l'admin, et les messages publiés pour tous les connectés.
create policy fil_select on public.fil_message
  for select to authenticated
  using (eleve_id = auth.uid() or est_admin() or publie_at is not null);

-- Écriture : l'élève dans son fil, l'admin dans n'importe quel fil ; jamais déjà lu ni publié.
create policy fil_insert on public.fil_message
  for insert to authenticated
  with check (
    auteur_id = auth.uid()
    and (eleve_id = auth.uid() or est_admin())
    and lu_at is null
    and publie_at is null
  );

-- Modification et suppression : admin seulement (publication, corrections).
create policy fil_update_admin on public.fil_message
  for update to authenticated
  using (est_admin()) with check (est_admin());

create policy fil_delete_admin on public.fil_message
  for delete to authenticated
  using (est_admin());


-- 3. Marquer comme lu (appelé par l'app quand les messages s'affichent réellement) ----

create or replace function public.fil_marquer_lus(p_ids uuid[])
returns void
language sql
security definer
set search_path = public
as $$
  update fil_message
     set lu_at = now()
   where id = any(p_ids)
     and lu_at is null
     and auteur_id <> auth.uid()                       -- on ne « lit » pas ses propres messages
     and (eleve_id = auth.uid() or est_admin());
$$;

revoke all on function public.fil_marquer_lus(uuid[]) from public, anon;
grant execute on function public.fil_marquer_lus(uuid[]) to authenticated;


-- 4. Fils en attente de réponse (pour l'admin) ------------------------------
-- Un fil attend une réponse quand son dernier message vient de l'élève (règle ACT-86).

create or replace view public.fil_a_repondre
with (security_invoker = true) as
select * from (
  select distinct on (m.eleve_id)
         m.eleve_id, m.auteur_id, m.feuille_id, m.numero_exercice, m.created_at as depuis
    from public.fil_message m
   order by m.eleve_id, m.created_at desc
) dernier
where dernier.auteur_id = dernier.eleve_id
order by dernier.depuis;


-- 5. Temps réel --------------------------------------------------------------

alter publication supabase_realtime add table public.fil_message;


-- 6. Reprise des tickets existants ------------------------------------------
-- Un ticket « probleme » avec numéro → bloc de l'exercice ; tout le reste (methode, sans numéro) → Général.
-- Messages de plus de 2 jours : marqués lus (pas d'avalanche de pastilles) ; les plus récents restent non lus.

insert into public.fil_message
  (eleve_id, auteur_id, feuille_id, numero_exercice, contenu, image_urls,
   client_id, lu_at, created_at, ancien_ticket_id)
select
  t.user_id,
  m.user_id,
  case when t.sujet = 'probleme' and t.numero_exercice is not null and t.feuille_id is not null
       then t.feuille_id end,
  case when t.sujet = 'probleme' and t.numero_exercice is not null and t.feuille_id is not null
       then t.numero_exercice end,
  m.contenu,
  case when cardinality(m.image_urls) > 0 then m.image_urls
       when m.image_url is not null then array[m.image_url]
       else '{}'::text[] end,
  m.id,                                               -- l'id d'origine sert de client_id
  case when m.created_at < now() - interval '2 days' then now() end,
  m.created_at,
  t.id
from public.forum_messages m
join public.forum_tickets t on t.id = m.ticket_id;


-- 7. Vérifications -----------------------------------------------------------

select
  (select count(*) from public.forum_messages)        as anciens_messages,      -- attendu : 227
  (select count(*) from public.fil_message)  as nouveaux_messages,     -- doit être égal
  (select count(distinct eleve_id) from public.fil_message) as fils,
  (select count(*) from public.fil_message where feuille_id is null) as messages_general;

select * from public.fil_a_repondre;
