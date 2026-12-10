import type { ZonaData } from '../types/evaluacion'
import type { CultivoRow } from '../types/encuesta'

/**
 * Cómo se juntan, al sincronizar, lo que tiene este celular y lo que ya está en
 * la nube de la misma encuesta o evaluación (dos personas en el mismo predio, o
 * la misma persona en dos celulares).
 *
 * Regla: lo del celular gana en lo que esté lleno, PERO solo si lo cambió aquí.
 * `base` es la copia de la nube que este celular bajó o subió por última vez
 * (`base_nube` del registro). Un campo que sigue igual a la base no se tocó en
 * este celular: se deja lo que haya en la nube, que puede ser más nuevo.
 *
 * Sin base (registros de antes del 2026-12-10, o creados sin señal) todo lo
 * lleno cuenta como cambiado, que es como funcionaba antes.
 *
 * Caso que lo motivó: Víctor baja la encuesta, Oscar corrige una respuesta y
 * sincroniza, y después Víctor sincroniza sin haber tocado esa pregunta. Antes
 * la respuesta vieja que Víctor tenía bajada pisaba la corrección de Oscar.
 */
type Datos = Record<string, unknown>

const vacio = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)

/** Igualdad de valores JSON (lo que viaja a la nube), sin importar el orden de las llaves. */
export function igual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((x, i) => igual(x, bb[i]))
  }
  const ka = Object.keys(a as Datos).filter(k => (a as Datos)[k] !== undefined)
  const kb = Object.keys(b as Datos).filter(k => (b as Datos)[k] !== undefined)
  return ka.length === kb.length && ka.every(k => igual((a as Datos)[k], (b as Datos)[k]))
}

/** Una sección (objeto de respuestas): la nube de base y encima lo que este celular cambió. */
export function mergeJsonb(remote: Datos, local: Datos, base?: Datos | null): Datos {
  const result = { ...remote }
  for (const [k, v] of Object.entries(local)) {
    if (vacio(v)) continue
    if (base && igual(base[k], v)) continue
    result[k] = v
  }
  return result
}

/** Identidad de una zona: zona_id (geo.zonas real) o, en registros legacy sin zona_id, zona_numero */
function zonaKey(z: ZonaData): string { return z.zona_id ?? `n${z.zona_numero}` }

/**
 * ¿Es la misma zona? Mismo zona_id, o la misma zona dibujada en campo antes y
 * después de tener zona_id: la nube pudo recibirla sin id y el celular ya la
 * tiene con el suyo (vincularZonaNueva). Sin esto quedaba dos veces.
 */
export function mismaZona(a: ZonaData, b: ZonaData): boolean {
  return zonaKey(a) === zonaKey(b)
    || (!!a.revision_local_id && a.revision_local_id === b.revision_local_id)
}

const SUB = ['cobertura', 'suelo', 'logistica'] as const

/** Sitios de la evaluación: se juntan por sitio y, dentro, por sección (ver mergeJsonb). */
export function mergeZonas(remote: ZonaData[], local: ZonaData[], base?: ZonaData[] | null): ZonaData[] {
  const result = remote.map(rz => {
    const lz = local.find(z => mismaZona(z, rz))
    if (!lz) return rz
    const bz = base?.find(z => mismaZona(z, lz)) ?? null
    const z: ZonaData = { ...rz, zona_id: lz.zona_id ?? rz.zona_id }
    for (const s of SUB) {
      ;(z as unknown as Datos)[s] = mergeJsonb(
        (rz[s] ?? {}) as Datos,
        (lz[s] ?? {}) as Datos,
        bz ? (bz[s] ?? {}) as Datos : null,
      )
    }
    return z
  })
  // Sitios del celular que aún no están en la nube
  for (const lz of local) {
    if (!result.find(z => mismaZona(z, lz))) result.push(lz)
  }
  return result
}

/** Cultivos: por nombre de cultivo, y en cada uno lo que este celular cambió. */
export function mergeCultivos(remote: CultivoRow[], local: CultivoRow[], base?: CultivoRow[] | null): CultivoRow[] {
  const result = [...remote]
  for (const lc of local) {
    const bc = base?.find(b => b.cultivo === lc.cultivo) ?? null
    const idx = result.findIndex(r => r.cultivo === lc.cultivo)
    if (idx >= 0) result[idx] = mergeJsonb(result[idx] as unknown as Datos, lc as unknown as Datos, bc as unknown as Datos | null) as unknown as CultivoRow
    else result.push(lc)
  }
  return result
}
