-- ACT-123 : un abonné qui paie reste en « gratuit ».
-- Cause : Stripe envoie « subscription.created » (incomplete) et « subscription.updated » (active)
-- à ~2 s d'écart ; les deux traitements tournent en parallèle et le plus lent écrase le plus récent.
-- Correction : le webhook relit l'état chez Stripe et passe l'heure de cette lecture ;
-- ici, l'écriture n'a lieu que si cette lecture est plus récente que celle déjà en base
-- (vérification et écriture dans la même instruction, donc sans course possible).

create or replace function public.sync_abonnement(
  p_user_id uuid,
  p_customer_id text,
  p_subscription_id text,
  p_price_id text,
  p_statut text,
  p_period_end timestamp with time zone,
  p_event_time timestamp with time zone
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_plan_actuel text;
  v_acces_actif boolean;
begin
  -- 1. Miroir de l'état Stripe, sans jamais revenir en arrière
  insert into public.abonnement (
    user_id, stripe_customer_id, stripe_subscription_id,
    price_id, statut, current_period_end, derniere_maj_stripe
  ) values (
    p_user_id, p_customer_id, p_subscription_id,
    p_price_id, p_statut, p_period_end, p_event_time
  )
  on conflict (user_id) do update set
    stripe_customer_id     = excluded.stripe_customer_id,
    stripe_subscription_id = excluded.stripe_subscription_id,
    price_id               = excluded.price_id,
    statut                 = excluded.statut,
    current_period_end     = excluded.current_period_end,
    derniere_maj_stripe    = excluded.derniere_maj_stripe
  where
    -- même abonnement : seule une lecture plus récente peut écrire
    (abonnement.stripe_subscription_id = excluded.stripe_subscription_id
      and excluded.derniere_maj_stripe >= coalesce(abonnement.derniere_maj_stripe, '-infinity'))
    or
    -- autre abonnement : un vieil abonnement mort n'écrase pas un abonnement actif
    (abonnement.stripe_subscription_id is distinct from excluded.stripe_subscription_id
      and (excluded.statut in ('active', 'trialing')
           or abonnement.statut not in ('active', 'trialing')));

  if not found then
    return;  -- information périmée : on ne touche ni à l'abonnement ni au plan
  end if;

  -- 2. Piloter le plan, dans la MÊME transaction.
  --    'classe' est intouchable (jamais modifié par Stripe).
  select plan into v_plan_actuel
  from public.user_profile where id = p_user_id;

  if v_plan_actuel = 'classe' then
    return;
  end if;

  v_acces_actif := p_statut in ('active', 'trialing');

  if v_acces_actif then
    update public.user_profile set plan = 'abonne' where id = p_user_id;
  else
    update public.user_profile set plan = 'gratuit'
    where id = p_user_id and plan = 'abonne';
  end if;
end;
$function$;
