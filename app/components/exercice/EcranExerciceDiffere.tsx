'use client'

import dynamic from 'next/dynamic'

// Écran Exercice (en test, lib/featureFlags.ts) chargé à la demande : appelé
// depuis un composant client, next/dynamic en fait un fichier JavaScript à
// part, téléchargé seulement quand l'écran est rendu. L'accueil des autres
// comptes garde ainsi son poids (appelé depuis app/page.tsx, composant
// serveur, il restait dans le JavaScript de « / »).
const EcranExerciceDiffere = dynamic(() => import('./EcranExercice'))

export default EcranExerciceDiffere
