-- Déjà appliqué en production le 15/12/2026 — ne pas rejouer
-- ACT-127 — Conversations : une ligne par élève ayant un fil (liste de l'admin,
-- compteur « à répondre » de l'en-tête). La RLS de fil_message s'applique
-- (security_invoker) : l'admin voit tous les fils.

create or replace view public.fil_resume with (security_invoker = true) as
select d.eleve_id,
       d.auteur_id     as dernier_auteur_id,
       d.feuille_id    as dernier_feuille_id,
       d.numero_exercice as dernier_numero,
       d.contenu       as dernier_contenu,
       cardinality(d.image_urls) > 0 as dernier_a_photo,
       d.created_at    as dernier_at,
       (d.auteur_id = d.eleve_id) as attend_reponse,
       (select count(*) from public.fil_message n
         where n.eleve_id = d.eleve_id and n.auteur_id = n.eleve_id and n.lu_at is null) as non_lus_admin
from (
  select distinct on (m.eleve_id) m.*
    from public.fil_message m
   order by m.eleve_id, m.created_at desc
) d;
