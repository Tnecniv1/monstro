// Formatage relatif compact ("il y a 5 min") avec repli sur une date absolue
// au-delà d'une semaine — pas de dépendance externe (pas de date-fns dans le projet).
export function formatRelative(iso: string): string {
  const date = new Date(iso)
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)

  if (diffSec < 60) return "à l'instant"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `il y a ${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 24) return `il y a ${diffH} h`
  const diffJ = Math.floor(diffH / 24)
  if (diffJ < 7) return `il y a ${diffJ} j`

  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
}

// Jour calendaire 'YYYY-MM-DD' d'un horodatage, à l'heure de Paris — clé de
// regroupement des messages par jour.
export function jourParis(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })
}

// Heure "HH:mm" à l'heure de Paris (bulles de conversation).
export function formatHeure(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })
}

// Jour et date à l'heure de Paris, sans l'année : "Jeudi 15 octobre" (sessions en direct).
export function formatJourDate(iso: string): string {
  const texte = new Date(iso).toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
  return texte.charAt(0).toUpperCase() + texte.slice(1)
}

// Séparateur de jour : "Aujourd'hui", "Hier", puis la date ("3 octobre 2026").
export function libelleJour(jour: string): string {
  const aujourdhui = jourParis(new Date().toISOString())
  const diffJ = Math.round((Date.parse(aujourdhui) - Date.parse(jour)) / 86_400_000)
  if (diffJ === 0) return "Aujourd'hui"
  if (diffJ === 1) return 'Hier'
  return new Date(`${jour}T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'Europe/Paris',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Durée d'attente compacte depuis un horodatage : "5 min", "22 h", "3 jours".
export function formatAttente(iso: string): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000))
  if (diffMin < 60) return `${diffMin} min`
  const diffH = Math.floor(diffMin / 60)
  if (diffH < 48) return `${diffH} h`
  return `${Math.floor(diffH / 24)} jours`
}

// Au-delà de 48 h, l'attente est signalée en corail plutôt qu'en violet.
export function attenteLongue(iso: string): boolean {
  return Date.now() - new Date(iso).getTime() >= 48 * 3_600_000
}
