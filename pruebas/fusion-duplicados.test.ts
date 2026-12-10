/* eslint-disable @typescript-eslint/no-explicit-any -- prueba con tablas de mentira */
// Prueba de lo del 2026-12-10, con Dexie y Supabase de mentira (pruebas/stubs). Nunca sale a la red.
//  1. Dos personas en el mismo predio: lo que una no tocó no pisa lo que corrigió la otra.
//  2. Un sitio dibujado en el celular y rechazado (o corregido) antes de subirlo no se atasca.
//  3. Si la fila de la nube que tenía el celular se borró o se fusionó, se sube sobre la que quedó.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from './stubs/db'
import { llamadas, respuestas, tablas } from './stubs/supabase'
import { mergeJsonb, mergeCultivos, mergeZonas } from '../src/lib/fusion'
import { fusionarRevision, type RevisionRecord } from '../src/types/revision'
import { syncPendingRevisiones, filaRemota } from '../src/lib/sync'
import type { ZonaData } from '../src/types/evaluacion'
import type { CultivoRow } from '../src/types/encuesta'

vi.mock('../src/db/schema', () => import('./stubs/db'))
vi.mock('../src/lib/supabase', () => import('./stubs/supabase'))
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })

const poly = JSON.stringify({ type: 'Polygon', coordinates: [[[-75.6, 1.6], [-75.59, 1.6], [-75.59, 1.61], [-75.6, 1.6]]] })

describe('1. Dos personas en el mismo predio', () => {
  // Víctor bajó la encuesta cuando decía «Madera»; Oscar la corrigió a «Concreto» y sincronizó.
  const base   = { techo: 'Madera', agua: 'Pozo' }
  const nube   = { techo: 'Concreto', agua: 'Pozo' }

  it('Víctor no tocó el techo: queda lo que corrigió Oscar', () => {
    const victor = { techo: 'Madera', agua: 'Pozo', luz: 'Sí' }
    expect(mergeJsonb(nube, victor, base)).toEqual({ techo: 'Concreto', agua: 'Pozo', luz: 'Sí' })
  })

  it('si Víctor también lo cambió, gana el último que sincroniza (Víctor)', () => {
    const victor = { techo: 'Zinc', agua: 'Pozo' }
    expect(mergeJsonb(nube, victor, base).techo).toBe('Zinc')
  })

  it('sin base (registros de antes o creados sin señal) funciona como antes: lo lleno del celular gana', () => {
    expect(mergeJsonb(nube, { techo: 'Madera' }).techo).toBe('Madera')
  })

  it('lo vacío del celular nunca borra lo de la nube', () => {
    expect(mergeJsonb(nube, { techo: '', agua: null as any }, null)).toEqual(nube)
  })

  it('cultivos: por fila y por campo', () => {
    const b: CultivoRow[] = [{ cultivo: 'Café', area_ha: '1' } as CultivoRow]
    const n: CultivoRow[] = [{ cultivo: 'Café', area_ha: '2' } as CultivoRow]
    const l: CultivoRow[] = [{ cultivo: 'Café', area_ha: '1', destino: 'Venta' } as CultivoRow, { cultivo: 'Cacao', area_ha: '3' } as CultivoRow]
    const r = mergeCultivos(n, l, b)
    expect(r.find(c => c.cultivo === 'Café')).toMatchObject({ area_ha: '2', destino: 'Venta' })
    expect(r.find(c => c.cultivo === 'Cacao')?.area_ha).toBe('3')
  })

  it('sitios: lo que no se tocó en un sitio no pisa lo de la nube, y un sitio nuevo del celular se agrega', () => {
    const z = (id: string, cobertura: Record<string, unknown>) => ({ zona_id: id, zona_numero: 1, cobertura, suelo: {}, logistica: {} }) as unknown as ZonaData
    const r = mergeZonas([z('a', { dominante: 'Rastrojo alto' })], [z('a', { dominante: 'Pasto' }), z('b', { x: 1 })], [z('a', { dominante: 'Pasto' })])
    expect((r[0].cobertura as any).dominante).toBe('Rastrojo alto')
    expect(r.map(x => x.zona_id)).toEqual(['a', 'b'])
  })
})

describe('2. Sitio dibujado en el celular que nunca se subió', () => {
  const nueva = { accion: 'nueva', metodo: 'vertices', geojson: poly, area_ha: 1, zona_id: null } as unknown as RevisionRecord

  it('corregirlo antes de subir lo deja como nuevo (no «modificada» sin zona)', () => {
    const f = fusionarRevision(nueva, { accion: 'modificada', metodo: 'gps', geojson: poly, area_ha: 2 })
    expect(f.accion).toBe('nueva')
    expect(f.area_ha).toBe(2)
  })

  const base = { familia_local_id: 'f1', predio_core_id: 'p1', metodo: 'vertices', geojson: poly, area_ha: 1, observaciones: 'No sirve',
    zona_numero: 3, sync_error: 'zona_id es requerido para la acción descartada', created_by: 'Técnico', fecha: '2026-12-01',
    created_at: '2026-12-01T10:00:00Z', updated_at: '2026-12-01T10:00:00Z', tipo: 'restauracion' }
  let r: Awaited<ReturnType<typeof syncPendingRevisiones>>
  beforeAll(async () => {
    await db.familias.add({ local_id: 'f1', predio_core_id: 'p1', zonas_sig: [], zonas_finca: [] })
    // Atascadas en celulares con la versión anterior:
    await db.revisiones.add({ ...base, local_id: 'rech-1', zona_id: null, accion: 'descartada', sync_status: 'error' })
    await db.revisiones.add({ ...base, local_id: 'mod-1', zona_id: null, accion: 'modificada', sync_status: 'error', created_at: '2026-12-01T10:01:00Z' })
    respuestas.revisar_zona = () => ({ data: 'zona-nueva-1', error: null })
    respuestas.zonas_de_predio = () => ({ data: [], error: null })
    r = await syncPendingRevisiones()
  })

  it('las dos dejan de fallar', () => {
    expect(r).toMatchObject({ synced: 2, errors: 0 })
  })

  it('la rechazada no se manda al servidor (allá nunca existió)', () => {
    expect(llamadas.some(l => l.args.p_local_id === 'rech-1')).toBe(false)
    expect((db.revisiones.filas.find((x: any) => x.local_id === 'rech-1') as any).sync_status).toBe('synced')
  })

  it('la corregida viaja como sitio nuevo y recibe su zona', () => {
    expect(llamadas.find(l => l.args.p_local_id === 'mod-1')?.args.p_accion).toBe('nueva')
    expect((db.revisiones.filas.find((x: any) => x.local_id === 'mod-1') as any).zona_id).toBe('zona-nueva-1')
  })
})

describe('3. A qué fila de la nube se sube', () => {
  const ENC = 'id, deleted_at, sec_general'
  beforeAll(() => {
    tablas.evaluaciones_campo = () => ({ data: [
      { id: 'buena', local_id: 'otro-cel', predio_id: 'p9', updated_at: '2026-12-01', step_completed: 4, seccion_1_data: { a: 1 }, zonas_data: [] },
    ], error: null })
    tablas.familias = () => ({ data: [
      { id: 'viva', local_id: 'otro-cel', predio_id: 'p9', deleted_at: null, updated_at: '2026-12-01', step_completed: 7, sec_general: { a: 1 } },
      { id: 'borrada', local_id: 'mio', predio_id: 'p9', deleted_at: '2026-12-10', updated_at: '2026-12-01', step_completed: 0, sec_general: {} },
      { id: 'sola-borrada', local_id: 'mio2', predio_id: 'p8', deleted_at: '2026-12-10', updated_at: '2026-12-01', step_completed: 3, sec_general: { b: 1 } },
    ], error: null })
  })

  it('evaluación cuyo id ya no existe (borrada o fusionada): se sube sobre la que quedó del predio', async () => {
    const d = await filaRemota('evaluaciones_campo', 'id', 'ya-no-existe', 'p9', 'mio')
    expect(d?.id).toBe('buena')
  })

  it('sin predio para buscar y sin fila: se sube como nueva', async () => {
    expect(await filaRemota('evaluaciones_campo', 'id', 'ya-no-existe', null, 'mio')).toBeNull()
  })

  it('encuesta borrada en la oficina pero con otra viva del predio: se sube sobre la viva', async () => {
    const d = await filaRemota('familias', ENC, 'borrada', 'p9', 'mio')
    expect(d?.id).toBe('viva')
  })

  it('encuesta borrada y sin otra del predio: se sigue esa misma (y el payload la revive)', async () => {
    const d = await filaRemota('familias', ENC, 'sola-borrada', 'p8', 'mio2')
    expect(d?.id).toBe('sola-borrada')
  })

  it('si la consulta falla (sin señal real) no se sube a ciegas', async () => {
    tablas.familias = () => ({ data: null, error: { message: 'Failed to fetch' } })
    await expect(filaRemota('familias', ENC, 'x', 'p9', 'mio')).rejects.toThrow()
  })
})
