/* eslint-disable @typescript-eslint/no-explicit-any -- prueba con tablas de mentira */
// Fotos de campo que no subían (2026-12-14). Con Dexie y Supabase de mentira: nunca sale a la red.
//  1. La URL de cada foto se pone por el nombre del campo, aunque la zona ya no tenga el id.
//  2. Si Storage rechaza la foto, la evaluación queda con error visible y la foto sigue pendiente.
//  3. Una evaluación que ya subió pero dejó fotos pendientes se vuelve a intentar sola.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from './stubs/db'
import { tablas } from './stubs/supabase'
import { ponerUrlsFotos, urlsPorCampo, avisoFotos } from '../src/lib/fotos'
import type { ZonaData } from '../src/types/evaluacion'

// Storage y evaluaciones_campo de mentira, sobre el cliente de las demás pruebas.
const storage = { falla: null as string | null, subidas: [] as string[] }
const actualizaciones: Record<string, unknown>[] = []
vi.mock('../src/db/schema', () => import('./stubs/db'))
vi.mock('../src/lib/supabase', async () => {
  const base = await import('./stubs/supabase')
  return {
    ...base,
    supabase: {
      ...base.supabase,
      storage: {
        from: () => ({
          upload: (path: string) => {
            if (storage.falla) return Promise.resolve({ data: null, error: { message: storage.falla } })
            storage.subidas.push(path)
            return Promise.resolve({ data: { path }, error: null })
          },
          getPublicUrl: (path: string) => ({ data: { publicUrl: `https://nube/campo-fotos/${path}` } }),
        }),
      },
    },
    evalTable: () => ({
      update: (payload: Record<string, unknown>) => {
        actualizaciones.push(payload)
        const q = { eq: () => q, select: () => q, single: () => Promise.resolve({ data: { id: 'nube-1' }, error: null }) }
        return q
      },
    }),
  }
})
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })

const { syncPendingEvaluaciones } = await import('../src/lib/sync')

const zona = (extra: Partial<ZonaData> = {}): ZonaData => ({
  zona_numero: 1, foto_clave: 'sitio_a', cobertura: {}, suelo: {}, logistica: {}, ...extra,
} as unknown as ZonaData)

describe('1. URL de cada foto por el nombre del campo', () => {
  it('con el id de la foto: la URL subida reemplaza al id', () => {
    const [z] = ponerUrlsFotos([zona({ suelo: { foto_textura_id: 7 } as any })], { sitio_a_textura: 'u1' }) as any
    expect(z.suelo).toEqual({ foto_textura_url: 'u1' })
  })
  it('la zona ya subió con la URL vacía (perdió el id): la foto que sube ahora se pone igual', () => {
    const [z] = ponerUrlsFotos([zona({ logistica: { foto_via_url: null } as any })], { sitio_a_via: 'u2' }) as any
    expect(z.logistica).toEqual({ foto_via_url: 'u2' })
  })
  it('sin foto subida: se conserva la URL que ya traía, y la que no tenía queda en null', () => {
    const [z] = ponerUrlsFotos([zona({ suelo: { foto_drenaje_url: 'vieja', foto_erosion_id: 3 } as any })], {}) as any
    expect(z.suelo).toEqual({ foto_drenaje_url: 'vieja', foto_erosion_url: null })
  })
  it('no inventa campos de foto que la zona no tiene', () => {
    const [z] = ponerUrlsFotos([zona({ suelo: { textura: 'Franco' } as any })], {}) as any
    expect(z.suelo).toEqual({ textura: 'Franco' })
  })
  it('dos fotos del mismo campo: gana la última tomada', () => {
    expect(urlsPorCampo([
      { id: 5, field_key: 'sitio_a_via', uploaded_url: 'nueva' },
      { id: 2, field_key: 'sitio_a_via', uploaded_url: 'vieja' },
      { id: 9, field_key: 'sitio_a_textura', uploaded_url: null },
    ])).toEqual({ sitio_a_via: 'nueva' })
  })
  it('el aviso dice cuántas y por qué, en palabras de campo', () => {
    expect(avisoFotos([])).toBeNull()
    expect(avisoFotos(['new row violates row-level security policy', 'x'])).toBe(
      '2 foto(s) o firma(s) sin subir: el servidor no las dejó guardar (permiso). Avise a Tecnología')
  })
})

describe('2 y 3. Sincronizar con fotos', () => {
  beforeEach(async () => {
    await db.evaluaciones.clear(); await db.photos.clear()
    storage.falla = null; storage.subidas = []; actualizaciones.length = 0
    tablas['evaluaciones_campo'] = () => ({ data: { id: 'nube-1', zonas_data: [], seccion_1_data: {}, seccion_2_data: {}, seccion_6_data: {}, step_completed: 7 }, error: null })
    // Como quedó el celular de campo el 2026-12-14: la evaluación subió (synced),
    // la zona perdió el id de la foto y la foto sigue pendiente.
    await db.evaluaciones.add({
      local_id: 'ev-1', supabase_id: 'nube-1', sync_status: 'synced', sync_error: null, step_completed: 7,
      created_by: 'Prueba', fecha_visita: '2026-12-14', seccion_1: {}, seccion_2: {}, seccion_6: {},
      seccion_7: { firma_evaluador1_dataurl: 'data:image/png;base64,iVBORw0KGgo=' },
      zonas: [zona({ suelo: { foto_textura_url: null } as any })],
    })
    await db.photos.add({ local_evaluacion_id: 'ev-1', field_key: 'sitio_a_textura', blob: new Blob(['x']), mime_type: 'image/jpeg', filename: 'f.jpg', uploaded_url: null, sync_status: 'pending' })
  })

  it('Storage rechaza: la evaluación queda con error que se ve, la foto sigue pendiente con su motivo', async () => {
    storage.falla = 'new row violates row-level security policy'
    const r = await syncPendingEvaluaciones()
    expect(r).toEqual({ synced: 0, errors: 1 })
    const [ev] = await db.evaluaciones.toArray() as any[]
    expect(ev.sync_status).toBe('error')
    expect(ev.sync_error).toContain('2 foto(s) o firma(s) sin subir')
    const [foto] = await db.photos.toArray() as any[]
    expect(foto.sync_status).toBe('pending')
    expect(foto.sync_error).toContain('row-level security')
  })

  it('con el permiso arreglado: la evaluación ya subida se retoma sola y la URL llega a la nube', async () => {
    const r = await syncPendingEvaluaciones()
    expect(r).toEqual({ synced: 1, errors: 0 })
    expect(storage.subidas).toEqual(['ev-1/sitio_a_textura.jpg', 'ev-1/firma_eval1.png'])
    const zonas = actualizaciones[0].zonas_data as any[]
    expect(zonas[0].suelo.foto_textura_url).toBe('https://nube/campo-fotos/ev-1/sitio_a_textura.jpg')
    expect(actualizaciones[0].firma_eval1_url).toBe('https://nube/campo-fotos/ev-1/firma_eval1.png')
    const [foto] = await db.photos.toArray() as any[]
    expect(foto).toMatchObject({ sync_status: 'synced', sync_error: null })
    const [ev] = await db.evaluaciones.toArray() as any[]
    expect(ev).toMatchObject({ sync_status: 'synced', sync_error: null })
  })
})
