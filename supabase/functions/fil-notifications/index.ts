import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { handlePushResults, sendExpoPush, type ExpoPushMessage } from "../_shared/expoPush.ts";

// Notifications push du fil élève ↔ Vincent (ACT-127, table fil_message),
// appelée par un Database Webhook INSERT sur fil_message. forum-notifications
// (ancien forum) reste en place jusqu'à la bascule.
// - Secret x-webhook-secret = FORUM_WEBHOOK_SECRET, comme forum-notifications.
// - Rien pour un message repris de l'ancien forum (ancien_ticket_id).
// - Filtre de construction FIL_NOTIFS_ELEVES : eleve_id séparés par des
//   virgules, ou « * » pour tous ; absent ou vide : rien n'est envoyé.
// - L'élève écrit → tous les admins. Titre : pseudo de l'élève ; corps :
//   « Exo n · feuille — aperçu » (ou « Général — aperçu » ; « Photo »).
// - Un admin écrit → l'élève seul. Titre : « Vincent t'a répondu » ; corps :
//   « Exo n · feuille » (ou « Général »).
// - Destinataires : notifications_actives = true, push_token non nul, jamais
//   l'auteur. data = { type: 'fil_message', messageId, eleveId, feuilleId, numero }.
// - Toujours 200 quand rien n'est envoyé (JSON { ignore: raison }), pour que
//   le webhook ne réessaie pas.

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const LOG = "[fil-notifications]";
const APERCU_MAX = 80;
const FEUILLE_MAX = 30;

type WebhookPayload = {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  schema: string;
  record: Record<string, unknown> | null;
  old_record: Record<string, unknown> | null;
};

type ProfilPush = { id: string; notifications_actives: boolean | null; push_token: string | null };
type Destinataire = { id: string; push_token: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// Comparaison à temps constant (comme forum-notifications).
function secretValide(recu: string | null, attendu: string): boolean {
  if (recu == null) return false;
  const a = new TextEncoder().encode(recu);
  const b = new TextEncoder().encode(attendu);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function sortie(logPrefix: string, raison: string) {
  console.log(`${logPrefix} SORTIE — ${raison}`);
  return { ignore: raison };
}

function tronquer(texte: string, max: number): string {
  const t = texte.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

// Élève concerné par le filtre de construction FIL_NOTIFS_ELEVES.
function eleveAutorise(eleveId: string): boolean {
  const liste = (Deno.env.get("FIL_NOTIFS_ELEVES") ?? "").trim();
  if (!liste) return false;
  if (liste === "*") return true;
  return liste.split(",").map((s) => s.trim()).filter(Boolean).includes(eleveId);
}

function filtrerDestinataires(profils: ProfilPush[], auteurId: string, logPrefix: string): Destinataire[] {
  const horsAuteur = profils.filter((p) => p.id !== auteurId);
  console.log(`${logPrefix} après retrait de l'auteur : ${horsAuteur.length}`);
  const actifs = horsAuteur.filter((p) => p.notifications_actives === true);
  console.log(`${logPrefix} après filtre notifications_actives=true : ${actifs.length}`);
  const avecToken = actifs.filter((p) => !!p.push_token);
  console.log(`${logPrefix} après filtre push_token non null : ${avecToken.length}`);
  return avecToken.map((p) => ({ id: p.id, push_token: p.push_token as string }));
}

// « Exo 5 · Livret quatre » (titre de la feuille tronqué), « Exo 5 » si la
// feuille est introuvable, « Général » hors exercice.
async function reference(feuilleId: string | null, numero: number | null): Promise<string> {
  if (!feuilleId || numero == null) return "Général";
  const { data, error } = await supabase.from("feuille_entrainement").select("titre").eq("id", feuilleId).maybeSingle();
  if (error) console.error(`${LOG} lecture de la feuille ${feuilleId}:`, error.message);
  const titre = (data?.titre as string | null | undefined)?.trim();
  return titre ? `Exo ${numero} · ${tronquer(titre, FEUILLE_MAX)}` : `Exo ${numero}`;
}

async function surNouveauMessage(record: Record<string, unknown>) {
  const messageId = record.id as string | undefined;
  const eleveId = record.eleve_id as string | undefined;
  const auteurId = record.auteur_id as string | undefined;
  const feuilleId = (record.feuille_id as string | null | undefined) ?? null;
  const numero = (record.numero_exercice as number | null | undefined) ?? null;
  const logPrefix = `[fil_message ${messageId}]`;
  console.log(`${logPrefix} eleve=${eleveId} auteur=${auteurId} feuille=${feuilleId} numero=${numero}`);

  if (!messageId || !eleveId || !auteurId) return sortie(logPrefix, "record incomplet (id, eleve_id ou auteur_id manquant)");
  if (record.ancien_ticket_id != null) return sortie(logPrefix, "message repris de l'ancien forum (ancien_ticket_id)");
  if (!eleveAutorise(eleveId)) return sortie(logPrefix, "élève hors de FIL_NOTIFS_ELEVES (ou secret absent)");

  const ref = await reference(feuilleId, numero);
  const data = { type: "fil_message", messageId, eleveId, feuilleId, numero };
  let title: string;
  let body: string;
  let profils: ProfilPush[];

  if (auteurId === eleveId) {
    // L'élève écrit : tous les admins.
    const [{ data: admins, error: adminsError }, { data: eleve, error: eleveError }] = await Promise.all([
      supabase.from("user_profile").select("id, notifications_actives, push_token").eq("role", "admin"),
      supabase.from("user_profile").select("pseudo").eq("id", eleveId).maybeSingle(),
    ]);
    if (adminsError) throw adminsError;
    if (eleveError) throw eleveError;
    profils = (admins ?? []) as ProfilPush[];
    console.log(`${logPrefix} l'élève écrit, comptes role='admin' : ${profils.length}`);

    const contenu = typeof record.contenu === "string" ? record.contenu : "";
    const photos = Array.isArray(record.image_urls) ? record.image_urls.length : 0;
    const apercu = contenu.trim() ? tronquer(contenu, APERCU_MAX) : photos > 0 ? "Photo" : "";
    title = ((eleve?.pseudo as string | null) ?? "").trim() || "Un élève";
    body = apercu ? `${ref} — ${apercu}` : ref;
  } else {
    // Un admin écrit : l'élève seul.
    const { data: eleve, error } = await supabase
      .from("user_profile")
      .select("id, notifications_actives, push_token")
      .eq("id", eleveId)
      .maybeSingle();
    if (error) throw error;
    profils = eleve ? [eleve as ProfilPush] : [];
    console.log(`${logPrefix} un admin écrit, profil élève trouvé : ${profils.length}`);
    title = "Vincent t'a répondu";
    body = ref;
  }

  const destinataires = filtrerDestinataires(profils, auteurId, logPrefix);
  if (destinataires.length === 0) return sortie(logPrefix, "aucun destinataire avec notifications actives et token");

  console.log(`${logPrefix} envoi à ${destinataires.length} destinataire(s) : ${destinataires.map((d) => d.id).join(", ")}`);
  const messages: ExpoPushMessage[] = destinataires.map((d) => ({ to: d.push_token, title, body, sound: "default", data }));
  const results = await sendExpoPush(messages, logPrefix);
  const outcomes = await handlePushResults(
    supabase,
    results.map((result, i) => ({ userId: destinataires[i].id, result })),
    logPrefix,
  );
  return {
    destinataires: destinataires.length,
    envoyes: outcomes.filter((o) => o.statut === "ok").length,
    tokensInvalides: outcomes.filter((o) => o.statut === "device_not_registered").length,
  };
}

serve(async (req) => {
  const attendu = Deno.env.get("FORUM_WEBHOOK_SECRET");
  if (!attendu) {
    console.error(`${LOG} SORTIE 401 — secret FORUM_WEBHOOK_SECRET non défini`);
    return json({ error: "unauthorized" }, 401);
  }
  if (!secretValide(req.headers.get("x-webhook-secret"), attendu)) {
    console.error(`${LOG} SORTIE 401 — en-tête x-webhook-secret absent ou invalide`);
    return json({ error: "unauthorized" }, 401);
  }

  try {
    const payload = (await req.json()) as WebhookPayload;
    console.log(`${LOG} reçu type=${payload.type} schema=${payload.schema} table=${payload.table} record.id=${payload.record?.id}`);
    if (payload.type !== "INSERT") return json(sortie(LOG, `événement ${payload.type} non traité`));
    if (payload.table !== "fil_message") return json(sortie(LOG, `table ${payload.table} non traitée`));
    if (!payload.record) return json(sortie(LOG, "record absent du payload"));

    const resultat = await surNouveauMessage(payload.record);
    console.log(`${LOG} résultat=${JSON.stringify(resultat)}`);
    return json(resultat);
  } catch (err) {
    console.error(`${LOG} erreur:`, err);
    return json({ error: String((err as Error)?.message ?? err) }, 500);
  }
});
