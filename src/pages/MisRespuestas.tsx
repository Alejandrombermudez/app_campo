import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Eye, Check, Loader2 } from 'lucide-react'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import { getPrediosHabilitadosCache } from '../lib/core'
import { misRespuestas, descargar, enElCelular, porcentaje, type Remota } from '../lib/respuestas'
import { Pantalla, Cargando, Vacio } from '../components/ui/Simple'

/**
 * Mis respuestas (2026-12-03, reemplaza «Todos» y «Estadísticas»): solo lo que
 * subió quien entró. Desde aquí se ve o se descarga: descargar lo deja en los
 * formularios de este celular para seguir llenando la misma.
 */
interface Item { r: Remota; enCelular: boolean }

export function MisRespuestasPage() {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const [items, setItems] = useState<Item[] | null>(null)
  const [nombres, setNombres] = useState<Map<string, { nombre: string; lugar: string }>>(new Map())
  const [error, setError] = useState<string | null>(null)
  const [bajando, setBajando] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    if (!online) return
    setError(null)
    try {
      const [rs, cache] = await Promise.all([misRespuestas(), getPrediosHabilitadosCache()])
      setNombres(new Map(cache.map(p => [p.predio_id, { nombre: p.nombre_predio, lugar: [p.municipio, p.vereda].filter(Boolean).join(' · ') }])))
      setItems(await Promise.all(rs.map(async r => ({ r, enCelular: await enElCelular(r) }))))
    } catch (e) {
      setError(`No se pudo traer la lista: ${e instanceof Error ? e.message : String(e)}`)
      setItems([])
    }
  }, [online])

  useEffect(() => { cargar() }, [cargar])

  async function bajar(lista: Remota[]) {
    setAviso(null)
    const errores: string[] = []
    for (const r of lista) {
      setBajando(r.id)
      try {
        const d = await descargar(r)
        if (!d.ok) errores.push(`${nombres.get(r.predio_id)?.nombre ?? 'Predio'}: ${d.error}`)
      } catch (e) {
        errores.push(`${nombres.get(r.predio_id)?.nombre ?? 'Predio'}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    setBajando(null)
    setAviso(errores.length ? errores.join('\n') : lista.length === 1 ? 'Listo: ya está en los formularios de este celular.' : `Listo: ${lista.length} formularios en este celular.`)
    await cargar()
  }

  // Por predio: encuesta y evaluación juntas.
  const porPredio = new Map<string, Item[]>()
  for (const it of items ?? []) {
    if (!porPredio.has(it.r.predio_id)) porPredio.set(it.r.predio_id, [])
    porPredio.get(it.r.predio_id)!.push(it)
  }
  const grupos = [...porPredio.entries()].sort((a, b) =>
    (nombres.get(a[0])?.nombre ?? '').localeCompare(nombres.get(b[0])?.nombre ?? '', 'es'))
  const faltan = (items ?? []).filter(i => !i.enCelular).map(i => i.r)

  return (
    <Pantalla titulo="Mis respuestas" subtitulo="Lo que ya subiste a la nube">
      {!online ? (
        <Vacio>Sin señal. Para ver y bajar tus respuestas se necesita internet.</Vacio>
      ) : items === null ? <Cargando /> : (
        <>
          {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-2xl px-3 py-2.5">{error}</p>}
          {aviso && <p className="text-sm text-gray-800 bg-white border border-gray-300 rounded-2xl px-3 py-2.5 whitespace-pre-line">{aviso}</p>}

          {faltan.length > 0 && (
            <button onClick={() => bajar(faltan)} disabled={bajando !== null} className="boton boton-bosque w-full">
              <Download size={18} /> Descargar todas al celular ({faltan.length})
            </button>
          )}

          {grupos.length === 0 && !error && <Vacio>Todavía no has subido encuestas ni evaluaciones.</Vacio>}

          {grupos.map(([predioId, its]) => (
            <div key={predioId} className="bg-white border border-gray-200 rounded-2xl px-4 py-3.5 space-y-2.5">
              <div>
                <p className="font-semibold text-[15px] text-gray-900">{nombres.get(predioId)?.nombre ?? 'Predio que ya no está en la lista'}</p>
                {nombres.get(predioId)?.lugar && <p className="text-[13px] text-gray-500">{nombres.get(predioId)!.lugar}</p>}
              </div>
              {its.sort((a, b) => a.r.tabla.localeCompare(b.r.tabla)).map(({ r, enCelular: esta }) => (
                <div key={r.id} className="flex items-center gap-2 border-t border-gray-100 pt-2.5">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-gray-900">{r.tabla === 'familias' ? 'Encuesta' : 'Evaluación'} · <strong>{porcentaje(r.avance) ?? 0}%</strong></p>
                    <p className="text-xs text-gray-500">
                      {r.avance ? `${r.avance.respondidas} de ${r.avance.total} preguntas` : ''}
                      {' · '}{new Date(r.updated_at).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                    </p>
                  </div>
                  <button onClick={() => navigate(r.tabla === 'familias' ? `/ver/predial/${r.id}` : `/ver/campo/${r.id}`)}
                    className="w-11 h-11 rounded-full border border-gray-200 flex items-center justify-center text-gray-700 active:bg-gray-100" aria-label="Ver">
                    <Eye size={18} />
                  </button>
                  {esta ? (
                    <span className="h-11 px-3 rounded-full bg-gray-100 text-gray-700 text-xs font-semibold flex items-center gap-1"><Check size={14} /> En el celular</span>
                  ) : (
                    <button onClick={() => bajar([r])} disabled={bajando !== null}
                      className="h-11 px-3 rounded-full border border-gray-900 text-gray-900 text-xs font-semibold flex items-center gap-1 active:bg-gray-100 disabled:opacity-50">
                      {bajando === r.id ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Descargar
                    </button>
                  )}
                </div>
              ))}
            </div>
          ))}
        </>
      )}
    </Pantalla>
  )
}
