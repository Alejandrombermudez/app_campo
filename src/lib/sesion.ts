import { supabase } from './supabase'

/**
 * Quién usa este celular (2026-12-03). Se entra eligiendo el nombre de una lista
 * y con un PIN de 4 números que cada uno crea la primera vez (siembra.campo_usuarios, migration_campo_usuarios.sql);
 * después la sesión NO se cierra en este dispositivo.
 *
 * No es seguridad de los datos —la app sigue escribiendo con la key anon—: es
 * para que cada formulario quede con el nombre correcto y «Mis respuestas»
 * traiga lo de cada uno.
 *
 * `ae_campo_user` (el nombre) se sigue guardando aparte porque lo leen los
 * formularios para `created_by`, `encuestador` y `evaluador_1`.
 */
export interface Sesion {
  id: string
  nombre: string
  /** Otros nombres con que esta persona ya subió registros («Oscar Losada»). */
  alias: string[]
  desde: string
}

/** `tiene_pin` = false: la primera vez que entre, crea el suyo. */
export interface UsuarioLista { id: string; nombre: string; tiene_pin?: boolean }

const CLAVE = 'ae_campo_sesion'
const CLAVE_LISTA = 'ae_campo_usuarios'
const CLAVE_NOMBRE = 'ae_campo_user'

export function sesionActual(): Sesion | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Sesion | null
    return s?.id && s.nombre ? s : null
  } catch { return null }
}

/** Nombres con que esta persona aparece en created_by (el suyo y sus alias). */
export function misNombres(): string[] {
  const s = sesionActual()
  return s ? [s.nombre, ...s.alias] : []
}

function guardar(s: Sesion) {
  localStorage.setItem(CLAVE, JSON.stringify(s))
  localStorage.setItem(CLAVE_NOMBRE, s.nombre)
}

export function cerrarSesion() {
  localStorage.removeItem(CLAVE)
  localStorage.removeItem(CLAVE_NOMBRE)
}

/** La lista de personas; sin señal, la última que bajó este celular. */
export async function listaUsuarios(): Promise<{ usuarios: UsuarioLista[]; deCopia: boolean; error?: string }> {
  const copia = (() => {
    try { return JSON.parse(localStorage.getItem(CLAVE_LISTA) ?? '[]') as UsuarioLista[] } catch { return [] }
  })()
  if (!navigator.onLine) return { usuarios: copia, deCopia: true }
  const { data, error } = await supabase.schema('siembra').rpc('campo_usuarios_lista')
  if (error) {
    const falta = error.code === 'PGRST202' || error.code === '42883' || /does not exist|not find/i.test(error.message)
    return {
      usuarios: copia, deCopia: true,
      error: falta ? 'La base todavía no tiene la lista de personas (falta correr migration_campo_usuarios.sql).' : 'No se pudo bajar la lista. Revisa la señal.',
    }
  }
  const usuarios = (data ?? []) as UsuarioLista[]
  localStorage.setItem(CLAVE_LISTA, JSON.stringify(usuarios))
  return { usuarios, deCopia: false }
}

export type ResultadoEntrar =
  | { ok: true; sesion: Sesion }
  | { ok: false; debeCambiar: true }
  | { ok: false; error: string }

export async function entrar(usuarioId: string, pin: string, pinNuevo?: string): Promise<ResultadoEntrar> {
  if (!navigator.onLine) return { ok: false, error: 'Para entrar la primera vez se necesita señal.' }
  const { data, error } = await supabase.schema('siembra').rpc('campo_entrar', {
    p_usuario: usuarioId, p_pin: pin, p_pin_nuevo: pinNuevo ?? null,
  })
  if (error) return { ok: false, error: 'No se pudo comprobar el PIN. Revisa la señal e intenta de nuevo.' }
  const r = data as { ok: boolean; debe_cambiar?: boolean; error?: string; id?: string; nombre?: string; alias?: string[] }
  if (r.ok && r.id && r.nombre) {
    const sesion: Sesion = { id: r.id, nombre: r.nombre, alias: r.alias ?? [], desde: new Date().toISOString() }
    guardar(sesion)
    return { ok: true, sesion }
  }
  if (r.debe_cambiar) return { ok: false, debeCambiar: true }
  return { ok: false, error: r.error ?? 'No se pudo entrar.' }
}
