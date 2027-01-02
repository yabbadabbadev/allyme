# Diseño de `allyme`

**Fecha:** 2027-01-01  
**Estado:** Aprobado  

## 1. Intención y por qué

Las webs construidas con CMS y maquetadores visuales (por ejemplo, WordPress + Elementor + plugins) son sitios vivos en los que se publican y editan contenidos casi a diario. Cuando una organización debe cumplir requisitos estrictos de accesibilidad web (como WCAG 2.1/2.2 AA o normativa europea/nacional de accesibilidad), no basta con corregir una auditoría puntual: cualquier cambio de contenido o maquetación puede introducir regresiones de accesibilidad o romper flujos interactivos.

El problema actual tiene dos fricciones:
- Las herramientas profesionales de testing automatizado (Vitest, Playwright por código, CI técnico) requieren conocimientos de programación y configuración de entorno de desarrollo.
- Las extensiones manuales de navegador (como axe DevTools) no son repetibles de forma autónoma ni permiten validar recorridos interactivos complejos con evidencia automática antes/después.

**Usuaria principal:** una persona especialista en gestión web y maquetación visual (CMS/maquetador visual) **sin conocimientos de desarrollo ni código**, que trabaja en **Windows** y que **sí maneja con soltura agentes de IA por suscripción** (Claude, Antigravity, etc.) y sabe conectar servidores MCP.

**`allyme`** es una aplicación de escritorio autocontenida y multiplataforma inspirada en test runners como Vitest UI: permite ejecutar pruebas reales de accesibilidad e interacción en un navegador real de forma repetible, controlada tanto desde su interfaz gráfica como desde un agente externo vía **MCP** (sin necesidad de API tokens de IA), y apoyándose en un repositorio de GitHub dedicado como backend de peticiones y persistencia de informes mediante **GitHub Pull Request Artifacts**.

---

## 2. Objetivos, no-objetivos y anti-objetivos

### Objetivos
- **App de escritorio autocontenida y multiplataforma:** instaladores para **Windows** (usuaria principal) y **macOS** (desarrollo), sin obligar a instalar manualmente Node.js, Playwright ni extensiones de navegador ni ejecutar comandos de terminal (`curl`, etc.).
- **Testing real de accesibilidad e interacción:** ejecución en un Chromium real gestionado por la app mediante Playwright + `axe-core`, soportando interacciones reales (clics, formularios, navegación por teclado, modales), capturas antes/después y grabación de vídeo.
- **Agnóstica a la plataforma objetivo:** funciona contra cualquier sitio web (público o en borrador/staging mediante sesión local de navegador), sin acoplarse a WordPress ni a ningún CMS concreto.
- **Interfaz visual estilo Vitest UI:** tabla de tests con estado y resumen de fallos, controles de reproducción (**Play, Stop, Rewind / revisión paso a paso**) y visor claro de evidencia visual y explicación comprensible de qué falla y por qué.
- **Control externo vía MCP sin API tokens:** servidor MCP integrado para que un agente con suscripción (Claude, Antigravity, etc.) lance pruebas, consulte/edite planes y reciba los resultados y rutas de evidencia de vuelta.
- **GitHub como backend de persistencia y peticiones:** conexión a un repositorio dedicado de QA/auditoría (separado del repo de la web analizada, aunque opcionalmente pueda ser el mismo) donde:
  - Las **Issues** actúan como entrada de peticiones / seguimiento.
  - Los **Pull Requests** actúan como registro de ejecuciones y persistencia de evidencia usando **GitHub Pull Request Artifacts** (`gh-pr-artifact`): informe interactivo `embedded_html` (imágenes WebP deduplicadas, comparativa antes/después deslizador y lado a lado) + artefacto compañero `generic` Markdown con vídeos adjuntos (`--attach`).
  - El motor de ejecución (`packages/core`) es reutilizable en **GitHub Actions** para ejecuciones periódicas y alertas.
- **Alerting extensible:** soporte para notificaciones (ej. webhooks de Slack u otros canales configurables) cuando fallan pruebas o aparecen regresiones.
- **Documentación orientada a agentes:** el repositorio (`README.md`, `AGENTS.md`) explica de forma precisa cómo un agente puede instalar el MCP, configurar y arrancar `allyme`.

### No-objetivos (v1)
- Incrustar un modelo de IA propio ni requerir API keys/tokens de pago dentro de `allyme`.
- Crear una base de datos propia o un servicio cloud propietario para almacenar histórico de informes (ese rol lo cumple el repositorio QA en GitHub).
- Depender de extensiones de Chrome instaladas manualmente (como axe DevTools); la auditoría se realiza inyectando `axe-core` mediante Playwright.
- Modificar o editar directamente la web objetivo desde `allyme`.
- Compra de certificados de firma de código de pago (Apple Developer ID / Windows Authenticode) ni auto-update automático en v1.
- Gestión automática de secretos/credenciales de login en CI (la sesión autenticada en v1 es local e interactiva en la máquina de la usuaria).

### Anti-objetivos
- Exigir a la usuaria en Windows instalar Node.js, Git, herramientas de terminal o ejecutar comandos manuales para el uso diario.
- Mostrar únicamente trazas técnicas o volcados crudos de DOM/CSS sin explicación comprensible ni evidencia visual del fallo.
- Acoplar el motor de tests a Electron de tal forma que no pueda ejecutarse en modo headless dentro de GitHub Actions.
- Subir al repositorio público cualquier dato privado, nombre propio, credencial o referencia a webs reales.

---

## 3. Restricciones

- **Multiplataforma real:** desarrollo en macOS, uso principal en Windows. Las builds multiplataforma se generan de forma automatizada en CI (GitHub Actions: `macos-latest` y `windows-latest`).
- **Sin certificados de pago en v1:** distribución con firma ad-hoc / sin certificados de pago, buscando la vía con menor fricción posible para usuarios no técnicos (sin terminal ni `curl`). Para Windows, se explorará en fases posteriores firma gratuita para proyectos open-source (p. ej. SignPath.io).
- **Sin API tokens de IA:** todo el razonamiento en lenguaje natural ocurre en el agente externo con suscripción del usuario a través de MCP.
- **App sin estado persistente propio:** `allyme` genera artefactos locales por ejecución y persiste resultados oficiales en el repositorio QA de GitHub (PR Artifacts).
- **Repositorio público:** cero datos personales, nombres reales, secretos o dominios de clientes en código, ejemplos, tests o documentación.
- **Evolución iterativa y *defer commitment*:** varias decisiones de flujo (en especial cómo se convierten peticiones en lenguaje natural en tests repetibles) se dejan abiertas intencionadamente para aprender usándolo en casos reales.

---

## 4. Enfoques considerados

### Opción 1: Motor + UI web local en TypeScript (estilo Vitest UI) + servidor MCP
- **Descripción:** paquete TypeScript con Playwright + `axe-core`, servidor MCP y UI web servida en `localhost`.
- **Trade-offs:** iteración muy rápida y reutilización directa en GitHub Actions, pero en Windows obliga a que la usuaria (o su agente) gestione Node.js, CLI y entorno local, introduciendo fricción técnica desde el día 1.

### Opción 2: App de escritorio en Tauri (Rust + UI web + sidecar Node/Playwright)
- **Descripción:** binario nativo en Tauri con interfaz en webview del sistema y un proceso sidecar en Node.js para Playwright + MCP.
- **Trade-offs:** binario más ligero en RAM, pero el webview de Tauri no soporta extensiones de Chrome y Playwright exige Node.js, lo que obliga a mantener dos stacks (Rust + TypeScript) y empaquetar un runtime de Node sidecar tanto para macOS como para Windows desde el inicio.

### Opción 3: App de escritorio en Electron sobre monorepo TypeScript modular *(Elegida)*
- **Descripción:** monorepo TypeScript con núcleo desacoplado (`core`, `mcp`, `ui`) envuelto en Electron (`desktop`).
- **Trade-offs:** instalador más pesado (~150–200 MB) y mayor consumo de RAM que Tauri, pero ofrece app autocontenida multiplataforma (`.exe` y `.dmg`) desde el día 1, incluye Node.js nativamente sin sidecars, mantiene un único lenguaje (TypeScript) y permite ejecutar el mismo `core` en GitHub Actions sin depender de Electron.

**Por qué se eligió la Opción 3:** combina el requisito de aplicación autocontenida para una usuaria no técnica en Windows con la velocidad de iteración en TypeScript y la portabilidad del motor hacia GitHub Actions.

---

## 5. Arquitectura, convenciones y decisiones cerradas

### Estructura modular (monorepo TypeScript)
- **`packages/core` (motor headless):**
  - Ejecutor basado en Playwright + `@axe-core/playwright`.
  - Gestión del binario de Chromium de Playwright (aislado en el directorio de datos de la app).
  - **Soporte de páginas públicas y privadas/borrador (agnóstico al CMS):** por defecto ejecuta en contexto limpio contra URLs públicas, con opción de usar un **perfil persistente local de Chromium** (`launchPersistentContext` en `userData`, nunca subido a Git) para que la usuaria pueda iniciar sesión manualmente una vez en cualquier plataforma (CMS, staging, previews sin publicar) y lanzar las pruebas con esa sesión activa.
  - Formato declarativo mínimo de planes de test (JSON/YAML) para ejecuciones deterministas repetibles sin IA. *(Nota de defer commitment: el mecanismo exacto de conversión desde lenguaje natural o Issues hacia planes repetibles se mantiene flexible y se refinará tras validar el uso real con el agente externo vía MCP).*
  - Captura automática de fotos antes/después en pasos relevantes (con resaltado visual del elemento afectado) y grabación de vídeo.
  - Generador de informes visuales deterministas compatible con **GitHub Pull Request Artifacts**:
    - `artifact.html` (`embedded_html`): documento único autocontenido con imágenes WebP deduplicadas (calidad 90 por defecto, techo ~16 MiB) y comparativa antes/después (deslizador y lado a lado).
    - `artifact.md` (`generic` Markdown): artefacto compañero con vídeos adjuntos vía `--attach` (respetando el límite de ≤ 10 MiB por vídeo en organizaciones GitHub plan `free`).
  - Conector con el repositorio QA de GitHub y sistema de alertas extensible (Slack webhooks y otros canales).
  - Ejecutable 100 % sin Electron (CLI / GitHub Actions).
- **`packages/mcp` (interfaz para agentes):**
  - Servidor MCP local (Streamable HTTP mientras la app está abierta, evitando fricción de rutas/stdio en Windows) que permite al agente externo listar/crear/editar planes, lanzar o detener ejecuciones, leer resultados estructurados y rutas de evidencia, y operar la publicación de artefactos.
- **`packages/ui` (interfaz gráfica estilo Vitest UI):**
  - React 19 + Vite + TypeScript estricto (alineado con el stack de `react-boilerplate`).
  - Tabla de tests con estado (pendiente, ejecutando, pasado, fallido), duración y resumen de errores de accesibilidad/interacción.
  - Controles de reproducción: **Play** (ejecutar todo o un test), **Stop** (abortar ejecución), **Rewind / paso a paso** (recorrer la línea temporal de capturas antes/después y vídeo de la ejecución, y relanzar desde el inicio).
  - Panel de inspección de fallos orientado a personas no técnicas: explicación clara del fallo, criterio WCAG, elemento resaltado en capturas antes/después y vídeo.
  - Configuración mínima: perfil de sesión local (abrir navegador para login manual si aplica), repositorio QA de GitHub y destino de alertas.
- **`apps/desktop` (envoltorio Electron):**
  - Carga `packages/ui`, levanta `packages/mcp` en `127.0.0.1` y ejecuta `packages/core` en background.
  - Gestiona el primer arranque (verificación/descarga de Chromium con indicador de progreso si no está empaquetado).
  - Empaquetado multiplataforma (`.exe` para Windows y `.dmg` para macOS) automatizado vía GitHub Actions.

### Estándares de ingeniería y testing del repositorio
Alineados con las convenciones del autor:
- **TypeScript estricto:** tipos explícitos en parámetros y retornos, sin `any` (`unknown` + narrowing), alias `@/` dentro de `src/`.
- **React 19:** componentes como funciones flecha con retorno explícito `ReactElement`, imports directos desde `'react'` (sin `FC`/`React.FC` ni `React.*`), componentes pequeños (~150–200 líneas) con `.css` local y Context Providers `{ state, actions, meta }`.
- **Lint & Format:** `oxlint --deny-warnings` + `oxfmt` (nunca Prettier).
- **Testing Outside-In:** Vitest Browser Mode (`@vitest/browser-playwright`) + **`@yabbadabbadev/pepito`** + **MSW** para flujos observables de UI (`src/tests/flows/*.browser.test.tsx`, locators semánticos, helpers en `helpers.ts`, sin mocks internos); tests unitarios en Node (`--project node`) reservados para módulos puros, scripts y motor `packages/core`.
- **Decision Guards:** `docs/adr/` (MADR) con referencias `// ADR-XXXX` en código.
- **Documentación para agentes:** `AGENTS.md` + `docs/references/` + `README.md` con instrucciones claras de instalación del MCP y ejecución.

### Decisiones tomadas por el diseñador *(revisables al aprobar)*
- **Ciclo de vida de PRs en el repo QA (Fase 2):** un **PR vivo por plan de test / Issue** (rama `qa/<slug>` con un pequeño manifest JSON actualizado por ejecución para mantener diff válido e histórico en git) donde cada re-ejecución republica los PR Artifacts bajo el mismo `--name` (aprovechando el versionado nativo de GitHub PR Artifacts sin spamear nuevos PRs ni comentarios).
- **Explicaciones de accesibilidad sin LLM embebido:** en Fase 1 se utilizan los metadatos localizados de `axe-core` (español/inglés) combinados con resaltado visual del elemento en las capturas; las explicaciones detalladas adaptadas al CMS las aporta bajo demanda el agente externo de la usuaria vía MCP.
- **Idioma de la UI:** español por defecto, con textos estructurados para poder añadir inglés sin refactorizar.
- **Distribución sin certificados en v1:** en Windows, instalador `.exe` (o portable) desde GitHub Releases con aviso claro de los 2 clics de SmartScreen ("Más información → Ejecutar de todas formas", cero terminal); sin auto-update automático en v1 (solo aviso de nueva versión disponible con enlace a Releases).

### Entrega incremental
- **Fase 1 (Base usable):** monorepo con stack del autor (`oxlint`, `oxfmt`, Vitest + Pepito + MSW), `packages/core` (Playwright + `axe-core` + perfil persistente opcional + capturas antes/después + vídeo + generador de informe HTML/Markdown), `packages/ui` (tabla + Play/Stop/Rewind + visor de fallos), `packages/mcp`, `apps/desktop` (Electron) con workflow de build para Windows y macOS, y documentación `README.md` + `AGENTS.md`.
- **Fase 2 (GitHub como backend):** integración con repositorio QA de GitHub (lectura de Issues, PR vivo de resultados y publicación automática de PR Artifacts HTML + Markdown con vídeos) y evaluación de cómo refinar la traducción de lenguaje natural a planes repetibles tras probar Fase 1.
- **Fase 3 (Automatización y alertas):** reutilización de `packages/core` en GitHub Actions para ejecuciones periódicas, sistema de alertas (Slack webhooks y canales adicionales) y evaluación de firma gratuita open-source (ej. SignPath.io para Windows).

---

## 6. Decisiones delegadas al implementador

Quedan a criterio del implementador, respetando los objetivos y restricciones anteriores:
- Esquema exacto (JSON o YAML) inicial de los archivos de plan de test y su catálogo base de acciones/aserciones.
- Herramienta de empaquetado de Electron (`electron-builder` o Electron Forge) y estrategia de provisión del binario de Chromium (descarga guiada en el primer arranque a `userData` vs empaquetado directo).
- Nombres exactos de las herramientas MCP, puerto local por defecto y estrategia de fallback si el puerto está ocupado.
- Mecanismo de autenticación con GitHub desde la app en Fase 2 (por ejemplo, OAuth Device Flow o Personal Access Token).
- Formato concreto de mensajes y adaptadores para alertas (Slack webhook y futuros canales).
