import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@16.12.0?target=deno";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

// Crée la session Stripe Checkout de l'abonnement Monstro.
//
// Graine (lien monstro.fr/?g=<graine> envoyé par Sauron au parent) : reçue
// dans le corps de la requête (gardée par le navigateur, cf.
// app/components/CaptureGraine.tsx), sinon reprise de user_profile.graine.
// Enregistrée sur user_profile si absente, puis posée dans les métadonnées du
// Customer et de l'abonnement : le webhook de Sauron la lit pour rattacher
// l'abonnement au bon lead.

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2024-06-20",
  httpClient: Stripe.createFetchHttpClient(),
});

const allowedOrigins = [
  Deno.env.get("APP_URL"),
  "http://localhost:3001",
  "http://localhost:3000",
];

const FORMAT_GRAINE = /^[0-9a-f]{8}$/;

serve(async (req) => {
  // en-têtes CORS, dépendants de la requête → forcément à l'intérieur
  const origin = req.headers.get("Origin") ?? "";
  const corsHeaders = {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin)
      ? origin
      : (Deno.env.get("APP_URL") ?? ""),
    "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Non authentifié");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    const { data: { user }, error: userErr } =
      await supabase.auth.getUser(authHeader.replace("Bearer ", ""));
    if (userErr || !user) throw new Error("Non authentifié");

    // ── Graine ──────────────────────────────────────────────────────────────
    const corps = await req.json().catch(() => ({}));
    const graineRecue = typeof corps?.graine === "string" ? corps.graine.trim().toLowerCase() : "";
    const { data: profil } = await supabase
      .from("user_profile")
      .select("graine")
      .eq("id", user.id)
      .maybeSingle();

    let graine: string | null = profil?.graine ?? null;
    if (!graine && FORMAT_GRAINE.test(graineRecue)) {
      graine = graineRecue;
      await supabase.from("user_profile").update({ graine }).eq("id", user.id).is("graine", null);
    }

    const metadata: Record<string, string> = { user_id: user.id };
    if (graine) metadata.graine = graine;

    let customerId: string | undefined;
    const { data: abo } = await supabase
      .from("abonnement")
      .select("stripe_customer_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (abo?.stripe_customer_id) {
      customerId = abo.stripe_customer_id;
      if (graine) await stripe.customers.update(customerId, { metadata: { graine } });
    } else {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata,
      });
      customerId = customer.id;
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: Deno.env.get("STRIPE_PRICE_ID")!, quantity: 1 }],

      // Métadonnées de l'abonnement (reprises sur ses factures, lues par Sauron)
      subscription_data: { metadata },

      // Collecte de l'adresse de facturation
      billing_address_collection: "required",

      // Champs personnalisés : prénom, nom, date de naissance
      custom_fields: [
        {
          key: "prenom",
          label: { type: "custom", custom: "Prénom" },
          type: "text",
        },
        {
          key: "nom",
          label: { type: "custom", custom: "Nom" },
          type: "text",
        },
        {
          key: "date_naissance",
          label: { type: "custom", custom: "Date de naissance (JJ/MM/AAAA)" },
          type: "text",
        },
      ],

      success_url: `${Deno.env.get("APP_URL")}/profil?abonnement=success`,
      cancel_url: `${Deno.env.get("APP_URL")}/profil?abonnement=cancel`,
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const origin = req.headers.get("Origin") ?? "";
    const corsHeaders = {
      "Access-Control-Allow-Origin": allowedOrigins.includes(origin)
        ? origin
        : (Deno.env.get("APP_URL") ?? ""),
    };
    return new Response(JSON.stringify({ error: String(err?.message ?? err) }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
