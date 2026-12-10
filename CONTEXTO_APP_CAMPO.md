# Contexto — App de Campo (app_campo)

> **Documento de traspaso entre sesiones.** Qué es esta app, qué se hizo, qué falta y cómo retomar.
> Última actualización: **2026-12-10** — revisión completa: «Descargar para trabajar» sin señal, aviso de predio tomado
> por otra persona, sincronización que solo sube lo cambiado en cada celular, y dos errores de sincronización corregidos
> (sitio rechazado antes de subirlo; fila de la nube borrada). Detalle en `CLAUDE.md` § «Descargar para trabajar…».
> Entrada con nombre + PIN desde el 2026-12-03 (§ «Rediseño» de `CLAUDE.md`).
>
> Antes: **2026-10-21 (tarde)** — cada sitio lleva **tipo de proyecto** (Ley del Árbol,
> Mercado voluntario de carbono, Ganadería sostenible — nombres corregidos el 2026-10-27), rechazar pide motivo, la **caracterización biofísica se llena por sitio desde el editor
> SIG** y las áreas de la capa de apoyo se usan o se rechazan (ver `CLAUDE.md` § «Sitios con tipo de proyecto…»).
> `migration_sitios_proyecto.sql` ya corrió (verificado 2026-11-04 y 2026-12-10).
> Antes ese día: **campo primero** en producción: corrió `migration_campo_primero.sql`
> y la rama `campo-primero-ldh` se unió a `main`. Todo predio con expediente activo se ve en la app (ya no
> exige SIG I ni «Enviar a Campo», ver `CLAUDE.md` §«Qué hace»), con capa de apoyo donde la hay. Lo que dicen
> §1 y §6 sobre «SIG I obligatorio» es la regla de antes.
> Antes: 2026-10-15 — revisión del ciclo campo ↔ SIG contra la base real y tres arreglos
> (mapa que se rehacía, encuesta vacía contada como hecha, zona nueva evaluada sin señal); ver §6.
> Antes: 2026-08-12 — sesión que agregó "Actualizar desde el SIG", arregló la pérdida de
> correcciones al confirmar, y llevó los resultados de campo a la intranet. La app está **en uso productivo**.
> Base anterior: 2026-07-08 (reconexión al núcleo `core` + construcción del módulo SIG).
>
> Documentos maestros del ecosistema (en `Intranet-AE/docs/`): `EMPEZAR_AQUI.md` (índice), `ARQUITECTURA_DATOS.md` (ER y parámetros de todo — **leer primero**), `ARTICULACION_Y_PROYECCION.md`.

---

## 1. Qué es esta app

PWA offline-first (React + Vite + Dexie + Supabase anon, sin login) para el trabajo en terreno del proceso de **restauración**: `Jurídica → SIG I → CAMPO → SIG II → Plan → Vivero → Ejecución`.

Es la copia en desarrollo de `familias-res/` (que fue la prueba de concepto; esta carpeta `app_campo/` es la que se trabaja). Tres módulos por predio:

| Módulo | Qué hace | Estado |
|---|---|---|
| **Módulo SIG** (`/sig/:familiaLocalId`) | Mapa satelital con el polígono de la finca + zonas de siembra del SIG I, geolocalización GPS respecto a las zonas, y **corrección de zonas** (SIG II): confirmar / editar vértices / descartar / dibujar nuevas | Construido 2026-07-08 |
| **Evaluación de Campo** (`/evaluacion/:id`) | Formato biofísico AE-CAMPO-001: cartografía social, cobertura, suelo, logística (por zona real del SIG), riesgos, firmas | Funciona, conectado a zonas reales |
| **Encuesta Predial** (`/encuesta/:id`) | Encuesta socioeconómica (vivienda, familia, economía, cultivos, ganadería, tecnología, bosque) | Funciona (la aplica otra persona del equipo) |

**Regla de negocio central (pedida explícitamente por el usuario): SIG I es OBLIGATORIO.** Un predio solo aparece en la app si Jurídica aprobó Y el SIG subió al menos una zona de siembra Y alguien pulsó "Enviar a Campo" en la intranet. La app no permite crear predios ni zonas en blanco.

## 2. Flujo de datos (cómo quedó conectado)

```
Jurídica aprueba DD (intranet /intranet/juridica) → "Enviar a SIG" → etapa sig_i
SIG sube .zip finca + .zip sitios de siembra (/intranet/sig/[predioId]) → geo.zonas (tipo finca | restauracion)
SIG pulsa "Enviar a Campo" → POST /api/juridica/aliados/[id]/crear-en-siembra
   valida: dd aprobada + etapa='sig_i' + ≥1 geo.zonas tipo restauracion (422 si no)
   crea siembra.familias (SOLO predio_id/aliado_id/expediente_id — identidad NO se duplica)
   avanza core.expedientes.etapa → 'campo'
App de campo lee core.v_predios_campo (vista angosta, única lectura de core para anon)
   → picker "Predios habilitados" → snapshot offline en Dexie (familia + zonas con geometría GeoJSON)
Técnico en terreno: módulo SIG (verifica/corrige zonas) + evaluación + encuesta
Sync al volver la señal:
   revisiones de zonas → RPC geo.revisar_zona (idempotente por local_id)
   evaluación → siembra.evaluaciones_campo · encuesta → siembra.familias
```

Claves de arquitectura:
- `siembra.predios` **ya no existe** (subsumida por `core.predios`+`core.aliados`+`core.expedientes`).
- `siembra.familias` / `evaluaciones_campo` ya no tienen columnas de identidad/ubicación — se leen por JOIN a `core` (la app usa `core.v_predios_campo`).
- Las zonas de la evaluación llevan `zona_id` (FK real a `geo.zonas`) — el técnico no elige "número de zonas".
- La PWA escribe zonas SOLO vía el RPC `geo.revisar_zona` (SECURITY DEFINER). Sin UPDATE directo. La auditoría (`geo.zona_revision`) conserva la geometría original de cada cambio.
- Lat/long se eliminó de la encuesta (se deriva del polígono SIG). `anio_adquisicion` se queda en campo (Jurídica no lo captura estructurado aún — decisión del usuario).

## 3. Qué se hizo (sesiones 2026-07-07 y 07-08)

### SQL (en `Intranet-AE/docs/sql/`, las corre el usuario en el SQL Editor)
| Archivo | Qué hace | Estado |
|---|---|---|
| `migration_campo_core.sql` | Vista `core.v_predios_campo`, FKs de siembra.* → core.predios, elimina columnas duplicadas y `siembra.predios`, grants anon (vista + geo.zonas + RPC lectura). TRUNCA datos de prueba | ejecutada |
| `migration_campo_core_v2.sql` | Endurece la vista: EXISTS geo.zonas tipo restauracion (SIG I obligatorio a nivel de datos) | ejecutada |
| `migration_zona_revision.sql` | `geo.zona_revision` + RPC `geo.revisar_zona` + estado `descartada` + vista excluye descartadas | Atención: **PENDIENTE de ejecutar** (verificar con el usuario; sin ella las revisiones quedan "pendientes de sincronizar" en los celulares, no se pierden) |

### Intranet-AE
- `crear-en-siembra/route.ts`: validaciones SIG I (etapa + zonas), INSERT sin columnas duplicadas.
- `/intranet/sig/[predioId]`: sección **"Enviar a Campo"** (deshabilitada sin sitios de siembra guardados; visible solo en etapa `sig_i`; banner verde si ya pasó).

### app_campo (todo compila: `tsc -b` y `npm run build` limpios)
- `src/lib/core.ts` — lee `core.v_predios_campo` + RPC `geo.zonas_de_predio` (geometrías GeoJSON); caché Dexie; filtra predios sin zonas.
- `src/lib/geo.ts` — `zonasVigentes`/`zonasActivas` (originales − descartadas + nuevas), punto-en-polígono, distancia al borde + rumbo (turf), áreas.
- `src/lib/sync.ts` — `syncPendingRevisiones` (RPC idempotente, refresca snapshot local tras aplicar), payloads sin columnas duplicadas.
- `src/pages/Sig/index.tsx` — el módulo SIG completo (Leaflet + Esri satelital + leaflet-geoman, lazy chunk). Colores: ámbar=por verificar, verde=confirmada, azul=corregida, teal=nueva, rojo=descartada; finca = blanco punteado no editable.
- `src/pages/Familia/index.tsx` — picker de predios habilitados (reemplazó el formulario en blanco) + ficha solo-lectura con zonas.
- `src/pages/Familia/FamiliaDetail.tsx` — 3 tarjetas (SIG / Evaluación / Encuesta); la evaluación se arma desde `zonasActivas`.
- `src/db/schema.ts` — Dexie v6 (prediosHabilitados) y v7 (revisiones).
- `src/types/{core,revision,familia,evaluacion,encuesta}.ts` — tipos nuevos/limpiados.
- Deps nuevas: leaflet, @geoman-io/leaflet-geoman-free, @turf/* (area, boolean-point-in-polygon, distance, bearing, centroid, polygon-to-line, point-to-line-distance, helpers).

### Verificado
- Migraciones campo_core v1/v2 confirmadas contra la BD real (vista responde, tablas limpias, RLS de core intacta para anon).
- Módulo SIG probado en preview con el predio real de prueba (57 ha): render de capas, selección, confirmar (ámbar→verde), edición con vértices geoman, guardado como "corregida" con área turf, deshacer. RPC `zonas_de_predio` funciona con anon.

## 4. Qué falta (en orden sugerido)

1. ~~Correr `migration_zona_revision.sql`~~ corrida 2026-07-28. `migration_geo_versionado.sql` corrida 2026-08-11.
2. ~~**Prueba E2E real**~~ **La app está en uso productivo.** Al 2026-08-12: 2 predios en campo (La Dalia,
   Versalles), 27 revisiones sincronizadas, evaluadores "José Jarlinson vega" y "Natalia". El ciclo completo
   Jurídica → SIG → Campo → SIG II → intranet está andando con gente real.
   Pendientes operativos detectados al revisar los datos (2026-08-12), **no son bugs de código**:
   - La evaluación de campo de La Dalia se diligenció cuando el predio tenía **1 zona**; hoy tiene 3 activas,
     así que al reabrirla pasará de "Completo" a "En curso" y pedirá §3-§5 de las otras dos. Es la regla de
     zonas derivadas funcionando, pero conviene avisarle al evaluador.
   - La **encuesta predial de Versalles está en cero** (`step_completed: 0`, creada el 29 de julio y nunca
     avanzó). La de La Dalia sí está completa.
   - El nombre del evaluador aparece con dos grafías: **"José Jarlinson vega"** en los formularios y
     **"Jose Jarlinson"** en las revisiones. El candado que impide diligenciar dos veces el mismo predio
     compara ese texto exacto (`buscarDiligenciamientoPropio`), así que no lo reconoce como la misma persona.
     Vale estandarizar cómo lo escribe en el celular.
   - Versalles quedó con **2 zonas activas de 9** (7 descartadas). Si descartan las dos que quedan, el predio
     **desaparece del selector**: `core.v_predios_campo` exige al menos una zona no descartada.
3. **Mapa base offline (PMTiles)**: hoy sin señal los polígonos y el GPS funcionan pero el fondo satelital no carga. Decisión ya tomada en docs: PMTiles sirve para el geovisor Y como mapa offline de campo. «Descargar para trabajar» (2026-12-10) baja los formularios, no el satelital.
4. ~~Modo "caminar con GPS"~~ hecho (2026-10-20, grabación automática del recorrido el 2026-11-09).
5. **Foto por zona en el módulo SIG** (el diseño de `zona_revision` contemplaba `foto_url`; la columna no se incluyó — agregar cuando se implemente captura).
6. ~~Deploy de app_campo~~ desplegada y en uso (repo `github.com/Alejandrombermudez/app_campo`, push a `main`).
   Tras un despliegue la app muestra «Actualizar» (registerType 'prompt'); si no, cerrar la app del todo y reabrirla.
7. ~~`codigo_predio`~~ resuelto: sale de jurídica (catastral o matrícula), ya no se teclea.
8. ~~`familias-res/`~~ eliminada el 2026-08-12 (su historial sigue en el remoto).
9. Kobo: migrar fotos históricas cuando vuelva (pendiente viejo, no de esta app).
10. **Código sin acceso desde la app**: `src/pages/Predio/` (dropdown manual "número de zonas", contradice la regla de no
    fabricar zonas) y `src/pages/Stats.tsx` (reemplazada por «Mis respuestas» el 2026-12-03). Decidir si se retiran
    (revisar antes si hay celulares con registros locales viejos en `db.predios` sin sincronizar).
11. **Manual PDF desactualizado** desde el 2026-12-03 (entrada con PIN) y el 2026-12-10 (descargar, predio tomado).
12. **Celulares con la versión vieja**: el 3 y el 4 de diciembre llegaron registros firmados «Oscar Losada» y «Natalia»,
    nombres que la versión con PIN ya no produce. Pedir que pulsen «Actualizar».

## 5. Cómo probar en local

```bash
cd app_campo && npm install && npm run dev   # puerto 5173; .env ya trae la anon key (gitignored)
```
- Sin predios en etapa `campo` el picker sale vacío (correcto). Para probar el módulo SIG sin flujo completo: sembrar una familia falsa en Dexie con las geometrías reales del RPC (`geo.zonas_de_predio` con el predio `3463915f-e8b3-4d66-9fc2-6b38d30caf25`, que tiene 2 fincas + 1 zona de 57 ha).
- El type-check es `./node_modules/.bin/tsc -b --noEmit`; build `npm run build`.

## 6. Decisiones tomadas (no re-litigar sin el usuario)

- SIG I obligatorio para Campo (doble candado: API + vista SQL). La app nunca fabrica zonas.
- Revisiones offline-first con última-acción-gana por zona; una revisión ya sincronizada no se edita — se crea otra encima.
- El RPC aplica el cambio DIRECTO a `geo.zonas` (estado `validada`, origen `campo`, version+1) — no hay cola de aprobación; la auditoría es `geo.zona_revision`.
- Identidad/ubicación jamás se duplican en siembra.*: FKs a core + JOIN.
- Dos dominios separados (Siembra=proceso vs RAS=conservación); esta app es SOLO del proceso de restauración.
- **(2026-10-15) Tres arreglos tras revisar el ciclo campo ↔ SIG con los datos reales.** La revisión no
  encontró trabajo perdido: las 28 revisiones de zonas están en la base con su geometría y coinciden con
  `geo.zonas`. Lo que se arregló:
  - **El mapa del módulo SIG se rehacía después de cada acción** (desde el 2026-07-08). El efecto que crea
    el mapa dependía de `[familia]`, y cada guardado vuelve a leer la familia de Dexie (objeto nuevo): la
    limpieza del efecto destruía el mapa y se creaba otro en zoom 15, sin ajustar a las zonas, y el punto
    azul del GPS no volvía (sus capas eran del mapa viejo). Ahora depende de `familia?.local_id` y la
    limpieza suelta las capas del GPS.
  - **La fila vacía de «Enviar a Campo» contaba como encuesta hecha.** `crear-en-siembra` inserta en
    `siembra.familias` una fila sin ningún paso (`step_completed` NULL, `created_by` = correo de quien
    envió). El celular decía «Predial ya diligenciado · <ese correo>» (pasó con La Guajira) y el tablero
    del SIG la contaba como encuesta devuelta. Toda lectura de encuestas filtra ahora
    `step_completed IS NOT NULL` — en esta app y en la intranet (worklist, Resultados de campo, Reporte).
    La fila se queda: es la que marca que el predio entró a Siembra. Ojo: cuando el técnico suba su
    encuesta quedan dos filas para el expediente, y `cancelar-campo` hace `.maybeSingle()` por
    `expediente_id` — sin resolver.
  - **Zona dibujada en campo y evaluada antes de sincronizar.** La evaluación la conocía por
    `revision_local_id`; al sincronizar, la revisión recibía su `zona_id` pero la evaluación no, y
    `reconciliarZonas` la partía: la zona aparecía vacía y lo capturado quedaba aparte, marcado
    `descartada`. Ahora `syncPendingRevisiones` llama a `vincularZonaNueva` (y vuelve a dejar pendiente la
    evaluación si ya estaba en la nube), `mergeZonas` reconoce la copia de la nube por `revision_local_id`
    para no duplicarla, y `reconciliarZonas` repara una zona ya partida. En producción no había pasado:
    ninguna revisión `nueva` en la base al 2026-10-15.
- **(2026-08-11) Confirmar una zona ya corregida NO la devuelve a la forma del SIG.** Bug reportado desde
  terreno: corregir el polígono → Guardar → "Confirmar" (que se lee como "confirmo mi corrección") borraba
  la geometría. `confirmarZona()` manda `geojson: null` y `upsertRevision` sobrescribía la revisión
  pendiente con los nulos; como `zonasVigentes` hace `rev.geojson ?? z.geojson`, el mapa volvía al polígono
  original, y al sincronizar viajaba `confirmada` (que en el servidor no escribe geometría), así que la
  corrección se perdía también en la nube. La fusión pasó a `fusionarRevision` en `types/revision.ts`:
  la última acción manda, pero una geometría corregida nunca se pierde por una acción posterior sin
  geometría propia. En la UI la zona corregida muestra "Ya corregida" deshabilitado.
  **Las correcciones que se perdieron antes del arreglo no son recuperables** (quedaron sin geometría tanto
  en el celular como en `geom_corregida`) — hay que rehacerlas en terreno.
- **(2026-08-05) Campo tiene la última palabra, y el SIG versiona en vez de borrar.**
  `migration_geo_versionado.sql` (Atención: pendiente de correr, ver `docs/sql/pending.sql`). El SIG destruía:
  `modo='sobreescribir'` hacía `DELETE` de `geo.zonas` y `crear_zona_union` también, así que los `zona_id`
  que el celular ya tenía dejaban de existir y `geo.revisar_zona` levantaba `'La zona X no existe'` — la
  corrección hecha en terreno **no se podía aplicar nunca**. Ahora cada subida es un lote con versión
  (`geo.zonas_lote`), lo anterior queda `vigente=false` (consultable como respaldo, `geo.zonas_historial`),
  y el RPC nunca falla: revive la zona retirada o la recrea con `p_geojson_respaldo` (la copia que manda el
  celular). `cerrar_lote` **no retira** zonas que campo ya trabajó — las deja vigentes y marcadas en
  `geo.v_zonas_conflicto` para que el SIG resuelva en la oficina viendo las dos versiones. Regla de fondo:
  la oficina propone, el terreno dispone; ninguna versión se destruye.
- **(2026-08-05) El predio descargado se puede re-sincronizar contra el SIG con un botón, en dos pasos.**
  Caso que lo motivó: el SIG subió el predio, campo lo descargó, y después el SIG cambió el límite de la
  finca y las zonas de siembra. `lib/actualizarSig.ts` + `components/ui/ActualizarSig.tsx`: el primer toque
  **solo consulta** (arma un resumen de qué cambiaría, no escribe nada en el dispositivo) y el segundo
  aplica. Sin internet el botón está deshabilitado; con `navigator.onLine === true` pero sin datos reales,
  la consulta falla (timeout 20 s) y tampoco escribe — un toque por error en terreno es inofensivo.
  Garantías verificadas de principio a fin contra la BD real (predio "La Dalia", 2026-08-05): aplicar solo
  reemplaza `zonas_sig`/`zonas_finca`/identidad en `db.familias`; revisiones, evaluaciones, encuestas y
  fotos quedan intactas; una zona que el SIG retiró y ya tenía datos capturados se conserva en la
  evaluación marcada `descartada` y visible en el módulo SIG como "Retirada por el SIG". De paso se cerró
  un agujero real: `fetchZonasPredio` devolvía `{siembra: [], finca: []}` cuando fallaba la red, así que
  cualquiera que la llamara podía sobrescribir el snapshot con cero zonas — ahora lanza.
- **(2026-07-16) El número de repeticiones del formulario biofísico (§3-§5) es el número real de zonas vigentes, nunca un dato que se le pregunte al evaluador.** Se recalcula (`reconciliarZonas` en `types/evaluacion.ts`) contra `zonasVigentes()` cada vez que se vuelve a `FamiliaDetail` o se abre `/evaluacion/:id` directamente — no queda fijo en lo que había al crear la evaluación. Si una zona ya tiene datos capturados y se descarta en el SIG después, **se conserva marcada como descartada** (no se pierde el trabajo de campo); si no tenía datos, se omite sin más. El módulo legacy `Predio` (`/predio/...`, dropdown manual "1-20 zonas") sigue existiendo pero no tiene botón de acceso en la UI — no se tocó, sigue pendiente decidir si se retira (ver punto 10 abajo).
