# app_campo — PWA de Campo (productiva)

React + Vite + TypeScript + Dexie (offline-first) + Supabase anon (entrada con nombre + PIN desde el 2026-12-03; los datos siguen con la key anon). Es la app **productiva**
de la etapa Campo del proceso de Siembra/Restauración. Reemplazó a [`familias-res/`](../familias-res/CLAUDE.md),
que fue la prueba de concepto y quedó desactualizada.

**Contexto completo (traspaso entre sesiones):** [`CONTEXTO_APP_CAMPO.md`](CONTEXTO_APP_CAMPO.md) — léelo
antes de tocar el módulo SIG o el flujo de sincronización, tiene el detalle de qué se hizo, qué falta y decisiones
que no se deben re-litigar sin el usuario.
**Arquitectura de datos del ecosistema:** `../Intranet-AE/docs/ARQUITECTURA_DATOS.md`.

## Qué hace

**Regla vigente desde `migration_campo_primero.sql` (decisión del usuario del 2026-10-20; la migración
corrió el 2026-10-21 y se verificó por REST: 124 predios, 120 «campo primero» y 4 «SIG primero»):** todo
predio que jurídica registra (expediente `activo`) se ve en esta app de una vez, sin «Enviar a Campo» y sin
exigir cartografía. La vista deduce el flujo:
- **`sig_primero`** — el SIG le propuso sitios que siguen en juego: campo los verifica y corrige.
- **`campo_primero`** — no hay propuesta: en terreno se dibujan el **límite del predio** y los **sitios de
  siembra** desde cero y el SIG confirma después. Los sitios que dibuja campo no le cambian el flujo.

La app **nunca** crea predios: el predio existe en jurídica, lo que se dibuja son geometrías por revisiones.
Si la vista no trae la columna `flujo_campo` (una base sin la migración), la app lo tolera: todo se trata
como `sig_primero`.

**Capas de apoyo** (`geo.capas_apoyo`, RPC `geo.capas_apoyo_campo()`, una sola llamada por descarga):
referencia en el mapa —las áreas elegibles del SHP de Lácteos del Hogar: Ley del Árbol, carbono y, desde el
2026-10-21, «No elegible: cobertura o zonificación» (= Ganadería sostenible, `04`)—. Viven en la copia de
`prediosHabilitados` (no en la familia) y el módulo SIG las pinta debajo de todo, con botón para ocultarlas.
Desde el 2026-10-21 **se tocan**: un área se usa como sitio (tal cual o ajustada; es una revisión 'nueva' con
`capa_apoyo_id`) o se rechaza con motivo obligatorio (`DecisionApoyoRecord`, tabla Dexie `decisionesApoyo`,
RPC `geo.revisar_capa_apoyo`). Lo que ya hizo campo en cualquier celular llega con
`geo.decisiones_capa_apoyo_campo()` (`CapaApoyo.estado_campo`). Si la BD no tiene la migración, no hay
capas o no hay decisiones: la app sigue sin ellas.

Tres módulos por predio: **SIG** (verificar/corregir zonas de siembra en terreno, SIG II) · **Evaluación de Campo**
(AE-CAMPO-001) · **Encuesta Predial** (socioeconómica).

## Rediseño del 2026-12-03 — entrada, inicio y sincronización (pedido del usuario)

«Más organizada, botones sencillos, sin tanto verde, como la app de vehículos; entre menos botones mejor».
Publicado el 2026-12-03, después de correr `migration_campo_usuarios.sql` (verificada por REST ese día).

- **Entrada** (`components/ui/Entrada.tsx`, `lib/sesion.ts`): nombre de una lista + PIN de 4 números contra
  `siembra.campo_usuarios_lista()` / `campo_entrar()` (`../Intranet-AE/docs/sql/migration_campo_usuarios.sql`,
  bcrypt, 5 errados → 5 min). **La primera vez cada uno crea su PIN** (la lista trae `tiene_pin`; sin PIN, el que
  manda queda como suyo), a pedido del usuario: administración no reparte PIN. Si la lista estaba vieja y el PIN ya
  existía, la pantalla pasa a pedir ese. Olvido: `pin_hash = NULL` (crea otro) o `siembra.campo_pin_temporal` (solo
  editor SQL, de una sola vez). La sesión **no se cierra** en ese celular (`ae_campo_sesion`); `ae_campo_user` sigue siendo el nombre
  que leen los formularios. Los nombres son los que ya estaban en `created_by` («Víctor Calderón», «Oscar Esteban Losada
  Quintero», con alias «Oscar Losada»). No protege los datos: identifica quién llena.
- **Inicio** (`pages/Home.tsx`): «Priorizados para Ley del Árbol» (los 27 de `lib/priorizados.ts`, copia manual de
  `PRIORIZADOS_EXCEL` de la intranet, en el orden del Excel), «Otros predios», «Mis respuestas», «Sincronizar». Piezas
  en `components/ui/Simple.tsx` (blanco, borde, texto oscuro; el verde solo para una acción principal).
- **Práctica** solo en `/practica` (enlace «Practicar»): `asegurarPracticas` ya no corre en el inicio y los predios de
  práctica no aparecen en listas, en Mis respuestas ni en Sincronizar.
- **Mis respuestas** (`pages/MisRespuestas.tsx`, `lib/respuestas.ts`) reemplaza «Todos» y «Estadísticas» (y sus
  botones de borrar en la nube): solo lo que subió quien entró (nombre + alias), con el % de `lib/avance.ts` (copia de
  `Intranet-AE/lib/avance-encuestas.ts`). **Ver** o **Descargar**: descargar deja la misma encuesta/evaluación en los
  formularios con su `supabase_id`; al sincronizar se actualiza esa, no nace otra. Las firmas y fotos ya subidas no
  bajan, pero tampoco se borran al subir.
- **Una encuesta y una evaluación por predio**: al abrir el formulario, si ya hay una en la nube (de cualquiera) se
  descarga esa (`abrirEvaluacion`, `FamiliaDetail.openPredial`). Sin señal se crea aquí y **al sincronizar se sube sobre
  la que haya** (`remotaDelPredio` en `sync.ts`), juntando respuestas. Al actualizar no se cambia `created_by`.
- **Sincronizar** (`pages/Sincronizar.tsx`, `lib/sincronizar.ts`, `lib/pendientes.ts`): casilla por predio + «Sincronizar
  todo» (este también sube los registros viejos sin predio). **Ya no se sube nada solo al volver la señal** (salió
  `SyncTrigger`). Los `syncPending*` aceptan `soloFamilias`.
- **Arreglo de paso**: guardar cualquier paso de la encuesta o la evaluación la deja `pending`. Antes solo el último paso
  lo hacía, así que lo corregido en un paso del medio de una ya subida no subía nunca.
- `manual/servidor_manual.mjs` ya responde la entrada (Ana Prueba crea su PIN; Otra Persona: 1234, y 1111 es temporal) y guarda familias/evaluaciones en
  memoria. El manual PDF se rehízo el 2026-12-10 (ver § «Manual de usuario»).

## Descargar para trabajar, predios tomados y cruce entre dos personas (2026-12-10)

Pedido del usuario después de una revisión completa: «han tenido problemas aunque ya hayan precargado», y qué pasa si
Oscar y Víctor trabajan el mismo predio.

- **Por qué fallaba sin señal:** abrir la lista con señal baja la lista y los mapas, pero la encuesta y la evaluación de
  la nube se bajaban al **abrir cada formulario**, con una consulta **sin límite de tiempo**. Con señal débil (el celular
  cree estar en línea y no pasan datos) el botón quedaba cargando para siempre. Ahora `buscarRemotas` corta a los 10 s
  (`abortSignal`) y el formulario se abre igual (se crea aquí y al sincronizar se sube sobre la de la nube).
- **«Descargar para trabajar»** (ficha del predio, `lib/descarga.ts`): con señal baja la encuesta y la evaluación de la
  nube, marca `familia.descargado_at` y desde ahí sus formularios **no tocan la red**. La lista dice «Descargado».
- **Predios tomados** (`siembra.campo_predios_tomados`, RPC `campo_predios_tomados` / `campo_tomar_predio` /
  `campo_soltar_predio`): descargar toma el predio; la lista y la ficha muestran «Lo tiene Oscar · 9 dic» y descargar uno
  tomado por otro pide confirmar. **No bloquea** (un celular perdido lo dejaría trancado), solo informa. Se suelta al
  sincronizar cuando el predio no queda con nada pendiente (`soltarSincronizados`, en `lib/sincronizar.ts`). Sin la
  migración todo funciona menos el aviso. Copia en el celular: `ae_campo_tomados`.
- **Cruce entre dos personas** (`lib/fusion.ts`): antes, al sincronizar, todo lo lleno del celular pisaba la nube, también
  lo que solo venía de una descarga vieja: Víctor baja, Oscar corrige y sincroniza, Víctor sincroniza sin tocar esa
  pregunta → volvía la respuesta vieja. Ahora cada registro guarda `base_nube` (lo que había en la nube al bajarlo o
  subirlo) y **solo sube lo que se cambió en ese celular**. Si los dos cambian la misma pregunta, gana el último que
  sincroniza. Lo vacío nunca borra. Registros sin base (de antes, o creados sin señal): como antes.
- **A qué fila se sube** (`filaRemota` en `sync.ts`): la del `supabase_id` si sigue viva; si se borró o se fusionó, la
  que quede del predio; si era una encuesta borrada y no hay otra, esa misma y **se revive** (`deleted_at = null`, lo que
  pasó a mano con La Guajira el 2026-12-02). Si la consulta falla, no se sube a ciegas (el registro queda pendiente).
  Antes, un `supabase_id` de una fila borrada hacía fallar `update … .single()` en cada sincronización.
- **Sitio dibujado aquí y rechazado antes de subirlo**: se quita del celular (`rechazarSitio`). Antes viajaba como
  'descartada' sin `zona_id`, el servidor lo rechazaba y quedaba con error para siempre; `syncPendingRevisiones` ahora
  da por subidas esas (no hay nada que mandar) y manda como 'nueva' las 'modificada' sin `zona_id` (`fusionarRevision`
  ya no las produce). Pruebas: `pruebas/fusion-duplicados.test.ts`.
- `main.tsx` pide `navigator.storage.persist()`: sin eso Chrome puede borrar IndexedDB cuando falta espacio.
- Migración (**aplicada el 2026-12-10**, verificada por el MCP): `../Intranet-AE/supabase/migrations/20261210114838_campo_predios_tomados_y_duplicados.sql` (también crea el
  usuario **Desarrollo**, sin PIN, y retira las duplicadas de Las Brisas #2, La Palmera y El Diamante, con copia en
  `siembra.campo_registros_retirados`). El servidor del manual (`manual/servidor_manual.mjs`) responde las RPC nuevas.

## Cómo lee/escribe datos (sin login, anon)

- Lee `core.v_predios_campo` — vista angosta, la **única** puerta de lectura de `core.*` para anon.
- Lee geometrías vía RPC `geo.zonas_de_predio`.
- Escribe correcciones de zona **solo** vía RPC `geo.revisar_zona` (SECURITY DEFINER, idempotente por `local_id`) — nunca UPDATE/INSERT directo sobre `geo.zonas`.
- Identidad (nombre, municipio, propietario...) **nunca se duplica** en `siembra.familias`/`evaluaciones_campo` — se lee por JOIN desde `core` a través de la vista.

Si necesitas exponer un dato nuevo del núcleo a esta app, amplía `core.v_predios_campo` (o un RPC), no agregues columnas de identidad sueltas a `siembra.*`.

## El número de zonas del formulario biofísico es siempre derivado, nunca preguntado

`Evaluacion/index.tsx` repite las secciones §3-§5 una vez por zona **vigente** (`reconciliarZonas` en
`types/evaluacion.ts`, contra `zonasVigentes()` de `lib/geo.ts`) — se recalcula cada vez que se vuelve a
`FamiliaDetail` o se abre la evaluación directamente, no queda fijo en lo que había al crearla. Si una zona
ya tiene datos capturados y se descarta después en el SIG, se conserva marcada `descartada` (no se pierde
el trabajo); si no tenía datos, se omite. Existe un módulo legacy (`src/pages/Predio/`, sin botón de acceso
en la UI) que sí tiene un dropdown manual de "número de zonas" y fabrica zonas en blanco — no se tocó, ver
`CONTEXTO_APP_CAMPO.md` punto 10 de la lista de pendientes.

## "Actualizar desde el SIG" (2026-08-05) — el snapshot se refresca sin destruir nada

Un predio se descarga como **snapshot** (`familia.zonas_sig` / `zonas_finca`); si el SIG rehace el límite
o las zonas después, la app no se entera sola. El botón vive en `components/ui/ActualizarSig.tsx` sobre
`lib/actualizarSig.ts` y siempre son **dos pasos**: `consultarCambiosSig` (solo lee y arma el diff — un
toque por error no escribe nada) y `aplicarCambiosSig` (escribe, ya confirmado el resumen). Sin señal el
botón está deshabilitado; con señal falsa (antena sin datos) la consulta falla con timeout de 20 s y no
escribe.

El servidor tampoco destruye: cada subida del SIG es un **lote versionado** (`geo.zonas_lote`, backup 1,
2, 3...) y lo anterior queda `vigente=false`, no borrado — `migration_geo_versionado.sql`. Por eso
`geo.revisar_zona` ya nunca falla porque el SIG haya cambiado algo: si la zona fue retirada la **revive**,
y si el SIG la borró de raíz la **recrea** con la geometría de respaldo que manda el propio celular
(`p_geojson_respaldo`, ver `syncPendingRevisiones`). El RPC puede devolver un `zona_id` distinto al
enviado: ese es el bueno, y `remapearZonaId` reapunta familia + evaluación + revisiones.

Invariantes que **no** se pueden romper al tocar esto:
- `fetchZonasPredio` **lanza** si la consulta falla — nunca devuelve `[]` por un error de red. Una lista
  vacía significa "el SIG no tiene zonas" y sobrescribir el snapshot con eso borraría el trabajo de campo.
  Por lo mismo `refreshPrediosHabilitados` no hace `clear()` si la descarga se cayó a mitad, y aplicar se
  bloquea si el SIG responde cero zonas.
- Aplicar solo reemplaza geometrías + identidad en `db.familias`. Jamás toca `revisiones`, `evaluaciones`,
  `encuestas` ni `photos`.
- Una zona que desaparece del SIG con trabajo hecho encima **no se borra**: `zonasVigentes` la conserva
  visible (`retirada_del_sig`) y `reconciliarZonas` mantiene sus datos marcados `descartada`.

## Una geometría corregida en terreno no se pierde por una acción posterior

Bug real reportado desde campo (2026-08-06, arreglado el 11): se corrige el polígono, se guarda, y al
pulsar **"Confirmar"** —que se lee como "confirmo mi corrección"— la zona volvía a su forma original.
`confirmarZona()` manda `geojson: null` y `upsertRevision` sobrescribía la revisión pendiente con todo lo
recibido, nulos incluidos; como `zonasVigentes` resuelve `rev.geojson ?? z.geojson`, el mapa caía de vuelta
al polígono del SIG. Y al sincronizar viajaba `confirmada`, que en el servidor solo pone `estado='validada'`
sin escribir geometría: la corrección se perdía también en la nube.

La fusión vive ahora en `fusionarRevision` (`types/revision.ts`), función pura: la última acción manda,
**pero una geometría corregida nunca se pierde por una acción posterior que no traiga geometría propia**.
Confirmar una zona ya corregida la deja en `modificada` — la única acción con la que `geo.revisar_zona`
escribe la geometría nueva. En la UI, una zona con corrección local pendiente muestra "Ya corregida"
(deshabilitado) en vez de ofrecer el botón que la destruía.

## Campo primero: límite del predio y sitios desde cero (2026-10-20)

Mismo módulo SIG, no uno aparte (es el mismo mapa, el mismo GPS y la misma cola de revisiones; un segundo
camino a `geo.zonas` es justo la clase de bug que ya costó correcciones). Lo que cambió:

- `PredioHabilitado.flujo_campo` / `FamiliaRecord.flujo_campo`: lo deduce la vista (no es columna de
  `core.expedientes`). `lib/core.ts` lo pide y, si la BD no tiene `migration_campo_primero.sql` (42703), repite
  sin la columna: todo queda «SIG primero» como antes. Al reabrir un predio desde la lista se toma el flujo nuevo.
- Descarga de la lista (`refreshPrediosHabilitados`): con 120+ predios, las zonas se piden de a 6 en paralelo,
  una descarga en curso se comparte y una reciente (< 60 s) se reutiliza; sigue sin vaciar la copia si la
  señal se cae a mitad. La vista pone «Sin nombre» a los predios sin nombre: el índice de Dexie por
  `nombre_predio` deja por fuera los registros con nombre nulo.
- `RevisionRecord.tipo`: `'restauracion'` (sitio, y todas las revisiones viejas que no lo traen) o `'finca'`
  (límite del predio). `zonasVigentes` **ignora** las de límite —si no, su `zona_id` saldría como un sitio
  «retirado del SIG»— y `limitesVigentes` las resuelve aparte con las mismas reglas.
- Las revisiones de límite viajan por **`geo.revisar_zona_campo`** (con `p_tipo`); las de sitios siguen por
  `geo.revisar_zona`, sin cambio. Si el RPC nuevo no existe, la revisión queda en el celular con el aviso y se
  reintenta en cada sincronización: no se pierde.
- Módulo SIG: dos capas («Sitios de siembra» / «Límite del predio»), dibujo sobre el satelital o **trazado
  caminando** (un vértice por «Marcar punto» con el GPS, `metodo='gps'`). `fusionarRevision` aplica igual al
  límite: confirmar no borra un límite corregido.
  **Pausa y reanudar (2026-11-04):** el trazado caminando se puede pausar para revisar otra zona o capa y reanudar
  donde iba. Los puntos se guardan a
  cada paso en `localStorage` (`ae-trazo-gps:<predio>`, con su capa), así que el trazo sobrevive a cerrar la
  pantalla o la app y vuelve en pausa; se borra al guardar o descartar. Los pies, el aviso de pausa y el botón de
  abajo reanudan en vez de empezar de cero.
  **Recorrido que se graba solo (2026-11-09, reporte de campo «no marca bien el track»):** antes solo quedaban los
  puntos pulsados, con la lectura que hubiera (de antena a ±100 m o de hace 5 s), y con la pantalla apagada el
  navegador dejaba de recibir GPS. Ahora, con «Grabar el recorrido al caminar» (por defecto; preferencia del celular
  en `ae-trazo-auto`), cada lectura entra si pasa los filtros de `lib/trazo.ts`: precisión ≤ 20 m, a más de
  max(4 m, precisión/2) del último punto y sin saltos de más de 8 m/s (al reanudar no se mide la velocidad).
  «Marcar punto» sigue para esquinas exactas: rechaza lecturas de más de 15 s y pregunta si la precisión pasa de 30 m.
  Mientras se traza, la pantalla queda encendida (Wake Lock). Prueba: `pruebas/trazo-descarga.test.ts`.
- **Lista de predios sin caerse por uno (2026-11-09):** cada predio reintenta sus zonas 2 veces; si aun así falla,
  queda con su copia anterior (nunca con zonas vacías) o no entra, y `getEstadoDescarga()` lo dice: la lista muestra
  «N predio(s) de M» y un aviso con «Reintentar». Antes un solo predio fallido dejaba toda la copia vieja en silencio.
  Las capas de apoyo que fallen tampoco tumban la descarga. **Filtro «Lácteos del Hogar»**: la vista trae
  `fuente_informacion` desde `migration_vista_campo_fuente.sql` (en `../Intranet-AE/docs/sql/`, corrida y
  verificada por REST el 2026-11-13: 65 de 140 son de LDH); una base sin ella hace que la app pida sin la columna y el
  filtro no aparezca.
- **Predios vecinos en el mapa (2026-11-13, pedido de campo):** el módulo SIG dibuja en celeste punteado el límite de
  finca de todos los demás predios de la copia local (`lib/vecinos.ts`), con su nombre desde zoom 14 y «· LDH» si son de
  Lácteos del Hogar; la barra del GPS dice «En el predio vecino X» si la persona está dentro de uno. Solo contexto: no se
  tocan ni entran al encuadre. Botón para ocultarlos (preferencia del celular, `ae-ver-vecinos`). No necesita SQL: sale
  de `zonas_finca`, que ya baja para los 140 predios (al 2026-11-13, 70 con límite, 60 de ellos de LDH). El límite
  redibujado en terreno de un vecino no se ve hasta que el SIG lo confirma.
- «Actualizar desde el SIG» solo bloquea el «cero zonas» si el celular tenía zonas del SIG que perder.
- Pruebas sin red: `npm test` (Vitest; `npm run pruebas` hace lo mismo). Viven en `pruebas/*.test.ts`, con Dexie y
  Supabase de mentira en `pruebas/stubs/` (los pone `vi.mock` en cada prueba). `tsc -b` también revisa sus tipos
  (`tsconfig.pruebas.json`). GitHub Actions corre lint, tipos y pruebas en cada push y PR (`.github/workflows/ci.yml`).

## Sitios con tipo de proyecto y caracterización por sitio (2026-10-21)

Pedido del usuario. Para cualquier predio, haya o no propuesta del SIG:

- **Verificar un sitio**: confirmar, corregir o **rechazar con motivo obligatorio** (queda en las
  observaciones de la revisión; el SIG lo lee en «Resultados de campo»).
- **Tipo de proyecto por sitio** (`lib/proyectos.ts`): Ley del Árbol (`ley_arbol`), Mercado voluntario de
  carbono (`mercado_carbono`) o Ganadería sostenible (`ganaderia_sostenible`) — nombres corregidos por el usuario
  el 2026-10-27; del 21 al 27 la app guardó `conexion`/`pastoreo`, que `normalizarProyecto` y el servidor
  (`geo.anotar_revision_campo`) traducen. Confirmar exige elegirlo. Desde la capa de apoyo viene sugerido por la
  clase del shapefile (Ley del Arbol → Ley del Árbol, Mercado voluntario de carbono → Mercado voluntario de
  carbono, No elegible: cobertura o zonificación → Ganadería sostenible), pero no es una
  muleta: el técnico pone el que ve. Va en `RevisionRecord.proyecto` (lo conserva `fusionarRevision`) y en
  `ZonaData.proyecto`. Al servidor viaja **aparte** de la geometría, por `geo.anotar_revision_campo`
  (`migration_sitios_proyecto.sql`): ninguna función vieja cambió de firma, y si la migración no ha corrido la
  revisión sube igual y la anotación queda `anotacion_sync: 'pendiente'` (`syncAnotacionesPendientes` la
  reintenta).
- **Caracterización biofísica por sitio** (§3 cobertura, §4 suelo, §5 acceso): botón en el sitio confirmado,
  corregido o dibujado → `/sig/:id/sitio/:clave` (`pages/Sig/Caracterizacion.tsx`), con el sitio a la vista.
  Guarda en la misma `EvaluacionRecord.zonas`, así que sube por el camino de siempre. Ya no se llena «Zona 1,
  Zona 2…» en el formulario: el formulario general queda en §1, §2, «Sitios» (resumen y botón al mapa), §6 y
  firmas. La entrada vieja sin predio (`/evaluacion/nueva`) conserva los pasos por zona.
- **Una evaluación por predio**: `lib/evaluacion.ts` (`abrirEvaluacion`) la abre o la crea para la ficha y la
  caracterización, con una apertura en curso por predio y la creación dentro de una transacción (en el ensayo,
  React montando dos veces creaba dos evaluaciones del mismo predio).
- **Ya no se teclean**: evaluador 1 y 2 (quien evalúa es quien entra al celular; sale la firma del evaluador
  2), código del predio (de jurídica: catastral o matrícula), encuestador.
- **Números**: `ZonaData.numero_mapa` es el número del sitio en el mapa; `zona_numero` renumera sin los
  rechazados y lo siguen usando las fotos viejas (`zona_<n>_…`). Las fotos de un sitio caracterizado desde el
  editor SIG usan `ZonaData.foto_clave` (`sitio_<uuid>_…`, `prefijoFotos`).
- Excel de las preguntas frente a los TR de Corpoamazonia (Áreas de Vida): `docs/Formularios_vs_TR_Corpoamazonia.xlsx`.

## Preguntas revisadas con Sebastián (2026-11-13)

Comentarios de Sebastián al correo sobre las preguntas (numeración del Excel `docs/Formularios_vs_TR_Corpoamazonia.xlsx`).
Las respuestas son JSON por sección (`seccion_*_data`, `sec_*`): **nada de esto necesitó SQL**, y las llaves viejas
quedan en los tipos como opcionales para leer lo ya capturado (el Reporte de la intranet muestra lo que venga).

- Evaluación: sin operador celular (8) ni experiencia en restauración (14); «tiempo desde vía pública» → centro
  urbano más cercano + tiempo (`centro_urbano`, `tiempo_desde_centro_urbano`) (9); «protección individual de
  plántulas» → «¿Hay que aislar el sitio con cerca…?» (`requiere_aislamiento`) (22); sin «complejidad logística
  global» (35): la dicen medio de acceso, camino y tiempo.
- Encuesta: sin altitud (57, sale del modelo de elevación); techo/paredes/piso → `estructura_vivienda` (65-67);
  «problemas de acceso al mercado» → opciones `dificultades_venta` (90); sin rangos de ingreso, que además se
  pisaban (91) → `leche_vendida_mes_litros`; nuevas `fuente_ingreso_principal` + `otras_fuentes_ingreso`;
  Ganadería: `inversion_wwf` (Cercado / Acueducto ganadero / Banco de proteína / Ninguno).
- Tipo de proyecto del sitio (51, «Pastoreo»): ya estaba resuelto el 2026-10-27 (Ley del Árbol / Mercado voluntario
  de carbono / Ganadería sostenible).
- `ChkGroup` acepta `exclusiva` («Ninguno»/«Ninguna» desmarca las demás).

## Requisitos de Corpoamazonia — Ley del Árbol (2026-11-23)

Correo de Julie (20-nov) con la matriz «Matriz de requisitos Corpoamazonia – Ley del Árbol (Áreas de Vida)»
(SharePoint, sitio Leydelrbol › CORPOAMAZONIA › Lineamientos siembra y monitoreo). Se hicieron las 9 filas con
«¿Cambiar formulario antes de campo? = Sí». Todo JSON, sin SQL; llaves opcionales:

- EB §2 (predio): `interes_participar` (P05), `conservar_despues_2_anios` + `tipo_acuerdo`/`tipo_acuerdo_otro` (P04).
- EB §3 (por sitio): `especies_regeneracion` + foto `foto_especies_id` → `foto_especies_url` (`<prefijo>_especies`,
  P11); `distancia_bosque_m`, `colinda_bosque_ronda`, `conecta_fragmentos` (P12); `hay_cerca`, `estado_cerca`,
  `tipo_cerca_recomendada` (P20); `hormiga_arriera`, `otras_plagas` (P22).
- EB §4 (por sitio): textura «Franco»; `muestra_suelo` + `codigo_muestra_suelo` (P07); `se_puede_mecanizar` +
  `motivo_mecanizar`, `vegetacion_competidora` (+ `pasto_introducido_cual`, `vegetacion_competidora_otra`) (P21).
- ES §1: `autoriza_tratamiento_datos` al inicio (Ley 1581, P15). No bloquea la encuesta: solo avisa.
- Sin hacer: la lista de especies de SARA en P11 (queda texto libre) y decidir si `inversion_wwf` (ES 64) aplica.
  Los formularios de siembra, monitoreo de parcelas y mantenimiento (pestaña «Calendario de entregas») están por diseñar.

## Predios de práctica (capacitación) — `lib/practica.ts`

Dos predios locales, uno por flujo, que `asegurarPracticas()` crea en el inicio si faltan: **Práctica 1 ·
Verificar al SIG** (límite + 3 sitios) y **Práctica 2 · Campo primero** (sin límite ni sitios, con una capa de
apoyo de ejemplo guardada en la propia familia: `FamiliaRecord.capas_apoyo`, que solo usa la práctica).
`es_practica` hace que `lib/sync.ts` los marque «sincronizados» sin tocar la red. Las geometrías nacen en
Florencia y se regeneran alrededor del GPS apenas hay predio **y** GPS (efecto en `Sig/index.tsx`, no en el
callback del GPS: si el primer fix llegaba antes que el predio y el celular estaba quieto, la práctica se
quedaba lejos). «Empezar de nuevo» (`reiniciarPractica`) borra sitios, límite, evaluación con fotos y encuesta.
El primer encuadre del mapa va **sin animación**: Leaflet ignora cualquier cambio de vista mientras anima un zoom.

## Manual de usuario — `manual/`

`Manual_Usuario_App_Campo.pdf` se rehace cuando cambie la app: `node manual/servidor_manual.mjs` (entrada
`app_campo-manual` de `.claude/launch.json`: un «Supabase» con predios y personas **inventados** y la app en
:5190), `node manual/capturas.mjs` (puppeteer-core con el Chrome instalado; `npm install` dentro de `manual/`)
y `python manual/build_manual.py` (reportlab, con Poppins y Fraunces convertidas a TTF en `manual/fuentes/`).
Las fincas de ejemplo están en potreros de Morelia (`manual/centro.mjs`); el guion pone el GPS dentro de cada una.
Rehecho el **2026-12-10** (19 páginas, 27 capturas): entrada con PIN, priorizados, «Descargar para trabajar», «Lo tiene…»,
tipo de proyecto, rechazo con motivo, caracterización por sitio, capa de apoyo, trazo con pausa, Mis respuestas y
Sincronizar. **Arrancar el servidor de ejemplo de nuevo antes de cada corrida de `capturas.mjs`**: guarda en memoria el PIN
que crea «Ana Prueba» y la segunda corrida ya no ve la pantalla de crear PIN. Los predios 1, 2 y 4 del ejemplo usan los
tres primeros id de `lib/priorizados.ts` para salir en «Priorizados» (nombres y geometrías siguen inventados).
**El manual está dentro de la app** (enlace «Manual» al pie del inicio, ruta `/manual`, `pages/Manual.tsx`): `build_manual.py`
deja cada página como imagen en `src/assets/manual/` (las precachea el service worker: se ve sin señal; ~1,3 MB) y el
PDF en `public/descargas/` (solo descarga, excluido de `navigateFallback`). Android no muestra un PDF dentro de la app
instalada, por eso las páginas van como imágenes. Después de rehacer el manual hay que publicar la app.

## Fotos: cámara o galería (2026-12-10)

`components/ui/PhotoCapture.tsx` (todas las fotos de los formularios) tiene dos botones: **Tomar foto** (input con
`capture="environment"`, abre la cámara) y **Galería** (input sin `capture`). Hasta ese día había un solo input con
`capture`, y en Android eso abre la cámara directo sin dejar escoger una foto ya tomada, aunque el botón dijera
«Tomar foto / Galería».

## Fotos y firmas que no subían (2026-12-14)

Hasta ese día **ninguna** foto ni firma llegó al bucket `campo-fotos`: la subida usa `upsert: true` y el bucket
solo tenía la política de INSERT para `anon`; el upsert pide también SELECT (y UPDATE si el archivo ya existe).
Storage respondía `42501 new row violates row-level security policy` y la app solo lo escribía en la consola,
marcaba la evaluación como subida y dejaba `foto_*_url: null`. Arreglo del permiso:
`../Intranet-AE/supabase/migrations/20261214150901_campo_fotos_subida.sql`. En la app:
- `uploadPhoto`/`uploadSignature` devuelven el motivo; si algo no sube, la evaluación queda en `error` con
  «N foto(s) o firma(s) sin subir: …» (se ve en Sincronizar) y la foto guarda `sync_error`.
- `syncPendingEvaluaciones` también toma las evaluaciones ya subidas que tienen fotos `pending`, y Sincronizar
  cuenta «N foto(s) sin subir» por predio (`lib/pendientes.ts`): las fotos que quedaron en los celulares suben solas.
- La URL de cada foto se pone **por el nombre del campo** (`lib/fotos.ts`, `<prefijo>_<campo>`), no por
  `foto_*_id`: al subir, la copia del celular cambia el id por la URL y el enlace se perdía.
- Quitar una foto (la X) borra del celular todas las de ese campo, para que no se pegue a la zona por su nombre.
- El formulario (`PhotoCapture`) muestra la foto aunque la zona ya no tenga `foto_*_id`: busca la última del campo
  en el celular y, si no hay, la de la nube (`urlNube` = `foto_*_url`). Debajo dice «Guardada en el celular · falta
  sincronizar» o «Subida a la nube». Antes, después de sincronizar, la foto desaparecía del formulario y la gente
  creía que se había perdido.
Pruebas: `pruebas/fotos-subida.test.ts`.

**Avisos del inicio** (`lib/avisos.ts`, `components/ui/Avisos.tsx`, 2026-12-14): tarjetas arriba del inicio,
calculadas con lo que hay en el celular (sin servidor de notificaciones: se ven al abrir la app, con o sin
señal). La primera: «N fotos por subir» con los predios; en rojo si la última vez no subieron. «Subir fotos»
abre Sincronizar con esos predios ya marcados (`/sincronizar?marcar=fotos`). La lista de predios también dice
«N fotos por subir». Un aviso nuevo se agrega en `avisosDePendientes`. Pruebas: `pruebas/avisos.test.ts`.
El usuario **Desarrollo** ve además un aviso de muestra («3 fotos por subir (ejemplo)», `avisoDeEjemplo`), para
enseñar cómo se ve sin dejar fotos pendientes en un celular.

## Estilo (2026-10-20)

Paleta del manual 2024 y las familias de Tailwind remapeadas a la marca en `src/index.css` (como la intranet):
`gray` cálido, `emerald`/`teal` bosque, `amber` ámbar, `red` arcilla, `blue` pizarra. Utilidades propias:
`cabecera`, `vidrio`, `vidrio-oscuro`, `tarjeta`, `rotulo`, `boton` + `boton-bosque|ambar|pizarra|arcilla|vidrio`,
`boton-mapa`. Poppins + Fraunces van **dentro** de la app (`src/assets/fuentes`, solo latín) para que existan sin
señal. Los colores del mapa NO pasan por la paleta (son los de `lib/colores-campo.ts` de la intranet).
No escribas hexadecimales en clases: usa `bosque`, `ambar`, `hueso`…

## Reglas

- No ejecutar DDL. Desde el 2026-12-07 las migraciones nuevas van en `../Intranet-AE/supabase/migrations/` (skill `nueva-migracion`; las de `docs/sql/` son el historial) y las aplica el usuario.
- `migration_zona_revision.sql` **ya se corrió** (2026-07-28) y `migration_geo_versionado.sql` también (2026-08-11, verificado por REST el 12: `geo.zonas_lote` existe, `revisar_zona` con 10 argumentos sin sobrecarga duplicada). Las correcciones de zonas hechas en campo sincronizan.
  `migration_sitios_proyecto.sql` (tipo de proyecto, capa de apoyo que se trabaja) **ya corrió** (verificado el
  2026-11-04 por REST y el 2026-12-10 por el MCP: las tres RPC existen y 72 revisiones traen proyecto).
  `migration_campo_primero.sql` corrió el 2026-10-21 (`revisar_zona_campo`, `decidir_limite`, `capas_apoyo_campo`
  y `geo.capas_apoyo` verificados por REST), y ese mismo día la carga de Elegibilidad LDH (fuera del repo):
  9 límites de predio y 187 áreas elegibles como capa de apoyo en 38 predios.
- **Esta app es productiva con gente real usándola.** Al 2026-08-12: 2 predios en campo (La Dalia y Versalles), 27 revisiones de zonas sincronizadas, evaluadores "José Jarlinson vega" y "Natalia". Antes de tocar el flujo de sincronización, ten presente que hay trabajo de terreno en juego.
- `.env` trae la anon key (gitignored) — no hay service role aquí, esta app no la necesita.
- Local: `npm install && npm run dev` (puerto 5173). Type-check: `tsc -b --noEmit`. Build: `npm run build`.
