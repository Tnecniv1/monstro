import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Conditions générales de vente — Monstro',
  description: 'Conditions générales de vente de l’abonnement Monstro.',
}

// Médiateur de la consommation (article 13). Tant qu'il vaut null, la page
// indique que ses coordonnées sont communiquées sur demande par email.
const MEDIATEUR: { nom: string; adresse: string; site: string } | null = null

const EMAIL = 'vincentlebarbey@monstro.fr'

function Email() {
  return (
    <a href={`mailto:${EMAIL}`} className="text-accent hover:underline">
      {EMAIL}
    </a>
  )
}

export default function CgvPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-2xl mx-auto px-4 py-10 space-y-8">

        <Link
          href="/"
          className="text-sm text-gray-400 hover:text-gray-700 transition-colors"
        >
          ← Monstro
        </Link>

        <h1 className="text-2xl font-bold text-gray-900">Conditions générales de vente</h1>

        <div className="space-y-6 text-sm text-gray-700 leading-relaxed">

          <Article titre="Article 1 — Objet">
            <p>
              Les présentes conditions générales de vente (CGV) régissent la souscription et l’utilisation
              de l’abonnement Monstro, proposé sur le site www.monstro.fr et dans l’application Monstro.
            </p>
            <p>
              Toute souscription implique l’acceptation sans réserve des CGV en vigueur au jour de la
              souscription. Elles sont accessibles à tout moment sur www.monstro.fr/cgv et peuvent être
              téléchargées ou imprimées.
            </p>
            <p>
              Dans les CGV, le « Client » désigne la personne majeure qui souscrit et paie l’abonnement.
              L’« Élève » désigne la personne qui utilise le compte, le cas échéant différente du Client.
            </p>
          </Article>

          <Article titre="Article 2 — Prestataire">
            <p>
              Le service est fourni par Vincent Le Barbey, entrepreneur individuel (micro-entreprise),
              exerçant sous le nom commercial MONSTRO.
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>SIREN : 888 867 611 — SIRET : 888 867 611 00038</li>
              <li>Adresse : Bâtiment 7, Appartement 82, 106 avenue du Général Leclerc, 28100 Dreux</li>
              <li>Email : <Email /></li>
            </ul>
            <p>
              Toute question ou réclamation peut être adressée à cet email. Une réponse est apportée sous
              5 jours ouvrés.
            </p>
          </Article>

          <Article titre="Article 3 — Description du service">
            <p>
              Monstro est une plateforme d’entraînement aux mathématiques. L’abonnement donne accès,
              pendant sa durée :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>à la bibliothèque de problèmes et de feuilles d’entraînement, et à leurs corrigés ;</li>
              <li>au parcours d’entraînement, au suivi de la progression et au classement ;</li>
              <li>au forum et aux contenus pédagogiques de la plateforme ;</li>
              <li>au relevé d’activité hebdomadaire envoyé aux personnes désignées par le Client.</li>
            </ul>
            <p>
              Le service est fourni en ligne. Il nécessite un appareil connecté à internet, à la charge
              du Client.
            </p>
            <p>
              Monstro est un outil d’entraînement. Les progrès dépendent du travail régulier de
              l’Élève : Monstro est tenu d’une obligation de moyens et ne garantit aucun résultat
              scolaire, note ou réussite à un examen ou un concours.
            </p>
          </Article>

          <Article titre="Article 4 — Compte et Élève mineur">
            <p>
              L’accès au service nécessite la création d’un compte avec un pseudo ou une adresse email et
              un mot de passe. Les identifiants sont personnels et confidentiels.
            </p>
            <p>
              Lorsque l’Élève est mineur, l’abonnement est souscrit par l’un de ses représentants légaux,
              qui devient le Client. Le Client déclare disposer de l’autorité nécessaire et reste
              responsable de l’utilisation du compte par l’Élève.
            </p>
            <p>
              Un compte est réservé à un seul Élève. Le partage d’un compte entre plusieurs personnes est
              interdit.
            </p>
          </Article>

          <Article titre="Article 5 — Prix et paiement">
            <p>
              L’abonnement coûte 50 € TTC par mois. Le prix applicable est celui affiché au moment de la
              souscription.
            </p>
            <p>
              Le paiement est traité par le prestataire sécurisé Stripe, par carte bancaire ou par
              prélèvement SEPA. Monstro n’a jamais accès aux numéros de carte ni aux coordonnées bancaires
              complètes du Client.
            </p>
            <p>
              Le premier paiement intervient à la souscription. Les paiements suivants sont prélevés
              automatiquement chaque mois, à la date anniversaire de la souscription. Une facture est mise
              à disposition du Client à chaque paiement.
            </p>
            <p>
              En cas d’échec de paiement, Stripe effectue de nouvelles tentatives et le Client en est
              informé par email. Si le paiement n’aboutit pas, l’accès au service peut être suspendu
              jusqu’à régularisation.
            </p>
            <p>
              Toute modification du prix est notifiée au Client par email au moins 30 jours avant son
              application. Le Client qui la refuse peut résilier sans frais avant cette date.
            </p>
          </Article>

          <Article titre="Article 6 — Durée et résiliation">
            <p>
              L’abonnement est conclu pour une durée d’un mois, renouvelée automatiquement chaque mois. Il
              est sans engagement de durée.
            </p>
            <p>
              L’abonnement donne accès au service : il reste dû pour chaque mois commencé, que l’Élève
              utilise ou non la plateforme. Le Client est informé de l’activité de l’Élève par le relevé
              hebdomadaire et peut résilier à tout moment s’il ne souhaite pas poursuivre.
            </p>
            <p>Le Client peut résilier à tout moment, sans frais ni justification :</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>en ligne, depuis la rubrique Abonnement de sa page Profil ;</li>
              <li>ou par email à <Email />.</li>
            </ul>
            <p>
              Une confirmation de résiliation est envoyée par email, avec la date de fin de l’abonnement.
              La résiliation prend effet à la fin du mois déjà payé : l’accès reste ouvert jusqu’à cette
              date et aucun nouveau paiement n’est prélevé. Hors droit de rétractation, le mois entamé
              n’est pas remboursé.
            </p>
            <p>
              Monstro peut résilier l’abonnement en cas de manquement grave du Client ou de l’Élève aux
              CGV, après mise en demeure par email restée sans effet pendant 8 jours.
            </p>
          </Article>

          <Article titre="Article 7 — Droit de rétractation">
            <p>
              Conformément aux articles L.221-18 et suivants du Code de la consommation, le Client dispose
              d’un délai de 14 jours à compter de la souscription pour se rétracter, sans avoir à se
              justifier.
            </p>
            <p>
              En souscrivant, le Client demande que l’accès au service commence immédiatement, sans
              attendre la fin de ce délai.
            </p>
            <p>
              Pour se rétracter, le Client adresse une déclaration claire à <Email />, par exemple au
              moyen du formulaire figurant en annexe.
            </p>
          </Article>

          <Article titre="Article 8 — Remboursement">
            <p>
              En cas de rétractation dans les 14 jours, Monstro rembourse l’intégralité du premier
              paiement, même si le service a déjà été utilisé.
            </p>
            <p>
              Le remboursement est effectué au plus tard 14 jours après la réception de la demande, par le
              même moyen de paiement que celui utilisé à la souscription. L’abonnement est alors clôturé.
            </p>
            <p>
              En cas de problème de facturation (double prélèvement, paiement après résiliation), le
              Client est invité à contacter Monstro en priorité par email : toute somme indue est
              remboursée sous 14 jours.
            </p>
          </Article>

          <Article titre="Article 9 — Utilisation du service">
            <p>
              Le Client et l’Élève s’engagent à utiliser le service de manière loyale. Sont notamment
              interdits : la copie ou la diffusion massive des contenus, la revente de l’accès, le partage
              du compte, et tout propos injurieux ou illicite sur le forum.
            </p>
          </Article>

          <Article titre="Article 10 — Disponibilité et responsabilité">
            <p>
              Monstro s’efforce de rendre le service accessible en permanence. Des interruptions peuvent
              survenir pour maintenance, mise à jour ou panne d’un hébergeur. Une interruption de plus de
              7 jours consécutifs du fait de Monstro donne lieu, sur demande, à un remboursement au
              prorata.
            </p>
            <p>
              Les contenus pédagogiques peuvent évoluer (ajout, réorganisation ou retrait de feuilles),
              sans que cela modifie la nature du service.
            </p>
            <p>
              La responsabilité de Monstro ne peut être engagée en cas de mauvaise utilisation du service,
              de défaillance du matériel ou de la connexion du Client, ou de force majeure. Rien dans les
              CGV n’exclut les garanties légales dont bénéficie le consommateur, notamment la garantie de
              conformité des contenus et services numériques (articles L.224-25-1 et suivants du Code de
              la consommation).
            </p>
          </Article>

          <Article titre="Article 11 — Propriété intellectuelle">
            <p>
              Le site, l’application, la marque MONSTRO et les contenus produits par Monstro sont
              protégés. Certains problèmes proviennent de sources tierces, utilisées avec l’autorisation
              de leurs titulaires. L’abonnement confère un droit d’utilisation personnel et non
              transférable, pour la durée de l’abonnement.
            </p>
          </Article>

          <Article titre="Article 12 — Données personnelles">
            <p>
              Les données personnelles sont traitées conformément à la{' '}
              <Link href="/privacy" className="text-accent hover:underline">
                politique de confidentialité
              </Link>
              . Les données de paiement sont traitées exclusivement par Stripe.
            </p>
          </Article>

          <Article titre="Article 13 — Réclamations et médiation">
            <p>
              Toute réclamation est à adresser d’abord à <Email />. Monstro s’engage à rechercher une
              solution amiable.
            </p>
            <p>
              À défaut d’accord dans un délai de 2 mois, le Client consommateur peut recourir gratuitement
              au médiateur de la consommation dont relève Monstro, conformément aux articles L.612-1 et
              suivants du Code de la consommation.
            </p>
            <Mediateur />
          </Article>

          <Article titre="Article 14 — Droit applicable et litiges">
            <p>
              Les CGV sont soumises au droit français. À défaut de résolution amiable, le Client
              consommateur peut saisir, à son choix, la juridiction du lieu de son domicile ou toute autre
              juridiction compétente selon la loi.
            </p>
          </Article>

          <Article titre="Article 15 — Modification des CGV">
            <p>
              Monstro peut modifier les CGV. Les CGV applicables sont celles en vigueur à la date de la
              souscription. Toute modification affectant un abonnement en cours est notifiée par email au
              moins 30 jours avant son entrée en vigueur ; le Client qui la refuse peut résilier sans
              frais avant cette date.
            </p>
          </Article>

          <Article titre="Annexe — Formulaire de rétractation">
            <p>
              À compléter et renvoyer uniquement si vous souhaitez vous rétracter, par email à <Email />.
            </p>
            <p>
              À l’attention de Vincent Le Barbey (MONSTRO), Bâtiment 7, Appartement 82, 106 avenue du
              Général Leclerc, 28100 Dreux.
            </p>
            <p>
              Je vous notifie par la présente ma rétractation du contrat portant sur l’abonnement Monstro
              ci-dessous :
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Souscrit le :</li>
              <li>Nom du Client :</li>
              <li>Email ou pseudo du compte :</li>
              <li>Adresse du Client :</li>
              <li>Date :</li>
              <li>Signature (uniquement en cas d’envoi papier) :</li>
            </ul>
          </Article>

          <p className="text-gray-400">CGV en vigueur au 17 novembre 2026.</p>
        </div>

      </div>
    </div>
  )
}

function Mediateur() {
  if (!MEDIATEUR) {
    return <p>Les coordonnées du médiateur sont communiquées sur simple demande par email.</p>
  }
  return (
    <p>
      {MEDIATEUR.nom}
      <br />
      {MEDIATEUR.adresse}
      <br />
      <a
        href={MEDIATEUR.site}
        target="_blank"
        rel="noopener noreferrer"
        className="text-accent hover:underline"
      >
        {MEDIATEUR.site}
      </a>
    </p>
  )
}

function Article({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-semibold text-gray-900 text-base">{titre}</h2>
      {children}
    </section>
  )
}
