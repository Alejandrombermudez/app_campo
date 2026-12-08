// Prueba de la lógica pura del flujo «campo primero» (sin red, sin Dexie).
// Cubre lo que no se puede romper: el límite dibujado en campo no se mezcla con
// los sitios, y una geometría hecha en terreno no se pierde por un «Confirmar».
import { describe, expect, it } from 'vitest'
import { zonasVigentes, limitesVigentes, zonasActivas } from '../src/lib/geo'
import { fusionarRevision, tipoRevision, type RevisionRecord } from '../src/types/revision'
import type { FamiliaRecord } from '../src/types/familia'

const poly = (d: number) => JSON.stringify({ type: 'Polygon', coordinates: [[[-75.6, 1.6], [-75.6 + d, 1.6], [-75.6 + d, 1.6 + d], [-75.6, 1.6]]] })
let t = 0
const rev = (p: Partial<RevisionRecord>): RevisionRecord => ({
  id: ++t, local_id: `l${t}`, familia_local_id: 'f', predio_core_id: 'p', zona_id: null, accion: 'nueva', metodo: 'nueva',
  geojson: poly(0.001), area_ha: 1, observaciones: '', zona_numero: 0, sync_status: 'pending', sync_error: null,
  created_by: 'x', fecha: '2026-10-20', created_at: `2026-10-20T10:00:0${t}Z`, updated_at: `2026-10-20T10:00:0${t}Z`, ...p,
})
function familia(p: Partial<FamiliaRecord> = {}): FamiliaRecord {
  return {
  local_id: 'f', sync_status: 'synced', sync_error: null, supabase_id: null, created_at: '', updated_at: '', created_by: '',
  predio_core_id: 'p', expediente_id: 'e', nombre_predio: 'x', nombre_propietario: 'x', municipio: 'x', vereda: 'x',
  departamento: 'x', contacto: '', zonas_sig: [], zonas_finca: [], num_zonas: 0, fecha: '2026-10-20', ...p,
  }
}

describe('1. Campo primero: sin nada del SIG, se dibujan un límite y un sitio', () => {
  const f = familia({ flujo_campo: 'campo_primero' })
  const revs = [rev({ tipo: 'finca', metodo: 'gps' }), rev({ tipo: 'restauracion' })]

  it('el sitio dibujado sale como zona; el límite no', () => {
    const zs = zonasVigentes(f, revs)
    expect(zs).toHaveLength(1)
    expect(zs[0].revision?.tipo).toBe('restauracion')
  })

  it('el límite dibujado sale como límite de campo, sin id todavía', () => {
    const ls = limitesVigentes(f, revs)
    expect(ls).toHaveLength(1)
    expect(ls[0].zona_id).toBeNull()
    expect(ls[0].origen).toBe('campo')
  })

  it('la evaluación recorre solo el sitio, no el límite', () => {
    expect(zonasActivas(f, revs)).toHaveLength(1)
  })
})

describe('2. Revisiones viejas (sin campo tipo) siguen siendo de sitios', () => {
  const r = rev({}); delete (r as Partial<RevisionRecord>).tipo

  it('una revisión anterior al cambio se lee como sitio de siembra', () => {
    expect(tipoRevision(r)).toBe('restauracion')
  })

  it('y no aparece como límite', () => {
    expect(limitesVigentes(familia(), [r])).toHaveLength(0)
  })
})

describe('3. Un límite del SIG corregido en campo y ya sincronizado no sale como sitio «retirado»', () => {
  const f = familia({
    zonas_sig: [{ zona_id: 'z1', nombre: null, tipo: 'restauracion', estado: 'potencial', area_ha: 1, perimetro_m: 1, geojson: poly(0.001) }],
    zonas_finca: [{ zona_id: 'L1', area_ha: 30, geojson: poly(0.01) }],
  })
  const revs = [rev({ tipo: 'finca', zona_id: 'L1', accion: 'modificada', geojson: poly(0.012), sync_status: 'synced' })]

  it('la revisión del límite no fabrica un sitio retirado', () => {
    const zs = zonasVigentes(f, revs)
    expect(zs).toHaveLength(1)
    expect(zs.some(z => z.retirada_del_sig)).toBe(false)
  })

  it('el límite muestra la geometría de campo', () => {
    const ls = limitesVigentes(f, revs)
    expect(ls).toHaveLength(1)
    expect(ls[0].geojson).toBe(poly(0.012))
    expect(ls[0].origen).toBe('campo')
  })
})

describe('4. Confirmar un límite ya corregido NO lo devuelve a la forma del SIG (el bug del 2026-08-06, ahora para el límite)', () => {
  it('confirmar después de corregir conserva la corrección', () => {
    const previa = rev({ tipo: 'finca', zona_id: 'L1', accion: 'modificada', metodo: 'vertices', geojson: poly(0.02) })
    const r = fusionarRevision(previa, { accion: 'confirmada', metodo: null, geojson: null, area_ha: null })
    expect(r.accion).toBe('modificada')
    expect(r.geojson).toBe(poly(0.02))
  })

  it('confirmar un límite trazado con GPS lo deja como nuevo, con su trazo', () => {
    const nueva = rev({ tipo: 'finca', metodo: 'gps', geojson: poly(0.03) })
    const r2 = fusionarRevision(nueva, { accion: 'confirmada', metodo: null, geojson: null, area_ha: null })
    expect(r2.accion).toBe('nueva')
    expect(r2.geojson).toBe(poly(0.03))
    expect(r2.metodo).toBe('gps')
  })
})

describe('5. Varias correcciones del mismo límite: manda la última', () => {
  it('el límite muestra la corrección más reciente', () => {
    const f = familia({ zonas_finca: [{ zona_id: 'L1', area_ha: 30, geojson: poly(0.01) }] })
    const revs = [
      rev({ tipo: 'finca', zona_id: 'L1', accion: 'modificada', geojson: poly(0.011), sync_status: 'synced', updated_at: '2026-10-20T09:00:00Z' }),
      rev({ tipo: 'finca', zona_id: 'L1', accion: 'modificada', geojson: poly(0.013), updated_at: '2026-10-20T11:00:00Z' }),
    ]
    expect(limitesVigentes(f, revs)[0].geojson).toBe(poly(0.013))
  })
})
