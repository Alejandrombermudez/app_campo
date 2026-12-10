/**
 * Fecha de hoy (AAAA-MM-DD) en la hora del celular. `toISOString()` da la fecha
 * UTC: en Colombia, de 7 p. m. a medianoche ya sería «mañana» y la visita
 * quedaba con la fecha del día siguiente.
 */
export function hoyLocal(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** «9 dic» o «9 dic 10:30» (con `hora`), en la hora del celular. */
export function fechaCorta(iso: string, hora = false): string {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
  const f = `${d.getDate()} ${meses[d.getMonth()]}`
  return hora ? `${f} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : f
}
