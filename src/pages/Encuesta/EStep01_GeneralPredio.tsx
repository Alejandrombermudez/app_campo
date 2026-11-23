import { ChkGroup } from '../../components/ui/ChkGroup'
import { RadioGrp } from '../../components/ui/RadioGrp'
import { YesNo } from '../../components/ui/YesNo'
import type { EncuestaGeneral } from '../../types/encuesta'

interface Props { data: Partial<EncuestaGeneral>; onChange: (d: Partial<EncuestaGeneral>) => void }

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-gray-700">{label}</label>
      {hint && <p className="text-xs text-gray-400">{hint}</p>}
      {children}
    </div>
  )
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <h3 className="text-xs font-bold uppercase tracking-widest text-bosque border-b border-bosque/20 pb-1">{title}</h3>
      {children}
    </div>
  )
}

// Nombre/propietario/contacto/ubicación/coordenadas NO se preguntan aquí:
// ya vienen de Jurídica+SIG (ver ficha de la familia, botón "Editar" en su
// detalle). Esta sección solo guarda lo que se sabe preguntando en terreno.
export function EStep01({ data, onChange }: Props) {
  const s = (k: keyof EncuestaGeneral, v: unknown) => onChange({ ...data, [k]: v })
  return (
    <div className="space-y-6">
      <h2 className="text-base font-semibold text-bosque">§1 Datos Generales</h2>

      {/* Requisito P15 de Corpoamazonia: autorización al inicio, antes de cualquier pregunta. */}
      <Section title="Autorización de datos personales">
        <p className="text-sm text-gray-600">
          Amazonía Emprende recoge estos datos para formular y hacer seguimiento al programa de siembra
          ante la autoridad ambiental. Se tratan según la Ley 1581 de 2012: la persona puede conocerlos,
          corregirlos o pedir que se borren.
        </p>
        <Field label="¿La persona encuestada autoriza el tratamiento de sus datos personales?">
          <YesNo
            val={data.autoriza_tratamiento_datos ?? null}
            onChange={v => s('autoriza_tratamiento_datos', v)}
            labelYes="Sí autoriza"
            labelNo="No autoriza"
          />
        </Field>
        {data.autoriza_tratamiento_datos === false && (
          <p className="text-sm text-red-700 bg-red-50 rounded-xl p-3">
            Sin autorización no se deben registrar datos personales de la familia.
          </p>
        )}
      </Section>

      <Section title="Identificación de la encuesta">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Encuesta No.">
            <input type="text" placeholder="001" value={data.encuesta_no ?? ''} onChange={e => s('encuesta_no', e.target.value)} />
          </Field>
          <Field label="Fecha">
            <input type="date" value={data.fecha_encuesta ?? ''} onChange={e => s('fecha_encuesta', e.target.value)} />
          </Field>
        </div>
        {/* Quien encuesta es quien entra al celular (2026-10-21): no se teclea. */}
        <Field label="Encuestador">
          <input type="text" value={data.encuestador || (localStorage.getItem('ae_campo_user') ?? '')} readOnly className="bg-gray-50 text-gray-600" />
        </Field>
        <Field label="Tipo de encuestado">
          <RadioGrp opts={['Propietario','Arrendatario','Mayordomo','Trabajador']} val={data.tipo_encuestado ?? ''} onChange={v => s('tipo_encuestado', v)} cols={2} />
        </Field>
      </Section>

      <h2 className="text-base font-semibold text-bosque">§2 Datos del Predio</h2>

      <Section title="Estrato del paisaje">
        <RadioGrp
          opts={['Sabana','Vega','Tierra firme intervención alta','Tierra firme intervención media','Tierra firme intervención baja']}
          val={data.estrato_paisaje ?? ''} onChange={v => s('estrato_paisaje', v)} cols={1}
        />
      </Section>

      <Section title="Antigüedad y distancia">
        <Field label="Año de adquisición">
          <input type="number" placeholder="2010" value={data.anio_adquisicion ?? ''} onChange={e => s('anio_adquisicion', e.target.value ? +e.target.value : null)} />
        </Field>
        <Field label="Distancia a cabecera municipal (km)">
          <input type="number" step="0.1" value={data.distancia_cabecera_km ?? ''} onChange={e => s('distancia_cabecera_km', e.target.value ? +e.target.value : null)} />
        </Field>
      </Section>

      <Section title="Acceso">
        <Field label="Tipo de vía">
          <ChkGroup opts={['Vía pavimentada','Vía sin pavimentar','Río','Camino de herradura']} val={data.tipo_via ?? []} onChange={v => s('tipo_via', v)} cols={2} />
        </Field>
        <Field label="Tipo de acceso al predio">
          <ChkGroup opts={['Carro','Moto','Caballo','Pie','Canoa']} val={data.tipo_acceso_predio ?? []} onChange={v => s('tipo_acceso_predio', v)} cols={3} />
        </Field>
      </Section>

      <Section title="Servicios">
        <Field label="Servicios domiciliarios">
          <ChkGroup opts={['Energía eléctrica','Planta solar','Planta gasolina','No tiene']} val={data.servicios_domiciliarios ?? []} onChange={v => s('servicios_domiciliarios', v)} cols={2} />
        </Field>
        <Field label="Fuente de agua">
          <ChkGroup opts={['Acueducto veredal','Reservorios','Cuerpos de agua','Perforado / pozo','No tiene']} val={data.fuente_agua ?? []} onChange={v => s('fuente_agua', v)} cols={2} />
        </Field>
        <Field label="¿Hay señal telefónica?">
          <YesNo val={data.senal_telefonica ?? null} onChange={v => s('senal_telefonica', v)} />
        </Field>
      </Section>
    </div>
  )
}
