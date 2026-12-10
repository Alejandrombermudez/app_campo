import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ClipboardList, BarChart2, Loader2, Info, Satellite, RotateCcw, Eye, Download, CheckCircle2 } from 'lucide-react'
import { Pantalla, Fila, Etiqueta } from '../../components/ui/Simple'
import { esPriorizado } from '../../lib/priorizados'
import { db } from '../../db/schema'
import type { FamiliaRecord } from '../../types/familia'
import type { EvaluacionRecord } from '../../types/evaluacion'
import { reconciliarZonas, estadoCaracterizacion } from '../../types/evaluacion'
import { abrirEvaluacion } from '../../lib/evaluacion'
import type { EncuestaPredialRecord, CultivoRow } from '../../types/encuesta'
import type { RevisionRecord } from '../../types/revision'
import { zonasActivas, zonasVigentes, limitesVigentes } from '../../lib/geo'
import { buscarRemotas, descargar, porcentaje, type Remota } from '../../lib/respuestas'
import { ActualizarSigCard } from '../../components/ui/ActualizarSig'
import { reiniciarPractica, tipoPractica } from '../../lib/practica'
import { descargarPredio, listaTomados, tomadoPorOtro, type Tomado } from '../../lib/descarga'
import { fechaCorta } from '../../lib/fecha'
import { useOnlineStatus } from '../../lib/useOnlineStatus'

// ─── Helpers ──────────────────────────────────────────────────────────────────
const CULTIVOS_BASE = ['Café', 'Cacao', 'Caña de azúcar', 'Plátano', 'Yuca', 'Frutales', 'Madera']

// Formulario general de la evaluación: identificación, cartografía social,
// sitios, riesgos y firmas. La caracterización de cada sitio va aparte (editor SIG).
const EVAL_STEPS_TOTAL = 5
const ENC_STEPS_TOTAL = 8

type FormStatus = 'pendiente' | 'en_curso' | 'completo'

// ─── Componente principal ─────────────────────────────────────────────────────
export function FamiliaDetail() {
  const { id }   = useParams<{ id: string }>()
  const navigate = useNavigate()

  const [familia,    setFamilia]    = useState<FamiliaRecord | null>(null)
  const [campoEval,  setCampoEval]  = useState<EvaluacionRecord | undefined>(undefined)
  const [predialEnc, setPredialEnc] = useState<EncuestaPredialRecord | undefined>(undefined)
  const [revisiones, setRevisiones] = useState<RevisionRecord[]>([])
  const [loaded,     setLoaded]     = useState(false)
  const [creating,   setCreating]   = useState(false)

  const cargar = useCallback(async () => {
    if (!id) return
    const [f, e, n, r] = await Promise.all([
      db.familias.where('local_id').equals(id).first(),
      db.evaluaciones.where('familia_local_id').equals(id).first(),
      db.encuestas.where('familia_local_id').equals(id).first(),
      db.revisiones.where('familia_local_id').equals(id).toArray(),
    ])
    setFamilia(f ?? null)
    setPredialEnc(n)
    setRevisiones(r)

    // El número de zonas de la evaluación ya no queda fijo al abrirla: se
    // recalcula contra el estado vigente del SIG cada vez que se vuelve a
    // esta pantalla (p.ej. después de corregir/descartar zonas en el
    // módulo SIG, o de actualizar el predio desde el SIG). Conserva datos ya
    // capturados aunque una zona se descarte o el SIG la retire.
    if (f && e) {
      const vigentes = zonasVigentes(f, r)
      const zonasReconciliadas = reconciliarZonas(e.zonas, vigentes)
      if (JSON.stringify(zonasReconciliadas) !== JSON.stringify(e.zonas)) {
        const actualizado: EvaluacionRecord = {
          ...e,
          zonas: zonasReconciliadas,
          num_zonas: zonasReconciliadas.length,
          updated_at: new Date().toISOString(),
        }
        await db.evaluaciones.put(actualizado)
        setCampoEval(actualizado)
      } else {
        setCampoEval(e)
      }
    } else {
      setCampoEval(e)
    }

    setLoaded(true)
  }, [id])

  useEffect(() => { cargar() }, [cargar])

  // Lo que ya está en la nube de este predio (para decir «en la nube: 82%» y
  // poder verlo). Solo con señal; sin ella no se muestra nada.
  const [nube, setNube] = useState<{ enc?: Remota; ev?: Remota }>({})
  const predioCore = familia?.es_practica ? null : familia?.predio_core_id
  useEffect(() => {
    if (!predioCore || !navigator.onLine) return
    let vivo = true
    Promise.all([
      buscarRemotas('familias', predioCore).catch(() => []),
      buscarRemotas('evaluaciones_campo', predioCore).catch(() => []),
    ]).then(([e, v]) => { if (vivo) setNube({ enc: e[0], ev: v[0] }) })
    return () => { vivo = false }
  }, [predioCore])

  // ¿Lo tiene tomado otra persona? (lo descargó y no ha sincronizado)
  const online = useOnlineStatus()
  const [otro, setOtro] = useState<Tomado | null>(null)
  useEffect(() => {
    if (!predioCore) return
    let vivo = true
    listaTomados().then(t => { if (vivo) setOtro(tomadoPorOtro(t.get(predioCore))) }).catch(() => {})
    return () => { vivo = false }
  }, [predioCore, online])

  // Descargar para trabajar sin señal (lib/descarga.ts)
  const [bajando, setBajando] = useState(false)
  const [avisoDescarga, setAvisoDescarga] = useState<{ ok: boolean; texto: string } | null>(null)
  async function descargarParaTrabajar() {
    if (!predioCore || bajando) return
    if (otro && !window.confirm(`${otro.nombre} descargó este predio el ${fechaCorta(otro.desde, true)} y todavía no lo ha sincronizado.

Si los dos llenan la misma pregunta, al sincronizar queda la respuesta del último que sincronice. Lo mejor es hablar con ${otro.nombre.split(' ')[0]} antes.

¿Descargarlo de todos modos?`)) return
    setBajando(true); setAvisoDescarga(null)
    const r = await descargarPredio(predioCore)
    setBajando(false)
    if (!r.ok) { setAvisoDescarga({ ok: false, texto: r.error }); return }
    setOtro(null)   // ahora lo tiene quien lo descargó
    const traido = [r.evaluacion && 'la evaluación', r.encuesta && 'la encuesta'].filter(Boolean).join(' y ')
    setAvisoDescarga({ ok: true, texto: traido ? `Listo: se bajó ${traido} que ya había en la nube.` : 'Listo. En la nube no había encuesta ni evaluación de este predio: se empiezan aquí.' })
    await cargar()
  }

  // Zonas que se evaluarán en terreno: las del SIG + correcciones locales
  // (módulo SIG), sin las descartadas.
  const activas = familia ? zonasActivas(familia, revisiones) : []
  const nLimites = familia ? limitesVigentes(familia, revisiones).length : 0
  const campoPrimero = familia?.flujo_campo === 'campo_primero'

  // Predio de práctica: borrar lo hecho y dejarlo como nuevo, para la siguiente persona.
  async function empezarDeNuevo() {
    if (!familia?.es_practica) return
    if (!window.confirm('Se borra todo lo que se hizo en este predio de práctica (sitios, límite, evaluación y encuesta) y queda como nuevo. ¿Empezar de nuevo?')) return
    const nuevo = await reiniciarPractica(familia)
    navigate(`/familia/${nuevo}`, { replace: true })
  }

  // ─── Abrir / crear evaluación de campo ──────────────────────────────────────
  // Los sitios NO se inventan aquí: son los vigentes del SIG con lo que campo
  // haya hecho encima, y se caracterizan desde el editor SIG. Si ya hay una
  // evaluación del predio en la nube, abrirEvaluacion la descarga y sigue esa.
  async function openCampo() {
    if (!familia || creating) return
    setCreating(true)
    try {
      const r = await abrirEvaluacion(familia, revisiones)
      if (!r.ok) { alert(r.error); return }
      navigate(`/evaluacion/${r.evaluacion.local_id}`)
    } finally {
      setCreating(false)
    }
  }

  // ─── Abrir / crear encuesta predial ─────────────────────────────────────────
  // Una por predio: si ya hay una en la nube (de quien sea), se descarga y se
  // sigue esa. Sin señal se crea aquí y al sincronizar se sube sobre la que haya.
  async function openPredial() {
    if (!familia || creating) return
    setCreating(true)
    try {
      const existing = await db.encuestas
        .where('familia_local_id').equals(familia.local_id).first()
      if (existing) { navigate(`/encuesta/${existing.local_id}`); return }

      if (familia.predio_core_id && !familia.es_practica && !familia.descargado_at && navigator.onLine) {
        const remota = (await buscarRemotas('familias', familia.predio_core_id).catch(() => []))[0]
        if (remota) {
          const d = await descargar(remota)
          if (!d.ok) { alert(d.error); return }
          navigate(`/encuesta/${d.local_id}`)
          return
        }
      }

      const newEnc: EncuestaPredialRecord = {
        local_id:           crypto.randomUUID(),
        familia_local_id:   familia.local_id,
        supabase_id:        null,
        sync_status:        'pending',
        sync_error:         null,
        created_at:         new Date().toISOString(),
        updated_at:         new Date().toISOString(),
        step_completed:     0,
        created_by:         localStorage.getItem('ae_campo_user') ?? '',
        // Snapshot para listado — identidad real ya vive en familia (core), esto
        // solo evita una consulta extra al armar las tarjetas de Home.
        nombre_propietario: familia.nombre_propietario,
        municipio:          familia.municipio,
        vereda:             familia.vereda,
        fecha_encuesta:     familia.fecha,
        sec_general: {
          fecha_encuesta: familia.fecha,
          encuestador:    localStorage.getItem('ae_campo_user') ?? '',
        },
        sec_vivienda:  {},
        sec_familia:   {},
        sec_economia:  {},
        sec_cultivos:  CULTIVOS_BASE.map(c => ({
          cultivo: c, area_ha: '', anio_siembra: '', densidad: '', rendimiento: '', destino: '',
        } as CultivoRow)),
        sec_ganaderia:  {},
        sec_tecnologia: {},
        sec_bosque:     {},
      }

      await db.encuestas.add(newEnc)
      navigate(`/encuesta/${newEnc.local_id}`)
    } finally {
      setCreating(false)
    }
  }

  // ─── Loading / not found ─────────────────────────────────────────────────────
  if (!loaded) return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bosque" />
    </div>
  )

  if (!familia) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-gray-500 px-8">
      <p className="text-sm text-center">Familia no encontrada.</p>
      <button onClick={() => navigate('/')} className="text-bosque text-sm font-semibold">
        Ir al inicio
      </button>
    </div>
  )

  // ─── Estado de cada formulario ───────────────────────────────────────────────
  // El total de pasos sigue el número real de zonas de la evaluación (ya
  // reconciliado contra el SIG), no familia.num_zonas — ese es un snapshot
  // congelado de cuando se creó la familia, no se actualiza con el tiempo.
  const sitiosEval = (campoEval?.zonas ?? []).filter(z => !z.descartada)
  const sitiosCaracterizados = sitiosEval.filter(z => estadoCaracterizacion(z) === 'completa').length
  const campoStatus: FormStatus = !campoEval ? 'pendiente'
    : campoEval.step_completed >= EVAL_STEPS_TOTAL - 1 && sitiosCaracterizados === sitiosEval.length && sitiosEval.length > 0 ? 'completo'
    : 'en_curso'

  const predialStatus: FormStatus = !predialEnc ? 'pendiente'
    : predialEnc.step_completed >= ENC_STEPS_TOTAL - 1 ? 'completo'
    : 'en_curso'

  const pendientes = revisiones.filter(r => r.sync_status !== 'synced').length
  const textoEstado = (st: FormStatus, local?: { sync_status: string }) =>
    st === 'pendiente' ? 'Sin empezar en este celular'
      : `${st === 'completo' ? 'Completa' : 'En curso'}${local && local.sync_status !== 'synced' ? ' · por sincronizar' : ''}`
  const enNube = (r?: Remota) => r ? `En la nube: ${porcentaje(r.avance) ?? 0}%` : null

  return (
    <Pantalla
      titulo={familia.nombre_predio || 'Predio'}
      subtitulo={`${familia.nombre_propietario}${familia.municipio ? ` · ${familia.municipio}` : ''}${familia.vereda ? ` · ${familia.vereda}` : ''}`}
      volver={familia.es_practica ? '/practica' : esPriorizado(familia.predio_core_id) ? '/predios/priorizados' : '/predios/otros'}
      derecha={
        <button onClick={() => navigate(`/familia/${familia.local_id}/editar`)} aria-label="Ver la ficha del predio"
          className="w-11 h-11 rounded-full flex items-center justify-center text-gray-600 active:bg-gray-100 shrink-0">
          <Info size={20} />
        </button>
      }
    >
      {familia.es_practica && (
        <div className="rounded-2xl border border-gray-300 bg-white px-4 py-3 text-[13px] text-gray-700">
          <p>
            <strong>Predio de práctica.</strong>{' '}
            {tipoPractica(familia) === 'campo_primero'
              ? 'Aquí se ensaya «campo primero»: dibujar el límite del predio y los sitios de siembra, con la capa de apoyo como guía.'
              : 'Aquí se ensaya verificar la propuesta del SIG: confirmar, corregir o descartar cada sitio y revisar el límite.'}
            {' '}Nada de lo que se haga aquí se sube ni aparece en otra parte.
          </p>
          <button onClick={empezarDeNuevo} className="boton boton-vidrio !min-h-10 !px-3.5 !text-sm mt-2.5">
            <RotateCcw size={15} /> Empezar de nuevo
          </button>
        </div>
      )}

      {campoPrimero && (
        <p className="text-[13px] text-gray-700 bg-white border border-gray-200 rounded-2xl px-4 py-3">
          <strong>Campo primero:</strong> en esta visita se delimita el predio y se dibujan los sitios de siembra en el mapa.
          Después, la evaluación de esos sitios y la encuesta.
        </p>
      )}

      {!familia.es_practica && familia.predio_core_id && (
        <div className={`rounded-2xl border px-4 py-3 text-[13px] ${otro ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-gray-200 bg-white text-gray-700'}`}>
          {otro && (
            <p className="mb-2"><strong>Lo tiene {otro.nombre}</strong> desde el {fechaCorta(otro.desde, true)}: lo descargó y no lo ha sincronizado.</p>
          )}
          {familia.descargado_at ? (
            <p className="flex items-start gap-2"><CheckCircle2 size={16} className="shrink-0 mt-0.5 text-bosque" />
              <span>Descargado el {fechaCorta(familia.descargado_at, true)}: se puede trabajar sin señal.</span></p>
          ) : (
            <p>Para trabajarlo sin señal, descárgalo aquí mientras haya señal.</p>
          )}
          {avisoDescarga && <p className={`mt-2 ${avisoDescarga.ok ? 'text-gray-700' : 'text-red-800'}`}>{avisoDescarga.texto}</p>}
          <button onClick={descargarParaTrabajar} disabled={!online || bajando}
            className={`boton ${familia.descargado_at ? 'boton-vidrio' : 'boton-bosque'} w-full !min-h-11 !text-sm mt-2.5`}>
            {bajando ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            {!online ? 'Sin señal' : bajando ? 'Descargando…' : familia.descargado_at ? 'Volver a descargar' : 'Descargar para trabajar'}
          </button>
        </div>
      )}

      {/* Traer del SIG el límite del predio y las zonas como están hoy */}
      <ActualizarSigCard familia={familia} onActualizado={cargar} />

      <Fila
        icono={<Satellite size={20} />}
        titulo="Mapa del predio"
        detalle={`${nLimites ? 'Con límite' : 'Sin límite'} · ${activas.length} sitio${activas.length !== 1 ? 's' : ''} de siembra${pendientes ? ` · ${pendientes} cambio(s) por sincronizar` : ''}`}
        onClick={() => navigate(`/sig/${familia.local_id}`)}
      />

      <Fila
        icono={creating ? <Loader2 size={20} className="animate-spin" /> : <ClipboardList size={20} />}
        titulo="Evaluación de campo"
        detalle={activas.length === 0
          ? 'Formulario del predio · los sitios se ven en el mapa'
          : `${sitiosCaracterizados} de ${activas.length} sitio${activas.length > 1 ? 's' : ''} caracterizado${activas.length > 1 ? 's' : ''}`}
        extra={<><Etiqueta tono={campoStatus === 'completo' ? 'listo' : 'neutro'}>{textoEstado(campoStatus, campoEval)}</Etiqueta>
          {enNube(nube.ev) && <Etiqueta>{enNube(nube.ev)}</Etiqueta>}</>}
        onClick={openCampo}
        disabled={creating}
      />

      <Fila
        icono={creating ? <Loader2 size={20} className="animate-spin" /> : <BarChart2 size={20} />}
        titulo="Encuesta socioeconómica"
        detalle="8 secciones"
        extra={<><Etiqueta tono={predialStatus === 'completo' ? 'listo' : 'neutro'}>{textoEstado(predialStatus, predialEnc)}</Etiqueta>
          {enNube(nube.enc) && <Etiqueta>{enNube(nube.enc)}</Etiqueta>}</>}
        onClick={openPredial}
        disabled={creating}
      />

      {(nube.enc || nube.ev) && (
        <div className="flex gap-2 pt-1">
          {nube.ev && <button onClick={() => navigate(`/ver/campo/${nube.ev!.id}`)} className="boton boton-vidrio flex-1 !min-h-11 !text-sm"><Eye size={16} /> Ver evaluación</button>}
          {nube.enc && <button onClick={() => navigate(`/ver/predial/${nube.enc!.id}`)} className="boton boton-vidrio flex-1 !min-h-11 !text-sm"><Eye size={16} /> Ver encuesta</button>}
        </div>
      )}
    </Pantalla>
  )
}
