// Avisos del inicio (2026-12-14): predios con fotos por subir. Sin red ni Dexie real.
import { describe, expect, it, vi } from 'vitest'
import type { PendientePredio } from '../src/lib/pendientes'

vi.mock('../src/db/schema', () => import('./stubs/db'))
const { avisosDePendientes, avisoDeEjemplo, avisosDelCelular } = await import('../src/lib/avisos')

const predio = (nombre: string, fotos: number, errores: string[] = []) =>
  ({ familia: { nombre_predio: nombre }, encuesta: false, evaluacion: false, cambiosMapa: 0, fotos, errores }) as unknown as PendientePredio

describe('Aviso de fotos por subir', () => {
  it('sin fotos pendientes no hay aviso', () => {
    expect(avisosDePendientes([predio('La Esperanza', 0)])).toEqual([])
  })

  it('cuenta las fotos y nombra los predios, y lleva a Sincronizar con ellos marcados', () => {
    const [a] = avisosDePendientes([predio('La Esperanza', 3), predio('El Porvenir', 1), predio('Villa Clara', 0)])
    expect(a.titulo).toBe('4 fotos por subir')
    expect(a.detalle).toBe('La Esperanza (3) · El Porvenir (1). Están guardadas en este celular.')
    expect(a.tono).toBe('aviso')
    expect(a.accion.ruta).toBe('/sincronizar?marcar=fotos')
  })

  it('más de tres predios: nombra tres y dice cuántos más', () => {
    const [a] = avisosDePendientes(['A', 'B', 'C', 'D', 'E'].map(n => predio(n, 1)))
    expect(a.detalle).toMatch(/^A \(1\) · B \(1\) · C \(1\) y 2 predio\(s\) más\./)
  })

  it('si la última vez no subieron, el aviso sale como error', () => {
    const [a] = avisosDePendientes([predio('La Esperanza', 1, ['1 foto(s) o firma(s) sin subir: sin señal'])])
    expect(a.titulo).toBe('1 foto por subir')
    expect(a.tono).toBe('error')
    expect(a.detalle).toContain('La última vez no subieron')
  })

  it('el usuario Desarrollo ve un aviso de muestra; los demás no', async () => {
    expect(avisoDeEjemplo().titulo).toBe('3 fotos por subir (ejemplo)')
    expect(avisoDeEjemplo().detalle).toContain('solo lo ve el usuario Desarrollo')
    expect((await avisosDelCelular('Desarrollo')).map(a => a.id)).toEqual(['ejemplo-fotos-por-subir'])
    expect(await avisosDelCelular('Víctor Calderón')).toEqual([])
  })
})
