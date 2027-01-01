# Registro de Decisiones Técnicas (`DECISIONS.md`)

Este archivo documenta las decisiones arquitectónicas cerradas del proyecto. En el código fuente se referencian mediante comentarios `// DEC-XXX`.

---

## DEC-001: Electron sobre monorepo TypeScript modular

- **Estado:** Aceptada
- **Fecha:** 2027-01-01
- **Contexto:** `allyme` debe entregarse como una aplicación de escritorio autocontenida multiplataforma (Windows como plataforma principal de uso y macOS para desarrollo), sin exigir al usuario final instalar Node.js, Git ni ejecutar comandos de terminal. Al mismo tiempo, el motor de pruebas debe poder reutilizarse en GitHub Actions de forma _headless_.
- **Opciones evaluadas:**
  1. Motor + UI web local en TypeScript (`localhost`): iteración rápida, pero obliga a gestionar Node.js y terminal en Windows.
  2. Tauri (Rust + webview + sidecar Node/Playwright): menor consumo de RAM, pero duplica el stack (Rust + TypeScript) y complica empaquetar un runtime de Node para Playwright.
  3. Electron sobre monorepo TypeScript con npm workspaces (`packages/contracts`, `packages/core`, `packages/ui`, `packages/mcp`, `apps/desktop`).
- **Decisión:** Adoptar la opción 3 (Electron sobre monorepo TypeScript modular).
- **Consecuencias:**
  - Un único lenguaje (TypeScript) y entorno de ejecución (Node.js incluido en Electron).
  - Instaladores autocontenidos (`.exe` y `.dmg`) generados en CI.
  - Mayor peso de instalador (~150–200 MB) y consumo de RAM que Tauri, asumido como trade-off aceptable frente a la simplicidad operativa.
  - `packages/core` y `packages/contracts` deben mantenerse **100 % desacoplados de Electron** para poder ejecutarse en CLI y GitHub Actions.

---

## DEC-002: Auditoría de accesibilidad mediante `axe-core` inyectado por Playwright (sin extensiones de Chrome)

- **Estado:** Aceptada
- **Fecha:** 2027-01-01
- **Contexto:** Las auditorías manuales con extensiones de navegador (como axe DevTools) no son repetibles de forma autónoma, no se integran en flujos interactivos ni generan evidencia automática antes/después en CI o en ejecuciones desatendidas.
- **Opciones evaluadas:**
  1. Cargar una extensión de Chrome manualmente en cada instalación.
  2. Inyectar `axe-core` programáticamente mediante `@axe-core/playwright` sobre un Chromium gestionado por `allyme`.
- **Decisión:** Inyectar `axe-core` con Playwright (`@axe-core/playwright`) sin depender de extensiones externas de navegador.
- **Consecuencias:**
  - Cero instalación manual de extensiones para la persona usuaria.
  - Ejecución repetible e idéntica en local y en GitHub Actions.
  - Soporte de sitios públicos (contexto efímero) y páginas privadas/borrador (perfil persistente local en `userData`, nunca versionado en Git).
  - En Fase 1 se utilizan los metadatos localizados de `axe-core` (`es`/`en`) junto con capturas anotadas antes/después; no se incrusta ningún LLM ni se requieren API tokens.
