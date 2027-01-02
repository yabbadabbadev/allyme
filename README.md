# allyme

Aplicación de escritorio y motor _headless_ de testing real de accesibilidad (WCAG) e interacción web, construida sobre Playwright, `axe-core`, React 19, Electron y MCP.

> **Estado actual:** Fase 1 completa a nivel de arquitectura (monorepo con `@allyme/contracts`, `@allyme/core`, `@allyme/ui`, `@allyme/mcp` y `@allyme/desktop`).

## Demo

Breve recorrido en vídeo (**60 s**, sin necesidad de audio) por el flujo completo de `allyme`: conexión MCP local, ejecución en Chromium real, inspección de fallos WCAG con comparativa antes/después, informe HTML/Markdown y verificación tras corregir.

<!-- Arranca la edición de README.md en GitHub, borra esta línea y arrastra aquí allyme-tutorial-hq.mp4 -->

## Instalar y usar en Windows (sin terminal ni código)

No necesitas instalar Node.js, Git ni abrir la línea de comandos.

1. Descarga el archivo **`.exe`** desde la página de [Releases](https://github.com/yabbadabbadev/allyme/releases) (elige el instalador `Setup.exe` o la versión portable).
2. Haz doble clic para abrirlo. Como la versión v1 se distribuye **sin certificado comercial de pago**, Windows SmartScreen mostrará un aviso azul la primera vez:
   - **Clic 1:** pulsa **«Más información»**.
   - **Clic 2:** pulsa **«Ejecutar de todas formas»**.
3. En el **primer arranque**, `allyme` comprobará si el navegador interno Chromium está descargado. Si aún no lo está, lo descargará automáticamente mostrando una barra de progreso (y un botón **«Reintentar descarga»** si falla la conexión).
4. Una vez lista, verás la interfaz visual de `allyme` con la tabla de tests, los controles **Play / Stop / Rewind**, el comparador antes/después y la URL del servidor **MCP** local en la barra superior.

> **macOS:** descarga el archivo `.dmg` desde Releases, arrastra `allyme` a _Aplicaciones_ y ábrelo. Al distribuirse con firma ad-hoc en v1, la primera vez puedes abrirlo con clic derecho → **Abrir**.

## Probar páginas en borrador o con inicio de sesión

Por defecto, `allyme` ejecuta cada prueba en un navegador limpio (efímero). Si necesitas auditar una página privada, en staging o en borrador:

1. Pulsa **«Abrir sesión persistente»** en la barra superior de `allyme`.
2. Inicia sesión manualmente en la ventana de navegador que se abrirá.
3. Cambia el selector **«Modo de sesión»** a **Persistente (borrador)** y lanza tus pruebas.

La sesión se guarda únicamente en tu equipo (dentro de la carpeta de datos local de la app) y nunca se sube a GitHub.

## Conectar tu agente de IA mediante MCP

Mientras `allyme` está abierta, levanta un servidor MCP local (**Streamable HTTP** en `127.0.0.1`). No requiere API tokens ni claves de IA dentro de la app.

- **URL por defecto:** `http://127.0.0.1:4173/mcp`
- **Botón rápido:** puedes copiar la URL exacta desde la barra superior de `allyme` (por si el puerto 4173 estaba ocupado y eligió otro automáticamente).
- **Archivo de descubrimiento local (`mcp.json`):**
  - Windows: `%APPDATA%\allyme\mcp.json`
  - macOS: `~/Library/Application Support/allyme/mcp.json`
  - Linux: `~/.config/allyme/mcp.json`

### Claude Code

Con Claude Code (Streamable HTTP directo; sustituye la URL si `allyme` muestra otro puerto):

```bash
claude mcp add --transport http allyme http://127.0.0.1:4173/mcp
```

### Claude Desktop

El archivo `claude_desktop_config.json` de Claude Desktop no acepta `url` HTTP directamente para servidores locales. Usa el puente stdio→HTTP (`mcp-remote`) mediante `command` y `args` (sustituye la URL si `allyme` muestra otro puerto):

```json
{
  "mcpServers": {
    "allyme": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://127.0.0.1:4173/mcp"]
    }
  }
}
```

### Cursor

Cursor acepta Streamable HTTP directo en `~/.cursor/mcp.json` o `.cursor/mcp.json` del proyecto:

```json
{
  "mcpServers": {
    "allyme": {
      "url": "http://127.0.0.1:4173/mcp"
    }
  }
}
```

### Antigravity

Antigravity acepta Streamable HTTP directo usando `serverUrl`:

```json
{
  "mcpServers": {
    "allyme": {
      "serverUrl": "http://127.0.0.1:4173/mcp"
    }
  }
}
```

Una vez conectado, tu agente podrá usar las herramientas `list_plans`, `get_plan`, `save_plan`, `run_plan`, `stop_run` y `get_run_report`.

## Estructura del monorepo

- [`packages/contracts`](packages/contracts): tipos TypeScript compartidos y validación de planes (`@allyme/contracts`).
- [`packages/core`](packages/core): motor _headless_ con Playwright + `@axe-core/playwright` (`runner/`) y generador de informes deterministas `embedded_html` y Markdown (`report/`).
- [`packages/ui`](packages/ui): interfaz gráfica estilo Vitest UI en React 19 + Vite.
- [`packages/mcp`](packages/mcp): servidor MCP local (Streamable HTTP en `127.0.0.1`).
- [`apps/desktop`](apps/desktop): aplicación de escritorio Electron, servidor API/SSE local, provisión de Chromium y empaquetado Windows/macOS.

## Requisitos y comandos de desarrollo

- Node.js LTS según [`.nvmrc`](.nvmrc).
- npm workspaces (incluido con Node.js).

```bash
# Instalar dependencias de forma reproducible
npm ci

# Ejecutar tests (sin modo watch)
npm test -- --run

# Lint estricto (sin warnings)
npm run lint

# Comprobar o aplicar formato (oxfmt)
npm run format:check
npm run format

# Compilar todos los workspaces
npm run build

# Ejecutar la app Electron en desarrollo (requiere build previo)
npm run dev --workspace=apps/desktop

# Empaquetar instalador para el sistema operativo actual
npm run package --workspace=apps/desktop
```

## Releases multiplataforma

El workflow [`.github/workflows/release.yml`](.github/workflows/release.yml) compila instaladores sin firma de pago en:

- `windows-latest`: `.exe` (instalador NSIS) + `.exe` (portable).
- `macos-latest`: `.dmg` (firma ad-hoc).

Puede lanzarse manualmente (`workflow_dispatch`) o automáticamente al publicar un tag `v*`.

## Documentación

- Especificación de diseño: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](docs/superpowers/specs/2027-01-01-allyme-design.md)
- Decisiones arquitectónicas (ADR / MADR): [`docs/adr/README.md`](docs/adr/README.md)
- Guía para agentes y convenciones del repositorio: [`AGENTS.md`](AGENTS.md)

## Privacidad

Este repositorio es público. No subas credenciales, datos personales, nombres reales ni URLs privadas de clientes en código, tests, ejemplos o documentación.
