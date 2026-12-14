import { pendientesPorPredio, type PendientePredio } from './pendientes'

/**
 * Avisos del inicio (2026-12-14, pedido del usuario: «para que les sea más
 * sencillo»). Salen de lo que hay en el celular, sin servidor de notificaciones:
 * se ven al abrir la app, con o sin señal. El primero: predios con fotos por
 * subir. Uno nuevo se agrega aquí y el inicio lo muestra solo.
 */
export interface Aviso {
  id: string
  tono: 'aviso' | 'error'
  titulo: string
  detalle: string
  accion: { texto: string; ruta: string }
}

const MAX_NOMBRES = 3

export function avisosDePendientes(predios: PendientePredio[]): Aviso[] {
  const avisos: Aviso[] = []

  const conFotos = predios.filter(p => p.fotos > 0)
  if (conFotos.length > 0) {
    const total = conFotos.reduce((s, p) => s + p.fotos, 0)
    const nombres = conFotos.slice(0, MAX_NOMBRES).map(p => `${p.familia.nombre_predio} (${p.fotos})`)
    const resto = conFotos.length - MAX_NOMBRES
    // La última vez no subieron (sync_error de la evaluación, ver avisoFotos en lib/fotos.ts)
    const fallaron = conFotos.some(p => p.errores.some(e => e.includes('sin subir')))
    avisos.push({
      id: 'fotos-por-subir',
      tono: fallaron ? 'error' : 'aviso',
      titulo: total === 1 ? '1 foto por subir' : `${total} fotos por subir`,
      detalle: nombres.join(' · ') + (resto > 0 ? ` y ${resto} predio(s) más` : '')
        + (fallaron ? '. La última vez no subieron: inténtalo de nuevo con señal.' : '. Están guardadas en este celular.'),
      accion: { texto: 'Subir fotos', ruta: '/sincronizar?marcar=fotos' },
    })
  }

  return avisos
}

/**
 * Usuario de pruebas de la app (siembra.campo_usuarios, creado en la migración
 * 20261210114838). Ve además un aviso de muestra, para enseñar cómo se ve sin
 * tener que dejar fotos pendientes en un celular (pedido del usuario, 2026-12-14).
 */
export const USUARIO_DEMO = 'Desarrollo'

/** El aviso de muestra: el mismo que saldría con fotos de verdad, marcado como ejemplo. */
export function avisoDeEjemplo(): Aviso {
  const ejemplo = (nombre: string, fotos: number) =>
    ({ familia: { nombre_predio: nombre }, encuesta: false, evaluacion: true, cambiosMapa: 0, fotos, errores: [] }) as unknown as PendientePredio
  const [a] = avisosDePendientes([ejemplo('Predio de ejemplo', 2), ejemplo('Otro predio', 1)])
  return {
    ...a,
    id: 'ejemplo-fotos-por-subir',
    titulo: `${a.titulo} (ejemplo)`,
    detalle: `${a.detalle} Este es de muestra: solo lo ve el usuario ${USUARIO_DEMO}.`,
  }
}

export async function avisosDelCelular(usuario?: string | null): Promise<Aviso[]> {
  const { predios } = await pendientesPorPredio()
  const avisos = avisosDePendientes(predios)
  return usuario === USUARIO_DEMO ? [...avisos, avisoDeEjemplo()] : avisos
}
