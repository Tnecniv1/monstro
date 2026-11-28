import GraphiqueAbonnesActifs from './GraphiqueAbonnesActifs'

// Data (admin) : graphiques de suivi de l'activité. Accès : layout.tsx.
export default function DataPage() {
  return (
    <main className="mx-auto max-w-[1120px] px-4 py-6">
      <GraphiqueAbonnesActifs />
    </main>
  )
}
