import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { UploadCloud, Loader2 } from 'lucide-react'
import { useOnlineStatus } from '../lib/useOnlineStatus'
import { pendientesPorPredio, type PendientePredio } from '../lib/pendientes'
import { sincronizar } from '../lib/sincronizar'
import { Pantalla, Etiqueta, Vacio, Cargando } from '../components/ui/Simple'

/**
 * Sincronizar (2026-12-03): ya no se sube todo solo. Cada predio con cambios
 * sin subir tiene su casilla; «Sincronizar todo» sube todo, también los
 * registros viejos sin predio. Lo que no se sube sigue en el celular.
 */
export function SincronizarPage() {
  const online = useOnlineStatus()
  const [lista, setLista] = useState<PendientePredio[] | null>(null)
  const [anteriores, setAnteriores] = useState(0)
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const [subiendo, setSubiendo] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; error: boolean } | null>(null)
  // Desde el aviso «fotos por subir» del inicio (?marcar=fotos): llegan marcados los
  // predios con fotos pendientes, para subir con un solo toque.
  const [params] = useSearchParams()
  const marcarFotos = useRef(params.get('marcar') === 'fotos')

  const cargar = useCallback(async () => {
    const r = await pendientesPorPredio()
    setLista(r.predios)
    setAnteriores(r.anteriores)
    if (marcarFotos.current) {
      marcarFotos.current = false
      setMarcados(new Set(r.predios.filter(p => p.fotos > 0).map(p => p.familia.local_id)))
      return
    }
    setMarcados(m => new Set([...m].filter(id => r.predios.some(p => p.familia.local_id === id))))
  }, [])
  useEffect(() => { cargar() }, [cargar])

  function marcar(id: string) {
    setMarcados(m => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  async function subir(todo: boolean) {
    if (!online || subiendo) return
    setSubiendo(true); setAviso(null)
    try {
      const r = await sincronizar(todo ? undefined : marcados)
      setAviso(r.errors > 0
        ? { texto: `${r.synced} subido(s), ${r.errors} con error. El detalle está en cada predio.`, error: true }
        : { texto: r.synced > 0 ? `Listo: ${r.synced} subido(s).` : 'No había nada por subir.', error: false })
      await cargar()
    } finally {
      setSubiendo(false)
    }
  }

  const nada = lista && lista.length === 0 && anteriores === 0

  return (
    <Pantalla titulo="Sincronizar" subtitulo={online ? 'Elige qué subir' : 'Sin señal: se sube cuando haya internet'}>
      {aviso && <p className={`text-sm rounded-2xl px-3 py-2.5 border ${aviso.error ? 'text-red-800 bg-red-50 border-red-200' : 'text-gray-800 bg-white border-gray-300'}`}>{aviso.texto}</p>}

      {lista === null ? <Cargando /> : nada ? <Vacio>Todo está subido.</Vacio> : (
        <>
          {lista.map(p => {
            const id = p.familia.local_id
            const partes = [p.evaluacion && 'evaluación', p.encuesta && 'encuesta', p.cambiosMapa > 0 && `${p.cambiosMapa} cambio(s) en el mapa`, p.fotos > 0 && `${p.fotos} foto(s) sin subir`].filter(Boolean)
            return (
              <label key={id} className={`flex items-start gap-3 bg-white border rounded-2xl px-4 py-3.5 ${marcados.has(id) ? 'border-gray-900' : 'border-gray-200'}`}>
                <input type="checkbox" checked={marcados.has(id)} onChange={() => marcar(id)} className="mt-1 w-5 h-5 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-[15px] text-gray-900">{p.familia.nombre_predio}</span>
                  <span className="block text-[13px] text-gray-500">{partes.join(' · ')}</span>
                  {p.errores.length > 0 && (
                    <span className="block mt-1.5">
                      <Etiqueta tono="error">No se pudo subir</Etiqueta>
                      <span className="block text-xs text-red-800 mt-1 break-words">{p.errores[0]}</span>
                    </span>
                  )}
                </span>
              </label>
            )
          })}
          {anteriores > 0 && (
            <p className="text-[13px] text-gray-600 bg-white border border-gray-200 rounded-2xl px-4 py-3">
              {anteriores} registro(s) de antes, sin predio: se suben con «Sincronizar todo».
            </p>
          )}

          <div className="space-y-2 pt-2">
            <button onClick={() => subir(false)} disabled={!online || subiendo || marcados.size === 0} className="boton boton-bosque w-full">
              {subiendo ? <Loader2 size={18} className="animate-spin" /> : <UploadCloud size={18} />}
              {marcados.size > 0 ? `Sincronizar ${marcados.size} predio(s)` : 'Marca los predios a subir'}
            </button>
            <button onClick={() => subir(true)} disabled={!online || subiendo} className="boton boton-vidrio w-full">
              Sincronizar todo
            </button>
          </div>
        </>
      )}
    </Pantalla>
  )
}
