import {
  syncPendingRevisiones, syncPendingDecisionesApoyo, syncAnotacionesPendientes,
  syncPendingEvaluaciones, syncPendingEncuestas, syncPendingPredios,
} from './sync'
import { soltarSincronizados } from './descarga'

/**
 * Sube lo elegido (2026-12-03): `soloFamilias` = local_id de los predios marcados;
 * sin él, todo —también los registros viejos sin predio—.
 */
export async function sincronizar(soloFamilias?: Set<string>) {
  // Revisiones de zonas primero: corrigen geo.zonas, de las que depende lo demás.
  const rz = await syncPendingRevisiones(soloFamilias)
  const [re, rn, rd] = await Promise.all([
    syncPendingEvaluaciones(soloFamilias),
    syncPendingEncuestas(soloFamilias),
    syncPendingDecisionesApoyo(soloFamilias),
    syncAnotacionesPendientes(),
  ])
  const rp = soloFamilias ? { synced: 0, errors: 0 } : await syncPendingPredios()
  // Lo que quedó sin nada por subir ya no está «tomado»: los demás lo ven libre.
  await soltarSincronizados().catch(() => {})
  return { synced: rz.synced + re.synced + rn.synced + rd.synced + rp.synced, errors: rz.errors + re.errors + rn.errors + rd.errors + rp.errors }
}

