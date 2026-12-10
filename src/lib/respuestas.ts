import { db } from '../db/schema'
import { supabase } from './supabase'
import { avanceBio, avanceSocio, type Conteo } from './avance'
import { misNombres } from './sesion'
import { getPrediosHabilitadosCache, refreshPrediosHabilitados } from './core'
import { newFamiliaDesdeHabilitado, type FamiliaRecord } from '../types/familia'
import type { EncuestaPredialRecord, CultivoRow } from '../types/encuesta'
import type { EvaluacionRecord, ZonaData } from '../types/evaluacion'

/**
 * Lo que ya está en la nube, y bajarlo al celular (2026-12-03).
 *
 * «Mis respuestas» = las encuestas y evaluaciones que subió quien entró (por su
 * nombre o sus alias). Desde ahí se pueden ver o descargar: descargar las deja en
 * los formularios de este celular para seguir llenando LA MISMA, que al
 * sincronizar se actualiza en la nube (no nace otra).
 *
 * Una encuesta y una evaluación por predio: al abrir un predio, si ya hay una en
 * la nube (de cualquiera), se descarga esa en vez de crear otra.
 */
type Datos = Record<string, unknown>
export type Tabla = 'familias' | 'evaluaciones_campo'

const COLS_ENC = 'id, local_id, predio_id, created_by, created_at, updated_at, step_completed, fecha_encuesta, sec_general, sec_vivienda, sec_familia, sec_economia, sec_cultivos, sec_ganaderia, sec_tecnologia, sec_bosque'
const COLS_EV = 'id, local_id, predio_id, created_by, created_at, updated_at, step_completed, fecha_visita, seccion_1_data, seccion_2_data, seccion_6_data, zonas_data'

export interface Remota {
  tabla: Tabla
  id: string
  local_id: string | null
  predio_id: string
  created_by: string | null
  updated_at: string
  avance: Conteo | null
  fila: Datos
}

function sitiosDe(fila: Datos): string[] {
  const zonas = Array.isArray(fila.zonas_data) ? fila.zonas_data as ZonaData[] : []
  return zonas.filter(z => z?.zona_id && !z.descartada).map(z => z.zona_id as string)
}

function aRemota(tabla: Tabla, fila: Datos): Remota {
  return {
    tabla,
    id: fila.id as string,
    local_id: (fila.local_id as string) ?? null,
    predio_id: fila.predio_id as string,
    created_by: (fila.created_by as string) ?? null,
    updated_at: fila.updated_at as string,
    avance: tabla === 'familias' ? avanceSocio([fila]) : avanceBio([fila], sitiosDe(fila)),
    fila,
  }
}

const respondidas = (r: Remota) => r.avance?.respondidas ?? 0

/** Las del predio en la nube (de cualquiera), la más respondida primero. Lanza si falla la consulta. */
export async function buscarRemotas(tabla: Tabla, predioId: string): Promise<Remota[]> {
  let q = supabase.schema('siembra').from(tabla).select(tabla === 'familias' ? COLS_ENC : COLS_EV).eq('predio_id', predioId)
  // En familias, ni las borradas ni la fila vacía que deja la intranet al pasar el predio a campo.
  if (tabla === 'familias') q = q.is('deleted_at', null).not('step_completed', 'is', null)
  // Con señal débil el celular cree que está en línea pero no pasan datos: sin
  // límite de tiempo, abrir un formulario se quedaba cargando para siempre.
  const { data, error } = await q.abortSignal(AbortSignal.timeout(10000))
  if (error) throw new Error(error.message)
  return ((data ?? []) as unknown as Datos[]).map(f => aRemota(tabla, f))
    .sort((a, b) => respondidas(b) - respondidas(a) || b.updated_at.localeCompare(a.updated_at))
}

/** Lo que subió quien entró (su nombre y sus alias). Lanza si falla la consulta. */
export async function misRespuestas(): Promise<Remota[]> {
  const nombres = misNombres()
  if (nombres.length === 0) return []
  const [enc, ev] = await Promise.all([
    supabase.schema('siembra').from('familias').select(COLS_ENC).in('created_by', nombres)
      .is('deleted_at', null).not('step_completed', 'is', null),
    supabase.schema('siembra').from('evaluaciones_campo').select(COLS_EV).in('created_by', nombres),
  ])
  if (enc.error) throw new Error(enc.error.message)
  if (ev.error) throw new Error(ev.error.message)
  return [
    ...((enc.data ?? []) as unknown as Datos[]).map(f => aRemota('familias', f)),
    ...((ev.data ?? []) as unknown as Datos[]).map(f => aRemota('evaluaciones_campo', f)),
  ].filter(r => r.predio_id)
}

/** La familia de trabajo del predio en este celular; la crea desde la lista de predios si no está. */
export async function asegurarFamilia(predioId: string): Promise<FamiliaRecord> {
  const ya = await db.familias.where('predio_core_id').equals(predioId).first()
  if (ya) return ya
  let p = (await getPrediosHabilitadosCache()).find(x => x.predio_id === predioId)
  if (!p && navigator.onLine) p = (await refreshPrediosHabilitados()).find(x => x.predio_id === predioId)
  if (!p) throw new Error('Este predio no está en la lista de predios del celular. Abre la lista con señal y vuelve a intentar.')
  const familia = newFamiliaDesdeHabilitado(p)
  familia.id = await db.familias.add(familia)
  return familia
}

export type Descarga =
  | { ok: true; local_id: string }
  | { ok: false; error: string }

/**
 * Deja la de la nube en los formularios de este celular.
 *  - Si el celular no tiene ninguna para ese predio, la crea con lo de la nube.
 *  - Si tiene esa misma y ya estaba subida, la refresca con lo de la nube.
 *  - Si tiene esa misma con cambios sin subir, no la toca (al sincronizar se juntan).
 *  - Si tiene una que nunca subió, la enlaza a la de la nube: al sincronizar se
 *    juntan (lo del celular gana en lo que tenga lleno) y no nace otra.
 *  - Si tiene OTRA que ya está en la nube, no hace nada y lo dice.
 */
export async function descargar(r: Remota): Promise<Descarga> {
  const familia = await asegurarFamilia(r.predio_id)
  return r.tabla === 'familias' ? descargarEncuesta(r, familia) : descargarEvaluacion(r, familia)
}

async function descargarEncuesta(r: Remota, familia: FamiliaRecord): Promise<Descarga> {
  const f = r.fila
  const local = await db.encuestas.where('familia_local_id').equals(familia.local_id).first()
  const desdeNube = {
    supabase_id:    r.id,
    step_completed: (f.step_completed as number) ?? 0,
    fecha_encuesta: (f.fecha_encuesta as string) ?? familia.fecha,
    sec_general:    (f.sec_general    ?? {}) as EncuestaPredialRecord['sec_general'],
    sec_vivienda:   (f.sec_vivienda   ?? {}) as EncuestaPredialRecord['sec_vivienda'],
    sec_familia:    (f.sec_familia    ?? {}) as EncuestaPredialRecord['sec_familia'],
    sec_economia:   (f.sec_economia   ?? {}) as EncuestaPredialRecord['sec_economia'],
    sec_cultivos:   (Array.isArray(f.sec_cultivos) ? f.sec_cultivos : []) as CultivoRow[],
    sec_ganaderia:  (f.sec_ganaderia  ?? {}) as EncuestaPredialRecord['sec_ganaderia'],
    sec_tecnologia: (f.sec_tecnologia ?? {}) as EncuestaPredialRecord['sec_tecnologia'],
    sec_bosque:     (f.sec_bosque     ?? {}) as EncuestaPredialRecord['sec_bosque'],
  }
  // Lo que se baja es la base: al sincronizar solo sube lo que se cambie encima (lib/fusion.ts).
  const base_nube = {
    id: r.id,
    sec_general: desdeNube.sec_general, sec_vivienda: desdeNube.sec_vivienda, sec_familia: desdeNube.sec_familia,
    sec_economia: desdeNube.sec_economia, sec_cultivos: desdeNube.sec_cultivos, sec_ganaderia: desdeNube.sec_ganaderia,
    sec_tecnologia: desdeNube.sec_tecnologia, sec_bosque: desdeNube.sec_bosque,
  } as EncuestaPredialRecord['base_nube']
  if (local) {
    if (local.supabase_id && local.supabase_id !== r.id) {
      return { ok: false, error: 'Este celular ya tiene otra encuesta de este predio. Sincronízala primero.' }
    }
    if (!local.supabase_id) {
      await db.encuestas.update(local.id!, { supabase_id: r.id, sync_status: 'pending', sync_error: null })
    } else if (local.sync_status === 'synced') {
      await db.encuestas.update(local.id!, { ...desdeNube, base_nube, sync_status: 'synced', sync_error: null })
    }
    return { ok: true, local_id: local.local_id }
  }
  const ahora = new Date().toISOString()
  const nueva: EncuestaPredialRecord = {
    local_id:           (f.local_id as string) || crypto.randomUUID(),
    familia_local_id:   familia.local_id,
    sync_status:        'synced',
    sync_error:         null,
    created_at:         (f.created_at as string) ?? ahora,
    updated_at:         ahora,
    created_by:         r.created_by ?? '',
    nombre_propietario: familia.nombre_propietario,
    municipio:          familia.municipio,
    vereda:             familia.vereda,
    ...desdeNube,
    base_nube,
  }
  await db.encuestas.add(nueva)
  return { ok: true, local_id: nueva.local_id }
}

async function descargarEvaluacion(r: Remota, familia: FamiliaRecord): Promise<Descarga> {
  const f = r.fila
  const local = await db.evaluaciones.where('familia_local_id').equals(familia.local_id).first()
  const zonas = (Array.isArray(f.zonas_data) ? f.zonas_data : []) as ZonaData[]
  const desdeNube = {
    supabase_id:    r.id,
    step_completed: (f.step_completed as number) ?? 0,
    fecha_visita:   (f.fecha_visita as string) ?? familia.fecha,
    seccion_1:      (f.seccion_1_data ?? {}) as EvaluacionRecord['seccion_1'],
    seccion_2:      (f.seccion_2_data ?? {}) as EvaluacionRecord['seccion_2'],
    seccion_6:      (f.seccion_6_data ?? {}) as EvaluacionRecord['seccion_6'],
    zonas,
    num_zonas:      zonas.length,
  }
  const base_nube: EvaluacionRecord['base_nube'] = {
    id: r.id, seccion_1: desdeNube.seccion_1, seccion_2: desdeNube.seccion_2, seccion_6: desdeNube.seccion_6, zonas,
  }
  if (local) {
    if (local.supabase_id && local.supabase_id !== r.id) {
      return { ok: false, error: 'Este celular ya tiene otra evaluación de este predio. Sincronízala primero.' }
    }
    if (!local.supabase_id) {
      await db.evaluaciones.update(local.id!, { supabase_id: r.id, sync_status: 'pending', sync_error: null })
    } else if (local.sync_status === 'synced') {
      await db.evaluaciones.update(local.id!, { ...desdeNube, base_nube, sync_status: 'synced', sync_error: null })
    }
    return { ok: true, local_id: local.local_id }
  }
  const ahora = new Date().toISOString()
  const s1 = desdeNube.seccion_1 as Record<string, unknown>
  const nueva: EvaluacionRecord = {
    local_id:         (f.local_id as string) || crypto.randomUUID(),
    familia_local_id: familia.local_id,
    sync_status:      'synced',
    sync_error:       null,
    created_at:       (f.created_at as string) ?? ahora,
    updated_at:       ahora,
    created_by:       r.created_by ?? '',
    nombre_predio:    familia.nombre_predio,
    codigo_predio:    (s1.codigo_predio as string) ?? '',
    municipio:        familia.municipio,
    // Las firmas no se bajan: siguen en la nube y al sincronizar no se borran.
    seccion_7:        {},
    ...desdeNube,
    base_nube,
  }
  await db.evaluaciones.add(nueva)
  return { ok: true, local_id: nueva.local_id }
}

/** ¿Esta respuesta de la nube ya está en el celular? */
export async function enElCelular(r: Remota): Promise<boolean> {
  const t = r.tabla === 'familias' ? db.encuestas : db.evaluaciones
  return (await t.where('supabase_id').equals(r.id).count()) > 0
}

export const porcentaje = (c: Conteo | null) => (c && c.total > 0 ? Math.round((c.respondidas / c.total) * 100) : null)
