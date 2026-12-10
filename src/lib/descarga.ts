import { db } from '../db/schema'
import { supabase } from './supabase'
import { sesionActual } from './sesion'
import { asegurarFamilia, buscarRemotas, descargar } from './respuestas'
import type { FamiliaRecord } from '../types/familia'

/**
 * Descargar un predio para trabajarlo sin señal (2026-12-10, pedido del usuario).
 *
 * Problema que lo motivó: «han tenido problemas aunque ya hayan precargado».
 * Abrir la lista con señal solo baja la lista y los mapas; la encuesta y la
 * evaluación que ya estaban en la nube se bajaban al ABRIR cada formulario, y
 * esa consulta no tenía límite de tiempo: con señal débil (el celular cree que
 * está en línea pero no pasan datos) el botón se quedaba cargando para siempre.
 *
 * Ahora, con señal, «Descargar para trabajar» deja en el celular todo lo del
 * predio (encuesta y evaluación de la nube, si hay) y lo marca descargado. Un
 * predio descargado abre sus formularios sin tocar la red.
 *
 * Además avisa a los demás: el predio queda «tomado» por quien lo descargó
 * hasta que sincronice (siembra.campo_tomar_predio). No bloquea —un celular
 * perdido dejaría el predio trancado—: solo informa, y quien descarga igual
 * ve quién lo tiene y desde cuándo.
 */

const ESPERA_MS = 12000
const CLAVE_TOMADOS = 'ae_campo_tomados'

export interface Tomado { predio_id: string; usuario_id: string; nombre: string; desde: string }

const falta = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST202' || e.code === '42883' || /does not exist|could not find/i.test(e.message ?? '')

/** Quién tiene tomado cada predio. Sin señal o sin la migración: la última copia del celular. */
export async function listaTomados(): Promise<Map<string, Tomado>> {
  const copia = (): Tomado[] => { try { return JSON.parse(localStorage.getItem(CLAVE_TOMADOS) ?? '[]') } catch { return [] } }
  let filas = copia()
  if (navigator.onLine) {
    const { data, error } = await supabase.schema('siembra').rpc('campo_predios_tomados')
      .abortSignal(AbortSignal.timeout(ESPERA_MS))
    if (!error) {
      filas = (data ?? []) as Tomado[]
      localStorage.setItem(CLAVE_TOMADOS, JSON.stringify(filas))
    }
  }
  return new Map(filas.map(t => [t.predio_id, t]))
}

/** ¿Lo tiene otra persona? (el propio no cuenta). */
export function tomadoPorOtro(t: Tomado | undefined): Tomado | null {
  const yo = sesionActual()?.id
  return t && t.usuario_id !== yo ? t : null
}

async function tomar(predioId: string): Promise<void> {
  const yo = sesionActual()
  if (!yo) return
  const { error } = await supabase.schema('siembra').rpc('campo_tomar_predio', { p_predio: predioId, p_usuario: yo.id })
    .abortSignal(AbortSignal.timeout(ESPERA_MS))
  // Sin la migración la descarga sirve igual; solo no avisa a los demás.
  if (error && !falta(error)) throw new Error(error.message)
}

/** Lo suelta quien lo tenía (después de sincronizarlo todo). true si quedó suelto; nunca lanza. */
export async function soltarPredio(predioId: string): Promise<boolean> {
  const yo = sesionActual()
  if (!yo || !navigator.onLine) return false
  try {
    const { error } = await supabase.schema('siembra').rpc('campo_soltar_predio', { p_predio: predioId, p_usuario: yo.id })
      .abortSignal(AbortSignal.timeout(ESPERA_MS))
    return !error || falta(error)
  } catch { return false }   // se reintenta en la próxima sincronización
}

export type ResultadoDescarga =
  | { ok: true; familia: FamiliaRecord; encuesta: boolean; evaluacion: boolean }
  | { ok: false; error: string }

export async function descargarPredio(predioId: string): Promise<ResultadoDescarga> {
  if (!navigator.onLine) return { ok: false, error: 'Para descargar se necesita señal.' }
  try {
    const familia = await asegurarFamilia(predioId)
    const [encs, evs] = await Promise.all([
      buscarRemotas('familias', predioId),
      buscarRemotas('evaluaciones_campo', predioId),
    ])
    let encuesta = false, evaluacion = false
    if (encs[0]) {
      const d = await descargar(encs[0])
      if (!d.ok) return d
      encuesta = true
    }
    if (evs[0]) {
      const d = await descargar(evs[0])
      if (!d.ok) return d
      evaluacion = true
    }
    await tomar(predioId)
    const ahora = new Date().toISOString()
    await db.familias.update(familia.id!, { descargado_at: ahora, tomado: true })
    return { ok: true, familia: { ...familia, descargado_at: ahora, tomado: true }, encuesta, evaluacion }
  } catch (e) {
    const m = e instanceof Error ? e.message : String(e)
    return { ok: false, error: /abort|timeout/i.test(m) ? 'La señal no alcanzó para descargar. Intenta donde haya mejor señal.' : m }
  }
}

/**
 * Después de sincronizar: los predios que este celular tenía tomados y ya no
 * tienen nada sin subir se sueltan, para que los demás vean que quedó libre.
 */
export async function soltarSincronizados(): Promise<void> {
  const { pendientesPorPredio } = await import('./pendientes')
  const [familias, { predios }] = await Promise.all([db.familias.toArray(), pendientesPorPredio()])
  const conPendientes = new Set(predios.map(p => p.familia.local_id))
  for (const f of familias) {
    if (!f.tomado || f.es_practica || !f.predio_core_id || conPendientes.has(f.local_id)) continue
    if (await soltarPredio(f.predio_core_id)) await db.familias.update(f.id!, { tomado: false })
  }
}
