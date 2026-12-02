'use client'

import { useState, type ReactNode } from 'react'
import ScriptsRow from '../forum/ScriptsRow'
import ScriptTextModal from '../forum/ScriptTextModal'
import type { ForumScript } from '../forum/types'

interface Props {
  scripts: ForumScript[]
  // Toggle « Problèmes | Cours | Scripts », à droite de sa ligne.
  toggleVue: ReactNode
}

// Vue « Scripts » : les scripts (forum_scripts), numérotés #ordre, en grille ;
// un clic ouvre le script (citation, étapes, vidéo) dans ScriptTextModal.
export default function ScriptsVue({ scripts, toggleVue }: Props) {
  const [ouvert, setOuvert] = useState<ForumScript | null>(null)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end">{toggleVue}</div>

      <ScriptsRow
        items={scripts}
        onSelect={setOuvert}
        variant="grid"
        showNumber
        emptyMessage="Aucun script pour l’instant."
      />

      {ouvert && <ScriptTextModal script={ouvert} onClose={() => setOuvert(null)} />}
    </div>
  )
}
