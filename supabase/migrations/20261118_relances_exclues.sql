-- Exclusion manuelle des relances WhatsApp (lib/relances/relances.ts) : un élève exclu ne reçoit
-- ni bienvenue ni relance J+2, et ses suiveurs ni alerte J+3 ni reprise.
-- Interrupteur sur la fiche admin de l'élève (app/admin/eleve/[userId]).
-- À exécuter une fois dans l'éditeur SQL Supabase (idempotent), AVANT de déployer le code :
-- le cron des relances lit cette colonne.

-- 1. Colonne
alter table public.user_profile
  add column if not exists relances_exclues boolean not null default false;

-- 2. Seul un admin (ou le service role / l'éditeur SQL, sans auth.uid()) peut la modifier :
--    un élève peut mettre à jour sa propre ligne, il ne doit pas pouvoir s'exclure lui-même
--    (il couperait les alertes envoyées à ses parents).
create or replace function public.proteger_relances_exclues()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
begin
  if new.relances_exclues is distinct from old.relances_exclues
     and auth.uid() is not null
     and not exists (select 1 from public.user_profile where id = auth.uid() and role = 'admin') then
    raise exception 'relances_exclues : modification réservée aux administrateurs';
  end if;
  return new;
end;
$function$;

drop trigger if exists proteger_relances_exclues on public.user_profile;
create trigger proteger_relances_exclues
  before update of relances_exclues on public.user_profile
  for each row execute function public.proteger_relances_exclues();

-- 3. Élèves exclus dès la mise en service (à part de la structure ci-dessus)
update public.user_profile set relances_exclues = true where id in (
 'cf30ecc6-318b-4ba2-83aa-aafb4af868ea', -- Benyamin El Islami
 '734e7d23-3aa9-4de2-8a79-0e407fd67ddd', -- Clémentine Lecourt
 '007cdbe8-e2d6-4daf-afa3-07758c879bcd', -- Gabin Juin Gendron
 'c61c7f26-fc0c-4f39-a142-42fc41a37eae', -- Kevin Le Henanf
 'c9744070-fd78-450b-8556-cc4c6e52d84f', -- Lina Bacri
 'a57fc7e2-36bb-414e-97e4-0d6dc6514312', -- Morgan Demartin
 '5f182f80-77e2-40c3-a335-a84675980911', -- Nael Mehdi
 '698cdd34-55bc-482c-bd6f-de42ea1854d5'  -- Yvannie Naboulet
);
