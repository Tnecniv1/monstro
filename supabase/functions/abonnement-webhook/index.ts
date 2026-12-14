import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@16.12.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2024-06-20",
  httpClient: Stripe.createFetchHttpClient(),
});

const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET")!;

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

serve(async (req) => {
  const signature = req.headers.get("Stripe-Signature");
  const body = await req.text(); // corps brut, obligatoire pour vérifier la signature

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature!, webhookSecret);
  } catch (err) {
    return new Response(`Signature invalide: ${err.message}`, { status: 400 });
  }

  try {
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const subId = (event.data.object as Stripe.Subscription).id;

        // ACT-123 : on ne se fie PAS au statut contenu dans l'événement.
        // Stripe envoie « created » (incomplete) et « updated » (active) à ~2 s d'écart,
        // traités en parallèle : le statut de l'événement peut être périmé.
        // On relit l'état actuel chez Stripe et on note l'heure de cette lecture ;
        // sync_abonnement n'écrit que si cette lecture est plus récente que la dernière écrite.
        const luA = new Date().toISOString();
        const sub = await stripe.subscriptions.retrieve(subId);

        // Retrouver l'user_id via les metadata du Customer (posées au checkout)
        const customer = await stripe.customers.retrieve(sub.customer as string);
        const userId = (customer as Stripe.Customer).metadata?.user_id;
        if (!userId) throw new Error("user_id absent des metadata du customer");

        const periodEnd =
          (sub as any).current_period_end ??
          (sub as any).items?.data?.[0]?.current_period_end ??
          null;

        // Écriture ATOMIQUE (abonnement + user_profile.plan) dans une seule
        // transaction SQL. Anti-course et protection de 'classe' côté fonction.
        const { error: syncError } = await supabase.rpc("sync_abonnement", {
          p_user_id: userId,
          p_customer_id: sub.customer as string,
          p_subscription_id: sub.id,
          p_price_id: sub.items.data[0]?.price.id ?? null,
          p_statut: sub.status,
          p_period_end: periodEnd
            ? new Date(periodEnd * 1000).toISOString()
            : null,
          p_event_time: luA,
        });

        // CRUCIAL : si l'écriture échoue, on lève une erreur → réponse 500
        // → Stripe réessaiera l'événement automatiquement (pas d'échec silencieux).
        if (syncError) {
          throw new Error(`sync_abonnement a échoué: ${syncError.message}`);
        }

        // Résiliation programmée : abonnement encore « active » jusqu'à la fin de la
        // période payée mais qui ne se renouvellera pas → coupe l'Agora (lib/agora/eligibilite.ts).
        const resiliationProgrammee =
          sub.status !== "canceled" &&
          (sub.cancel_at_period_end || sub.cancel_at != null);

        const { error: resiliationError } = await supabase
          .from("abonnement")
          .update({ resiliation_programmee: resiliationProgrammee })
          .eq("user_id", userId)
          .eq("stripe_subscription_id", sub.id);

        if (resiliationError) {
          throw new Error(`resiliation_programmee non enregistrée: ${resiliationError.message}`);
        }

        break;
      }
      default:
        break;
    }

    return new Response(JSON.stringify({ received: true }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("Erreur webhook:", err);
    return new Response(JSON.stringify({ error: String(err?.message ?? err) }), {
      status: 500,
    });
  }
});