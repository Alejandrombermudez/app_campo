import { useState, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { Home } from './pages/Home'
import { EvaluacionPage } from './pages/Evaluacion'
import { EncuestaPage } from './pages/Encuesta'
import { PredioPage } from './pages/Predio'
import { FamiliaPage } from './pages/Familia'
import { FamiliaDetail } from './pages/Familia/FamiliaDetail'
import { CampoViewer } from './pages/Ver/CampoViewer'
import { PredialViewer } from './pages/Ver/PredialViewer'
import { PrediosPage } from './pages/Predios'
import { MisRespuestasPage } from './pages/MisRespuestas'
import { SincronizarPage } from './pages/Sincronizar'
import { PracticaPage } from './pages/Practica'
import { ManualPage } from './pages/Manual'
import { Entrada } from './components/ui/Entrada'
import { sesionActual } from './lib/sesion'

// Leaflet + geoman pesan; solo se cargan al entrar al módulo SIG
const SigPage = lazy(() => import('./pages/Sig').then(m => ({ default: m.SigPage })))
const CaracterizacionPage = lazy(() => import('./pages/Sig/Caracterizacion').then(m => ({ default: m.CaracterizacionPage })))

// Ya no se sube nada solo al volver la señal (2026-12-03, pedido del usuario):
// cada quien elige qué sincronizar en «Sincronizar». Lo que no se sube sigue en
// el celular.

export default function App() {
  // Entrada con nombre + PIN; la sesión no se cierra en este celular.
  const [sesion, setSesion] = useState(sesionActual)
  if (!sesion) return <Entrada onEntro={setSesion} />

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/"                 element={<Home />} />
        <Route path="/predios/:grupo"   element={<PrediosPage />} />
        <Route path="/mis-respuestas"   element={<MisRespuestasPage />} />
        <Route path="/sincronizar"      element={<SincronizarPage />} />
        <Route path="/practica"         element={<PracticaPage />} />
        <Route path="/manual"           element={<ManualPage />} />
        {/* Familia (nuevo flujo padre-hijos) */}
        <Route path="/familia/nueva"        element={<FamiliaPage />} />
        <Route path="/familia/:id/editar"   element={<FamiliaPage />} />
        <Route path="/familia/:id"          element={<FamiliaDetail />} />
        {/* Módulo SIG: mapa + GPS + corrección de zonas (SIG II) */}
        <Route path="/sig/:id" element={
          <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bosque" />
            </div>
          }>
            <SigPage />
          </Suspense>
        } />
        {/* Caracterización biofísica de un sitio, desde el editor SIG */}
        <Route path="/sig/:id/sitio/:clave" element={
          <Suspense fallback={
            <div className="min-h-screen flex items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-bosque" />
            </div>
          }>
            <CaracterizacionPage />
          </Suspense>
        } />
        {/* Formulario unificado legacy */}
        <Route path="/predio/nueva"     element={<PredioPage />} />
        <Route path="/predio/:id"       element={<PredioPage />} />
        {/* Visualizadores de registros remotos (solo lectura) */}
        <Route path="/ver/campo/:id"   element={<CampoViewer />} />
        <Route path="/ver/predial/:id" element={<PredialViewer />} />
        {/* Legacy — acceso a registros anteriores */}
        <Route path="/evaluacion/nueva" element={<EvaluacionPage />} />
        <Route path="/evaluacion/:id"   element={<EvaluacionPage />} />
        <Route path="/encuesta/nueva"   element={<EncuestaPage />} />
        <Route path="/encuesta/:id"     element={<EncuestaPage />} />
      </Routes>
    </BrowserRouter>
  )
}
