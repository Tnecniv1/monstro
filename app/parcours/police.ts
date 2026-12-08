import { Plus_Jakarta_Sans } from 'next/font/google'

// Plus Jakarta Sans pour la frise « Parcours » (bloc et plein écran) : les
// autres blocs de /parcours gardent la police de l'application.
export const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
})
