/* eslint-disable @typescript-eslint/no-explicit-any -- prueba con tablas de mentira */
// Prueba del tipo de proyecto por sitio, la caracterización por sitio y la capa
// de apoyo que se trabaja (2026-10-21), con Dexie y Supabase de mentira
// (pruebas/stubs). Nunca sale a la red.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { db } from './stubs/db'
import { llamadas, respuestas } from './stubs/supabase'
import { syncPendingRevisiones, syncAnotacionesPendientes, syncPendingDecisionesApoyo } from '../src/lib/sync'
import { fusionarRevision, type RevisionRecord } from '../src/types/revision'
import { estadoCaracterizacion, prefijoFotos, reconciliarZonas, claveSitio } from '../src/types/evaluacion'
import { proyectoSugeridoDeClase, etiquetaClase } from '../src/lib/proyectos'
import { zonasVigentes } from '../src/lib/geo'

// La app usa el Dexie y el Supabase de mentira en vez de los de verdad.
vi.mock('../src/db/schema', () => import('./stubs/db'))
vi.mock('../src/lib/supabase', () => import('./stubs/supabase'))

const poly = JSON.stringify({ type: 'Polygon', coordinates: [[[-75.6, 1.6], [-75.59, 1.6], [-75.59, 1.61], [-75.6, 1.6]]] })
const otra = JSON.stringify({ type: 'Polygon', coordinates: [[[-75.7, 1.6], [-75.69, 1.6], [-75.69, 1.61], [-75.7, 1.6]]] })
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => 'Técnico' }, configurable: true })

describe('1. Equivalencias de la capa de apoyo', () => {
  it('Ley del Árbol → Ley del Árbol (con y sin tilde)', () => {
    expect(proyectoSugeridoDeClase('Ley del Arbol')).toBe('ley_arbol')
    expect(proyectoSugeridoDeClase('Ley del Árbol')).toBe('ley_arbol')
  })

  it('carbono → Mercado voluntario de carbono', () => {
    expect(proyectoSugeridoDeClase('Mercado voluntario de carbono')).toBe('mercado_carbono')
  })

  it('no elegible por cobertura o zonificación → Ganadería sostenible', () => {
    expect(proyectoSugeridoDeClase('No elegible: Cobertura o zonificación')).toBe('ganaderia_sostenible')
  })

  it('infraestructura, otros y vacío no sugieren nada', () => {
    expect(proyectoSugeridoDeClase('No elegible: infraestructura')).toBeNull()
    expect(proyectoSugeridoDeClase('Otros')).toBeNull()
    expect(proyectoSugeridoDeClase(null)).toBeNull()
  })

  it('la clase de la capa se muestra con el nombre del proyecto (corrección del 2026-10-27)', () => {
    expect(etiquetaClase('No elegible: Cobertura o zonificación')).toBe('Ganadería sostenible')
  })

  it('las clases sin proyecto se muestran tal cual', () => {
    expect(etiquetaClase('Sin definir')).toBe('Sin definir')
    expect(etiquetaClase('No elegible: infraestructura')).toBe('No elegible: infraestructura')
  })
})

describe('2. El tipo de proyecto no se pierde al fusionar revisiones', () => {
  const previa = { accion: 'modificada', metodo: 'vertices', geojson: otra, area_ha: 2, proyecto: 'ganaderia_sostenible' } as RevisionRecord

  it('confirmar un sitio corregido conserva la corrección y el proyecto', () => {
    const f = fusionarRevision(previa, { accion: 'confirmada', metodo: null, geojson: null, area_ha: null })
    expect(f.accion).toBe('modificada')
    expect(f.geojson).toBe(otra)
    expect(f.proyecto).toBe('ganaderia_sostenible')
  })

  it('elegir otro proyecto lo cambia sin tocar la geometría', () => {
    const f = fusionarRevision(previa, { accion: 'confirmada', metodo: null, geojson: null, area_ha: null, proyecto: 'ley_arbol' })
    expect(f.proyecto).toBe('ley_arbol')
    expect(f.geojson).toBe(otra)
  })
})

describe('3. Caracterización por sitio', () => {
  it('sitio sin datos: sin caracterizar', () => {
    expect(estadoCaracterizacion({ cobertura: {}, suelo: {}, logistica: {} })).toBe('pendiente')
  })

  it('con algo: a medias', () => {
    expect(estadoCaracterizacion({ cobertura: { cobertura_dominante: 'Pastizal' }, suelo: {}, logistica: {} })).toBe('en_curso')
  })

  it('con lo mínimo de las tres pestañas: caracterizado', () => {
    expect(estadoCaracterizacion({
      cobertura: { cobertura_dominante: 'Pastizal', pct_cobertura_boscosa: '< 10%', regeneracion_natural: 'Escasa' },
      suelo: { textura_suelo: 'Arcilloso', drenaje_superficial: 'Bueno', pendiente: 'Plano', erosion: 'No' },
      logistica: { medio_acceso_zonas: ['A pie'], condicion_camino: 'Transitable todo el año' },
    })).toBe('completa')
  })

  it('una lista vacía no cuenta como dato', () => {
    expect(estadoCaracterizacion({ cobertura: {}, suelo: {}, logistica: { medio_acceso_zonas: [] } })).toBe('pendiente')
  })

  it('las fotos de antes siguen con su número; las nuevas, con la clave del sitio', () => {
    expect(prefijoFotos({ zona_numero: 2 })).toBe('zona_2')
    expect(prefijoFotos({ zona_numero: 2, foto_clave: 'sitio_x' })).toBe('sitio_x')
  })
})

describe('4. La evaluación toma el proyecto del sitio y conserva su clave de fotos', () => {
  const familia: any = { local_id: 'f1', predio_core_id: 'p1', zonas_finca: [], flujo_campo: 'sig_primero',
    zonas_sig: [{ zona_id: 'z1', nombre: 'S1', tipo: 'restauracion', estado: 'potencial', area_ha: 1, perimetro_m: null, geojson: poly }] }
  const revs: any[] = [{ local_id: 'r1', familia_local_id: 'f1', zona_id: 'z1', accion: 'confirmada', tipo: 'restauracion', geojson: null,
    proyecto: 'conexion', sync_status: 'pending', created_at: '2026-10-21T10:00:00Z', updated_at: '2026-10-21T10:00:00Z' }]
  const vig = zonasVigentes(familia, revs)

  it('la evaluación refleja el proyecto del sitio sin perder lo capturado ni la clave de fotos', () => {
    const zonas = reconciliarZonas([{ zona_id: 'z1', zona_numero: 1, area_ha_sig: 1, cobertura: { cobertura_dominante: 'Pastizal' }, suelo: {}, logistica: {}, foto_clave: 'sitio_abc' }], vig)
    expect(zonas[0].proyecto).toBe('mercado_carbono')
    expect(zonas[0].foto_clave).toBe('sitio_abc')
    expect(zonas[0].cobertura.cobertura_dominante).toBe('Pastizal')
  })

  it('la llave del sitio es su zona_id', () => {
    expect(claveSitio(vig[0])).toBe('z1')
  })
})

describe('5. Sync: la geometría sube aunque el servidor no reciba el proyecto todavía', () => {
  const capaId = '11111111-2222-3333-4444-555555555555'
  const nv = () => db.revisiones.filas.find((x: any) => x.local_id === 'nv-1') as any
  let r: Awaited<ReturnType<typeof syncPendingRevisiones>>

  beforeAll(async () => {
    await db.familias.add({ local_id: 'f1', predio_core_id: 'p1', zonas_sig: [], zonas_finca: [], flujo_campo: 'campo_primero' })
    await db.revisiones.add({ local_id: 'nv-1', familia_local_id: 'f1', predio_core_id: 'p1', zona_id: null, accion: 'nueva', tipo: 'restauracion',
      metodo: 'nueva', geojson: poly, area_ha: 1, observaciones: '', zona_numero: 0, sync_status: 'pending', sync_error: null,
      created_by: 'Técnico', fecha: '2026-10-21', created_at: '2026-10-21T10:00:00Z', updated_at: '2026-10-21T10:00:00Z',
      proyecto: 'pastoreo', capa_apoyo_id: capaId })
    respuestas.revisar_zona = () => ({ data: 'zona-nueva-1', error: null })
    respuestas.zonas_de_predio = () => ({ data: [], error: null })
    r = await syncPendingRevisiones()
  })

  it('sin la migración: el sitio sube igual', () => {
    expect(r).toMatchObject({ synced: 1, errors: 0 })
    expect(nv().sync_status).toBe('synced')
    expect(nv().zona_id).toBe('zona-nueva-1')
  })

  it('y el tipo de proyecto queda pendiente de anotar', () => {
    expect(nv().anotacion_sync).toBe('pendiente')
  })

  describe('con la migración', () => {
    let a: Awaited<ReturnType<typeof syncAnotacionesPendientes>>
    beforeAll(async () => {
      llamadas.length = 0
      respuestas.anotar_revision_campo = () => ({ data: true, error: null })
      a = await syncAnotacionesPendientes()
    })

    it('con la migración: el proyecto se anota en el reintento', () => {
      expect(a.synced).toBe(1)
      expect(nv().anotacion_sync).toBe('synced')
    })

    it('viaja con su local_id, el proyecto y el área de origen', () => {
      const an = llamadas.find(l => l.fn === 'anotar_revision_campo')
      expect(an?.args).toMatchObject({ p_local_id: 'nv-1', p_proyecto: 'ganaderia_sostenible', p_capa_apoyo_id: capaId })
    })

    it('la geometría no se vuelve a mandar', () => {
      expect(llamadas.some(l => l.fn === 'revisar_zona')).toBe(false)
    })
  })

  describe('área de práctica (id que no es uuid): el proyecto se anota, el área no', () => {
    beforeAll(async () => {
      await db.revisiones.add({ ...nv(), id: undefined, local_id: 'nv-2', anotacion_sync: null, sync_status: 'pending', capa_apoyo_id: 'practica-capa-1', zona_id: null })
      llamadas.length = 0
      respuestas.revisar_zona = () => ({ data: 'zona-nueva-2', error: null })
      await syncPendingRevisiones()
    })

    it('un área que no es de la base no viaja como origen', () => {
      const an2 = llamadas.find(l => l.fn === 'anotar_revision_campo')
      expect(an2?.args).toMatchObject({ p_capa_apoyo_id: null, p_proyecto: 'ganaderia_sostenible' })
    })
  })
})

describe('6. Rechazar un área de la capa de apoyo', () => {
  const capaId = '11111111-2222-3333-4444-555555555555'
  const dc = () => db.decisionesApoyo.filas.find((x: any) => x.local_id === 'dc-1') as any
  let d: Awaited<ReturnType<typeof syncPendingDecisionesApoyo>>

  beforeAll(async () => {
    await db.decisionesApoyo.add({ local_id: 'dc-1', familia_local_id: 'f1', predio_core_id: 'p1', capa_apoyo_id: capaId, accion: 'descartada',
      observaciones: 'Es humedal', created_by: 'Técnico', fecha: '2026-10-21', sync_status: 'pending', sync_error: null,
      created_at: '2026-10-21T10:00:00Z', updated_at: '2026-10-21T10:00:00Z' })
    d = await syncPendingDecisionesApoyo()
  })

  it('sin la migración: el rechazo queda en el celular con el aviso', () => {
    expect(d.errors).toBe(1)
    expect(dc().sync_status).toBe('error')
    expect(dc().sync_error).toMatch(/migration_sitios_proyecto/)
  })

  describe('con la migración', () => {
    beforeAll(async () => {
      llamadas.length = 0
      respuestas.revisar_capa_apoyo = () => ({ data: 'srv-1', error: null })
      d = await syncPendingDecisionesApoyo()
    })

    it('con la migración: el rechazo sube en el reintento', () => {
      expect(d.synced).toBe(1)
      expect(dc().sync_status).toBe('synced')
    })

    it('con su motivo y el área', () => {
      const rc = llamadas.find(l => l.fn === 'revisar_capa_apoyo')
      expect(rc?.args).toMatchObject({ p_observaciones: 'Es humedal', p_capa_apoyo_id: capaId, p_accion: 'descartada' })
    })
  })

  describe('predio de práctica', () => {
    beforeAll(async () => {
      await db.familias.add({ local_id: 'fp', predio_core_id: 'pp', es_practica: true, zonas_sig: [], zonas_finca: [] })
      await db.decisionesApoyo.add({ ...dc(), id: undefined, local_id: 'dc-2', familia_local_id: 'fp', capa_apoyo_id: 'practica-capa-2', sync_status: 'pending' })
      llamadas.length = 0
      d = await syncPendingDecisionesApoyo()
    })

    it('en un predio de práctica no sale nada a la red', () => {
      expect(d.synced).toBe(1)
      expect(llamadas).toHaveLength(0)
    })
  })
})
