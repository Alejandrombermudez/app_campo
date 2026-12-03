import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { db } from '../db/schema'
import type { FamiliaRecord } from '../types/familia'
import { asegurarPracticas, tipoPractica } from '../lib/practica'
import { Pantalla, Fila, Cargando } from '../components/ui/Simple'

/**
 * Practicar (2026-12-03): los dos predios de práctica salieron del inicio. Viven
 * solo aquí; lo que se llena en ellos nunca se sube ni aparece en otra lista.
 */
export function PracticaPage() {
  const navigate = useNavigate()
  const [practicas, setPracticas] = useState<FamiliaRecord[] | null>(null)

  useEffect(() => {
    (async () => {
      await asegurarPracticas()
      const fs = await db.familias.filter(f => f.es_practica === true).toArray()
      setPracticas(fs.sort((a, b) => tipoPractica(a).localeCompare(tipoPractica(b)) * -1))
    })()
  }, [])

  return (
    <Pantalla titulo="Practicar" subtitulo="Predios de ensayo: nada se sube">
      <p className="text-[13px] text-gray-600 px-1">
        Para aprender a usar el mapa y los formularios. Los sitios se dibujan alrededor de donde estés.
        Dentro de cada uno está «Empezar de nuevo».
      </p>
      {practicas === null ? <Cargando /> : practicas.map(f => (
        <Fila key={f.local_id}
          titulo={tipoPractica(f) === 'campo_primero' ? 'Práctica · Campo primero' : 'Práctica · Verificar al SIG'}
          detalle={tipoPractica(f) === 'campo_primero' ? 'Dibujar el límite y los sitios desde cero' : 'Confirmar, corregir o descartar sitios propuestos'}
          onClick={() => navigate(`/familia/${f.local_id}`)} />
      ))}
    </Pantalla>
  )
}
