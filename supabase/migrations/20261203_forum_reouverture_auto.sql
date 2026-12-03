-- Forum : une question bouclée (statut 'ferme') est rouverte automatiquement
-- quand son auteur (l'élève) y écrit un nouveau message, pour que l'admin
-- retrouve la pastille « à répondre » (lib/forum/sansReponse.ts).
-- Déjà appliqué en base : ce fichier sert de documentation. Idempotent.

create or replace function public.forum_reouvrir_si_relance()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update forum_tickets
     set statut = 'ouvert'
   where id = new.ticket_id
     and user_id = new.user_id
     and statut = 'ferme';
  return new;
end;
$$;

drop trigger if exists forum_messages_reouvrir on public.forum_messages;
create trigger forum_messages_reouvrir
after insert on public.forum_messages
for each row execute function public.forum_reouvrir_si_relance();
