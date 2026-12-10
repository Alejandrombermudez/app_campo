import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// Lo de campo vive en IndexedDB. Sin pedir almacenamiento persistente, Chrome
// puede borrarlo cuando el celular se queda sin espacio, y con eso lo descargado
// y lo no sincronizado. En una app instalada Chrome suele concederlo sin preguntar.
navigator.storage?.persist?.().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
