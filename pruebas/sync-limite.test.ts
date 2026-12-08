/* eslint-disable @typescript-eslint/no-explicit-any -- prueba con tablas de mentira */
// Prueba de la cola sin señal para el límite del predio (flujo «campo primero»),
// con Dexie y Supabase de mentira (pruebas/stubs). Nunca sale a la red.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from './stubs/db'
import { llamadas, respuestas } from './stubs/supabase'
import { syncPendingRevisiones } from '../src/lib/sync'

// La app usa el Dexie y el Supabase de mentira en vez de los de verdad.
vi.mock('../src/db/schema', () => import('./stubs/db'))
vi.mock('../src/lib/supabase', () => import('./stubs/supabase'))

const poly = JSON.stringify({ type: 'Polygon', coordinates: [[[-75.6, 1.6], [-75.59, 1.6], [-75.59, 1.61], [-75.6, 1.6]]] })
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })

const base = { familia_local_id: 'f1', predio_core_id: 'p1', metodo: 'gps', geojson: poly, area_ha: 1, observaciones: '',
  zona_numero: 0, sync_error: null, created_by: 'Técnico', fecha: '2026-10-20', created_at: '2026-10-20T10:00:00Z', updated_at: '2026-10-20T10:00:00Z' }

const lim = () => db.revisiones.filas.find((x: any) => x.local_id === 'lim-1') as any
const sit = () => db.revisiones.filas.find((x: any) => x.local_id === 'sit-1') as any

beforeAll(async () => {
  await db.familias.add({ local_id: 'f1', predio_core_id: 'p1', zonas_sig: [], zonas_finca: [], flujo_campo: 'campo_primero' })
  await db.revisiones.add({ ...base, local_id: 'lim-1', zona_id: null, accion: 'nueva', tipo: 'finca', sync_status: 'pending' })
  await db.revisiones.add({ ...base, local_id: 'sit-1', zona_id: null, accion: 'nueva', tipo: 'restauracion', sync_status: 'pending', created_at: '2026-10-20T10:01:00Z' })
})

describe('1. La BD todavía sin migration_campo_primero.sql', () => {
  let r: Awaited<ReturnType<typeof syncPendingRevisiones>>
  beforeAll(async () => {
    respuestas.revisar_zona = () => ({ data: 'zona-sitio-1', error: null })
    respuestas.zonas_de_predio = () => ({ data: [], error: null })
    r = await syncPendingRevisiones()
  })

  it('sin la migración: el sitio sube y el límite no', () => {
    expect(r).toMatchObject({ synced: 1, errors: 1 })
  })

  it('el límite queda en el celular, con el aviso y con su geometría intacta', () => {
    expect(lim().sync_status).toBe('error')
    expect(lim().sync_error).toMatch(/migration_campo_primero/)
    expect(lim().geojson).toBe(poly)
  })

  it('el sitio va por revisar_zona y el límite intentó revisar_zona_campo', () => {
    expect(llamadas.filter(l => l.fn === 'revisar_zona')).toHaveLength(1)
    expect(llamadas.some(l => l.fn === 'revisar_zona_campo')).toBe(true)
  })

  it('el sitio quedó sincronizado con el id del servidor', () => {
    expect(sit().sync_status).toBe('synced')
    expect(sit().zona_id).toBe('zona-sitio-1')
  })
})

describe('2. Corre la migración: el siguiente intento sube el límite', () => {
  let r: Awaited<ReturnType<typeof syncPendingRevisiones>>
  beforeAll(async () => {
    llamadas.length = 0
    respuestas.revisar_zona_campo = (a) => ({ data: a.p_tipo === 'finca' ? 'zona-limite-1' : null, error: null })
    respuestas.zonas_de_predio = () => ({ data: [
      { id: 'zona-limite-1', nombre: null, tipo: 'finca', estado: 'validada', area_ha: 1, perimetro_m: 1, propiedades: null, geojson: poly },
      { id: 'zona-sitio-1', nombre: null, tipo: 'restauracion', estado: 'validada', area_ha: 1, perimetro_m: 1, propiedades: null, geojson: poly },
    ], error: null })
    r = await syncPendingRevisiones()
  })

  it('con la migración: el límite sube en el reintento', () => {
    expect(r).toMatchObject({ synced: 1, errors: 0 })
  })

  it('viaja como tipo finca, acción nueva, método gps y con su local_id (idempotente)', () => {
    const llamada = llamadas.find(l => l.fn === 'revisar_zona_campo')
    expect(llamada?.args).toMatchObject({ p_tipo: 'finca', p_accion: 'nueva', p_metodo: 'gps', p_local_id: 'lim-1' })
  })

  it('el sitio ya sincronizado no se vuelve a mandar', () => {
    expect(llamadas.some(l => l.fn === 'revisar_zona' && l.args.p_local_id === 'sit-1')).toBe(false)
  })

  it('el límite quedó con su id del servidor', () => {
    expect(lim().sync_status).toBe('synced')
    expect(lim().zona_id).toBe('zona-limite-1')
  })

  it('el refresco trae límite y sitio desde el servidor', () => {
    const fam = db.familias.filas[0] as any
    expect(fam.zonas_finca).toHaveLength(1)
    expect(fam.zonas_sig).toHaveLength(1)
  })
})
