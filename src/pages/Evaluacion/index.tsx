import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Save, CheckCircle, Satellite } from 'lucide-react'
import { db } from '../../db/schema'
import type {
  EvaluacionRecord, ZonaData,
  SeccionIdentificacion, SeccionCartografia,
  SeccionCobertura, SeccionSuelo, SeccionLogistica,
  SeccionRiesgos, SeccionFirmas,
} from '../../types/evaluacion'
import { reconciliarZonas, estadoCaracterizacion } from '../../types/evaluacion'
import { nombreProyecto } from '../../lib/proyectos'
import { zonasVigentes } from '../../lib/geo'
import { ProgressBar } from '../../components/ui/ProgressBar'
import { Step01 } from './Step01_Identificacion'
import { Step02 } from './Step02_CartografiaSocial'
import { Step03 } from './Step03_CoberturaVegetal'
import { Step04 } from './Step04_SueloTopografia'
import { Step05 } from './Step05_LogisticaAcceso'
import { Step06 } from './Step06_RiesgosRestricciones'
import { Step07 } from './Step07_Firmas'

// ─── Descriptor de paso ──────────────────────────────────────────────────────
interface StepDescriptor {
  id: string
  label: string
  zona?: number
}

/**
 * Pasos del formulario. Desde el 2026-10-21, en un predio la caracterización de
 * cada sitio (§3, §4, §5) se llena desde el editor SIG, con el sitio a la vista:
 * aquí queda un paso «Sitios» que dice cómo va cada uno y lleva al mapa. La
 * entrada vieja sin predio (/evaluacion/nueva) conserva los pasos por zona.
 */
function buildSteps(zonas: ZonaData[], conPredio: boolean): StepDescriptor[] {
  const steps: StepDescriptor[] = [
    { id: 'identificacion', label: '§1 Identificación' },
    { id: 'cartografia',    label: '§2 Cartografía Social' },
  ]
  if (conPredio) {
    steps.push({ id: 'sitios',  label: 'Sitios de siembra' })
    steps.push({ id: 'riesgos', label: '§6 Riesgos' })
    steps.push({ id: 'firmas',  label: 'Firmas' })
    return steps
  }
  zonas.forEach((zd, i) => {
    const z = i + 1
    const sufijo = zd.descartada ? ' (descartada en SIG)' : ''
    steps.push({ id: `cobertura_z${z}`, label: `§3 Cobertura — Zona ${z}${sufijo}`, zona: z })
    steps.push({ id: `suelo_z${z}`,     label: `§4 Suelo — Zona ${z}${sufijo}`,     zona: z })
    steps.push({ id: `logistica_z${z}`, label: `§5 Logística — Zona ${z}${sufijo}`, zona: z })
  })
  steps.push({ id: 'riesgos', label: '§6 Riesgos' })
  steps.push({ id: 'firmas',  label: 'Firmas' })
  return steps
}

// Entrada legacy sin familia (ruta /evaluacion/nueva): no hay predio de SIG
// que traer, se deja una zona placeholder (zona_id null).
function newEvaluacion(): EvaluacionRecord {
  return {
    local_id:       crypto.randomUUID(),
    supabase_id:    null,
    sync_status:    'pending',
    sync_error:     null,
    created_at:     new Date().toISOString(),
    updated_at:     new Date().toISOString(),
    step_completed: 0,
    created_by:     localStorage.getItem('ae_campo_user') ?? '',
    nombre_predio:  '',
    codigo_predio:  '',
    municipio:      '',
    fecha_visita:   '',
    num_zonas:      1,
    seccion_1:      { codigo_formato: 'AE-CAMPO-001', version: '1.0' },
    seccion_2:      {},
    zonas:          [{ zona_id: null, zona_numero: 1, area_ha_sig: null, cobertura: {}, suelo: {}, logistica: {} }],
    seccion_6:      {},
    seccion_7:      {},
  }
}

// ─── Componente principal ─────────────────────────────────────────────────────
export function EvaluacionPage() {
  const { id } = useParams<{ id?: string }>()
  const navigate = useNavigate()

  const [ev, setEv]           = useState<EvaluacionRecord>(newEvaluacion())
  const [stepIdx, setStepIdx] = useState(0)
  const [saving, setSaving]   = useState(false)
  const [done, setDone]       = useState(false)
  const [loaded, setLoaded]   = useState(false)

  // Cargar evaluación existente. Si viene de la familia (flujo SIG), se
  // reconcilia contra el estado vigente del SIG por si se entró directo
  // aquí (p.ej. desde una tarjeta de Home) sin pasar por FamiliaDetail,
  // que es donde normalmente ya se reconcilió al volver del módulo SIG.
  useEffect(() => {
    if (!id) { setLoaded(true); return }
    db.evaluaciones.where('local_id').equals(id).first().then(async found => {
      if (found) {
        let vigente = found
        if (found.familia_local_id) {
          const [familia, revisiones] = await Promise.all([
            db.familias.where('local_id').equals(found.familia_local_id).first(),
            db.revisiones.where('familia_local_id').equals(found.familia_local_id).toArray(),
          ])
          if (familia) {
            const zonasReconciliadas = reconciliarZonas(found.zonas, zonasVigentes(familia, revisiones))
            if (JSON.stringify(zonasReconciliadas) !== JSON.stringify(found.zonas)) {
              vigente = {
                ...found,
                zonas: zonasReconciliadas,
                num_zonas: zonasReconciliadas.length,
                updated_at: new Date().toISOString(),
              }
              await db.evaluaciones.put(vigente)
            }
          }
        }
        setEv(vigente)
        // Clamp: si el número de zonas bajó al reconciliar (zona descartada
        // sin datos), el paso guardado puede haber quedado fuera de rango.
        const totalVigente = buildSteps(vigente.zonas, !!vigente.familia_local_id).length
        setStepIdx(Math.min(vigente.step_completed ?? 0, totalVigente - 1))
      }
      setLoaded(true)
    })
  }, [id])

  const steps = buildSteps(ev.zonas, !!ev.familia_local_id)
  const total = steps.length
  const step  = steps[stepIdx]

  // ─── Actualizar sección 1 ──────────────────────────────────────────────────
  // Las zonas ya no se agregan/quitan aquí: las trajo el SIG al crear la
  // evaluación (ver FamiliaDetail.openCampo). §1 solo guarda metadatos de visita.
  function handleS1Change(s1: Partial<SeccionIdentificacion>) {
    setEv(prev => ({ ...prev, seccion_1: { ...prev.seccion_1, ...s1 } }))
  }

  // ─── Guardar paso y avanzar ───────────────────────────────────────────────
  // Todo guardado queda por subir (2026-12-03): antes solo el último paso marcaba
  // pendiente, y lo corregido en un paso del medio de una ya subida no subía nunca.
  async function saveAndNext() {
    setSaving(true)
    const updated: EvaluacionRecord = {
      ...ev,
      // Quien evalúa es quien entra al celular: no se teclea.
      seccion_1: { ...ev.seccion_1, evaluador_1: ev.seccion_1.evaluador_1 || ev.created_by },
      step_completed: Math.max(ev.step_completed, stepIdx),
      sync_status: 'pending', sync_error: null,
      updated_at: new Date().toISOString(),
    }

    try {
      if (updated.id) {
        await db.evaluaciones.put(updated)
      } else {
        const newId = await db.evaluaciones.add(updated)
        updated.id = newId
        setEv(updated)
      }

      if (stepIdx < total - 1) {
        setStepIdx(i => i + 1)
      } else {
        // Último paso → finalizar
        await db.evaluaciones.update(updated.id!, {
          step_completed: total - 1,
          sync_status:    'pending',
        })
        setDone(true)
      }
    } finally {
      setSaving(false)
    }
  }

  async function saveAndBack() {
    setSaving(true)
    try {
      if (ev.id) await db.evaluaciones.put({ ...ev, sync_status: 'pending', sync_error: null, updated_at: new Date().toISOString() })
      setStepIdx(i => Math.max(0, i - 1))
    } finally {
      setSaving(false)
    }
  }

  // ─── Actualizar zona específica ───────────────────────────────────────────
  function setZona(zonaNum: number, key: 'cobertura' | 'suelo' | 'logistica', val: unknown) {
    setEv(prev => ({
      ...prev,
      zonas: prev.zonas.map(z =>
        z.zona_numero === zonaNum ? { ...z, [key]: val } : z
      ),
    }))
  }

  if (!loaded) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bosque" />
    </div>
  )

  // Pantalla de finalización
  if (done) return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 gap-6">
      <CheckCircle size={64} className="text-bosque" />
      <h1 className="text-xl font-bold text-center text-bosque">¡Evaluación guardada!</h1>
      <p className="text-gray-600 text-center text-sm">
        Los datos se guardarán localmente y se sincronizarán con el servidor cuando haya internet.
      </p>
      <button
        onClick={() => navigate(ev.familia_local_id ? `/familia/${ev.familia_local_id}` : '/')}
        className="boton boton-bosque"
      >
        {ev.familia_local_id ? 'Volver a la familia' : 'Ir al inicio'}
      </button>
    </div>
  )

  const zona      = step.zona ?? 1
  const zonaData  = ev.zonas.find(z => z.zona_numero === zona)
    ?? { zona_id: null, zona_numero: zona, area_ha_sig: null, cobertura: {}, suelo: {}, logistica: {} }

  return (
    <div className="min-h-screen flex flex-col bg-transparent">
      {/* Header */}
      <header className="cabecera rounded-b-3xl px-3 pt-[max(env(safe-area-inset-top),0.75rem)] pb-4 flex items-center gap-3">
        <button onClick={() => navigate('/')} className="boton-mapa vidrio-oscuro !w-11 !h-11" aria-label="Volver">
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-xl leading-tight">Evaluación de campo</h1>
          <p className="text-xs opacity-80 truncate">
            {ev.nombre_predio || 'Nueva evaluación'} · AE-CAMPO-001
          </p>
        </div>
      </header>

      {/* Barra de progreso */}
      <ProgressBar
        current={stepIdx}
        total={total}
        labels={steps.map(s => s.label)}
      />

      {/* Contenido del paso */}
      <main className="flex-1 overflow-y-auto px-4 py-5">
        {step.id === 'identificacion' && (
          <Step01 data={ev.seccion_1} onChange={handleS1Change} evaluador={ev.created_by} />
        )}
        {step.id === 'cartografia' && (
          <Step02
            data={ev.seccion_2}
            onChange={s2 => setEv(p => ({ ...p, seccion_2: { ...p.seccion_2, ...(s2 as Partial<SeccionCartografia>) } }))}
          />
        )}
        {step.id === 'sitios' && (
          <PasoSitios ev={ev} onIrAlMapa={async () => {
            if (ev.id) await db.evaluaciones.put({ ...ev, sync_status: 'pending', sync_error: null, updated_at: new Date().toISOString() })
            navigate(`/sig/${ev.familia_local_id}`)
          }} />
        )}
        {step.id.startsWith('cobertura_z') && (
          <Step03
            zona={zona}
            localEvaluacionId={ev.local_id}
            data={zonaData.cobertura}
            onChange={v => setZona(zona, 'cobertura', v as Partial<SeccionCobertura>)}
          />
        )}
        {step.id.startsWith('suelo_z') && (
          <Step04
            zona={zona}
            localEvaluacionId={ev.local_id}
            data={zonaData.suelo}
            onChange={v => setZona(zona, 'suelo', v as Partial<SeccionSuelo>)}
          />
        )}
        {step.id.startsWith('logistica_z') && (
          <Step05
            zona={zona}
            localEvaluacionId={ev.local_id}
            data={zonaData.logistica}
            onChange={v => setZona(zona, 'logistica', v as Partial<SeccionLogistica>)}
          />
        )}
        {step.id === 'riesgos' && (
          <Step06
            data={ev.seccion_6}
            onChange={s6 => setEv(p => ({ ...p, seccion_6: { ...p.seccion_6, ...(s6 as Partial<SeccionRiesgos>) } }))}
          />
        )}
        {step.id === 'firmas' && (
          <Step07
            data={ev.seccion_7}
            onChange={s7 => setEv(p => ({ ...p, seccion_7: { ...p.seccion_7, ...(s7 as Partial<SeccionFirmas>) } }))}
            evaluador1={ev.seccion_1.evaluador_1 || ev.created_by}
            {...(ev.familia_local_id ? {} : { evaluador2: ev.seccion_1.evaluador_2 ?? '' })}
          />
        )}
      </main>

      {/* Botones de navegación */}
      <footer className="vidrio !border-x-0 !border-b-0 rounded-t-3xl sticky bottom-0 z-10 px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] flex gap-3">
        {stepIdx > 0 && (
          <button
            onClick={saveAndBack}
            disabled={saving}
            className="boton boton-vidrio"
          >
            <ArrowLeft size={16} /> Atrás
          </button>
        )}
        <button
          onClick={saveAndNext}
          disabled={saving}
          className="boton boton-bosque flex-1"
        >
          {saving ? (
            <span className="animate-pulse">Guardando…</span>
          ) : stepIdx === total - 1 ? (
            <><Save size={16} /> Finalizar</>
          ) : (
            <>Siguiente <ArrowRight size={16} /></>
          )}
        </button>
      </footer>
    </div>
  )
}

/**
 * Cómo va la caracterización de cada sitio. No se llena aquí: se llena en el
 * editor SIG, sitio por sitio, con el polígono a la vista.
 */
function PasoSitios({ ev, onIrAlMapa }: { ev: EvaluacionRecord; onIrAlMapa: () => void }) {
  const activos = ev.zonas.filter(z => !z.descartada)
  const hechos = activos.filter(z => estadoCaracterizacion(z) === 'completa').length
  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-bosque">Sitios de siembra</h2>
      <p className="text-sm text-gray-600">
        La caracterización biofísica de cada sitio (cobertura, suelo y acceso) se llena en el <strong>Módulo SIG</strong>:
        se confirma, corrige o dibuja el sitio, se le pone el tipo de proyecto y desde ahí se abre su formulario.
      </p>
      {activos.length === 0 ? (
        <p className="text-sm text-amber-900 bg-amber-100 border border-amber-200 rounded-2xl px-3.5 py-2.5">
          Todavía no hay sitios de siembra. Confírmalos o dibújalos en el Módulo SIG.
        </p>
      ) : (
        <ul className="space-y-2">
          {activos.map(z => {
            const e = estadoCaracterizacion(z)
            return (
              <li key={z.zona_id ?? z.revision_local_id ?? z.zona_numero} className="tarjeta flex items-center gap-2 px-3.5 py-2.5 flex-wrap">
                <span className="text-[15px] font-semibold text-gray-900">Sitio {z.numero_mapa ?? z.zona_numero}</span>
                {z.area_ha_sig != null && <span className="text-sm text-gray-600">{z.area_ha_sig.toFixed(1)} ha</span>}
                {z.proyecto && <span className="text-[12px] text-gray-700">{nombreProyecto(z.proyecto)}</span>}
                <span className={`ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  e === 'completa' ? 'bg-emerald-100 text-emerald-800' : e === 'en_curso' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                  {e === 'completa' ? 'Caracterizado' : e === 'en_curso' ? 'A medias' : 'Sin caracterizar'}
                </span>
              </li>
            )
          })}
        </ul>
      )}
      <p className="text-xs text-gray-500">{hechos} de {activos.length} sitio(s) caracterizado(s). Puedes seguir con el formulario y volver luego.</p>
      <button onClick={onIrAlMapa} className="boton boton-ambar w-full"><Satellite size={16} /> Ir al Módulo SIG</button>
    </div>
  )
}
