import { hoyLocal } from '../lib/fecha'
import type { Proyecto } from '../lib/proyectos'
// ─── Revisión de zona (SIG II) ────────────────────────────────────────────────
// Cada acción del técnico sobre una zona en el módulo SIG se guarda como una
// revisión local (offline, Dexie) y al sincronizar se aplica en el servidor
// vía RPC geo.revisar_zona (idempotente por local_id). El servidor conserva
// la geometría ORIGINAL en geo.zona_revision y aplica el cambio a geo.zonas.
export type RevisionAccion = 'confirmada' | 'modificada' | 'nueva' | 'descartada'

/**
 * Sobre qué se actúa: un sitio de siembra o el límite del predio. Las
 * revisiones guardadas antes del 2026-10-20 no lo traen y son todas de sitios
 * de siembra (`tipoRevision` lo resuelve). Las de límite viajan por el RPC
 * geo.revisar_zona_campo; las de sitios siguen por geo.revisar_zona.
 */
export type TipoRevision = 'restauracion' | 'finca'
export function tipoRevision(r: Pick<RevisionRecord, 'tipo'>): TipoRevision {
  return r.tipo === 'finca' ? 'finca' : 'restauracion'
}

export interface RevisionRecord {
  id?: number
  local_id: string                     // UUID — llave de idempotencia del sync
  familia_local_id: string             // FK a FamiliaRecord.local_id
  predio_core_id: string               // core.predios.id
  zona_id: string | null               // geo.zonas.id (null en 'nueva' hasta sincronizar)
  tipo?: TipoRevision                  // ausente = 'restauracion' (registros anteriores)
  accion: RevisionAccion
  metodo: 'vertices' | 'gps' | 'nueva' | null
  geojson: string | null               // geometría corregida/nueva (GeoJSON 4326)
  area_ha: number | null               // calculada con turf al guardar
  observaciones: string
  zona_numero: number                  // para mostrar "Zona N" en la UI
  // Tipo de proyecto del sitio (Ley del Árbol, Mercado voluntario de carbono,
  // Ganadería sostenible; ver lib/proyectos.ts) y, si el sitio
  // salió de un área de la capa de apoyo, cuál. Viajan aparte de la geometría
  // (RPC geo.anotar_revision_campo, migration_sitios_proyecto.sql): si el servidor
  // todavía no los recibe, la revisión sube igual y esto queda 'pendiente'.
  proyecto?: Proyecto | null
  capa_apoyo_id?: string | null
  anotacion_sync?: 'pendiente' | 'synced' | null
  sync_status: 'pending' | 'synced' | 'error'
  sync_error: string | null
  created_by: string
  fecha: string                        // ISO date de la visita
  created_at: string
  updated_at: string
}

/** Lo que cambia una acción del módulo SIG sobre una zona. */
export interface CambiosRevision {
  accion: RevisionAccion
  metodo: RevisionRecord['metodo']
  geojson: string | null
  area_ha: number | null
  proyecto?: Proyecto | null
}

/**
 * Qué queda cuando se actúa sobre una zona que YA tiene una revisión local
 * pendiente. La última acción manda, pero una geometría corregida en terreno
 * NUNCA se pierde por una acción posterior que no traiga geometría propia.
 *
 * Caso que lo motivó (reportado desde campo el 2026-08-06): corregir el
 * límite, Guardar, y después pulsar "Confirmar" — que es lo natural, se lee
 * como "confirmo mi corrección". Eso sobrescribía la revisión con geojson
 * null y la zona volvía al polígono original del SIG; al sincronizar viajaba
 * 'confirmada', que en el servidor solo marca estado='validada' sin escribir
 * geometría, así que la corrección se perdía también en la nube.
 *
 * Confirmar una zona ya corregida NO la devuelve a la forma del SIG: la
 * revisión sigue siendo 'modificada'/'nueva', que es la única acción con la
 * que geo.revisar_zona escribe la geometría nueva en geo.zonas.
 */
export function fusionarRevision(
  previa: RevisionRecord,
  cambios: CambiosRevision,
): CambiosRevision {
  const traeGeometriaPropia =
    !!previa.geojson && (previa.accion === 'modificada' || previa.accion === 'nueva')

  // El tipo de proyecto tampoco se pierde: una acción que no lo trae deja el que había.
  const proyecto = cambios.proyecto ?? previa.proyecto ?? null

  // Un sitio dibujado en este celular que todavía no tiene zona en el servidor
  // sigue siendo 'nueva' aunque después se corrija: 'modificada' sin zona_id el
  // servidor la rechaza («zona_id es requerido») y la revisión quedaba atascada.
  if (cambios.accion === 'modificada' && previa.accion === 'nueva' && !previa.zona_id) {
    return { ...cambios, accion: 'nueva', metodo: cambios.metodo ?? previa.metodo, proyecto }
  }

  if (cambios.accion === 'confirmada' && traeGeometriaPropia) {
    return {
      accion:  previa.accion,
      metodo:  previa.metodo,
      geojson: previa.geojson,
      area_ha: previa.area_ha,
      proyecto,
    }
  }

  return {
    ...cambios,
    geojson: cambios.geojson ?? previa.geojson,
    area_ha: cambios.area_ha ?? previa.area_ha,
    metodo:  cambios.metodo  ?? previa.metodo,
    proyecto,
  }
}

export function newRevision(base: {
  familia_local_id: string
  predio_core_id: string
  zona_id: string | null
  accion: RevisionAccion
  metodo: RevisionRecord['metodo']
  geojson: string | null
  area_ha: number | null
  zona_numero: number
  observaciones?: string
  tipo?: TipoRevision
  proyecto?: Proyecto | null
  capa_apoyo_id?: string | null
}): RevisionRecord {
  return {
    local_id:    crypto.randomUUID(),
    sync_status: 'pending',
    sync_error:  null,
    created_by:  localStorage.getItem('ae_campo_user') ?? '',
    fecha:       hoyLocal(),
    created_at:  new Date().toISOString(),
    updated_at:  new Date().toISOString(),
    observaciones: base.observaciones ?? '',
    ...base,
  }
}

// ─── Área de la capa de apoyo rechazada en terreno ───────────────────────────
// Usar un área como sitio es una revisión 'nueva' con capa_apoyo_id. Rechazarla
// (con motivo, obligatorio) es esto: se guarda en el celular y sube por el RPC
// geo.revisar_capa_apoyo (migration_sitios_proyecto.sql), idempotente por local_id.
export interface DecisionApoyoRecord {
  id?: number
  local_id: string
  familia_local_id: string
  predio_core_id: string
  capa_apoyo_id: string
  accion: 'descartada'
  observaciones: string
  created_by: string
  fecha: string
  sync_status: 'pending' | 'synced' | 'error'
  sync_error: string | null
  created_at: string
  updated_at: string
}

export function newDecisionApoyo(base: {
  familia_local_id: string
  predio_core_id: string
  capa_apoyo_id: string
  observaciones: string
}): DecisionApoyoRecord {
  const ahora = new Date().toISOString()
  return {
    local_id:    crypto.randomUUID(),
    accion:      'descartada',
    created_by:  localStorage.getItem('ae_campo_user') ?? '',
    fecha:       hoyLocal(),
    sync_status: 'pending',
    sync_error:  null,
    created_at:  ahora,
    updated_at:  ahora,
    ...base,
  }
}
