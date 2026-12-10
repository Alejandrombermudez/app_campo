// «Supabase» ficticio para las capturas del manual de usuario (y para ensayar la
// app sin tocar la base real). Todo lo que sirve es INVENTADO: predios, dueños,
// geometrías y capas de apoyo de ejemplo. No reenvía nada a Supabase.
//
//   GET  /rest/v1/v_predios_campo          → predios de ejemplo
//   POST /rest/v1/rpc/zonas_de_predio      → sus límites y sitios
//   POST /rest/v1/rpc/capas_apoyo_campo    → capas de apoyo de ejemplo
//   POST /rest/v1/rpc/revisar_zona(_campo) → «ok» con un id nuevo (simula la subida)
//   POST /rest/v1/rpc/campo_usuarios_lista / campo_entrar → personas de ejemplo
//        (Ana Prueba crea su PIN la primera vez; Otra Persona: 1234 entra, 1111 es temporal)
//   /rest/v1/familias, /rest/v1/evaluaciones_campo → tablas en memoria, con una
//        encuesta de ejemplo de «Ana Prueba» y una evaluación de «Otra Persona»
//   otros GET                              → []
//   otras escrituras                       → «ok» devolviendo lo enviado con un id
//
// Arranca además el dev server de la app en :5190 apuntando a este servidor.
// Uso: node manual/servidor_manual.mjs   (o la entrada de .claude/launch.json)
import http from 'node:http'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { FINCA_1, FINCA_2, FINCA_4 } from './centro.mjs'

const PUERTO_API = 54330
const PUERTO_APP = 5190
const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const CENTRO = FINCA_1

const M_POR_GRADO = 111320
function punto(lat, lon, dist, rumbo) {
  const r = (rumbo * Math.PI) / 180
  return [lon + (dist * Math.sin(r)) / (M_POR_GRADO * Math.cos((lat * Math.PI) / 180)), lat + (dist * Math.cos(r)) / M_POR_GRADO]
}
// Polígono estable (sin azar): las capturas salen iguales cada vez.
function poligono(lat, lon, radio, n, forma = [1, 0.85, 1.1, 0.9, 1.05, 0.8, 1.15, 0.95, 1, 0.9]) {
  const c = []
  for (let i = 0; i < n; i++) c.push(punto(lat, lon, radio * forma[i % forma.length], (360 / n) * i))
  c.push(c[0])
  return { type: 'MultiPolygon', coordinates: [[c]] }
}
const desplazar = (dLat, dLon, desde = CENTRO) => ({ lat: desde.lat + dLat, lon: desde.lon + dLon })
const area = (g) => {   // ha aproximadas, suficiente para el ejemplo
  const r = g.coordinates[0][0]; let s = 0
  for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]
  return Math.round(Math.abs(s / 2) * M_POR_GRADO * M_POR_GRADO * Math.cos((CENTRO.lat * Math.PI) / 180) / 100) / 100
}

// Los predios 1, 2 y 4 usan los tres primeros id de `src/lib/priorizados.ts` para que salgan en
// «Priorizados para Ley del Árbol» (solo el id: nombre, dueño y geometría siguen siendo inventados).
const PRIO = { 1: '83c74d23-b969-497a-a5d5-6cccdf8205cb', 2: 'd63d3607-7f0a-4a96-b727-7b9a7fac63bd', 4: 'a78616f4-58eb-47d0-a662-f138dc238c26' }
const P = (n) => PRIO[n] ?? `00000000-0000-4000-8000-00000000000${n}`
const otroId = (n, letra) => `00000000-0000-4000-${letra}000-00000000000${n}`
const base = (n, nombre, municipio, vereda, propietario, etapa, flujo, ldh = false) => ({
  predio_id: P(n), expediente_id: otroId(n, '9'), aliado_id: otroId(n, 'a'),
  nombre_predio: nombre, departamento: 'Caquetá', municipio, vereda, zona_ae: null,
  matricula_inmobiliaria: null, codigo_catastral: null, nombre_propietario: propietario,
  tipo_documento: 'CC', numero_documento: '0000000', telefono: null, etapa,
  updated_at: '2026-10-20T12:00:00Z', flujo_campo: flujo, fuente_informacion: ldh ? 'Lácteos del Hogar' : null,
})
const PREDIOS = [
  base(1, 'La Esperanza', 'Morelia', 'El Ejemplo', 'Ana Ejemplo Rojas', 'campo', 'sig_primero'),
  base(2, 'El Porvenir', 'Morelia', 'Bajo Ejemplo', 'Pedro Muestra Díaz', 'juridica', 'campo_primero'),
  base(3, 'Los Naranjos', 'Florencia', 'La Prueba', 'Luz Ensayo Pérez', 'juridica', 'campo_primero'),
  base(4, 'Villa Clara', 'Belén de los Andaquíes', 'Alto Ejemplo', 'Jorge Modelo Gil', 'campo', 'sig_primero', true),
  base(5, 'San Isidro', 'Florencia', 'La Prueba', 'Rosa Muestra León', 'juridica', 'campo_primero', true),
  base(6, 'Buenos Aires', 'Morelia', 'El Ejemplo', 'Carlos Ensayo Ruiz', 'juridica', 'campo_primero'),
]

// Geometrías: cada finca alrededor de su punto (las capturas ponen el GPS ahí).
const c1 = FINCA_1, c2 = FINCA_2, c4 = FINCA_4
const ZONAS = {
  [P(1)]: [
    { tipo: 'finca', nombre: 'La Esperanza', geom: poligono(c1.lat, c1.lon, 230, 9) },
    { tipo: 'restauracion', nombre: 'Sitio 1', geom: poligono(...Object.values(desplazar(0.0009, 0.0006)), 70, 7) },
    { tipo: 'restauracion', nombre: 'Sitio 2', geom: poligono(...Object.values(desplazar(-0.0008, 0.0009)), 55, 6) },
    { tipo: 'restauracion', nombre: 'Sitio 3', geom: poligono(...Object.values(desplazar(-0.0004, -0.0011)), 60, 7) },
  ],
  [P(2)]: [{ tipo: 'finca', nombre: 'El Porvenir', geom: poligono(c2.lat, c2.lon, 260, 10) }],
  [P(3)]: [], [P(5)]: [], [P(6)]: [],
  [P(4)]: [
    { tipo: 'finca', nombre: 'Villa Clara', geom: poligono(c4.lat, c4.lon, 200, 8) },
    { tipo: 'restauracion', nombre: 'Sitio 1', geom: poligono(c4.lat + 0.0005, c4.lon, 60, 6) },
  ],
}
const CAPAS = [
  { predio_id: P(2), clase: 'Ley del Árbol', nombre: 'LA-1', geom: poligono(c2.lat + 0.0010, c2.lon - 0.0006, 95, 9) },
  { predio_id: P(2), clase: 'Ley del Árbol', nombre: 'LA-2', geom: poligono(c2.lat - 0.0011, c2.lon + 0.0004, 80, 8) },
  { predio_id: P(2), clase: 'Mercado voluntario de carbono', nombre: 'MVC-1', geom: poligono(c2.lat + 0.0002, c2.lon + 0.0013, 70, 8) },
]

const filasZonas = (predioId) => (ZONAS[predioId] ?? []).map((z, i) => ({
  id: `00000000-0000-4000-c00${Object.keys(ZONAS).indexOf(predioId)}-0000000000${10 + i}`, nombre: z.nombre, tipo: z.tipo, estado: 'potencial',
  area_ha: area(z.geom), perimetro_m: null, propiedades: null, geojson: JSON.stringify(z.geom),
}))
const filasCapas = () => CAPAS.map((c, i) => ({
  id: `00000000-0000-4000-b000-0000000000${10 + i}`, predio_id: c.predio_id, capa: 'Elegibilidad (ejemplo)',
  clase: c.clase, nombre: c.nombre, area_ha: area(c.geom), geojson: JSON.stringify(c.geom),
}))

// ── Entrada con nombre + PIN (migration_campo_usuarios.sql) ─────────────────
const USUARIOS = [
  { id: '00000000-0000-4000-e000-000000000001', nombre: 'Ana Prueba', alias: ['Ana P.'], pin: null },
  { id: '00000000-0000-4000-e000-000000000002', nombre: 'Otra Persona', alias: [], pin: '1234' },
]
const TOMADOS = new Map([[P(4), { usuario_id: USUARIOS[1].id, nombre: USUARIOS[1].nombre, desde: new Date(Date.now() - 864e5).toISOString() }]])
function entrar({ p_usuario, p_pin, p_pin_nuevo }) {
  const u = USUARIOS.find(x => x.id === p_usuario)
  if (!u) return { ok: false, error: 'Esa persona ya no está en la lista.' }
  if (!/^\d{4}$/.test(p_pin ?? '')) return { ok: false, error: 'El PIN son 4 números.' }
  if (u.pin === null) { u.pin = p_pin; return { ok: true, id: u.id, nombre: u.nombre, alias: u.alias } }
  if (p_pin === '1111' && u.pin === '1234') {
    if (!p_pin_nuevo) return { ok: false, debe_cambiar: true }
    return { ok: true, id: u.id, nombre: u.nombre, alias: u.alias }
  }
  if (p_pin !== u.pin) return { ok: false, error: 'PIN incorrecto. Te quedan 4 intentos.' }
  return { ok: true, id: u.id, nombre: u.nombre, alias: u.alias }
}

// ── Formularios en memoria: lo que se sube queda y se puede volver a leer ───
const TABLAS = {
  familias: [{
    id: '00000000-0000-4000-d000-000000000001', local_id: 'ejemplo-enc-1', predio_id: P(1), created_by: 'Ana Prueba',
    created_at: '2026-11-20T15:00:00Z', updated_at: '2026-11-28T15:00:00Z', step_completed: 7, deleted_at: null, fecha_encuesta: '2026-11-20',
    sec_general: { encuestador: 'Ana Prueba', fecha_encuesta: '2026-11-20', autoriza_tratamiento_datos: true, tipo_encuestado: 'Propietario', estrato_paisaje: 'Tierra firme baja', anio_adquisicion: 2005, distancia_cabecera_km: 12, tipo_via: ['Destapada'], senal_telefonica: true },
    sec_vivienda: { estructura_vivienda: 'Madera', num_habitaciones: 3, personas_vivienda: 4 },
    sec_familia: { acceso_salud: true, regimen_salud: 'Subsidiado' }, sec_economia: { ha_total: 40 },
    sec_cultivos: [{ cultivo: 'Café', area_ha: '1', anio_siembra: '', densidad: '', rendimiento: '', destino: '' }],
    sec_ganaderia: { tiene_ganaderia: true, num_cabezas_ganado: 30 }, sec_tecnologia: {}, sec_bosque: {},
  }],
  evaluaciones_campo: [{
    id: '00000000-0000-4000-d000-000000000002', local_id: 'ejemplo-ev-1', predio_id: P(4), created_by: 'Otra Persona',
    created_at: '2026-11-21T15:00:00Z', updated_at: '2026-11-21T15:00:00Z', step_completed: 1, fecha_visita: '2026-11-21',
    seccion_1_data: { evaluador_1: 'Otra Persona', fecha_visita: '2026-11-21' }, seccion_2_data: { disposicion_propietario: 'Alta' },
    seccion_6_data: {}, zonas_data: [],
  }],
}
// Filtros de PostgREST que usa la app: eq., in.(…), is.null, not.is.null
function filtrar(filas, params) {
  return filas.filter(f => [...params].every(([k, v]) => {
    if (['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k)) return true
    if (v.startsWith('eq.')) return String(f[k]) === v.slice(3)
    if (v.startsWith('in.(')) return v.slice(4, -1).split(',').map(x => x.replace(/^"|"$/g, '')).includes(String(f[k]))
    if (v === 'is.null') return f[k] == null
    if (v === 'not.is.null') return f[k] != null
    return true
  }))
}
function tabla(nombre, req, url, body) {
  const filas = TABLAS[nombre]
  const datos = body ? JSON.parse(body) : {}
  if (req.method === 'GET') return filtrar(filas, url.searchParams)
  if (req.method === 'PATCH') {
    const afectadas = filtrar(filas, url.searchParams)
    for (const f of afectadas) Object.assign(f, datos)
    return afectadas
  }
  if (req.method === 'DELETE') { const fuera = filtrar(filas, url.searchParams); TABLAS[nombre] = filas.filter(f => !fuera.includes(f)); return fuera }
  // POST / upsert por local_id
  const lista = Array.isArray(datos) ? datos : [datos]
  return lista.map(d => {
    const ya = filas.find(f => f.local_id && f.local_id === d.local_id)
    if (ya) return Object.assign(ya, d)
    const nueva = { id: randomUUID(), created_at: new Date().toISOString(), deleted_at: null, ...d }
    filas.push(nueva)
    return nueva
  })
}

const cuerpo = (req) => new Promise(r => { let s = ''; req.on('data', d => s += d); req.on('end', () => r(s)) })
http.createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': req.headers.origin || '*',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || '*',
    'Access-Control-Allow-Methods': 'GET,HEAD,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Expose-Headers': 'Content-Range',
  }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const url = new URL(req.url, 'http://local')
  const body = await cuerpo(req)
  const json = (status, data) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)) }

  if (url.pathname === '/rest/v1/v_predios_campo') {
    const eq = url.searchParams.get('predio_id')
    const filas = eq?.startsWith('eq.') ? PREDIOS.filter(p => p.predio_id === eq.slice(3)) : PREDIOS
    if ((req.headers.accept || '').includes('vnd.pgrst.object')) return filas.length ? json(200, filas[0]) : json(406, { code: 'PGRST116' })
    return json(200, filas)
  }
  if (url.pathname === '/rest/v1/rpc/campo_usuarios_lista') return json(200, USUARIOS.map(({ id, nombre, pin }) => ({ id, nombre, tiene_pin: pin !== null })))
  if (url.pathname === '/rest/v1/rpc/campo_entrar') return json(200, entrar(JSON.parse(body || '{}')))
  const t = url.pathname.match(/^\/rest\/v1\/(familias|evaluaciones_campo)$/)
  if (t) {
    const r = tabla(t[1], req, url, body)
    if ((req.headers.accept || '').includes('vnd.pgrst.object')) return r.length ? json(200, r[0]) : json(406, { code: 'PGRST116', message: 'no rows' })
    return json(req.method === 'POST' ? 201 : 200, r)
  }
  // Predios tomados (2026-12-10): el predio 4 lo tiene «Otra Persona» desde hace un día.
  if (url.pathname === '/rest/v1/rpc/campo_predios_tomados') return json(200, [...TOMADOS.entries()].map(([predio_id, t]) => ({ predio_id, ...t })))
  if (url.pathname === '/rest/v1/rpc/campo_tomar_predio' || url.pathname === '/rest/v1/rpc/campo_soltar_predio') {
    const { p_predio, p_usuario } = JSON.parse(body || '{}')
    const u = USUARIOS.find(x => x.id === p_usuario)
    if (url.pathname.endsWith('soltar_predio')) {
      const era = TOMADOS.get(p_predio)?.usuario_id === p_usuario
      if (era) TOMADOS.delete(p_predio)
      return json(200, era)
    }
    const antes = TOMADOS.get(p_predio)
    TOMADOS.set(p_predio, { usuario_id: p_usuario, nombre: u?.nombre ?? '?', desde: new Date().toISOString() })
    return json(200, { ok: true, antes: antes && antes.usuario_id !== p_usuario ? { nombre: antes.nombre, desde: antes.desde } : null })
  }
  if (url.pathname === '/rest/v1/rpc/zonas_de_predio') return json(200, filasZonas(JSON.parse(body || '{}').p_predio_id))
  if (url.pathname === '/rest/v1/rpc/capas_apoyo_campo') return json(200, filasCapas())
  if (/^\/rest\/v1\/rpc\/revisar_zona(_campo)?$/.test(url.pathname)) return json(200, randomUUID())
  if (req.method === 'GET' || req.method === 'HEAD') return json(200, [])
  // Escrituras de formularios: «ok» con lo enviado y un id, como respondería Supabase.
  let enviado = {}
  try { enviado = JSON.parse(body || '{}') } catch { /* cuerpo vacío */ }
  const conId = (o) => ({ ...o, id: o.id ?? randomUUID() })
  return json(201, Array.isArray(enviado) ? enviado.map(conId) : [conId(enviado)])
}).listen(PUERTO_API, () => console.log(`[manual] Supabase de ejemplo en http://localhost:${PUERTO_API}`))

const vite = spawn(process.execPath, [path.join(APP, 'node_modules/vite/bin/vite.js'), '--port', String(PUERTO_APP), '--strictPort'], {
  cwd: APP, stdio: 'inherit',
  env: { ...process.env, VITE_SUPABASE_URL: `http://localhost:${PUERTO_API}`, VITE_SUPABASE_ANON_KEY: 'clave-de-ejemplo' },
})
const salir = () => { vite.kill(); process.exit(0) }
process.on('SIGTERM', salir)
process.on('SIGINT', salir)
process.on('exit', () => vite.kill())
