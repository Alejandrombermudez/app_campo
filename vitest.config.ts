// Configuración de las pruebas automáticas (Vitest). Se corren con `npm test`.
// Es aparte de vite.config.ts a propósito: las pruebas no necesitan el PWA, React
// ni Tailwind, solo la lógica de src/. Dexie y Supabase se reemplazan por los de
// pruebas/stubs con vi.mock en cada prueba: nunca salen a la red.
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['pruebas/**/*.test.ts'],
    environment: 'node',
  },
})
