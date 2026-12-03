import { db } from '../db/schema'
import type { FamiliaRecord } from '../types/familia'

/**
 * Lo que este celular tiene sin subir, por predio. Los predios de práctica no
 * cuentan: nunca se suben y no aparecen en ninguna lista fuera de «Practicar».
 */
export interface PendientePredio {
  familia: FamiliaRecord
  encuesta: boolean
  evaluacion: boolean
  cambiosMapa: number
  errores: string[]
}

export async function pendientesPorPredio(): Promise<{ predios: PendientePredio[]; anteriores: number }> {
  const [familias, evs, encs, revs, decs, legacy] = await Promise.all([
    db.familias.toArray(),
    db.evaluaciones.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.encuestas.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.revisiones.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.decisionesApoyo.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.predios.where('sync_status').anyOf(['pending', 'error']).count(),
  ])
  const reales = new Map(familias.filter(f => !f.es_practica).map(f => [f.local_id, f]))
  const por = new Map<string, PendientePredio>()
  const de = (id: string | undefined | null) => {
    if (!id || !reales.has(id)) return null
    if (!por.has(id)) por.set(id, { familia: reales.get(id)!, encuesta: false, evaluacion: false, cambiosMapa: 0, errores: [] })
    return por.get(id)!
  }
  // Registros de antes de las familias (sin predio): se suben con «Sincronizar todo».
  let anteriores = legacy
  for (const e of evs) { const p = de(e.familia_local_id); if (p) { p.evaluacion = true; if (e.sync_error) p.errores.push(e.sync_error) } else if (!e.familia_local_id) anteriores++ }
  for (const e of encs) { const p = de(e.familia_local_id); if (p) { p.encuesta = true; if (e.sync_error) p.errores.push(e.sync_error) } else if (!e.familia_local_id) anteriores++ }
  for (const r of revs) { const p = de(r.familia_local_id); if (p) { p.cambiosMapa++; if (r.sync_error) p.errores.push(r.sync_error) } }
  for (const d of decs) { const p = de(d.familia_local_id); if (p) { p.cambiosMapa++; if (d.sync_error) p.errores.push(d.sync_error) } }
  const predios = [...por.values()].sort((a, b) => a.familia.nombre_predio.localeCompare(b.familia.nombre_predio, 'es'))
  return { predios, anteriores }
}

export async function cuantosPendientes(): Promise<number> {
  const { predios, anteriores } = await pendientesPorPredio()
  return predios.length + anteriores
}
