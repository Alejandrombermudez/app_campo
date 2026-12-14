import type { ZonaSig } from './core'
import type { ZonaVigente } from '../lib/geo'
import { normalizarProyecto, type Proyecto } from '../lib/proyectos'

// ─── §1 Identificación ───────────────────────────────────────────────────────
// nombre_predio/municipio/vereda/propietario_tenedor/contacto_propietario ya
// están en FamiliaRecord (snapshot de core, solo lectura). num_zonas/
// area_zonas_ha ya no se teclean: salen de ZonaData[] (geo.zonas, ver abajo).
export interface SeccionIdentificacion {
  codigo_formato: string        // AE-CAMPO-001
  version: string                // 1.0
  fecha_visita: string           // ISO date
  evaluador_1: string
  evaluador_2: string
  codigo_predio: string
  senal_celular: boolean
  // Revisión de las preguntas con Sebastián (2026-11-13): el operador ya no se
  // pregunta y «tiempo desde vía pública» pasó a «desde el centro urbano más
  // cercano». Las dos llaves viejas quedan para leer las evaluaciones de antes.
  operador_celular?: string
  tiempo_desde_via?: string
  centro_urbano?: string                // Ej: Morelia
  tiempo_desde_centro_urbano?: string   // Ej: 1 h en moto
}

// ─── §2 Cartografía Social ────────────────────────────────────────────────────
export interface SeccionCartografia {
  disposicion_propietario: string   // Muy favorable/Favorable/Neutro/Escéptico/No acepta
  ajustes_poligono: string
  observaciones_sociales: string
  mano_obra_disponible: boolean
  experiencia_restauracion?: boolean    // ya no se pregunta (2026-11-13)
  // Requisitos de Corpoamazonia (Ley del Árbol, matriz del 2026-11-20): P04 y P05.
  conservar_despues_2_anios?: string    // Sí / No / Lo consultará
  tipo_acuerdo?: string                 // Acuerdo de conservación / Otro
  tipo_acuerdo_otro?: string
  interes_participar?: boolean          // ¿Le interesa participar en la siembra o el mantenimiento?
}

// ─── §3 Cobertura Vegetal (por zona) ─────────────────────────────────────────
export interface SeccionCobertura {
  cobertura_dominante: string
  pct_cobertura_boscosa: string     // 0-25% / 25-50% / 50-75% / 75-100%
  densidad_rastrojo: string         // Ralo / Denso / Muy denso
  especies_arboreas_alturas: string
  regeneracion_natural: string      // Escasa / Moderada / Abundante
  defaunacion: string               // Leve / Moderada / Severa
  presion_fauna_ganado: string
  requiere_proteccion?: string      // vieja y ambigua; ya no se pregunta (2026-11-13)
  requiere_aislamiento?: string     // Sí, todo el sitio / Sí, una parte / No hace falta
  // Requisitos de Corpoamazonia (matriz del 2026-11-20): P11, P12, P20 y P22.
  especies_regeneracion?: string    // especies que se ven en la regeneración natural
  foto_especies_id?: number | null  // foto opcional para identificar especies
  foto_especies_url?: string | null // la de la nube, cuando ya subió (2026-12-14)
  distancia_bosque_m?: number | null
  colinda_bosque_ronda?: boolean
  conecta_fragmentos?: boolean
  hay_cerca?: boolean
  estado_cerca?: string             // Buena / Regular / Mala
  tipo_cerca_recomendada?: string   // Púas / Eléctrica
  hormiga_arriera?: string          // No / Nidos / Caminos activos
  otras_plagas?: string
}

// ─── §4 Suelo y Topografía (por zona) ────────────────────────────────────────
export interface SeccionSuelo {
  textura_suelo: string             // Arcilloso / Arenoso / Franco
  drenaje_superficial: string       // Bien drenado / Moderado / Mal drenado
  pendiente: string                 // Plano / Lomerío / Montaña
  presencia_roca: string            // Ausente / Leve / Moderada / Severa
  erosion: string                   // Sin erosión / Leve / Moderada / Severa
  fuente_agua: string
  distancia_agua_m: number | null
  observaciones_suelo: string
  // IDs de fotos en Dexie
  foto_textura_id: number | null
  foto_drenaje_id: number | null
  foto_pendiente_id: number | null
  foto_erosion_id: number | null
  // URL en la nube, cuando ya subieron (al sincronizar el id se vuelve URL)
  foto_textura_url?: string | null
  foto_drenaje_url?: string | null
  foto_pendiente_url?: string | null
  foto_erosion_url?: string | null
  // Requisitos de Corpoamazonia (matriz del 2026-11-20): P07 y P21.
  muestra_suelo?: boolean
  codigo_muestra_suelo?: string
  se_puede_mecanizar?: boolean
  motivo_mecanizar?: string
  vegetacion_competidora?: string[] // Pasto introducido / Helechos / Otra / Ninguna
  pasto_introducido_cual?: string
  vegetacion_competidora_otra?: string
}

// ─── §5 Logística y Acceso (por zona) ────────────────────────────────────────
export interface SeccionLogistica {
  tipo_via: string
  medio_acceso_zonas: string[]      // Carro / Moto / Caballo / Pie / Canoa
  tiempo_predio_zona: string
  condicion_camino: string          // Buena / Regular / Difícil / Muy difícil
  lugar_deposito_material: string
  complejidad_acceso?: string       // ya no se pregunta (2026-11-13): la dicen medio, camino y tiempo
  descripcion_ruta: string
  foto_via_id: number | null
  foto_via_url?: string | null
}

// ─── §6 Riesgos y Restricciones ──────────────────────────────────────────────
export interface SeccionRiesgos {
  quemas_recientes: boolean
  anio_quema: string
  ganado_activo_poligono: boolean
  cabezas_poligono: number | null
  conflictos_tenencia: boolean
  descripcion_conflictos: string
  restricciones_uso: boolean
  cuales_restricciones: string
  otros_riesgos: string
  observaciones_riesgos: string
}

// ─── §7 Firmas ───────────────────────────────────────────────────────────────
export interface SeccionFirmas {
  firma_evaluador1_dataurl: string | null
  firma_evaluador2_dataurl: string | null
  firma_propietario_dataurl: string | null
}

// ─── Zona completa ────────────────────────────────────────────────────────────
// La zona NO la crea el encuestador: la dibujó el SIG (geo.zonas). Campo la
// confirma/describe (SIG II) — zona_id es la identidad real; zona_numero solo
// ordena la vista ("Zona 1", "Zona 2"...).
export interface ZonaData {
  zona_id:      string | null   // FK → geo.zonas.id (null solo en registros legacy pre-rediseño, o zona 'nueva' aún sin sincronizar)
  zona_numero:  number
  area_ha_sig:  number | null   // de solo lectura, calculada por PostGIS en el SIG
  cobertura: Partial<SeccionCobertura>
  suelo: Partial<SeccionSuelo>
  logistica: Partial<SeccionLogistica>
  // Se descartó en el módulo SIG (SIG II) después de crear la evaluación, pero
  // ya tenía datos capturados — se conserva para no perder el trabajo de campo
  // (ver reconciliarZonas). No se le pide más datos, solo se marca.
  descartada?: boolean
  // Llave de reconciliación para zonas 'nueva' (dibujadas en campo) mientras
  // zona_id sigue null — es RevisionRecord.local_id, estable aunque no haya
  // sincronizado. No tiene otro uso (no es FK a nada en Supabase).
  revision_local_id?: string | null
  // Tipo de proyecto del sitio: espejo del que eligió el técnico en el editor SIG
  // (lo pone reconciliarZonas desde la revisión). Viaja en zonas_data.
  proyecto?: Proyecto | null
  // El número del sitio en el mapa (el que ve el técnico en el editor SIG). No es
  // zona_numero: ese renumera sin contar los rechazados y lo usan las fotos viejas.
  numero_mapa?: number
  // Prefijo estable de las fotos del sitio (`sitio_<uuid>`). Las de antes del
  // 2026-10-21 usan `zona_<número>`, que cambia si se renumeran los sitios.
  foto_clave?: string
}

/** Prefijo de las fotos de una zona (field_key = `${prefijo}_textura`…). */
export const prefijoFotos = (z: Pick<ZonaData, 'foto_clave' | 'zona_numero'>) => z.foto_clave ?? `zona_${z.zona_numero}`

/** Llave del sitio en la ruta de caracterización: zona_id, o el local_id de la revisión si aún no sincroniza. */
export const claveSitio = (z: { zona_id: string | null; revision?: { local_id: string } | null; revision_local_id?: string | null }) =>
  z.zona_id ?? z.revision?.local_id ?? z.revision_local_id ?? null

/**
 * Lo mínimo para dar por caracterizado un sitio (biofísico §3, §4 y §5, desde el
 * editor SIG). Lo demás es opcional.
 */
const REQUERIDOS = {
  cobertura: ['cobertura_dominante', 'pct_cobertura_boscosa', 'regeneracion_natural'],
  suelo:     ['textura_suelo', 'drenaje_superficial', 'pendiente', 'erosion'],
  logistica: ['medio_acceso_zonas', 'condicion_camino'],
} as const

export type EstadoCaracterizacion = 'pendiente' | 'en_curso' | 'completa'

export function estadoCaracterizacion(z: Pick<ZonaData, 'cobertura' | 'suelo' | 'logistica'> | undefined): EstadoCaracterizacion {
  if (!z) return 'pendiente'
  let llenos = 0, total = 0
  for (const [seccion, campos] of Object.entries(REQUERIDOS) as [keyof typeof REQUERIDOS, readonly string[]][]) {
    const datos = (z[seccion] ?? {}) as Record<string, unknown>
    for (const c of campos) {
      total++
      const v = datos[c]
      if (Array.isArray(v) ? v.length > 0 : v != null && v !== '') llenos++
    }
  }
  return llenos === 0 ? (hayAlgo(z) ? 'en_curso' : 'pendiente') : llenos === total ? 'completa' : 'en_curso'
}

/** ¿Algún dato de verdad (no vacío) en las tres secciones? Una lista desmarcada no cuenta. */
function hayAlgo(z: Pick<ZonaData, 'cobertura' | 'suelo' | 'logistica'>): boolean {
  return [z.cobertura, z.suelo, z.logistica].some(sec =>
    Object.values(sec ?? {}).some(v => (Array.isArray(v) ? v.length > 0 : v != null && v !== '')))
}

/** Construye una zona de evaluación a partir de una zona real del SIG. */
export function zonaDesdeSig(z: ZonaSig, numero: number): ZonaData {
  return {
    zona_id:     z.zona_id,
    zona_numero: numero,
    area_ha_sig: z.area_ha,
    cobertura: {}, suelo: {}, logistica: {},
  }
}

/** ¿Esta zona ya tiene algo capturado en terreno? (para no perder datos al reconciliar) */
function tieneDatos(z: ZonaData | undefined): boolean {
  if (!z) return false
  return Object.keys(z.cobertura).length > 0
    || Object.keys(z.suelo).length > 0
    || Object.keys(z.logistica).length > 0
}

/**
 * Recalcula la lista de zonas de una evaluación a partir del estado VIGENTE
 * del SIG (zonasVigentes: SIG I + revisiones locales de SIG II), en vez de
 * dejarla fija en lo que había al crear la evaluación. El número de veces que
 * se repite la sección biofísica es, literalmente, el número de zonas
 * vigentes — no algo que se le pregunte al evaluador.
 *
 * Reglas:
 * - Zona vigente activa (no descartada): se mantiene/crea, con sus datos ya
 *   capturados si existían (match por zona_id, o por revision_local_id para
 *   zonas 'nueva' que aún no tienen zona_id real).
 * - Zona vigente descartada CON datos ya capturados: se conserva en la lista
 *   (decisión del usuario: no perder trabajo de campo), marcada `descartada`.
 * - Zona vigente descartada SIN datos: se omite — nunca se le pidió nada al
 *   evaluador, no hay nada que conservar.
 * - Zona que YA NO está en el SIG (la borró o la reemplazó, típicamente al
 *   pulsar "Actualizar desde el SIG") pero que tiene datos capturados: se
 *   conserva al final marcada `descartada`. Misma regla de siempre — el
 *   trabajo de terreno no se pierde por un cambio hecho en la oficina.
 * - zona_numero se reasigna en orden secuencial (igual que zonasVigentes).
 */
export function reconciliarZonas(actuales: ZonaData[], vigentes: ZonaVigente[]): ZonaData[] {
  const porZonaId = new Map(actuales.filter(z => z.zona_id).map(z => [z.zona_id as string, z]))
  const porRevisionLocalId = new Map(
    actuales.filter(z => !z.zona_id && z.revision_local_id).map(z => [z.revision_local_id as string, z])
  )

  const resultado: ZonaData[] = []
  const usadas = new Set<ZonaData>()
  let numero = 1

  for (const v of vigentes) {
    // Una zona dibujada en campo se reconoce por el local_id de su revisión
    // mientras no tiene zona_id. Ya sincronizada tiene las dos llaves: si la
    // entrada por zona_id está vacía y la de la revisión trae datos, mandan
    // esos datos (celulares que sincronizaron antes de vincularZonaNueva, donde
    // la zona quedó partida en una entrada vacía y otra marcada descartada).
    const porId  = v.zona_id ? porZonaId.get(v.zona_id) : undefined
    const porRev = v.revision?.local_id ? porRevisionLocalId.get(v.revision.local_id) : undefined
    const prev   = tieneDatos(porId) ? porId : (porRev ?? porId)
    if (prev) usadas.add(prev)

    if (v.descartada && !tieneDatos(prev)) continue

    resultado.push({
      zona_id:            v.zona_id,
      zona_numero:        numero++,
      area_ha_sig:        v.area_ha,
      cobertura:          prev?.cobertura ?? {},
      suelo:              prev?.suelo ?? {},
      logistica:          prev?.logistica ?? {},
      descartada:         v.descartada,
      // Con zona_id se conserva la llave de la revisión si la traía: es con la
      // que mergeZonas reconoce la copia que ya esté en la nube sin zona_id.
      revision_local_id:  v.zona_id ? (prev?.revision_local_id ?? undefined) : (v.revision?.local_id ?? null),
      proyecto:           normalizarProyecto(v.revision?.proyecto ?? prev?.proyecto),
      numero_mapa:        v.zona_numero,
      ...(prev?.foto_clave ? { foto_clave: prev.foto_clave } : {}),
    })
  }

  // Red de seguridad: nada con datos capturados se cae de la lista aunque haya
  // dejado de existir en el SIG (zona borrada/reemplazada en la oficina, o
  // registro legacy sin zona_id). Sin esto, actualizar el predio desde el SIG
  // podría borrar secciones §3-§5 ya diligenciadas en terreno.
  const clavesVigentes = new Set(
    vigentes.map(v => v.zona_id ?? v.revision?.local_id).filter(Boolean) as string[],
  )
  for (const z of actuales) {
    if (usadas.has(z)) continue
    const clave = z.zona_id ?? z.revision_local_id ?? null
    if (clave && clavesVigentes.has(clave)) continue
    if (!tieneDatos(z)) continue
    resultado.push({ ...z, zona_numero: numero++, descartada: true })
  }

  return resultado
}

/**
 * Una zona dibujada en campo ('nueva') no tiene zona_id hasta sincronizar: la
 * evaluación la conoce por el local_id de su revisión. Cuando el servidor la
 * crea y devuelve su id, la entrada tiene que quedar con ese id; si no,
 * reconciliarZonas la veía como otra zona: la nueva aparecía vacía y lo
 * capturado quedaba aparte, marcado descartada. revision_local_id se conserva
 * (ver mergeZonas). Devuelve null si ninguna entrada era de esa revisión.
 */
export function vincularZonaNueva(
  zonas: ZonaData[], revisionLocalId: string, zonaId: string,
): ZonaData[] | null {
  let cambio = false
  const resultado = zonas.map(z => {
    if (z.zona_id || z.revision_local_id !== revisionLocalId) return z
    cambio = true
    return { ...z, zona_id: zonaId }
  })
  return cambio ? resultado : null
}

// ─── Registro principal en IndexedDB ─────────────────────────────────────────
export interface EvaluacionRecord {
  id?: number                         // auto-increment Dexie
  local_id: string                    // UUID cliente
  familia_local_id?: string           // FK a FamiliaRecord.local_id
  supabase_id: string | null
  sync_status: 'pending' | 'synced' | 'error'
  sync_error: string | null
  created_at: string
  updated_at: string
  step_completed: number
  created_by: string                  // nombre del evaluador (localStorage)

  // Resumen para listado Home
  nombre_predio: string
  codigo_predio: string
  municipio: string
  fecha_visita: string
  num_zonas: number

  // Datos de cada sección
  seccion_1: Partial<SeccionIdentificacion>
  seccion_2: Partial<SeccionCartografia>
  zonas: ZonaData[]
  seccion_6: Partial<SeccionRiesgos>
  seccion_7: Partial<SeccionFirmas>

  // Copia de lo que había en la nube la última vez que se bajó o subió (fila `id`).
  // Al sincronizar, lo que sigue igual a esto no se tocó aquí y no pisa lo de la
  // nube (lib/fusion.ts). Ausente en registros anteriores al 2026-12-10.
  base_nube?: {
    id: string
    seccion_1?: Record<string, unknown>
    seccion_2?: Record<string, unknown>
    seccion_6?: Record<string, unknown>
    zonas?: ZonaData[]
  } | null
}

// ─── Foto en IndexedDB ────────────────────────────────────────────────────────
export interface PhotoRecord {
  id?: number
  local_evaluacion_id: string
  field_key: string               // "zona_1_textura" | "zona_2_drenaje" | etc.
  blob: Blob
  mime_type: string
  filename: string
  uploaded_url: string | null
  sync_status: 'pending' | 'synced'
  sync_error?: string | null      // por qué no subió la última vez (se ve en Sincronizar)
}
