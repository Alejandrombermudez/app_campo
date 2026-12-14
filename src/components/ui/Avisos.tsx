import { useNavigate } from 'react-router-dom'
import { Bell, AlertTriangle } from 'lucide-react'
import type { Aviso } from '../../lib/avisos'

/** Los avisos del inicio (lib/avisos.ts): una tarjeta por aviso, con su botón. */
export function Avisos({ avisos }: { avisos: Aviso[] }) {
  const navigate = useNavigate()
  if (avisos.length === 0) return null
  return (
    <section aria-label="Avisos" className="space-y-2">
      {avisos.map(a => (
        <div key={a.id} role="status"
          className={`rounded-3xl border-2 px-4 py-4 space-y-3 ${a.tono === 'error' ? 'border-red-300 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
          <div className="flex items-start gap-3">
            {a.tono === 'error'
              ? <AlertTriangle size={22} className="text-red-700 shrink-0 mt-0.5" />
              : <Bell size={22} className="text-amber-800 shrink-0 mt-0.5" />}
            <div className="flex-1 min-w-0">
              <p className={`font-semibold text-[15px] ${a.tono === 'error' ? 'text-red-900' : 'text-amber-950'}`}>{a.titulo}</p>
              <p className={`text-[13px] ${a.tono === 'error' ? 'text-red-800' : 'text-amber-900'}`}>{a.detalle}</p>
            </div>
          </div>
          <button onClick={() => navigate(a.accion.ruta)} className="boton boton-bosque w-full">{a.accion.texto}</button>
        </div>
      ))}
    </section>
  )
}
