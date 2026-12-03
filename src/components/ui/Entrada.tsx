import { useEffect, useState } from 'react'
import { entrar, listaUsuarios, type Sesion, type UsuarioLista } from '../../lib/sesion'

/**
 * Entrada: el nombre de una lista + PIN de 4 números. La primera vez cada uno
 * crea su PIN (dos veces, para no equivocarse). Si administración le puso uno
 * temporal, entra con él y enseguida crea el propio. Después este celular queda
 * con la sesión abierta.
 */
export function Entrada({ onEntro }: { onEntro: (s: Sesion) => void }) {
  const [usuarios, setUsuarios] = useState<UsuarioLista[]>([])
  const [cargando, setCargando] = useState(true)
  const [aviso, setAviso] = useState('')
  const [id, setId] = useState('')
  const [pin, setPin] = useState('')
  const [nuevo, setNuevo] = useState('')
  const [nuevo2, setNuevo2] = useState('')
  const [debeCambiar, setDebeCambiar] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vivo = true
    setCargando(true)
    listaUsuarios().then(r => {
      if (!vivo) return
      setUsuarios(r.usuarios)
      setAviso(r.error ?? (r.deCopia && !navigator.onLine ? 'Sin señal: para entrar la primera vez se necesita internet.' : ''))
      setCargando(false)
    })
    return () => { vivo = false }
  }, [intento])

  const solo4 = (v: string) => v.replace(/\D/g, '').slice(0, 4)
  const persona = usuarios.find(u => u.id === id)
  // Sin PIN todavía: se crea aquí mismo. `tiene_pin` ausente (copia vieja) = pedir el PIN.
  const crear = persona?.tiene_pin === false

  function elegir(u: string) {
    setId(u); setPin(''); setNuevo(''); setNuevo2(''); setDebeCambiar(false); setError('')
  }

  async function enviar() {
    setError('')
    if (!persona) return setError('Elige tu nombre.')
    if (crear) {
      if (nuevo.length !== 4) return setError('Tu PIN son 4 números.')
      if (nuevo !== nuevo2) return setError('Los dos PIN no son iguales.')
      setEnviando(true)
      const r = await entrar(persona.id, nuevo)
      setEnviando(false)
      if (r.ok) return onEntro(r.sesion)
      const msg = 'error' in r ? r.error : 'No se pudo entrar.'
      // Ya tenía PIN (lo creó en otro celular): de aquí en adelante se le pide ese.
      if (/^PIN incorrecto|^Demasiados/.test(msg)) {
        setUsuarios(us => us.map(u => u.id === persona.id ? { ...u, tiene_pin: true } : u))
        setNuevo(''); setNuevo2('')
        return setError('Ya tenías un PIN creado. Escribe ese.')
      }
      return setError(msg)
    }
    if (pin.length !== 4) return setError('El PIN son 4 números.')
    if (debeCambiar) {
      if (nuevo.length !== 4) return setError('Tu PIN nuevo son 4 números.')
      if (nuevo !== nuevo2) return setError('Los dos PIN nuevos no son iguales.')
    }
    setEnviando(true)
    const r = await entrar(persona.id, pin, debeCambiar ? nuevo : undefined)
    setEnviando(false)
    if (r.ok) return onEntro(r.sesion)
    if ('debeCambiar' in r) { setDebeCambiar(true); return }
    setError(r.error)
    if (!debeCambiar) setPin('')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div className="text-center space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-500">Amazonía Emprende</p>
          <h1 className="text-3xl text-gray-900">App de Campo</h1>
          <p className="text-sm text-gray-500">Entra con tu nombre y tu PIN.</p>
        </div>

        <div className="bg-white border border-gray-200 rounded-3xl p-5 space-y-4">
          {cargando ? (
            <p className="text-sm text-gray-500 text-center py-4">Cargando la lista…</p>
          ) : (
            <>
              <div className="space-y-2" role="radiogroup" aria-label="¿Quién eres?">
                <p className="text-sm font-semibold text-gray-700">¿Quién eres?</p>
                {usuarios.map(u => (
                  <button key={u.id} role="radio" aria-checked={u.id === id} onClick={() => elegir(u.id)}
                    className={`w-full text-left rounded-2xl px-4 py-3 border text-[15px] font-semibold ${u.id === id ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white text-gray-900 active:bg-gray-100'}`}>
                    {u.nombre}
                  </button>
                ))}
              </div>

              {crear && (
                <>
                  <p className="text-[13px] text-gray-700 bg-gray-100 rounded-2xl px-3 py-2.5">
                    Es tu primera vez. Crea tu PIN: 4 números que vas a usar si entras desde otro celular. No lo compartas.
                  </p>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">Crea tu PIN</span>
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••"
                      value={nuevo} autoFocus onChange={e => setNuevo(solo4(e.target.value))}
                      className="!text-center !text-2xl !tracking-[0.5em]" />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">Repítelo</span>
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••"
                      value={nuevo2} onChange={e => setNuevo2(solo4(e.target.value))}
                      onKeyDown={e => { if (e.key === 'Enter') enviar() }}
                      className="!text-center !text-2xl !tracking-[0.5em]" />
                  </label>
                </>
              )}

              {persona && !crear && !debeCambiar && (
                <label className="block space-y-1.5">
                  <span className="text-sm font-semibold text-gray-700">Tu PIN</span>
                  <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••"
                    value={pin} autoFocus
                    onChange={e => setPin(solo4(e.target.value))}
                    onKeyDown={e => { if (e.key === 'Enter') enviar() }}
                    className="!text-center !text-2xl !tracking-[0.5em]" />
                </label>
              )}

              {debeCambiar && (
                <>
                  <p className="text-[13px] text-gray-700 bg-gray-100 rounded-2xl px-3 py-2.5">
                    Ese PIN era de una sola vez. Crea el tuyo: 4 números que vas a usar si entras desde otro celular.
                  </p>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">Tu PIN nuevo</span>
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••"
                      value={nuevo} autoFocus onChange={e => setNuevo(solo4(e.target.value))}
                      className="!text-center !text-2xl !tracking-[0.5em]" />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-sm font-semibold text-gray-700">Repite el PIN nuevo</span>
                    <input type="password" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="••••"
                      value={nuevo2} onChange={e => setNuevo2(solo4(e.target.value))}
                      onKeyDown={e => { if (e.key === 'Enter') enviar() }}
                      className="!text-center !text-2xl !tracking-[0.5em]" />
                  </label>
                </>
              )}

              {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-2xl px-3 py-2.5">{error}</p>}
              {aviso && <p className="text-[13px] text-amber-900 bg-amber-50 border border-amber-200 rounded-2xl px-3 py-2.5">{aviso}</p>}

              {usuarios.length > 0 ? (
                <button onClick={enviar} disabled={enviando || !persona} className="boton boton-bosque w-full">
                  {enviando ? 'Entrando…' : debeCambiar || crear ? 'Guardar mi PIN y entrar' : 'Entrar'}
                </button>
              ) : (
                <button onClick={() => setIntento(n => n + 1)} className="boton boton-vidrio w-full">Intentar de nuevo</button>
              )}
            </>
          )}
        </div>
        <p className="text-[13px] text-gray-500 text-center">¿No apareces o se te olvidó el PIN? Avísale a administración.</p>
      </div>
    </div>
  )
}
