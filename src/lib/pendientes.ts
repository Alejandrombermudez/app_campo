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
  /** Fotos tomadas aquí que todavía no están en la nube (2026-12-14). */
  fotos: number
  errores: string[]
}

export async function pendientesPorPredio(): Promise<{ predios: PendientePredio[]; anteriores: number }> {
  const [familias, todasEvs, encs, revs, decs, legacy, fotos] = await Promise.all([
    db.familias.toArray(),
    db.evaluaciones.toArray(),
    db.encuestas.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.revisiones.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.decisionesApoyo.where('sync_status').anyOf(['pending', 'error']).toArray(),
    db.predios.where('sync_status').anyOf(['pending', 'error']).count(),
    db.photos.where('sync_status').equals('pending').toArray(),
  ])
  const evs = todasEvs.filter(e => e.sync_status === 'pending' || e.sync_status === 'error')
  const familiaDeEv = new Map(todasEvs.map(e => [e.local_id, e.familia_local_id]))
  const reales = new Map(familias.filter(f => !f.es_practica).map(f => [f.local_id, f]))
  const por = new Map<string, PendientePredio>()
  const de = (id: string | undefined | null) => {
    if (!id || !reales.has(id)) return null
    if (!por.has(id)) por.set(id, { familia: reales.get(id)!, encuesta: false, evaluacion: false, cambiosMapa: 0, fotos: 0, errores: [] })
    return por.get(id)!
  }
  // Registros de antes de las familias (sin predio): se suben con «Sincronizar todo».
  let anteriores = legacy
  for (const e of evs) { const p = de(e.familia_local_id); if (p) { p.evaluacion = true; if (e.sync_error) p.errores.push(e.sync_error) } else if (!e.familia_local_id) anteriores++ }
  for (const e of encs) { const p = de(e.familia_local_id); if (p) { p.encuesta = true; if (e.sync_error) p.errores.push(e.sync_error) } else if (!e.familia_local_id) anteriores++ }
  for (const r of revs) { const p = de(r.familia_local_id); if (p) { p.cambiosMapa++; if (r.sync_error) p.errores.push(r.sync_error) } }
  for (const d of decs) { const p = de(d.familia_local_id); if (p) { p.cambiosMapa++; if (d.sync_error) p.errores.push(d.sync_error) } }
  // Fotos sin subir: cuentan aunque la evaluación ya haya subido (hasta el 2026-12-14
  // quedaban así: la evaluación 'synced' y sus fotos en el celular sin que nadie lo viera).
  for (const f of fotos) { const p = de(familiaDeEv.get(f.local_evaluacion_id)); if (p) p.fotos++ }
  const predios = [...por.values()].sort((a, b) => a.familia.nombre_predio.localeCompare(b.familia.nombre_predio, 'es'))
  return { predios, anteriores }
}

export async function cuantosPendientes(): Promise<number> {
  const { predios, anteriores } = await pendientesPorPredio()
  return predios.length + anteriores
}
