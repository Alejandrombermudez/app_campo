import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Star, MapPin, FileText, UploadCloud, Wifi, WifiOff } from 'lucide-react'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import { getPrediosHabilitadosCache, refreshPrediosHabilitados } from '../lib/core'
import { PRIORIZADOS } from '../lib/priorizados'
import { cuantosPendientes } from '../lib/pendientes'
import { avisosDelCelular, type Aviso } from '../lib/avisos'
import { Avisos } from '../components/ui/Avisos'
import { cerrarSesion, sesionActual } from '../lib/sesion'
import { AppAcciones } from '../components/ui/AppAcciones'
import { Fila } from '../components/ui/Simple'

/**
 * Inicio (2026-12-03, rediseño pedido por el usuario): dos botones grandes —los
 * predios priorizados para Ley del Árbol y el resto—, «Mis respuestas» y
 * «Sincronizar». La práctica ya no está aquí: es un enlace al final.
 */
export function Home() {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const sesion = sesionActual()
  const usuario = sesion?.nombre
  const [nPrio, setNPrio] = useState(PRIORIZADOS.length)
  const [nOtros, setNOtros] = useState<number | null>(null)
  const [pendientes, setPendientes] = useState(0)
  const [avisos, setAvisos] = useState<Aviso[]>([])

  useEffect(() => {
    let vivo = true
    const contar = (lista: { predio_id: string }[]) => {
      if (!vivo || lista.length === 0) return
      const prio = new Set(PRIORIZADOS)
      const n = lista.filter(p => prio.has(p.predio_id)).length
      setNPrio(n)
      setNOtros(lista.length - n)
    }
    getPrediosHabilitadosCache().then(contar)
    // La lista se refresca al entrar con señal: así los predios están en el celular antes de salir.
    if (online) refreshPrediosHabilitados().then(contar).catch(() => {})
    cuantosPendientes().then(n => { if (vivo) setPendientes(n) })
    avisosDelCelular(usuario).then(a => { if (vivo) setAvisos(a) }).catch(() => {})
    return () => { vivo = false }
  }, [online, usuario])

  function cambiarPersona() {
    if (pendientes > 0 && !window.confirm(`Hay ${pendientes} predio(s) con cambios sin subir en este celular. No se pierden, pero quedarán para quien entre. ¿Cambiar de persona?`)) return
    if (pendientes === 0 && !window.confirm('¿Salir y entrar con otra persona?')) return
    cerrarSesion()
    window.location.replace('/')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-4 pt-[max(env(safe-area-inset-top),1rem)] pb-4">
        <div className="max-w-xl mx-auto flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">App de Campo</p>
            <h1 className="text-2xl leading-tight text-gray-900 truncate">Hola, {sesion?.nombre.split(' ')[0]}</h1>
          </div>
          <span className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1.5 rounded-full border ${online ? 'border-gray-200 text-gray-700' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
            {online ? <Wifi size={13} /> : <WifiOff size={13} />}
            {online ? 'Con señal' : 'Sin señal'}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-5 space-y-3">
        <Avisos avisos={avisos} />

        <button onClick={() => navigate('/predios/priorizados')}
          className="w-full text-left bg-white border-2 border-gray-900 rounded-3xl px-5 py-5 flex items-center gap-4 active:bg-gray-100">
          <Star size={28} className="text-gray-900 shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-lg font-semibold text-gray-900 leading-tight">Priorizados para Ley del Árbol</span>
            <span className="block text-sm text-gray-500">{nPrio} predios</span>
          </span>
        </button>

        <button onClick={() => navigate('/predios/otros')}
          className="w-full text-left bg-white border border-gray-200 rounded-3xl px-5 py-5 flex items-center gap-4 active:bg-gray-100">
          <MapPin size={28} className="text-gray-600 shrink-0" />
          <span className="flex-1 min-w-0">
            <span className="block text-lg font-semibold text-gray-900 leading-tight">Otros predios</span>
            <span className="block text-sm text-gray-500">{nOtros === null ? 'Todos los demás' : `${nOtros} predios`}</span>
          </span>
        </button>

        <div className="pt-2 space-y-3">
          <Fila icono={<FileText size={20} />} titulo="Mis respuestas" detalle="Lo que ya subiste: verlo o bajarlo al celular"
            onClick={() => navigate('/mis-respuestas')} />
          <Fila icono={<UploadCloud size={20} />} titulo="Sincronizar"
            detalle={pendientes > 0 ? `${pendientes} por subir` : 'Todo está subido'}
            onClick={() => navigate('/sincronizar')} />
        </div>
      </main>

      <footer className="w-full max-w-xl mx-auto px-4 pb-8 space-y-4">
        <AppAcciones />
        <div className="flex items-center justify-center gap-6 text-sm">
          <button onClick={() => navigate('/manual')} className="text-gray-600 underline underline-offset-4 py-2">Manual</button>
          <button onClick={() => navigate('/practica')} className="text-gray-600 underline underline-offset-4 py-2">Practicar</button>
          <button onClick={cambiarPersona} className="text-gray-600 underline underline-offset-4 py-2">Cambiar de persona</button>
        </div>
      </footer>
    </div>
  )
}
