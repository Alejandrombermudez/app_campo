import type { PhotoRecord, ZonaData } from '../types/evaluacion'
import { prefijoFotos } from '../types/evaluacion'

/**
 * Fotos de la evaluación de campo → URLs en `zonas_data` (2026-12-14).
 *
 * Hasta esa fecha no subió ninguna: el bucket campo-fotos solo dejaba INSERT y la
 * subida con `upsert` pide también SELECT y UPDATE (migración
 * `20261214150901_campo_fotos_subida.sql` de Intranet-AE). Las fotos quedaron en
 * los celulares (`db.photos`, `pending`), pero la evaluación sí subió y, al subir,
 * la copia del celular cambió `foto_*_id` por `foto_*_url: null`: el enlace entre
 * la zona y su foto se perdió. Por eso la URL se busca por el nombre del campo
 * (`field_key` = `<prefijo de la zona>_<campo>`), no por el id.
 */

/** [sub-sección de la zona, campo]: `cobertura.foto_especies_id`, `suelo.foto_textura_id`, … */
export const CAMPOS_FOTO = [
  ['cobertura', 'especies'],
  ['suelo', 'textura'],
  ['suelo', 'drenaje'],
  ['suelo', 'pendiente'],
  ['suelo', 'erosion'],
  ['logistica', 'via'],
] as const

/** URL subida por campo. Si el mismo campo tiene dos fotos, gana la última tomada (id mayor). */
export function urlsPorCampo(fotos: Pick<PhotoRecord, 'id' | 'field_key' | 'uploaded_url'>[]): Record<string, string> {
  const urls: Record<string, string> = {}
  for (const f of [...fotos].sort((a, b) => (a.id ?? 0) - (b.id ?? 0))) {
    if (f.uploaded_url) urls[f.field_key] = f.uploaded_url
  }
  return urls
}

/**
 * Las zonas como van a la nube: cada `foto_<campo>_id` del celular se vuelve
 * `foto_<campo>_url`. La URL es la de la foto subida de ese campo; si no hay, la
 * que ya traía la zona; si tampoco, null. Una zona sin el id (porque ya había
 * subido sin foto) también recibe la URL si su foto sube ahora.
 */
export function ponerUrlsFotos(zonas: ZonaData[], urls: Record<string, string>): ZonaData[] {
  return zonas.map(zona => {
    const pf = prefijoFotos(zona)
    const copia = { ...zona } as unknown as Record<string, Record<string, unknown> | undefined>
    for (const [sub, campo] of CAMPOS_FOTO) {
      const datos = { ...(copia[sub] ?? {}) }
      const kId = `foto_${campo}_id`, kUrl = `foto_${campo}_url`
      const subida = urls[`${pf}_${campo}`]
      if (datos[kId] || subida || kUrl in datos) {
        datos[kUrl] = subida ?? (typeof datos[kUrl] === 'string' ? datos[kUrl] : null)
      }
      delete datos[kId]
      if (copia[sub] !== undefined || Object.keys(datos).length > 0) copia[sub] = datos
    }
    return copia as unknown as ZonaData
  })
}

/** El motivo de una subida fallida, en palabras de campo. */
export function motivoSubida(mensaje: string | null | undefined): string {
  const m = mensaje ?? ''
  if (/row-level security|unauthorized|403/i.test(m)) return 'el servidor no las dejó guardar (permiso). Avise a Tecnología'
  if (/failed to fetch|network|timeout|aborted/i.test(m)) return 'sin señal o se cortó la conexión'
  return m || 'error desconocido'
}

/** El texto que ve la persona en Sincronizar cuando fotos o firmas no subieron. */
export function avisoFotos(fallas: string[]): string | null {
  if (fallas.length === 0) return null
  return `${fallas.length} foto(s) o firma(s) sin subir: ${motivoSubida(fallas[0])}`
}
