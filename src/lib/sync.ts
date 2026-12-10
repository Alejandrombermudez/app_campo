import { db } from '../db/schema'
import { supabase, evalTable } from './supabase'
import type { PhotoRecord, ZonaData, EvaluacionRecord } from '../types/evaluacion'
import { prefijoFotos, vincularZonaNueva } from '../types/evaluacion'
import { tipoRevision, type RevisionRecord } from '../types/revision'
import { normalizarProyecto } from './proyectos'
import type { EncuestaPredialRecord } from '../types/encuesta'
import { buscarRemotas } from './respuestas'
import { mergeJsonb, mergeZonas, mergeCultivos } from './fusion'

function encTable()     { return supabase.schema('siembra').from('familias') }
function predioTable()  { return supabase.schema('siembra').from('evaluaciones_campo') }

const COLS_EV_SYNC  = 'id, seccion_1_data, seccion_2_data, zonas_data, seccion_6_data, step_completed'
const COLS_ENC_SYNC = 'id, deleted_at, sec_general, sec_vivienda, sec_familia, sec_economia, sec_cultivos, sec_ganaderia, sec_tecnologia, sec_bosque, step_completed'

/**
 * La fila de la nube sobre la que se sube un registro del celular:
 *  1. la que ya tenía (`supabase_id`), si sigue ahí y no está borrada;
 *  2. si no —nunca subió, o su fila se borró o se fusionó en la oficina—, la
 *     que tenga el predio (una encuesta y una evaluación por predio);
 *  3. si no hay ninguna y la suya era una encuesta borrada, esa misma: se
 *     revive (`deleted_at = null` en el payload), porque alguien la sigue llenando;
 *  4. null: se sube como nueva (upsert por local_id).
 *
 * Antes, si la fila del `supabase_id` ya no existía, `update … .single()` fallaba
 * en cada sincronización y el registro no subía nunca (evaluaciones borradas el
 * 2026-11-25). Lanza solo si la consulta falla (sin señal): así no se sube a ciegas.
 */
export async function filaRemota(
  tabla: 'familias' | 'evaluaciones_campo', cols: string,
  supabaseId: string | null | undefined, predioId: string | null, localId: string,
): Promise<{ id: string; fila: Record<string, unknown> } | null> {
  const t = () => supabase.schema('siembra').from(tabla)
  let borrada: { id: string; fila: Record<string, unknown> } | null = null
  if (supabaseId) {
    const { data, error } = await t().select(cols).eq('id', supabaseId).maybeSingle()
    if (error) throw new Error(error.message)
    const fila = data as unknown as Record<string, unknown> | null
    if (fila && !fila.deleted_at) return { id: supabaseId, fila }
    if (fila) borrada = { id: supabaseId, fila }
  }
  if (predioId) {
    // Sin el catch de remotaDelPredio: si la consulta falla no se sabe si ya hay
    // una del predio, y subir como nueva sería justo crear el duplicado.
    const otra = (await buscarRemotas(tabla, predioId)).find(x => x.local_id !== localId)?.id ?? null
    if (otra && otra !== supabaseId) {
      const { data, error } = await t().select(cols).eq('id', otra).maybeSingle()
      if (error) throw new Error(error.message)
      if (data) return { id: otra, fila: data as unknown as Record<string, unknown> }
    }
  }
  return borrada
}

// ─── Predio de práctica (capacitación): nunca debe tocar Supabase ────────────
// Los registros ligados a una familia es_practica se marcan 'synced' local-
// mente (para que el flujo de "pendiente → sincronizado" se vea completo en
// la capacitación) sin llamar jamás a la red.
async function esFamiliaDePractica(familiaLocalId: string | null | undefined): Promise<boolean> {
  if (!familiaLocalId) return false
  const fam = await db.familias.where('local_id').equals(familiaLocalId).first()
  return fam?.es_practica === true
}

/** Sincronizar solo algunos predios (pantalla «Sincronizar»): sin filtro, todos. */
function entra(soloFamilias: Set<string> | undefined, familiaLocalId: string | null | undefined): boolean {
  return !soloFamilias || (!!familiaLocalId && soloFamilias.has(familiaLocalId))
}

// ─── Subir una foto al bucket campo-fotos ────────────────────────────────────
async function uploadPhoto(photo: PhotoRecord, localId: string): Promise<string | null> {
  const ext = photo.mime_type.includes('png') ? 'png' : 'jpg'
  const path = `${localId}/${photo.field_key}.${ext}`

  const { error } = await supabase.storage
    .from('campo-fotos')
    .upload(path, photo.blob, { contentType: photo.mime_type, upsert: true })

  if (error) { console.error('upload photo error', error); return null }

  const { data } = supabase.storage.from('campo-fotos').getPublicUrl(path)
  return data.publicUrl
}

// ─── Convertir firma dataURL → Blob ──────────────────────────────────────────
function dataURLtoBlob(dataURL: string): Blob {
  const [header, data] = dataURL.split(',')
  const mime = header.match(/:(.*?);/)?.[1] ?? 'image/png'
  const binary = atob(data)
  const arr = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) arr[i] = binary.charCodeAt(i)
  return new Blob([arr], { type: mime })
}

// ─── Subir firma (dataURL) al bucket ─────────────────────────────────────────
async function uploadSignature(dataURL: string, localId: string, role: string): Promise<string | null> {
  if (!dataURL) return null
  const blob = dataURLtoBlob(dataURL)
  const path = `${localId}/firma_${role}.png`

  const { error } = await supabase.storage
    .from('campo-fotos')
    .upload(path, blob, { contentType: 'image/png', upsert: true })

  if (error) { console.error('upload signature error', error); return null }

  const { data } = supabase.storage.from('campo-fotos').getPublicUrl(path)
  return data.publicUrl
}

// ─── Respaldo y remapeo de zonas que el SIG cambió por debajo ────────────────

/** La geometría que este celular tiene guardada para una zona (su respaldo). */
async function geojsonLocalDeZona(
  familiaLocalId: string, zonaId: string | null,
): Promise<string | null> {
  if (!zonaId) return null
  const fam = await db.familias.where('local_id').equals(familiaLocalId).first()
  return fam?.zonas_sig.find(z => z.zona_id === zonaId)?.geojson
    ?? (fam?.zonas_finca ?? []).find(f => f.zona_id === zonaId)?.geojson
    ?? null
}

/**
 * El servidor tuvo que recrear la zona con otro id (el SIG la había borrado):
 * se reapunta todo lo local que la referenciaba, para que la evaluación no
 * quede con un zona_id colgado.
 */
async function remapearZonaId(
  familiaLocalId: string, viejo: string, nuevo: string,
): Promise<void> {
  const fam = await db.familias.where('local_id').equals(familiaLocalId).first()
  if (fam?.zonas_sig.some(z => z.zona_id === viejo)) {
    await db.familias.update(fam.id!, {
      zonas_sig: fam.zonas_sig.map(z => z.zona_id === viejo ? { ...z, zona_id: nuevo } : z),
    })
  }
  if (fam && (fam.zonas_finca ?? []).some(f => f.zona_id === viejo)) {
    await db.familias.update(fam.id!, {
      zonas_finca: fam.zonas_finca.map(f => f.zona_id === viejo ? { ...f, zona_id: nuevo } : f),
    })
  }

  for (const ev of await db.evaluaciones.where('familia_local_id').equals(familiaLocalId).toArray()) {
    if (!ev.zonas.some(z => z.zona_id === viejo)) continue
    await db.evaluaciones.update(ev.id!, {
      zonas: ev.zonas.map(z => z.zona_id === viejo ? { ...z, zona_id: nuevo } : z),
    })
  }

  for (const r of await db.revisiones.where('familia_local_id').equals(familiaLocalId).toArray()) {
    if (r.zona_id !== viejo) continue
    await db.revisiones.update(r.id!, { zona_id: nuevo })
  }
}

/**
 * La zona dibujada en campo ya existe en el servidor: la evaluación, que la
 * tenía por el local_id de la revisión, pasa a tenerla por su zona_id (ver
 * vincularZonaNueva). Si la evaluación ya estaba en la nube vuelve a quedar
 * pendiente, para que allá también quede ligada a la zona.
 */
async function vincularEvaluacionZonaNueva(
  familiaLocalId: string, revisionLocalId: string, zonaId: string,
): Promise<void> {
  for (const ev of await db.evaluaciones.where('familia_local_id').equals(familiaLocalId).toArray()) {
    const zonas = vincularZonaNueva(ev.zonas, revisionLocalId, zonaId)
    if (!zonas) continue
    await db.evaluaciones.update(ev.id!, {
      zonas,
      ...(ev.sync_status === 'synced' ? { sync_status: 'pending' as const } : {}),
    })
  }
}

// ─── Sincronizar revisiones de zonas (SIG II) → RPC geo.revisar_zona ─────────
// Idempotente: el RPC ignora local_id repetidos, así que reintentar es seguro.
export async function syncPendingRevisiones(soloFamilias?: Set<string>): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }

  const pending = (await db.revisiones
    .where('sync_status').anyOf(['pending', 'error'])
    .toArray()).filter(r => entra(soloFamilias, r.familia_local_id))

  let synced = 0, errors = 0
  const familiasTocadas = new Set<string>()

  for (const rev of pending.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    try {
      if (await esFamiliaDePractica(rev.familia_local_id)) {
        await db.revisiones.update(rev.id!, { sync_status: 'synced', sync_error: null, updated_at: new Date().toISOString() })
        synced++
        continue
      }
      // Geometría de respaldo: la que el celular tenía guardada para esta
      // zona. Si el SIG borró la zona en la oficina, el servidor la recrea
      // con esta copia en vez de rechazar la revisión — el celular es la
      // última palabra sobre dónde sí y dónde no (migration_geo_versionado).
      // Sin zona_id el servidor solo acepta 'nueva'. Un sitio dibujado aquí que se
      // rechazó antes de subirlo nunca existió allá: no hay nada que mandar (antes
      // quedaba con error para siempre). Si se corrigió antes de subirlo, sigue
      // siendo un sitio nuevo con esa geometría.
      if (!rev.zona_id && rev.accion === 'descartada') {
        await db.revisiones.update(rev.id!, {
          sync_status: 'synced',
          sync_error: 'Sitio rechazado antes de subirlo: no se manda al servidor.',
          updated_at: new Date().toISOString(),
        })
        synced++
        continue
      }
      const accion = !rev.zona_id && rev.geojson ? 'nueva' : rev.accion

      const respaldo = await geojsonLocalDeZona(rev.familia_local_id, rev.zona_id)

      const args = {
        p_local_id:      rev.local_id,
        p_predio_id:     rev.predio_core_id,
        p_accion:        accion,
        p_zona_id:       rev.zona_id,
        p_geojson:       rev.geojson,
        p_observaciones: rev.observaciones || null,
        p_evaluador:     rev.created_by || null,
        p_metodo:        rev.metodo,
        p_fecha:         rev.fecha || null,
      }

      let zonaId: unknown, error: { message?: string; details?: string; hint?: string; code?: string } | null

      if (tipoRevision(rev) === 'finca') {
        // El límite del predio solo entra por geo.revisar_zona_campo (lleva el
        // tipo). Si la BD aún no tiene migration_campo_primero.sql, la revisión
        // NO se pierde: queda en el celular con el error y se reintenta en la
        // próxima sincronización, como cualquier otra.
        ({ data: zonaId, error } = await supabase.schema('geo')
          .rpc('revisar_zona_campo', { ...args, p_tipo: 'finca', p_geojson_respaldo: respaldo }))
        if (error && (error.code === 'PGRST202' || /revisar_zona_campo/i.test(error.message ?? ''))) {
          throw new Error('El servidor todavía no recibe límites dibujados en campo (falta migration_campo_primero.sql). El límite sigue guardado en este celular y se sube solo cuando esté lista.')
        }
      } else {
        ({ data: zonaId, error } = await supabase.schema('geo')
          .rpc('revisar_zona', { ...args, p_geojson_respaldo: respaldo }))

        // Si el servidor todavía tiene la firma vieja de 9 argumentos
        // (migration_geo_versionado.sql sin correr), reintentar sin el respaldo
        // en vez de dejar la revisión atascada.
        if (error && (error.code === 'PGRST202' || /function .*revisar_zona/i.test(error.message ?? ''))) {
          ({ data: zonaId, error } = await supabase.schema('geo').rpc('revisar_zona', args))
        }
      }

      if (error) {
        const supMsg = [error.message, error.details, error.hint, error.code]
          .filter(Boolean).join(' | ')
        throw new Error(supMsg || JSON.stringify(error))
      }

      // El servidor puede devolver un id distinto al que mandamos: pasa cuando
      // tuvo que recrear una zona que el SIG había borrado. Ese es el id bueno.
      const idAplicado = (zonaId as string | null) ?? rev.zona_id
      if (idAplicado && rev.zona_id && idAplicado !== rev.zona_id) {
        await remapearZonaId(rev.familia_local_id, rev.zona_id, idAplicado)
      }
      // Zona dibujada en campo: el servidor acaba de darle su zona_id.
      if (idAplicado && !rev.zona_id && accion === 'nueva' && tipoRevision(rev) === 'restauracion') {
        await vincularEvaluacionZonaNueva(rev.familia_local_id, rev.local_id, idAplicado)
      }

      // Tipo de proyecto y área de origen: viajan aparte (geo.anotar_revision_campo).
      // Si fallan, la revisión igual queda subida y esto se reintenta solo.
      const anotacion = rev.proyecto || rev.capa_apoyo_id ? await anotarRevision(rev) : null

      await db.revisiones.update(rev.id!, {
        sync_status:    'synced',
        sync_error:     null,
        zona_id:        idAplicado,
        anotacion_sync: anotacion,
        updated_at:     new Date().toISOString(),
      })
      familiasTocadas.add(rev.familia_local_id)
      synced++
    } catch (err: unknown) {
      const msg = err instanceof Error
        ? err.message
        : (typeof err === 'object' ? JSON.stringify(err) : String(err))
      console.error('[sync revision] error:', msg)
      await db.revisiones.update(rev.id!, { sync_status: 'error', sync_error: msg })
      errors++
    }
  }

  // Refrescar el snapshot de zonas de las familias afectadas: geo.zonas ya
  // tiene la versión corregida, así el estado local vuelve a ser espejo del
  // servidor y las revisiones aplicadas dejan de "sumar" sobre el snapshot.
  for (const familiaLocalId of familiasTocadas) {
    try {
      const familia = await db.familias.where('local_id').equals(familiaLocalId).first()
      if (!familia?.predio_core_id) continue
      const { fetchZonasPredio } = await import('./core')
      const { siembra, finca } = await fetchZonasPredio(familia.predio_core_id)
      await db.familias.update(familia.id!, {
        zonas_sig:   siembra,
        zonas_finca: finca,
        num_zonas:   siembra.length,
        updated_at:  new Date().toISOString(),
      })
    } catch (err) {
      console.error('[sync revision] refresh zonas error:', err)
    }
  }

  return { synced, errors }
}

/**
 * Anota en el servidor el tipo de proyecto y el área de la capa de apoyo de una
 * revisión ya subida (RPC geo.anotar_revision_campo, migration_sitios_proyecto.sql).
 * Nunca lanza: devuelve 'synced' o 'pendiente' (sin la migración, sin señal, o si
 * el servidor todavía no ve la revisión). El dato no se pierde: también va en la
 * evaluación (zonas_data) y se reintenta en cada sincronización.
 */
async function anotarRevision(rev: RevisionRecord): Promise<'synced' | 'pendiente'> {
  try {
    const { data, error } = await supabase.schema('geo').rpc('anotar_revision_campo', {
      p_local_id:      rev.local_id,
      p_proyecto:      normalizarProyecto(rev.proyecto),   // los guardados con el nombre de antes también
      p_capa_apoyo_id: esUuid(rev.capa_apoyo_id) ? rev.capa_apoyo_id : null,
    })
    if (error) {
      console.warn('[sync anotacion] queda pendiente:', error.message)
      return 'pendiente'
    }
    return data === false ? 'pendiente' : 'synced'
  } catch {
    return 'pendiente'
  }
}

const esUuid = (v: string | null | undefined): v is string =>
  !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)

/** Reintenta las anotaciones (proyecto / área de origen) que quedaron pendientes. */
export async function syncAnotacionesPendientes(): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }
  const pendientes = await db.revisiones.filter(r => r.sync_status === 'synced' && r.anotacion_sync === 'pendiente').toArray()
  let synced = 0, errors = 0
  for (const rev of pendientes) {
    const r = await anotarRevision(rev)
    if (r === 'synced') { await db.revisiones.update(rev.id!, { anotacion_sync: 'synced' }); synced++ }
    else errors++
  }
  return { synced, errors }
}

// ─── Áreas de la capa de apoyo rechazadas en campo → RPC geo.revisar_capa_apoyo ─
// Idempotente por local_id. Si la BD no tiene migration_sitios_proyecto.sql, el
// rechazo queda en el celular con el aviso y se reintenta (no se pierde).
export async function syncPendingDecisionesApoyo(soloFamilias?: Set<string>): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }
  const pendientes = (await db.decisionesApoyo.where('sync_status').anyOf(['pending', 'error']).toArray())
    .filter(d => entra(soloFamilias, d.familia_local_id))
  let synced = 0, errors = 0
  for (const d of pendientes) {
    try {
      if (await esFamiliaDePractica(d.familia_local_id) || !esUuid(d.capa_apoyo_id)) {
        await db.decisionesApoyo.update(d.id!, { sync_status: 'synced', sync_error: null, updated_at: new Date().toISOString() })
        synced++
        continue
      }
      const { error } = await supabase.schema('geo').rpc('revisar_capa_apoyo', {
        p_local_id:      d.local_id,
        p_capa_apoyo_id: d.capa_apoyo_id,
        p_accion:        d.accion,
        p_observaciones: d.observaciones,
        p_evaluador:     d.created_by || null,
        p_fecha:         d.fecha || null,
      })
      if (error) {
        if (error.code === 'PGRST202' || /revisar_capa_apoyo/i.test(error.message ?? '')) {
          throw new Error('El servidor todavía no recibe rechazos de la capa de apoyo (falta migration_sitios_proyecto.sql). Sigue guardado en este celular y se sube solo cuando esté lista.')
        }
        throw new Error([error.message, error.details, error.hint, error.code].filter(Boolean).join(' | '))
      }
      await db.decisionesApoyo.update(d.id!, { sync_status: 'synced', sync_error: null, updated_at: new Date().toISOString() })
      synced++
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[sync capa de apoyo] error:', msg)
      await db.decisionesApoyo.update(d.id!, { sync_status: 'error', sync_error: msg })
      errors++
    }
  }
  return { synced, errors }
}

// ─── Sincronizar evaluaciones pendientes → Supabase ──────────────────────────
export async function syncPendingEvaluaciones(soloFamilias?: Set<string>): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }

  const pending = (await db.evaluaciones
    .where('sync_status').anyOf(['pending', 'error'])
    .toArray()).filter(e => entra(soloFamilias, e.familia_local_id))

  let synced = 0, errors = 0

  for (const ev of pending) {
    try {
      if (await esFamiliaDePractica(ev.familia_local_id)) {
        await db.evaluaciones.update(ev.id!, { sync_status: 'synced', sync_error: null, updated_at: new Date().toISOString() })
        synced++
        continue
      }

      // 1. Subir fotos pendientes de esta evaluación
      const pendingPhotos = await db.photos
        .where('local_evaluacion_id').equals(ev.local_id)
        .filter(p => p.sync_status === 'pending')
        .toArray()

      const photoUrlMap: Record<string, string> = {}
      for (const photo of pendingPhotos) {
        const url = await uploadPhoto(photo, ev.local_id)
        if (url) {
          photoUrlMap[photo.field_key] = url
          await db.photos.update(photo.id!, { sync_status: 'synced', uploaded_url: url })
        }
      }

      // 2. Recopilar URLs de fotos ya subidas
      const allPhotos = await db.photos
        .where('local_evaluacion_id').equals(ev.local_id)
        .toArray()
      for (const p of allPhotos) {
        if (p.uploaded_url) photoUrlMap[p.field_key] = p.uploaded_url
      }

      // 3. Subir firmas
      const f7 = ev.seccion_7 ?? {}
      const firma_eval1_url  = f7.firma_evaluador1_dataurl  ? await uploadSignature(f7.firma_evaluador1_dataurl,  ev.local_id, 'eval1')  : null
      const firma_eval2_url  = f7.firma_evaluador2_dataurl  ? await uploadSignature(f7.firma_evaluador2_dataurl,  ev.local_id, 'eval2')  : null
      const firma_prop_url   = f7.firma_propietario_dataurl ? await uploadSignature(f7.firma_propietario_dataurl, ev.local_id, 'propietario') : null

      // 4. Sustituir IDs de fotos por URLs en las zonas
      let zonas_data = ev.zonas.map(zona => {
        // Fotos de un sitio caracterizado desde el editor SIG: `sitio_<uuid>_…`; las de antes, `zona_<n>_…`.
        const pf = prefijoFotos(zona)
        const s  = { ...zona.suelo }  as Record<string, unknown>
        const l  = { ...zona.logistica } as Record<string, unknown>
        const c  = { ...zona.cobertura } as Record<string, unknown>

        if (c['foto_especies_id'])  { c['foto_especies_url']  = photoUrlMap[`${pf}_especies`]  ?? null; delete c['foto_especies_id']  }
        if (s['foto_textura_id'])   { s['foto_textura_url']   = photoUrlMap[`${pf}_textura`]   ?? null; delete s['foto_textura_id']   }
        if (s['foto_drenaje_id'])   { s['foto_drenaje_url']   = photoUrlMap[`${pf}_drenaje`]   ?? null; delete s['foto_drenaje_id']   }
        if (s['foto_pendiente_id']) { s['foto_pendiente_url'] = photoUrlMap[`${pf}_pendiente`] ?? null; delete s['foto_pendiente_id'] }
        if (s['foto_erosion_id'])   { s['foto_erosion_url']   = photoUrlMap[`${pf}_erosion`]   ?? null; delete s['foto_erosion_id']   }
        if (l['foto_via_id'])       { l['foto_via_url']       = photoUrlMap[`${pf}_via`]       ?? null; delete l['foto_via_id']       }

        return { ...zona, cobertura: c, suelo: s, logistica: l }
      })

      // 4b. Merge colaborativo: si ya existe en Supabase, combinar secciones
      // (el progreso local wins para campos no vacíos; remote conserva lo del otro colaborador)
      let seccion_1 = ev.seccion_1 as Record<string, unknown>
      let seccion_2 = ev.seccion_2 as Record<string, unknown>
      let seccion_6 = ev.seccion_6 as Record<string, unknown>

      // ¿Sobre cuál fila de la nube se sube? (filaRemota): la que este celular ya
      // tenía, o —si nunca subió, o la suya se borró o se fusionó en la oficina—
      // la que tenga el predio. Una evaluación por predio (2026-12-03).
      const fam = ev.familia_local_id ? await db.familias.where('local_id').equals(ev.familia_local_id).first() : undefined
      const destino = await filaRemota('evaluaciones_campo', COLS_EV_SYNC, ev.supabase_id, fam?.predio_core_id ?? null, ev.local_id)
      if ((destino?.id ?? null) !== (ev.supabase_id ?? null)) {
        ev.supabase_id = destino?.id ?? null
        await db.evaluaciones.update(ev.id!, { supabase_id: ev.supabase_id })
      }

      let finalStepCompleted = ev.step_completed
      if (destino) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = destino.fila as any
        // La base solo sirve si es de esta misma fila de la nube.
        const base = ev.base_nube?.id === destino.id ? ev.base_nube : null
        seccion_1  = mergeJsonb(r.seccion_1_data ?? {}, seccion_1, base?.seccion_1)
        seccion_2  = mergeJsonb(r.seccion_2_data ?? {}, seccion_2, base?.seccion_2)
        zonas_data = mergeZonas(r.zonas_data     ?? [], zonas_data as ZonaData[], base?.zonas) as typeof zonas_data
        seccion_6  = mergeJsonb(r.seccion_6_data ?? {}, seccion_6, base?.seccion_6)
        // step_completed: tomar el máximo entre local y remoto (nunca retroceder)
        finalStepCompleted = Math.max(ev.step_completed, r.step_completed ?? 0)
        // Actualizar Dexie local con el merged result
        await db.evaluaciones.update(ev.id!, {
          seccion_1:      seccion_1 as EvaluacionRecord['seccion_1'],
          seccion_2:      seccion_2 as EvaluacionRecord['seccion_2'],
          zonas:          zonas_data as EvaluacionRecord['zonas'],
          seccion_6:      seccion_6 as EvaluacionRecord['seccion_6'],
          step_completed: finalStepCompleted,
        })
      }

      // 4c. Obtener predio_id/expediente_id (FK a core.predios/core.expedientes)
      // desde la familia local — identidad/ubicación ya no viajan como columnas
      // propias de evaluaciones_campo, se leen por JOIN contra core.
      let predio_id: string | null = null
      let expediente_id: string | null = null
      if (ev.familia_local_id) {
        const fam = await db.familias.filter(f => f.local_id === ev.familia_local_id).first()
        predio_id     = fam?.predio_core_id ?? null
        expediente_id = fam?.expediente_id  ?? null
      }

      // 5. Upsert en Supabase
      // Nota: municipio, codigo_predio y nombre_predio ya no son columnas de
      // evaluaciones_campo; se leen por JOIN a core.predios via predio_id.
      const payload = {
        local_id:       ev.local_id,
        fecha_visita:   ev.fecha_visita || null,
        num_zonas_eval: zonas_data.length,
        step_completed: finalStepCompleted,
        created_by:     ev.created_by || null,
        seccion_1_data: seccion_1,
        seccion_2_data: seccion_2,
        zonas_data,
        seccion_6_data: seccion_6,
        firma_eval1_url,
        firma_eval2_url,
        firma_prop_url,
        predio_id,
        expediente_id,
        sync_origin:    'pwa',
        updated_at:     new Date().toISOString(),
      }

      // Si el registro fue importado (supabase_id conocido) → actualizar por ID remoto.
      // Si es nuevo (creado en este dispositivo) → insertar vía upsert por local_id.
      // Esto evita crear registros duplicados cuando dos personas sincronizan el mismo predio.
      // Al actualizar una que ya existe: el autor es quien la empezó (si la sigue el
      // compañero, no se le cambia el nombre), y una firma que este celular no tiene
      // —la evaluación se descargó de la nube— no borra la que ya está subida.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { local_id: _lid, created_by: _autor, ...actualizar } = payload
      const updatePayload: Record<string, unknown> = { ...actualizar }
      for (const k of ['firma_eval1_url', 'firma_eval2_url', 'firma_prop_url']) if (updatePayload[k] == null) delete updatePayload[k]
      const { data, error } = ev.supabase_id
        ? await evalTable().update(updatePayload).eq('id', ev.supabase_id).select('id').single()
        : await evalTable().upsert(payload, { onConflict: 'local_id' }).select('id').single()
      if (error) {
        // Construir mensaje legible desde el objeto de error de Supabase
        const supMsg = [error.message, error.details, error.hint, error.code]
          .filter(Boolean).join(' | ')
        throw new Error(supMsg || JSON.stringify(error))
      }

      await db.evaluaciones.update(ev.id!, {
        sync_status: 'synced',
        sync_error: null,
        supabase_id: data?.id ?? null,
        // Lo que quedó en la nube: la base para saber qué se cambie aquí después.
        base_nube: data?.id ? { id: data.id, seccion_1, seccion_2, seccion_6, zonas: zonas_data as ZonaData[] } : null,
        updated_at: new Date().toISOString(),
      })
      synced++
    } catch (err: unknown) {
      const msg = err instanceof Error
        ? err.message
        : (typeof err === 'object' ? JSON.stringify(err) : String(err))
      console.error('[sync] error:', msg)
      await db.evaluaciones.update(ev.id!, { sync_status: 'error', sync_error: msg })
      errors++
    }
  }

  return { synced, errors }
}

// ─── Sincronizar encuestas prediales pendientes → siembra.familias ────────────
export async function syncPendingEncuestas(soloFamilias?: Set<string>): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }

  const pending = (await db.encuestas
    .where('sync_status').anyOf(['pending', 'error'])
    .toArray()).filter(e => entra(soloFamilias, e.familia_local_id))

  let synced = 0, errors = 0

  for (const enc of pending) {
    try {
      if (await esFamiliaDePractica(enc.familia_local_id)) {
        await db.encuestas.update(enc.id!, { sync_status: 'synced', sync_error: null, updated_at: new Date().toISOString() })
        synced++
        continue
      }

      // Merge colaborativo: combinar secciones con el estado remoto si existe
      let sec_general    = enc.sec_general    as Record<string, unknown>
      let sec_vivienda   = enc.sec_vivienda   as Record<string, unknown>
      let sec_familia    = enc.sec_familia    as Record<string, unknown>
      let sec_economia   = enc.sec_economia   as Record<string, unknown>
      let sec_cultivos   = enc.sec_cultivos
      let sec_ganaderia  = enc.sec_ganaderia  as Record<string, unknown>
      let sec_tecnologia = enc.sec_tecnologia as Record<string, unknown>
      let sec_bosque     = enc.sec_bosque     as Record<string, unknown>

      // Una encuesta por predio: igual que las evaluaciones (ver arriba).
      const fam = enc.familia_local_id ? await db.familias.where('local_id').equals(enc.familia_local_id).first() : undefined
      const destino = await filaRemota('familias', COLS_ENC_SYNC, enc.supabase_id, fam?.predio_core_id ?? null, enc.local_id)
      if ((destino?.id ?? null) !== (enc.supabase_id ?? null)) {
        enc.supabase_id = destino?.id ?? null
        await db.encuestas.update(enc.id!, { supabase_id: enc.supabase_id })
      }

      let finalStepCompleted = enc.step_completed
      if (destino) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = destino.fila as any
        const base = enc.base_nube?.id === destino.id ? enc.base_nube : null
        sec_general    = mergeJsonb(r.sec_general    ?? {}, sec_general,    base?.sec_general)
        sec_vivienda   = mergeJsonb(r.sec_vivienda   ?? {}, sec_vivienda,   base?.sec_vivienda)
        sec_familia    = mergeJsonb(r.sec_familia    ?? {}, sec_familia,    base?.sec_familia)
        sec_economia   = mergeJsonb(r.sec_economia   ?? {}, sec_economia,   base?.sec_economia)
        sec_cultivos   = mergeCultivos(r.sec_cultivos ?? [], sec_cultivos,  base?.sec_cultivos)
        sec_ganaderia  = mergeJsonb(r.sec_ganaderia  ?? {}, sec_ganaderia,  base?.sec_ganaderia)
        sec_tecnologia = mergeJsonb(r.sec_tecnologia ?? {}, sec_tecnologia, base?.sec_tecnologia)
        sec_bosque     = mergeJsonb(r.sec_bosque     ?? {}, sec_bosque,     base?.sec_bosque)
        finalStepCompleted = Math.max(enc.step_completed, r.step_completed ?? 0)
        // Actualizar Dexie local
        await db.encuestas.update(enc.id!, {
          sec_general:    sec_general    as EncuestaPredialRecord['sec_general'],
          sec_vivienda:   sec_vivienda   as EncuestaPredialRecord['sec_vivienda'],
          sec_familia:    sec_familia    as EncuestaPredialRecord['sec_familia'],
          sec_economia:   sec_economia   as EncuestaPredialRecord['sec_economia'],
          sec_cultivos,
          sec_ganaderia:  sec_ganaderia  as EncuestaPredialRecord['sec_ganaderia'],
          sec_tecnologia: sec_tecnologia as EncuestaPredialRecord['sec_tecnologia'],
          sec_bosque:     sec_bosque     as EncuestaPredialRecord['sec_bosque'],
          step_completed: finalStepCompleted,
        })
      }

      // Obtener predio_id/expediente_id (core) si la encuesta tiene familia padre
      let predio_id: string | null = null
      let expediente_id: string | null = null
      if (enc.familia_local_id) {
        const fam = await db.familias.filter(f => f.local_id === enc.familia_local_id).first()
        predio_id     = fam?.predio_core_id ?? null
        expediente_id = fam?.expediente_id  ?? null
      }

      // Nota: nombre_propietario/municipio/vereda ya no son columnas de
      // siembra.familias (se leen por JOIN a core.aliados/core.predios).
      const payload = {
        local_id:           enc.local_id,
        sync_origin:        'pwa',
        fecha_encuesta:     enc.fecha_encuesta     || null,
        created_by:         enc.created_by         || null,
        step_completed:     finalStepCompleted,
        predio_id,
        expediente_id,
        sec_general,
        sec_vivienda,
        sec_familia,
        sec_economia,
        sec_cultivos,
        sec_ganaderia,
        sec_tecnologia,
        sec_bosque,
        // Si alguien la borró en la oficina y este celular la sigue llenando (y no hay
        // otra viva del predio), vuelve a aparecer: así se perdió de vista la de La
        // Guajira el 2026-11-25. Ver filaRemota.
        deleted_at:         null,
        updated_at:         new Date().toISOString(),
      }

      // Si fue importado → actualizar el registro remoto por ID (no crear duplicado),
      // sin cambiarle el autor. Si es nuevo → insertar vía upsert por local_id.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { local_id: _lid, created_by: _autor, ...updatePayload } = payload
      const { data, error } = enc.supabase_id
        ? await encTable().update(updatePayload).eq('id', enc.supabase_id).select('id').single()
        : await encTable().upsert(payload, { onConflict: 'local_id' }).select('id').single()

      if (error) {
        const supMsg = [error.message, error.details, error.hint, error.code]
          .filter(Boolean).join(' | ')
        throw new Error(supMsg || JSON.stringify(error))
      }

      await db.encuestas.update(enc.id!, {
        sync_status: 'synced',
        sync_error:  null,
        supabase_id: data?.id ?? null,
        base_nube:   data?.id ? { id: data.id, sec_general, sec_vivienda, sec_familia, sec_economia, sec_cultivos, sec_ganaderia, sec_tecnologia, sec_bosque } : null,
        updated_at:  new Date().toISOString(),
      })
      synced++
    } catch (err: unknown) {
      const msg = err instanceof Error
        ? err.message
        : (typeof err === 'object' ? JSON.stringify(err) : String(err))
      console.error('[sync encuesta] error:', msg)
      await db.encuestas.update(enc.id!, { sync_status: 'error', sync_error: msg })
      errors++
    }
  }

  return { synced, errors }
}

// ─── Sincronizar predios unificados → evaluaciones_campo + familias ───────────
export async function syncPendingPredios(): Promise<{ synced: number; errors: number }> {
  if (!navigator.onLine) return { synced: 0, errors: 0 }

  const pending = await db.predios
    .where('sync_status').anyOf(['pending', 'error'])
    .toArray()

  let synced = 0, errors = 0

  for (const predio of pending) {
    try {
      // 1. Subir fotos pendientes de este predio
      const pendingPhotos = await db.photos
        .where('local_evaluacion_id').equals(predio.local_id)
        .filter(p => p.sync_status === 'pending')
        .toArray()

      const photoUrlMap: Record<string, string> = {}
      for (const photo of pendingPhotos) {
        const url = await uploadPhoto(photo, predio.local_id)
        if (url) {
          photoUrlMap[photo.field_key] = url
          await db.photos.update(photo.id!, { sync_status: 'synced', uploaded_url: url })
        }
      }

      // 2. Recopilar URLs ya subidas
      const allPhotos = await db.photos
        .where('local_evaluacion_id').equals(predio.local_id)
        .toArray()
      for (const p of allPhotos) {
        if (p.uploaded_url) photoUrlMap[p.field_key] = p.uploaded_url
      }

      // 3. Subir firmas
      const f = predio.sec_firmas ?? {}
      const firma_eval1_url = f.firma_evaluador1_dataurl ? await uploadSignature(f.firma_evaluador1_dataurl, predio.local_id, 'eval1') : null
      const firma_eval2_url = f.firma_evaluador2_dataurl ? await uploadSignature(f.firma_evaluador2_dataurl, predio.local_id, 'eval2') : null

      // 4. Sustituir IDs de fotos por URLs en las zonas
      const zonas_data = predio.zonas.map(zona => {
        const zn = zona.zona_numero
        const s  = { ...zona.suelo }     as Record<string, unknown>
        const l  = { ...zona.logistica } as Record<string, unknown>
        if (s['foto_textura_id'])   { s['foto_textura_url']   = photoUrlMap[`zona_${zn}_textura`]   ?? null; delete s['foto_textura_id']   }
        if (s['foto_drenaje_id'])   { s['foto_drenaje_url']   = photoUrlMap[`zona_${zn}_drenaje`]   ?? null; delete s['foto_drenaje_id']   }
        if (s['foto_pendiente_id']) { s['foto_pendiente_url'] = photoUrlMap[`zona_${zn}_pendiente`] ?? null; delete s['foto_pendiente_id'] }
        if (s['foto_erosion_id'])   { s['foto_erosion_url']   = photoUrlMap[`zona_${zn}_erosion`]   ?? null; delete s['foto_erosion_id']   }
        if (l['foto_via_id'])       { l['foto_via_url']       = photoUrlMap[`zona_${zn}_via`]       ?? null; delete l['foto_via_id']       }
        return { ...zona, suelo: s, logistica: l }
      })

      // 5. Upsert en evaluaciones_campo
      // Nota: nombre_predio ya no es columna propia de evaluaciones_campo
      // (se lee por JOIN a core.predios); queda dentro de seccion_1_data.
      const evalPayload = {
        local_id:       predio.local_id,
        fecha_visita:   predio.fecha || null,
        num_zonas_eval: predio.num_zonas,
        step_completed: predio.step_completed,
        created_by:     predio.created_by || null,
        seccion_1_data: {
          codigo_formato:       'AE-CAMPO-001',
          version:              '1.0',
          fecha_visita:         predio.fecha,
          evaluador_1:          predio.evaluador_1,
          evaluador_2:          predio.evaluador_2,
          municipio:            predio.municipio,
          vereda:               predio.vereda,
          nombre_predio:        predio.nombre_predio,
          propietario_tenedor:  predio.nombre_propietario,
          contacto_propietario: predio.contacto_propietario,
          codigo_predio:        predio.codigo_predio,
          num_zonas:            predio.num_zonas,
          senal_celular:        predio.senal_disponible,
          operador_celular:     predio.operador_celular,
          area_zonas_ha:        predio.area_zonas_ha ? parseFloat(predio.area_zonas_ha) : null,
          tiempo_desde_via:     predio.tiempo_desde_via,
        },
        seccion_2_data: predio.sec_cartografia,
        zonas_data,
        seccion_6_data: predio.sec_riesgos,
        firma_eval1_url,
        firma_eval2_url,
        firma_prop_url:  null,
        sync_origin:     'pwa',
        updated_at:      new Date().toISOString(),
      }

      const { data: evalData, error: evalError } = await predioTable()
        .upsert(evalPayload, { onConflict: 'local_id' })
        .select('id')
        .single()

      if (evalError) {
        const m = [evalError.message, evalError.details, evalError.hint, evalError.code].filter(Boolean).join(' | ')
        throw new Error('evaluaciones_campo: ' + (m || JSON.stringify(evalError)))
      }

      // 6. Upsert en siembra.familias
      // Nota: nombre_propietario/municipio/vereda ya no son columnas propias
      // (se leen por JOIN a core.aliados/core.predios); quedan dentro de sec_general.
      const encPayload = {
        local_id:           predio.local_id,
        sync_origin:        'pwa',
        fecha_encuesta:     predio.fecha              || null,
        created_by:         predio.created_by         || null,
        step_completed:     predio.step_completed,
        sec_general: {
          encuesta_no:             predio.encuesta_no,
          fecha_encuesta:          predio.fecha,
          encuestador:             predio.encuestador,
          tipo_encuestado:         predio.tipo_encuestado,
          nombre_propietario:      predio.nombre_propietario,
          contacto:                predio.contacto_propietario,
          nombre_finca:            predio.nombre_predio,
          departamento:            predio.departamento || 'Caquetá',
          municipio:               predio.municipio,
          vereda:                  predio.vereda,
          estrato_paisaje:         predio.estrato_paisaje,
          latitud:                 predio.latitud,
          longitud:                predio.longitud,
          altitud_msnm:            predio.altitud_msnm,
          anio_adquisicion:        predio.anio_adquisicion,
          distancia_cabecera_km:   predio.distancia_cabecera_km,
          tipo_via:                predio.tipo_via,
          tipo_acceso_predio:      predio.tipo_acceso_predio,
          servicios_domiciliarios: predio.servicios_domiciliarios,
          fuente_agua:             predio.fuente_agua,
          senal_telefonica:        predio.senal_disponible,
        },
        sec_vivienda:   predio.sec_vivienda,
        sec_familia:    predio.sec_familia,
        sec_economia:   predio.sec_economia,
        sec_cultivos:   predio.sec_cultivos,
        sec_ganaderia:  predio.sec_ganaderia,
        sec_tecnologia: predio.sec_tecnologia,
        sec_bosque:     predio.sec_bosque,
        updated_at:     new Date().toISOString(),
      }

      const { data: encData, error: encError } = await encTable()
        .upsert(encPayload, { onConflict: 'local_id' })
        .select('id')
        .single()

      if (encError) {
        const m = [encError.message, encError.details, encError.hint, encError.code].filter(Boolean).join(' | ')
        throw new Error('familias: ' + (m || JSON.stringify(encError)))
      }

      await db.predios.update(predio.id!, {
        sync_status:      'synced',
        sync_error:       null,
        supabase_eval_id: evalData?.id ?? null,
        supabase_enc_id:  encData?.id  ?? null,
        updated_at:       new Date().toISOString(),
      })
      synced++
    } catch (err: unknown) {
      const msg = err instanceof Error
        ? err.message
        : (typeof err === 'object' ? JSON.stringify(err) : String(err))
      console.error('[sync predio] error:', msg)
      await db.predios.update(predio.id!, { sync_status: 'error', sync_error: msg })
      errors++
    }
  }

  return { synced, errors }
}
