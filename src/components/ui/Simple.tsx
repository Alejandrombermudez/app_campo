import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, ChevronRight } from 'lucide-react'

/**
 * Piezas de las pantallas sencillas (2026-12-03, pedido del usuario: «como la app
 * de vehículos, sin tanto verde, entre menos botones mejor»): fondo claro,
 * tarjetas blancas con borde y texto oscuro. El verde bosque queda para una sola
 * acción principal por pantalla.
 */
export function Pantalla({ titulo, subtitulo, volver = '/', derecha, children }: {
  titulo: string
  subtitulo?: ReactNode
  /** Ruta de la flecha de volver (-1 = la pantalla anterior); null = sin flecha. */
  volver?: string | number | null
  derecha?: ReactNode
  children: ReactNode
}) {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <header className="bg-white border-b border-gray-200 px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-3 flex items-center gap-2 sticky top-0 z-10">
        {volver !== null && (
          <button onClick={() => (typeof volver === 'number' ? navigate(volver) : navigate(volver))} aria-label="Volver"
            className="w-11 h-11 rounded-full flex items-center justify-center text-gray-700 active:bg-gray-100 shrink-0">
            <ArrowLeft size={22} />
          </button>
        )}
        <div className={`flex-1 min-w-0 ${volver === null ? 'pl-1' : ''}`}>
          <h1 className="text-xl leading-tight text-gray-900 truncate">{titulo}</h1>
          {subtitulo && <p className="text-[13px] text-gray-500 truncate">{subtitulo}</p>}
        </div>
        {derecha}
      </header>
      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-4 pb-16 space-y-3">{children}</main>
    </div>
  )
}

/** Botón-fila: título, detalle y flecha. Blanco, con borde. */
export function Fila({ titulo, detalle, extra, onClick, disabled, icono }: {
  titulo: ReactNode
  detalle?: ReactNode
  extra?: ReactNode
  onClick?: () => void
  disabled?: boolean
  icono?: ReactNode
}) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="w-full text-left bg-white border border-gray-200 rounded-2xl px-4 py-3.5 flex items-center gap-3 active:bg-gray-100 disabled:opacity-60">
      {icono && <span className="shrink-0 text-gray-600">{icono}</span>}
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-[15px] text-gray-900 truncate">{titulo}</span>
        {detalle && <span className="block text-[13px] text-gray-500 truncate">{detalle}</span>}
        {extra && <span className="block mt-1.5">{extra}</span>}
      </span>
      <ChevronRight size={18} className="text-gray-400 shrink-0" />
    </button>
  )
}

/** Etiqueta pequeña y neutra. `tono` solo para lo que exige atención. */
export function Etiqueta({ children, tono = 'neutro' }: { children: ReactNode; tono?: 'neutro' | 'aviso' | 'error' | 'listo' }) {
  const c = {
    neutro: 'bg-gray-100 text-gray-700',
    aviso:  'bg-amber-100 text-amber-900',
    error:  'bg-red-100 text-red-800',
    listo:  'bg-gray-800 text-white',
  }[tono]
  return <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full mr-1.5 ${c}`}>{children}</span>
}

export function Cargando() {
  return (
    <div className="flex justify-center py-16">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-gray-700" />
    </div>
  )
}

export function Vacio({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-500 text-center px-6 py-16">{children}</p>
}
