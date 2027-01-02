# Diseño: vídeo tutorial de `allyme` para el `README.md` (HyperFrames)

**Fecha:** 2027-01-02  
**Estado:** Aprobado (en ejecución — tras `git pull` `b1a5c8c`)  
**Enfoque elegido:** A — «La hoja de prueba»

## 1. Intención y por qué

`allyme` combina aplicación de escritorio (Playwright + `axe-core`), servidor MCP local sin API tokens, comparador visual antes/después e informes deterministas `embedded_html` + Markdown. Quien llega al repositorio público en GitHub necesita entender **en menos de un minuto y sin sonido** cómo funciona de extremo a extremo.

**Audiencia:**
- Personas no técnicas (gestión web/CMS) que quieren ver si la herramienta es visual y manejable.
- Desarrolladores o usuarios técnicos que evalúan conectar su agente vía MCP.

**Idea central que debe quedarse al final:**
> *Auditas accesibilidad real desde tu app o tu agente, ves el antes y después, y compartes un informe completo.*

## 2. Objetivos, no-objetivos y anti-objetivos

### Objetivos
- Vídeo tutorial de **~60 s** (`1920×1080`, 30 fps) en español, pensado para embeberse en `README.md` y entenderse **sin locución**.
- Estructura clara en **capítulos cortos** separados por **separadores de sección** editoriales (`~1,3 s` cada uno).
- **Web demo local sintética** (`127.0.0.1`) con fallos WCAG reales (contraste insuficiente, control sin etiqueta accesible, estado de foco oculto o equivalente) que se corrigen en una segunda pasada para demostrar un **antes/después auténtico**.
- **Automatización real:** script de captura que levanta la web demo local y `allyme`, guarda/ejecuta el plan vía MCP (o UI), captura la app en vivo con los fallos reales, abre el informe real (`artifact.html` + `agent-summary.md`), aplica la corrección en la demo y re-ejecuta para confirmar el cambio a `Pasado`.
- **Identidad nativa de `allyme`:** paleta *optical proof-sheet* (`#f5f5f3` piedra, `#ffffff` superficie, `#17181a` tinta grafito, `#0f6b6e` verde petróleo y estados semánticos `#146c43` / `#b42318` / `#9a3b12` / `#8a4f00`).
- **Música y SFX discretos:** cama instrumental suave y efectos sutiles en transiciones de capítulo, clics y badges de estado; 100 % legible también en silencio.
- **Cero subtítulos quemados:** títulos grandes y breves (≤ 8 palabras por línea) + etiquetas junto al elemento de la UI; el `.mp4` final se entrega limpio.

### No-objetivos
- Locución ni avatar/presentador.
- Usar URLs de clientes o sitios web externos de terceros.
- Commitear el proyecto de HyperFrames, capturas brutas o el `.mp4` final dentro de Git.
- Capturar la UI definitiva antes del `git pull` tras los cambios en marcha en la otra sesión.

### Anti-objetivos
- Grabar una demo con botones en posiciones que ya estén obsoletas respecto a `main`.
- Volcar listas con viñetas, tres tarjetas en fila o texto largo ilegible en un embed de README.
- Incluir rutas personales, nombres de usuario del sistema operativo, dominios reales o credenciales en las capturas.
- Usar estética *dark-tech* genérica ajena a `allyme` o efectos gratuitos (partículas, brillos, *glows*).

## 3. Restricciones

- **Repositorio público (`AGENTS.md`):** solo `http://127.0.0.1:<puerto>` (o `example.com`) y datos sintéticos ficticios en la demo y en el título de la ventana/rutas visibles.
- **Compuerta de `git pull`:** la captura real de la UI **no empieza** hasta que se confirme que la otra sesión terminó sus cambios de interfaz y se haga `git pull`.
- **Ubicación del proyecto de vídeo:** `artifacts/tutorial-video/` (ya cubierto por `.gitignore`), para mantener limpio Git y no interferir con `npm run verify`.
- **Publicación en `README.md` (decisión técnica de peso):** para que el `<video>` pueda incrustarse directamente en `README.md` vía drag-and-drop en GitHub (`user-attachments`, límite habitual de **10 MB** en plan Free), se generarán dos salidas locales: un máster de alta calidad (`renders/allyme-tutorial-hq.mp4`) y una copia optimizada **≤ 9,5 MB** (`renders/allyme-tutorial-readme.mp4`, H.264 2-pass ~1,1 Mbps, muy nítida al predominar UI plana y tarjetas editoriales). El `.mp4` se sube fuera de Git.
- **Sin servicios de pago:** HyperFrames, FFmpeg, Playwright y audio libre local (sin HeyGen ni APIs de pago).
- **Legibilidad en embed:** texto de lectura ≥ 28 px en `1080p`, contenido clave dentro del margen seguro del 80–90 %.
- **Tipografía:** fuente local/bundled válida en HyperFrames (Inter / sans limpia + mono para rutas/URLs MCP).

## 4. Enfoques considerados

### A. «La hoja de prueba» *(Elegida)*
- **Concepto:** un único caso trabajado de principio a fin (la web demo local con 3 fallos WCAG), siguiendo la estética clara *optical proof-sheet* de `allyme`. Capítulos con separadores editoriales de número grande + barra de progreso teal.
- **Trade-off:** más sobria que un vídeo de lanzamiento oscuro, a cambio de encajar con la identidad real de la app y ser mucho más clara como tutorial dentro del README.

### B. «Del chat al informe»
- **Concepto:** un rail técnico continuo donde `plan.json` viaja por Agente → `allyme` → Chromium → Informe.
- **Trade-off:** explica muy bien la arquitectura, pero reduce protagonismo a la interfaz visual de `allyme` y a la comparativa antes/después.

### C. «Sala de control»
- **Concepto:** separadores oscuros de alto contraste (`#111316`) con tipografía cinética agresiva y zooms rápidos a los controles.
- **Trade-off:** muy llamativa, pero más cerca de un teaser comercial que de un tutorial tranquilo y fácil de seguir sin sonido.

## 5. Storyboard («La hoja de prueba» — ~60 s, 1920×1080, 30 fps)

### Paleta y lenguaje visual
- **Fondo base:** `#f5f5f3` con retícula muy sutil de prueba gráfica (`rgba(23,24,26,0.045)`).
- **Superficies:** `#ffffff` con borde `1px solid rgba(23,24,26,0.09)` y radio `12px`.
- **Tinta principal:** `#17181a` · **Secundaria:** `#43464b` · **Muted:** `#5c6066`.
- **Acento único:** `#0f6b6e` (usado con moderación: número/barra de capítulo, foco activo, palabra clave, cierre).
- **Semánticos:** `#146c43` (pasado), `#b42318` (fallo), `#9a3b12` (grave), `#8a4f00` (en curso).
- **Verdad del producto (`BeforeAfterCompare`):** el comparador arrastrable de `allyme` y de `artifact.html` compara `antes` ↔ `después` **dentro de un mismo paso** (p. ej. página limpia ↔ elemento resaltado en rojo o pre/post-interacción), **no** entre dos ejecuciones distintas. Por eso el comparador real se muestra sobre el paso fallido, y la corrección `broken → fixed` se muestra como una re-ejecución real que pasa de `Fallido` a `Pasado` (más un corte limpio de la web demo corregida).

### Estructura de escenas (`1 frame = 1/30 s`)

- **BANNED por defecto:** fondo oscuro espacial, partículas/glows, *fade-up* repetido en cada bloque, 3 tarjetas iguales en fila, logotipo fijado permanentemente en esquina, listas con viñetas, subtítulos quemados abajo.

| ID | Tiempo | Duración | Tipo / Patrón | Título / Copy en pantalla (sin voz) | Visuales, gráficos y acción real |
| --- | --- | --- | --- | --- | --- |
| `00-hook` | `0.0–4.0s` | `4.0 s` | Gancho (web real) | `3 fallos ocultos en tu web` | Aparece la web demo local (`127.0.0.1`) limpia en marco de navegador; barrido teal horizontal marca 3 zonas con cajas/etiquetas reales (contraste, etiqueta, foco). Frame 0 ya muestra la web nítida (sin pantalla en blanco ni logo solo). |
| `01-sep` | `4.0–5.3s` | `1.3 s` | Separador | `01 · Conecta tu agente` | Tarjeta editorial piedra + número `01` grande + línea de progreso teal (1/5). |
| `01-mcp` | `5.3–12.0s` | `6.7 s` | Diagrama + UI real | `MCP local, sin API tokens` | Diagrama limpio que crece paso a paso (`Agente IA` → `127.0.0.1:4173/mcp` → `allyme`) junto a recorte real del botón/popover de MCP de la app y acción de copiar URL. *(Etiqueta pequeña: funciona con Claude, Cursor, Antigravity)*. |
| `02-sep` | `12.0–13.3s` | `1.3 s` | Separador | `02 · Ejecuta las pruebas` | Separador editorial `02` + barra teal (2/5). |
| `02-run` | `13.3–22.5s` | `9.2 s` | Grabación real + zoom | `Chromium real, un clic` | App `allyme` a gran escala: llega el plan en vivo vía SSE, se pulsa **Reproducir** (zoom suave al control), la tabla `TestTable` pasa de `Ejecutando` a estados `Pasado` / `Fallido` con contadores reales. Nota visual discreta junto al chip `Pública`: `Efímera o Borrador con login local`. |
| `03-sep` | `22.5–23.8s` | `1.3 s` | Separador | `03 · Inspecciona cada fallo` | Separador editorial `03` + barra teal (3/5). |
| `03-inspect` | `23.8–33.5s` | `9.7 s` | Grabación real + callouts | `Qué falla, dónde y por qué` | Selección del test fallido en `TestTable` → abre `FailureInspector`: callouts teal señalan el criterio WCAG, la explicación legible en español y el tirador real de `BeforeAfterCompare` deslizándose dentro del paso (`Antes` ↔ `Después`), además de los nuevos botones **`Copiar MD`** / **`Descargar .md`** del propio test en la cabecera del inspector. |
| `04-sep` | `33.5–34.8s` | `1.3 s` | Separador | `04 · Comparte el informe` | Separador editorial `04` + barra teal (4/5). |
| `04-report` | `34.8–44.5s` | `9.7 s` | Grabación real + artefactos | `HTML interactivo y resumen MD` | Desde el botón **`Informe`** de la barra superior (ejecución **con fallos**), se abre `artifact.html` real (resumen visual, severidades y comparador arrastrable del paso) y una vista compacta del resumen Markdown del test exportado desde el inspector (`Copiar MD` / `Descargar .md`). *(Nota discreta: `artifact.md` y el vídeo quedan en la carpeta de informes).* |
| `05-sep` | `44.5–45.8s` | `1.3 s` | Separador | `05 · Corrige y verifica` | Separador editorial `05` + barra teal (5/5). |
| `05-fix` | `45.8–54.5s` | `8.7 s` | Web corregida + re-run real | `Vuelves a lanzar y pasa en verde` | Breve plano de la web demo en modo `fixed` (contraste/etiqueta/foco corregidos; etiqueta clara *Demo corregida*) → corte a `allyme`, clic en **Play** y el estado cambia de rojo `Fallido` a verde `Pasado` con `0` violaciones. |
| `06-outro` | `54.5–60.0s` | `5.5 s` | Cierre editorial | `allyme` / `Accesibilidad real, desde tu app o tu agente.` | Marca `allyme` construida con trazo teal limpio + una sola frase + línea discreta `Windows · macOS · MCP local · GitHub Releases`. Mantiene 2,5 s quieto al final. |

*(Duración total: `60.0 s` exactos — `1800 frames` a `30 fps`.)*

### Bocetos de encuadre

**Separador de sección (`~1.3 s`):**
```text
┌────────────────────────────────────────────────────┐
│  [retícula suave piedra #f5f5f3]                   │
│                                                    │
│     02                      [═══════░░░░░░░░░░]    │
│     Ejecuta las pruebas                            │
│     ────────────────────────────────────────────   │
│                                                    │
└────────────────────────────────────────────────────┘
```

**Grabación de app con callout y etiqueta lateral / superior:**
```text
┌────────────────────────────────────────────────────┐
│  Chromium real, un clic            [02 · Ejecutar] │
│  ┌──────────────────────────────────────────────┐  │
│  │  ┌───────────┐  ┌─────────────────────────┐  │  │
│  │  │           │  │  ventana real de allyme │  │  │
│  │  │  TestTable│  │  (sin barra SO/rutas    │  │  │
│  │  │  en vivo  │  │   personales visibles)  │  │  │
│  │  └───────────┘  └─────────────────────────┘  │  │
│  │             (o) anillo teal focal            │  │
│  └──────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────┘
```

**Diagrama `01-mcp` (crece de izquierda a derecha):**
```text
┌────────────────────────────────────────────────────┐
│  MCP local, sin API tokens                         │
│                                                    │
│   [ Agente IA ] ──→ [ 127.0.0.1:4173/mcp ] ──→ [ allyme ]
│    Claude / Cursor      Streamable HTTP          local    │
│    Antigravity                                            │
│                  ┌──────────────────────────┐             │
│                  │ recorte popover MCP real │             │
│                  └──────────────────────────┘             │
└────────────────────────────────────────────────────┘
```

### Política de audio (música + SFX discretos)
- **Música:** pista instrumental libre/generada localmente, cálida y minimalista (marimba/synth suave o pulso acústico neutro), volumen bajo (~`-18 a -22 LUFS` respecto a picos), con *fade-in* de `0,6 s` y *fade-out* de `1,8 s`.
- **SFX:**
  - *Paper flip / soft tick* en cada separador de capítulo (`01`–`05`).
  - Clic suave sincronizado en botones clave (`Copiar URL`, `Play`, selección de fallo, apertura de informe).
  - Pequeño acorde/chime discreto cuando la prueba pasa a verde (`Pasado`) en `05-fix`.
  - *Slide* muy sutil al arrastrar el comparador `Antes/Después` en `03-inspect` y `04-report`.
- **Regla de oro:** si el usuario ve el vídeo completamente mudo en GitHub, no se pierde ninguna información.

## 6. Automatización de captura y plan en dos fases (decisión técnica)

Todo vive en `artifacts/tutorial-video/` (ignorado por Git):
- **Fase A (puede prepararse antes del `git pull`, tras aprobar este diseño):**
  - `demo-site/`: servidor HTTP local en `127.0.0.1` con toggle `?mode=broken` / `?mode=fixed` representando un portal ficticio neutro (sin marcas reales ni datos personales).
    - **Modo `broken`:** al menos 3 fallos reales detectables por `axe-core` + interacción: contraste insuficiente (`color-contrast`), control sin etiqueta accesible (`label` / `button-name`) e imagen informativa sin `alt` (`image-alt`).
    - **Modo `fixed`:** los mismos 3 fallos corregidos limpiamente para que la segunda pasada pase en verde.
  - Esqueleto de proyecto HyperFrames (`index.html`, separadores editoriales `01-sep`..`05-sep`, diagrama `01-mcp`, cierre `06-outro`) + preparación de música y SFX discretos libres de derechos.
- **Fase B (tras tu aviso y `git pull`):**
  - Revisar los botones/posiciones actualizados en `packages/ui`.
  - `capture/`: script Playwright que arranca `demo-site` y `allyme` con `userData`/`reportsDir` aislados en `artifacts/tutorial-video/tmp-userdata/` (sin tocar `~/Documents/allyme` ni exponer rutas reales), guarda un `TestPlan` vía MCP real (`save_plan`), ejecuta `mode=broken` para grabar `02-run`, `03-inspect` (`FailureInspector` + `BeforeAfterCompare` del paso) y `04-report` (`artifact.html` + `agent-summary.md` reales del run fallido), y después cambia a `mode=fixed` para grabar `05-fix` pasando a `Pasado`.
  - `assets/`: clips transcodificados (30 fps, GOP corto `-g 30`) y capturas HiDPI para recortes/zooms limpios.
  - `renders/`: `allyme-tutorial-hq.mp4` (máster) y `allyme-tutorial-readme.mp4` (≤ 9,5 MB para incrustar en GitHub `README.md`).

## 7. Riesgos y detalles a cuidar al ejecutar

1. **Cambios de UI pendientes en otra sesión:** no se ejecuta el paso de captura ni se fijan coordenadas de resaltado/zoom hasta hacer `git pull` y revisar los botones/labels actuales de `packages/ui`.
2. **Privacidad en pantalla:** usar un `userData` y `reportsDir` temporal neutro (o ocultar la ruta absoluta si aparece en `SettingsModal` / `ReportMenu`). Nunca grabar el escritorio completo ni la barra de menú de macOS.
3. **HiDPI / nitidez de texto:** capturar en viewport limpio (`deviceScaleFactor: 2` para screenshots fijos y ≥ `1920×1080` para vídeo), sin recortar con escalado borroso.
4. **Latencia de `axe-core` / Chromium:** los tiempos de espera reales durante `run_plan` se recortan/aceleran ligeramente o se sincronizan por clip para mantener el capítulo `02-run` en `~9 s` sin tiempos muertos.
5. **Música y FFmpeg:** comprobar `npx hyperframes doctor --json` al arrancar la construcción; verificar que las licencias de audio sean libres/sintetizadas localmente sin atribución restrictiva en un repo público.
6. **Subida al README:** el `.mp4` se mantiene fuera de Git; al entregar se dan las instrucciones exactas para subirlo (drag-and-drop en GitHub Issue/PR o Release asset) e incrustarlo en `README.md`.

## 8. Qué queda para la fase de implementación (tras aprobación + `git pull`)

- Elección exacta de copy final de cada tarjeta de UI/demo web (en español neutro, ficticio).
- Síntesis o selección de música de fondo y SFX discretos libres de derechos.
- Coordenadas exactas de zoom/anillos teal sobre la UI actualizada tras el `git pull`.
- Ajustes finos de ritmo (±0,5 s por escena) al revisar la *preview* de HyperFrames.
