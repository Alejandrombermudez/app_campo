// Capturas del manual de usuario de App Campo.
// Requiere el servidor de ejemplo RECIÉN arrancado (node manual/servidor_manual.mjs → app en :5190):
// «Ana Prueba» tiene que llegar sin PIN para fotografiar la primera entrada.
// Todos los predios y personas que aparecen son INVENTADOS.
// Usa el Chrome instalado (puppeteer-core, sin descargar Chromium).
import puppeteer from 'puppeteer-core'
import { setTimeout as sleep } from 'node:timers/promises'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { FINCA_1, FINCA_2 } from './centro.mjs'

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const BASE = 'http://localhost:5190'
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'img')
mkdirSync(OUT, { recursive: true })
for (const f of readdirSync(OUT)) if (f.endsWith('.jpg')) rmSync(path.join(OUT, f))
const log = (...a) => console.log('[capturas]', ...a)

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--hide-scrollbars', '--lang=es-CO'] })
await browser.defaultBrowserContext().overridePermissions(BASE, ['geolocation'])
const page = await browser.newPage()
await page.setUserAgent('Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36')
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: false })
const gps = (f, dLat = 0, dLon = 0) => page.setGeolocation({ latitude: f.lat + dLat, longitude: f.lon + dLon, accuracy: 6 })
await gps(FINCA_1, 0.0002, 0.0001)   // al lado del Sitio 1 de «La Esperanza»
page.on('dialog', d => d.accept())   // «Lo tiene…», «¿Empezar de nuevo?» y similares

const shot = async (nombre) => { await sleep(600); await page.screenshot({ path: path.join(OUT, `${nombre}.jpg`), type: 'jpeg', quality: 84 }); log('guardada', nombre) }
const esperaTexto = (t, ms = 15000) => page.waitForFunction(x => document.body.innerText.includes(x), { timeout: ms }, t)
/** Toca el elemento más pequeño cuyo texto (o aria-label) empieza con `texto`. */
async function clic(texto, { exacto = false } = {}) {
  const ok = await page.evaluate((texto, exacto) => {
    const candidatos = [...document.querySelectorAll('button, a, label, [role=button], [role=tab], div, span')].filter(e => {
      const t = (e.innerText || e.getAttribute('aria-label') || '').trim()
      return exacto ? t === texto : t.startsWith(texto)
    })
    // el más interno: el que no contiene a otro candidato
    const el = candidatos.find(c => !candidatos.some(o => o !== c && c.contains(o)))
    if (!el) return false
    const boton = el.closest('button, a, label, [role=button]') ?? el
    boton.scrollIntoView({ block: 'center' }); boton.click(); return true
  }, texto, exacto)
  if (!ok) throw new Error(`No encontré «${texto}»`)
  await sleep(800)
}
const clicAria = async (aria) => { await page.click(`[aria-label="${aria}"]`); await sleep(800) }
async function esperaMapa() {
  await page.waitForSelector('.leaflet-tile-loaded', { timeout: 30000 }).catch(() => {})
  await sleep(3000)
}
const arriba = () => page.evaluate(() => window.scrollTo(0, 0))
async function escribir(selector, texto, indice = 0) {
  const els = await page.$$(selector)
  await els[indice].click({ clickCount: 3 }); await els[indice].type(texto)
}
const irA = async (ruta, texto) => { await page.goto(BASE + ruta, { waitUntil: 'networkidle2' }); if (texto) await esperaTexto(texto); await sleep(800) }

// ── 1. Entrar: nombre y PIN ─────────────────────────────────────────────────
await page.goto(BASE, { waitUntil: 'networkidle2' })
await page.evaluate(async () => {
  localStorage.clear()
  await new Promise(r => { const q = indexedDB.deleteDatabase('AECampoDB'); q.onsuccess = q.onerror = q.onblocked = r })
})
await page.reload({ waitUntil: 'networkidle2' })
await esperaTexto('Quién eres')
await shot('01-entrada')
await clic('Ana Prueba', { exacto: true })
await esperaTexto('Crea tu PIN')
await escribir('input[type=password]', '2468', 0)
await escribir('input[type=password]', '2468', 1)
await shot('02-crear-pin')
await clic('Guardar mi PIN y entrar')

// ── 2. Inicio y listas ──────────────────────────────────────────────────────
await esperaTexto('Mis respuestas')
await sleep(2500)   // la lista se descarga al entrar con señal
await page.evaluate(() => localStorage.setItem('ae_install_dismissed', '1'))
await page.reload({ waitUntil: 'networkidle2' })
await esperaTexto('Mis respuestas')
await sleep(1500)
await shot('03-inicio')
await clic('Priorizados para Ley del Árbol')
await esperaTexto('Villa Clara')
await sleep(1200)
await shot('04-priorizados')

// ── 3. Ficha del predio y «Descargar para trabajar» ────────────────────────
await clic('La Esperanza', { exacto: true })
await esperaTexto('Descargar para trabajar')
await sleep(1500)
await shot('05-predio')
await clic('Descargar para trabajar')
await esperaTexto('se puede trabajar sin señal', 20000)
await arriba()
await shot('06-predio-descargado')

// Villa Clara: la tiene otra persona
await irA('/predios/priorizados', 'Villa Clara')
await clic('Villa Clara', { exacto: true })
await esperaTexto('Lo tiene', 20000)
await sleep(1200)
await shot('07-predio-tomado')

// ── 4. Mapa: predio con propuesta del SIG ──────────────────────────────────
await irA('/predios/priorizados', 'La Esperanza')
await clic('La Esperanza', { exacto: true })
await esperaTexto('Mapa del predio')
await clic('Mapa del predio')
await esperaMapa()
await shot('08-sig-sitios')
await clic('Sitio 1', { exacto: true })
await clic('Ley del Árbol', { exacto: true })
await shot('09-sig-sitio')
await clic('Confirmar', { exacto: true })
await sleep(800)
await shot('10-sig-confirmado')
// caracterización biofísica del sitio confirmado
await clic('Caracterización biofísica')
await esperaTexto('caracterización biofísica')
await sleep(1200)
// que se vean los botones de foto (cámara y galería)
await page.evaluate(() => [...document.querySelectorAll('button')].find(b => b.innerText.trim() === 'Galería')?.scrollIntoView({ block: 'center' }))
await shot('11-caracterizacion')
await clic('Volver al mapa')
await esperaMapa()
// rechazar con motivo
await clic('Sitio 3', { exacto: true })
await clic('Rechazar', { exacto: true })
await page.type('textarea[placeholder^="Ej: es humedal"]', 'Es humedal: se encharca todo el invierno.')
await shot('12-sig-rechazar')
await page.evaluate(() => [...document.querySelectorAll("button")].filter(b => b.innerText.trim() === "Volver").pop()?.click()); await sleep(600)
await clicAria('Cerrar').catch(() => {})
// corregir el límite de un sitio
await clic('Sitio 2', { exacto: true })
await clic('Corregir límite')
await sleep(1200)
await shot('13-sig-corregir')
await clic('Cancelar').catch(() => {})
await clicAria('Cerrar').catch(() => {})
await clic('Límite del predio')
await sleep(1200)
await shot('14-sig-limite')

// ── 5. Predio «campo primero» con capa de apoyo ─────────────────────────────
await gps(FINCA_2, -0.0003, 0.0002)   // parada dentro de «El Porvenir»
await irA('/predios/priorizados', 'El Porvenir')
await clic('El Porvenir', { exacto: true })
await esperaTexto('Mapa del predio')
await sleep(1200)
await shot('15-campo-primero-predio')
await clic('Mapa del predio')
await esperaMapa()
await clic('Sitios de siembra').catch(() => {})
await sleep(1000)
await shot('16-campo-primero-mapa')
// tocar un área de la capa de apoyo: se prueban los polígonos del mapa hasta que abra su panel
const paths = await page.$$('.leaflet-overlay-pane path.leaflet-interactive')
for (const pth of paths) {
  const caja = await pth.boundingBox()
  if (!caja || caja.width < 20) continue
  await page.mouse.click(caja.x + caja.width / 2, caja.y + caja.height / 2)
  await sleep(700)
  if (await page.evaluate(() => document.body.innerText.includes('Usar como sitio'))) break
}
await shot('17-capa-apoyo')
await clicAria('Cerrar').catch(() => {})
// dibujar un sitio en el mapa
await clicAria('Dibujar un sitio nuevo')
const mapa = await page.$('.leaflet-container')
const caja = await mapa.boundingBox()
const cx = caja.x + caja.width / 2, cy = caja.y + caja.height * 0.40
const vertices = [[-55, -40], [35, -55], [60, 20], [-10, 55], [-60, 15]]
for (const [dx, dy] of vertices) { await page.mouse.click(cx + dx, cy + dy); await sleep(350) }
await sleep(400)
await shot('18-dibujando')
await page.mouse.click(cx + vertices[0][0], cy + vertices[0][1])
await sleep(1500)
await shot('19-sitio-dibujado')
await clicAria('Cerrar').catch(() => {})
// trazar caminando
await clicAria('Trazar caminando con el GPS')
await sleep(1200)
await clic('Marcar punto')
await gps(FINCA_2, -0.0001, 0.0004); await sleep(1500)
await clic('Marcar punto')
await sleep(600)
await shot('20-trazar-caminando')
await clicAria('Descartar el trazado').catch(() => {})

// ── 6. Formularios ──────────────────────────────────────────────────────────
await irA('/predios/priorizados', 'La Esperanza')
await clic('La Esperanza', { exacto: true })
await esperaTexto('Evaluación de campo')
await clic('Evaluación de campo')
await sleep(2000)
await shot('21-evaluacion')
// la encuesta, desde un predio donde todavía no hay ninguna (así abre en la primera sección)
await irA('/predios/otros', 'Los Naranjos')
await clic('Los Naranjos', { exacto: true })
await esperaTexto('Encuesta socioeconómica')
await clic('Encuesta socioeconómica')
await sleep(2000)
await shot('22-encuesta')

// ── 7. Mis respuestas y Sincronizar ─────────────────────────────────────────
await irA('/mis-respuestas', 'La Esperanza')
await sleep(1200)
await shot('23-mis-respuestas')
await irA('/sincronizar', 'La Esperanza')
await clic('La Esperanza', { exacto: true })
await sleep(500)
await shot('24-sincronizar')

// ── 8. Práctica ─────────────────────────────────────────────────────────────
// La práctica se arma alrededor del primer GPS que recibe: el de la persona.
await gps(FINCA_1, 0.0003, -0.0002)
await irA('/practica', 'Verificar al SIG')
await sleep(1000)
await shot('25-practica')
await clic('Práctica · Verificar al SIG')
await esperaTexto('Mapa del predio')
await clic('Mapa del predio')
await esperaMapa()
await sleep(1500)
await shot('26-practica-sig')

// ── 9. Sin señal ────────────────────────────────────────────────────────────
await irA('/', 'Mis respuestas')
await page.setOfflineMode(true)
await page.evaluate(() => window.dispatchEvent(new Event('offline')))
await sleep(1500)
await shot('27-sin-senal')
await page.setOfflineMode(false)

await browser.close()
log('listo')
