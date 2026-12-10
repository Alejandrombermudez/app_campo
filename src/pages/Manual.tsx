import { Download } from 'lucide-react'
import { Pantalla } from '../components/ui/Simple'

/**
 * Manual de uso (2026-12-10). Las páginas son imágenes que genera
 * `manual/build_manual.py` en `src/assets/manual/`: van dentro de la app (el service
 * worker las guarda) y se ven sin señal. Un PDF abierto desde la app instalada en Android
 * se va a descargar en vez de mostrarse; por eso el PDF queda solo como descarga.
 */
const PAGINAS = Object.entries(
  import.meta.glob<string>('../assets/manual/pagina-*.webp', { eager: true, query: '?url', import: 'default' }),
).sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url)

export function ManualPage() {
  return (
    <Pantalla titulo="Manual de uso" subtitulo={`${PAGINAS.length} páginas · se ve sin señal`}>
      <p className="text-[13px] text-gray-600 px-1">
        Separa dos dedos sobre la página para agrandarla.
      </p>
      {PAGINAS.map((url, i) => (
        <img key={url} src={url} alt={`Página ${i + 1} del manual`} loading={i < 2 ? 'eager' : 'lazy'}
          className="w-full bg-white border border-gray-200 rounded-2xl shadow-sm" />
      ))}
      <a href="/descargas/Manual_App_Campo.pdf" download="Manual_App_Campo.pdf"
        className="boton boton-vidrio w-full">
        <Download size={18} /> Descargar el PDF (necesita señal)
      </a>
    </Pantalla>
  )
}
