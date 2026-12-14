import { RadioGrp } from '../../components/ui/RadioGrp'
import { YesNo } from '../../components/ui/YesNo'
import { PhotoCapture } from '../../components/ui/PhotoCapture'
import type { SeccionCobertura } from '../../types/evaluacion'

interface Props {
  zona: number
  /** Sin él (módulo viejo `Predio`, que no sube esta foto) no se ofrece la foto de especies. */
  localEvaluacionId?: string
  /** Prefijo de las fotos (prefijoFotos de types/evaluacion). Sin él: `zona_<número>`, como antes. */
  fotoPrefijo?: string
  data: Partial<SeccionCobertura>
  onChange: (d: Partial<SeccionCobertura>) => void
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-gray-700">{label}</label>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
      {children}
    </div>
  )
}

const COBERTURA_BASE = ['Rastrojo bajo', 'Rastrojo alto', 'Pastizal', 'Bosque secundario', 'Bosque ripario', 'Mixto']

export function Step03({ zona, localEvaluacionId, fotoPrefijo, data, onChange }: Props) {
  const pf = fotoPrefijo ?? `zona_${zona}`
  const set = (k: keyof SeccionCobertura, v: unknown) => onChange({ ...data, [k]: v })

  // Detectar si la cobertura dominante es un valor "Otro"
  const coberturaEsBase = COBERTURA_BASE.includes(data.cobertura_dominante ?? '')
  const otroCobertura   = coberturaEsBase ? '' : (data.cobertura_dominante ?? '')

  return (
    <div className="space-y-5">
      <h2 className="text-base font-semibold text-bosque">§3 Cobertura Vegetal — Sitio {zona}</h2>

      {/* 1. Cobertura dominante */}
      <Field label="Cobertura dominante">
        <RadioGrp
          opts={COBERTURA_BASE}
          val={coberturaEsBase ? (data.cobertura_dominante ?? '') : ''}
          onChange={v => set('cobertura_dominante', v)}
          cols={2}
        />
        <input
          type="text"
          placeholder="Otro: especificar…"
          value={otroCobertura}
          onChange={e => set('cobertura_dominante', e.target.value)}
          className="mt-2"
        />
      </Field>

      {/* 2. % cobertura boscosa */}
      <Field label="% cobertura boscosa estimada">
        <RadioGrp
          opts={['< 10%', '10–30%', '30–60%', '60–80%', '> 80%']}
          val={data.pct_cobertura_boscosa ?? ''}
          onChange={v => set('pct_cobertura_boscosa', v)}
          cols={3}
        />
      </Field>

      {/* 3. Densidad del rastrojo */}
      <Field label="Densidad del rastrojo">
        <RadioGrp
          opts={['Denso', 'Moderado', 'Escaso']}
          val={data.densidad_rastrojo ?? ''}
          onChange={v => set('densidad_rastrojo', v)}
          cols={3}
        />
      </Field>

      {/* 4. Especies arbóreas */}
      <Field label="Especies arbóreas/arbustivas dominantes + alturas">
        <textarea
          rows={3}
          placeholder="Ej: Cecropia sp. ~8m, Heliconia sp. ~3m…"
          value={data.especies_arboreas_alturas ?? ''}
          onChange={e => set('especies_arboreas_alturas', e.target.value)}
        />
      </Field>

      {/* Foto opcional para identificar especies (Corpoamazonia P11) */}
      {localEvaluacionId && (
        <div className="bg-gray-50 rounded-xl p-3 space-y-2 border border-gray-100">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Foto — Especies (opcional)</p>
          <PhotoCapture
            fieldKey={`${pf}_especies`}
            localEvaluacionId={localEvaluacionId}
            currentPhotoId={data.foto_especies_id ?? null}
            urlNube={data.foto_especies_url}
            onCapture={id => set('foto_especies_id', id)}
            onRemove={() => set('foto_especies_id', null)}
          />
        </div>
      )}

      {/* 5. Regeneración natural */}
      <Field label="Regeneración natural activa (plántulas/brinzales)">
        <RadioGrp
          opts={['Abundante', 'Moderada', 'Escasa']}
          val={data.regeneracion_natural ?? ''}
          onChange={v => set('regeneracion_natural', v)}
          cols={3}
        />
      </Field>

      <Field label="Especies en la regeneración natural" hint="Las que se reconozcan entre plántulas y brinzales">
        <textarea
          rows={2}
          placeholder="Ej: Guarumo, Yarumo, Balso…"
          value={data.especies_regeneracion ?? ''}
          onChange={e => set('especies_regeneracion', e.target.value)}
        />
      </Field>

      {/* 6. Defaunación */}
      <Field label="Señales de defaunación (ausencia de dispersores)">
        <RadioGrp
          opts={['Sin indicios', 'Posible', 'Evidente']}
          val={data.defaunacion ?? ''}
          onChange={v => set('defaunacion', v)}
          cols={3}
        />
      </Field>
      <div className="space-y-1">
        <label className="block text-xs text-gray-500">Observaciones sobre defaunación</label>
        <textarea
          rows={2}
          placeholder="Describir indicios observados…"
          value={data.presion_fauna_ganado ?? ''}
          onChange={e => set('presion_fauna_ganado', e.target.value)}
        />
      </div>

      {/* 7. Aislamiento (antes «protección individual de plántulas», que no se entendía) */}
      <Field label="¿Hay que aislar el sitio con cerca para protegerlo del ganado?">
        <RadioGrp
          opts={['Sí, todo el sitio', 'Sí, una parte', 'No hace falta']}
          val={data.requiere_aislamiento ?? ''}
          onChange={v => set('requiere_aislamiento', v)}
          cols={3}
        />
      </Field>

      {/* Cerca existente (Corpoamazonia P20) */}
      <Field label="¿Hay cerca en el sitio?">
        <YesNo val={data.hay_cerca ?? null} onChange={v => set('hay_cerca', v)} />
      </Field>
      {data.hay_cerca && (
        <Field label="Estado de la cerca">
          <RadioGrp
            opts={['Buena', 'Regular', 'Mala']}
            val={data.estado_cerca ?? ''}
            onChange={v => set('estado_cerca', v)}
            cols={3}
          />
        </Field>
      )}
      <Field label="Tipo de cerca recomendada">
        <RadioGrp
          opts={['Púas', 'Eléctrica']}
          val={data.tipo_cerca_recomendada ?? ''}
          onChange={v => set('tipo_cerca_recomendada', v)}
          cols={2}
        />
      </Field>

      {/* Conectividad (Corpoamazonia P12) */}
      <Field label="Distancia al bosque más cercano (m)">
        <input
          type="number"
          min={0}
          placeholder="metros"
          value={data.distancia_bosque_m ?? ''}
          onChange={e => set('distancia_bosque_m', e.target.value ? parseFloat(e.target.value) : null)}
          className="w-40"
        />
      </Field>
      <Field label="¿Colinda con bosque o ronda hídrica?">
        <YesNo val={data.colinda_bosque_ronda ?? null} onChange={v => set('colinda_bosque_ronda', v)} />
      </Field>
      <Field label="¿Conecta dos fragmentos de bosque?">
        <YesNo val={data.conecta_fragmentos ?? null} onChange={v => set('conecta_fragmentos', v)} />
      </Field>

      {/* Plagas (Corpoamazonia P22) */}
      <Field label="¿Hay hormiga arriera?">
        <RadioGrp
          opts={['No', 'Nidos', 'Caminos activos']}
          val={data.hormiga_arriera ?? ''}
          onChange={v => set('hormiga_arriera', v)}
          cols={3}
        />
      </Field>
      <Field label="Otras plagas observadas">
        <input
          type="text"
          placeholder="Si no hay, dejar en blanco"
          value={data.otras_plagas ?? ''}
          onChange={e => set('otras_plagas', e.target.value)}
        />
      </Field>
    </div>
  )
}
