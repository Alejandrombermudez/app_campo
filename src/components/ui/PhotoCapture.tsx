import { useEffect, useRef, useState } from 'react'
import { Camera, X, Eye, Loader2, ImageIcon } from 'lucide-react'
import { db } from '../../db/schema'

interface PhotoCaptureProps {
  fieldKey: string
  localEvaluacionId: string
  currentPhotoId: number | null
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

export function PhotoCapture({
  fieldKey, localEvaluacionId, currentPhotoId,
  onCapture, onRemove, referenceImage, referenceLabel,
}: PhotoCaptureProps) {
  // Dos entradas: con `capture` Android abre la cámara directo y no deja escoger una foto
  // ya tomada; sin `capture` abre la galería (o el selector de archivos).
  const camaraRef  = useRef<HTMLInputElement>(null)
  const galeriaRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [showRef, setShowRef] = useState(false)

  // Cargar preview si ya existe foto
  useEffect(() => {
    if (!currentPhotoId) { setPreview(null); return }
    db.photos.get(currentPhotoId).then(p => {
      if (p) setPreview(URL.createObjectURL(p.blob))
    })
  }, [currentPhotoId])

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
      setPreview(URL.createObjectURL(blob))
      onCapture(id as number)
    } finally {
      setLoading(false)
      if (camaraRef.current) camaraRef.current.value = ''
      if (galeriaRef.current) galeriaRef.current.value = ''
    }
  }

  function handleRemove() {
    setPreview(null)
    // Fuera también del celular: al sincronizar, la URL de cada campo se busca por su
    // nombre (lib/fotos.ts) y una foto quitada no debe volver a pegarse a la zona.
    if (currentPhotoId) db.photos.delete(currentPhotoId).catch(() => {})
    onRemove()
  }

  return (
    <div className="space-y-2">
      {preview ? (
        <div className="relative">
          <img src={preview} alt="foto" className="w-full rounded-lg object-cover max-h-48" />
          <button
            type="button"
            onClick={handleRemove}
            className="absolute top-2 right-2 bg-red-500 text-white rounded-full p-1"
          >
            <X size={14} />
          </button>
        </div>
      ) : (
        loading ? (
          <div className="w-full border-2 border-dashed border-gray-300 rounded-lg py-6 flex flex-col items-center gap-2 text-gray-500">
            <Loader2 size={24} className="animate-spin" />
            <span className="text-sm">Procesando…</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => camaraRef.current?.click()}
              className="border-2 border-dashed border-gray-300 rounded-lg py-5 flex flex-col items-center gap-1.5 text-gray-600 hover:border-bosque hover:text-bosque transition-colors"
            >
              <Camera size={22} />
              <span className="text-sm">Tomar foto</span>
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
