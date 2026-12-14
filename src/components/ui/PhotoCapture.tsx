import { useEffect, useRef, useState } from 'react'
import { Camera, X, Eye, Loader2, ImageIcon } from 'lucide-react'
import { db } from '../../db/schema'

interface PhotoCaptureProps {
  fieldKey: string
  localEvaluacionId: string
  currentPhotoId: number | null
  /** La foto en la nube, si ya subió (`foto_*_url`). Se muestra cuando el celular no tiene la suya. */
  urlNube?: string | null
  onCapture: (photoId: number) => void
  onRemove: () => void
  referenceImage?: string   // path relativo a /ref-images/
  referenceLabel?: string
}

// Compresión máxima: redimensiona a max 800px y calidad JPEG 0.45
// Reduce fotos de ~5 MB a ~40-80 KB — suficiente para campo
async function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      URL.revokeObjectURL(url)
      const MAX = 800
      let { width, height } = img
      if (width > MAX || height > MAX) {
        const ratio = Math.min(MAX / width, MAX / height)
        width  = Math.round(width  * ratio)
        height = Math.round(height * ratio)
      }
      const canvas = document.createElement('canvas')
      canvas.width  = width
      canvas.height = height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(img, 0, 0, width, height)
      canvas.toBlob(blob => resolve(blob ?? file), 'image/jpeg', 0.45)
    }
    img.src = url
  })
}

/** La foto que se muestra: la del celular (y si ya subió) o la de la nube. */
type Mostrada = { src: string; origen: 'celular'; subida: boolean } | { src: string; origen: 'nube' }

export function PhotoCapture({
  fieldKey, localEvaluacionId, currentPhotoId, urlNube,
  onCapture, onRemove, referenceImage, referenceLabel,
}: PhotoCaptureProps) {
  // Dos entradas: con `capture` Android abre la cámara directo y no deja escoger una foto
  // ya tomada; sin `capture` abre la galería (o el selector de archivos).
  const camaraRef  = useRef<HTMLInputElement>(null)
  const galeriaRef = useRef<HTMLInputElement>(null)
  const [mostrada, setMostrada] = useState<Mostrada | null>(null)
  const [loading, setLoading] = useState(false)
  const [showRef, setShowRef] = useState(false)
  const [confirmar, setConfirmar] = useState(false)

  // Qué foto mostrar. Hasta el 2026-12-14 solo se buscaba por `currentPhotoId`, y al
  // sincronizar la evaluación ese id se vuelve URL: la foto seguía en el celular pero
  // el formulario volvía a «Tomar foto». Ahora, si no hay id, se busca la última foto
  // de este campo en el celular (por su nombre, como al subir: lib/fotos.ts) y si
  // tampoco hay, la de la nube.
  useEffect(() => {
    let vigente = true
    let objeto: string | null = null
    ;(async () => {
      const porId = currentPhotoId ? await db.photos.get(currentPhotoId) : undefined
      const delCampo = porId ?? (await db.photos.where('local_evaluacion_id').equals(localEvaluacionId).toArray())
        .filter(p => p.field_key === fieldKey)
        .sort((a, b) => (b.id ?? 0) - (a.id ?? 0))[0]
      if (!vigente) return
      if (delCampo) {
        objeto = URL.createObjectURL(delCampo.blob)
        setMostrada({ src: objeto, origen: 'celular', subida: delCampo.sync_status === 'synced' })
      } else if (urlNube) {
        setMostrada({ src: urlNube, origen: 'nube' })
      } else {
        setMostrada(null)
      }
    })()
    return () => { vigente = false; if (objeto) URL.revokeObjectURL(objeto) }
  }, [currentPhotoId, fieldKey, localEvaluacionId, urlNube])

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setLoading(true)
    try {
      const blob = await compressImage(file)
      const id = await db.photos.add({
        local_evaluacion_id: localEvaluacionId,
        field_key: fieldKey,
        blob,
        mime_type: 'image/jpeg',
        filename: `${fieldKey}.jpg`,
        uploaded_url: null,
        sync_status: 'pending',
      })
      setMostrada({ src: URL.createObjectURL(blob), origen: 'celular', subida: false })
      onCapture(id as number)
    } finally {
      setLoading(false)
      if (camaraRef.current) camaraRef.current.value = ''
      if (galeriaRef.current) galeriaRef.current.value = ''
    }
  }

  async function handleRemove() {
    setConfirmar(false)
    setMostrada(null)
    // Fuera también del celular, todas las de este campo: al sincronizar, la URL se
    // busca por el nombre del campo (lib/fotos.ts) y una foto quitada no debe volver
    // a pegarse a la zona ni a aparecer aquí.
    const delCampo = await db.photos.where('local_evaluacion_id').equals(localEvaluacionId).toArray()
    await db.photos.bulkDelete(delCampo.filter(p => p.field_key === fieldKey).map(p => p.id!)).catch(() => {})
    onRemove()
  }

  const botones = (
    <div className="grid grid-cols-2 gap-2">
      <button
        type="button"
        onClick={() => camaraRef.current?.click()}
        className="border-2 border-dashed border-gray-300 rounded-lg py-5 flex flex-col items-center gap-1.5 text-gray-600 hover:border-bosque hover:text-bosque transition-colors"
      >
        <Camera size={22} />
        <span className="text-sm">{mostrada ? 'Tomar otra' : 'Tomar foto'}</span>
      </button>
      <button
        type="button"
        onClick={() => galeriaRef.current?.click()}
        className="border-2 border-dashed border-gray-300 rounded-lg py-5 flex flex-col items-center gap-1.5 text-gray-600 hover:border-bosque hover:text-bosque transition-colors"
      >
        <ImageIcon size={22} />
        <span className="text-sm">Galería</span>
      </button>
    </div>
  )

  return (
    <div className="space-y-2">
      {loading ? (
        <div className="w-full border-2 border-dashed border-gray-300 rounded-lg py-6 flex flex-col items-center gap-2 text-gray-500">
          <Loader2 size={24} className="animate-spin" />
          <span className="text-sm">Procesando…</span>
        </div>
      ) : mostrada?.origen === 'celular' ? (
        <div className="space-y-1">
          <div className="relative">
            <img src={mostrada.src} alt="foto" className="w-full rounded-lg object-cover max-h-48" />
            <button
              type="button"
              onClick={() => setConfirmar(true)}
              aria-label="Eliminar foto"
              className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1"
            >
              <X size={14} />
            </button>
          </div>
          <p className="text-xs text-gray-500">{mostrada.subida ? 'Subida a la nube' : 'Guardada en el celular · falta sincronizar'}</p>
        </div>
      ) : mostrada?.origen === 'nube' ? (
        // La de la nube no se quita desde aquí: se reemplaza tomando otra.
        <div className="space-y-2">
          <img src={mostrada.src} alt="foto" className="w-full rounded-lg object-cover max-h-48" />
          <p className="text-xs text-gray-500">Subida a la nube (desde otro celular o antes de descargar)</p>
          {botones}
        </div>
      ) : botones}

      {/* Quitar una foto pide confirmación (2026-12-14): sin subir, no se recupera. */}
      {confirmar && mostrada?.origen === 'celular' && (
        <div className="fixed inset-0 z-[2000] bg-black/50 flex items-center justify-center p-4" onClick={() => setConfirmar(false)}>
          <div role="alertdialog" aria-modal="true" className="bg-white w-full max-w-sm rounded-3xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="space-y-1.5">
              <p className="text-base font-bold text-gray-900">¿Eliminar esta foto?</p>
              <p className="text-sm text-gray-600">
                {mostrada.subida
                  ? 'Se borra de este celular. La copia que ya subió a la nube se conserva.'
                  : 'Todavía no se ha subido: si la eliminas, se pierde y no se puede recuperar.'}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmar(false)}
                className="rounded-xl border border-gray-300 bg-white py-3 text-sm font-semibold text-gray-800">
                Cancelar
              </button>
              <button type="button" onClick={handleRemove}
                className="rounded-xl bg-red-600 py-3 text-sm font-semibold text-white">
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}

      <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
      <input ref={galeriaRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />

      {referenceImage && (
        <>
          <button
            type="button"
            onClick={() => setShowRef(true)}
            className="flex items-center gap-1 text-xs text-bosque underline"
          >
            <Eye size={13} /> {referenceLabel ?? 'Ver imagen de referencia'}
          </button>

          {showRef && (
            <div
              className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
              onClick={() => setShowRef(false)}
            >
              <div className="relative max-w-sm w-full" onClick={e => e.stopPropagation()}>
                <button
                  onClick={() => setShowRef(false)}
                  className="absolute -top-3 -right-3 bg-white rounded-full p-1 shadow"
                >
                  <X size={16} />
                </button>
                <img
                  src={referenceImage}
                  alt={referenceLabel}
                  className="w-full rounded-xl shadow-xl"
                />
                {referenceLabel && (
                  <p className="text-white text-center text-sm mt-2">{referenceLabel}</p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
