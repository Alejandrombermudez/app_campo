import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Search, RefreshCw } from 'lucide-react'
import { db } from '../db/schema'
import { newFamiliaDesdeHabilitado } from '../types/familia'
import type { PredioHabilitado } from '../types/core'
import { refreshPrediosHabilitados, getPrediosHabilitadosCache, getEstadoDescarga, type EstadoDescarga } from '../lib/core'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import { PRIORIZADOS } from '../lib/priorizados'
import { pendientesPorPredio } from '../lib/pendientes'
import { Pantalla, Fila, Etiqueta, Cargando, Vacio } from '../components/ui/Simple'
import { listaTomados, tomadoPorOtro, type Tomado } from '../lib/descarga'
import { fechaCorta } from '../lib/fecha'

/**
 * Lista de predios (2026-12-03): «priorizados» = los 27 de Ley del Árbol, en el
 * orden del Excel de Natalia (lib/priorizados.ts); «otros» = todos los demás que
 * jurídica tiene activos. Al tocar uno se abre (o se crea) su ficha en el celular.
 */
export function PrediosPage() {
  const { grupo } = useParams<{ grupo: 'priorizados' | 'otros' }>()
  const prio = grupo === 'priorizados'
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const [predios, setPredios] = useState<PredioHabilitado[]>([])
  const [cargando, setCargando] = useState(true)
  const [q, setQ] = useState('')
  const [abriendo, setAbriendo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [estado, setEstado] = useState<EstadoDescarga | null>(getEstadoDescarga)
  const [intento, setIntento] = useState(0)
  // En el celular: predio_id → con cambios sin subir / descargado para trabajar sin señal
  const [locales, setLocales] = useState<Map<string, { cambios: boolean; descargado: boolean; fotos: number }>>(new Map())
  // Quién tiene tomado cada predio (lo descargó y no ha sincronizado)
  const [tomados, setTomados] = useState<Map<string, Tomado>>(new Map())

  useEffect(() => {
    let vivo = true
    ;(async () => {
      setCargando(true)
      const copia = await getPrediosHabilitadosCache()
      if (vivo) setPredios(copia)
      listaTomados().then(t => { if (vivo) setTomados(t) }).catch(() => {})
      if (online) {
        const fresca = await refreshPrediosHabilitados()
        if (vivo) { setPredios(fresca); setEstado(getEstadoDescarga()) }
      }
      const [fams, { predios: pend }] = await Promise.all([db.familias.toArray(), pendientesPorPredio()])
      const conCambios = new Set(pend.map(p => p.familia.predio_core_id))
      const fotos = new Map(pend.map(p => [p.familia.predio_core_id, p.fotos]))
      if (vivo) {
        setLocales(new Map(fams.filter(f => f.predio_core_id && !f.es_practica)
          .map(f => [f.predio_core_id!, { cambios: conCambios.has(f.predio_core_id), descargado: !!f.descargado_at, fotos: fotos.get(f.predio_core_id) ?? 0 }])))
        setCargando(false)
      }
    })()
    return () => { vivo = false }
  }, [online, intento])

  const lista = useMemo(() => {
    const orden = new Map(PRIORIZADOS.map((id, i) => [id, i]))
    const base = prio
      ? predios.filter(p => orden.has(p.predio_id)).sort((a, b) => orden.get(a.predio_id)! - orden.get(b.predio_id)!)
      : predios.filter(p => !orden.has(p.predio_id))
    const t = q.trim().toLowerCase()
    if (!t) return base
    return base.filter(p => [p.nombre_predio, p.nombre_propietario, p.municipio, p.vereda].some(c => (c ?? '').toLowerCase().includes(t)))
  }, [predios, prio, q])

  async function abrir(p: PredioHabilitado) {
    if (abriendo) return
    setAbriendo(p.predio_id); setError(null)
    try {
      const ya = await db.familias.where('predio_core_id').equals(p.predio_id).first()
      if (ya) {
        // El flujo lo decide la intranet: si cambió, se toma el nuevo.
        if (p.flujo_campo && ya.flujo_campo !== p.flujo_campo) await db.familias.update(ya.id!, { flujo_campo: p.flujo_campo })
        navigate(`/familia/${ya.local_id}`); return
      }
      const familia = newFamiliaDesdeHabilitado(p)
      await db.familias.add(familia)
      navigate(`/familia/${familia.local_id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAbriendo(null)
    }
  }

  const incompleta = !!estado && estado.resultado !== 'completa' && online && !cargando

  return (
    <Pantalla titulo={prio ? 'Priorizados Ley del Árbol' : 'Otros predios'}
      subtitulo={`${lista.length} predio(s)${cargando && predios.length > 0 ? ' · actualizando…' : ''}`}>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input type="text" placeholder="Buscar predio, propietario, vereda…" value={q} onChange={e => setQ(e.target.value)} className="!pl-9" />
      </div>

      {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-2xl px-3 py-2.5">{error}</p>}
      {incompleta && (
        <div className="text-[13px] text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2.5 flex items-center gap-2">
          <span className="flex-1">{estado!.resultado === 'fallida' ? 'No se pudo bajar la lista: es la copia que ya tenía el celular.' : 'La señal falló con algunos predios.'}</span>
          <button onClick={() => setIntento(n => n + 1)} className="boton boton-vidrio !min-h-9 !px-3 shrink-0"><RefreshCw size={14} /> Reintentar</button>
        </div>
      )}

      {cargando && predios.length === 0 ? <Cargando /> : lista.length === 0 ? (
        <Vacio>{q ? 'Ningún predio coincide con la búsqueda.' : online ? 'No hay predios en esta lista.' : 'Sin señal y sin predios guardados. Conéctate una vez para bajarlos.'}</Vacio>
      ) : lista.map(p => {
        const local = locales.get(p.predio_id)
        const otro = tomadoPorOtro(tomados.get(p.predio_id))
        return (
          <Fila key={p.predio_id}
            titulo={p.nombre_predio}
            detalle={`${p.nombre_propietario}${p.municipio ? ` · ${p.municipio}` : ''}${p.vereda ? ` · ${p.vereda}` : ''}`}
            extra={(local || otro || p.flujo_campo === 'campo_primero') ? <>
              {otro && <Etiqueta tono="aviso">Lo tiene {otro.nombre.split(' ')[0]} · {fechaCorta(otro.desde)}</Etiqueta>}
              {local && <Etiqueta tono={local.cambios ? 'aviso' : 'neutro'}>{local.cambios ? 'Por sincronizar' : local.descargado ? 'Descargado' : 'En el celular'}</Etiqueta>}
              {local && local.fotos > 0 && <Etiqueta tono="aviso">{local.fotos === 1 ? '1 foto por subir' : `${local.fotos} fotos por subir`}</Etiqueta>}
              {p.flujo_campo === 'campo_primero' && <Etiqueta>Se delimita en terreno</Etiqueta>}
            </> : undefined}
            onClick={() => abrir(p)}
            disabled={abriendo !== null}
          />
        )
      })}
    </Pantalla>
  )
}
