import { useState } from 'react'
import { Download, RefreshCw, ArrowUpCircle } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useInstallPrompt } from '../../lib/useInstallPrompt'
import { InstallBanner } from './InstallBanner'

/**
 * Dos botones siempre a la mano, sin buscar en menús:
 *  · Instalar app: con el aviso nativo de Chrome si lo hay; si no, las instrucciones.
 *  · Actualizar: busca una versión nueva y, si hay, la pone al pulsar. La versión nueva
 *    NO se aplica sola (la persona decide cuándo recargar, para no cortar un formulario).
 */
export function AppAcciones() {
  const { isInstalled, canInstall, prompt } = useInstallPrompt()
  const [instrucciones, setInstrucciones] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [registro, setRegistro] = useState<ServiceWorkerRegistration | null>(null)

  const { needRefresh: [hayNueva], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, r) {
      if (!r) return
      setRegistro(r)
      // Mirar si hay versión nueva al abrir y cada hora mientras esté abierta
      setInterval(() => { if (navigator.onLine) r.update().catch(() => {}) }, 60 * 60 * 1000)
    },
  })

  async function buscar() {
    if (hayNueva) { await updateServiceWorker(true); return }
    if (!navigator.onLine) { setAviso('Sin señal: no se puede buscar. Hazlo cuando tengas internet.'); return }
    setBuscando(true); setAviso(null)
    try {
      await registro?.update()
      // si apareció una versión nueva, `hayNueva` cambia y el botón lo dice
      setTimeout(() => setAviso(h => h ?? 'Ya tienes la última versión.'), 1500)
    } catch {
      setAviso('No se pudo buscar. Intenta de nuevo con mejor señal.')
    } finally {
      setTimeout(() => setBuscando(false), 1500)
    }
  }

  async function instalar() {
    if (canInstall) await prompt?.()
    else setInstrucciones(v => !v)
  }

  // Sencillo (2026-12-03): el aviso de versión nueva cuando la hay; si no, dos
  // enlaces discretos. Sin botones grandes en el inicio.
  return (
    <div className="space-y-2.5">
      {hayNueva && (
        <div className="rounded-2xl bg-white border-2 border-ambar px-4 py-3 flex items-center gap-3">
          <ArrowUpCircle size={22} className="text-ambar-oscuro shrink-0" />
          <p className="flex-1 text-sm text-gray-900"><strong>Hay una versión nueva.</strong> Guarda lo que estés llenando y actualiza.</p>
          <button onClick={() => updateServiceWorker(true)} className="boton boton-ambar !min-h-11 !px-4 !text-sm">Actualizar</button>
        </div>
      )}

      <div className="flex items-center justify-center gap-6 text-sm text-gray-600">
        {!isInstalled && (
          <button onClick={instalar} className="flex items-center gap-1.5 py-2 underline underline-offset-4"><Download size={15} /> Instalar app</button>
        )}
        {!hayNueva && (
          <button onClick={buscar} disabled={buscando} className="flex items-center gap-1.5 py-2 underline underline-offset-4">
            <RefreshCw size={15} className={buscando ? 'animate-spin' : ''} />
            {buscando ? 'Buscando…' : 'Buscar actualización'}
          </button>
        )}
      </div>
      {aviso && !hayNueva && <p className="text-xs text-gray-600 text-center">{aviso}</p>}

      {instrucciones && !isInstalled && <div className="-mx-4"><InstallBanner forzar /></div>}
    </div>
  )
}
