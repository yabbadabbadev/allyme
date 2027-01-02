# ADR-0001: Electron sobre monorepo TypeScript modular

- **Estado:** Aceptada
- **Fecha:** 2027-01-01
- **Alcance:** repo

## Contexto

`allyme` debe entregarse como una aplicación de escritorio autocontenida multiplataforma (Windows como plataforma principal de uso y macOS para desarrollo), sin exigir a la persona usuaria final instalar Node.js, Git ni ejecutar comandos de terminal. Al mismo tiempo, el motor de pruebas debe poder reutilizarse en GitHub Actions de forma _headless_.

## Opciones evaluadas

1. **Motor + UI web local en TypeScript (`localhost`):** iteración rápida, pero obliga a gestionar Node.js y terminal en Windows.
2. **Tauri (Rust + webview + sidecar Node/Playwright):** menor consumo de RAM, pero duplica el stack (Rust + TypeScript) y complica empaquetar un runtime de Node para Playwright.
3. **Electron sobre monorepo TypeScript con npm workspaces** (`packages/contracts`, `packages/core`, `packages/ui`, `packages/mcp`, `apps/desktop`).

## Decisión

Adoptar la opción 3: Electron sobre un monorepo TypeScript modular.

## Consecuencias

- **Positivas:**
  - Un único lenguaje (TypeScript) y entorno de ejecución (Node.js incluido en Electron).
  - Instaladores autocontenidos (`.exe` y `.dmg`) generados en CI.
- **Negativas / trade-offs:**
  - Mayor peso de instalador (~150–200 MB) y consumo de RAM que Tauri, asumido como trade-off aceptable frente a la simplicidad operativa.
  - `packages/core` y `packages/contracts` deben mantenerse **100 % desacoplados de Electron** para poder ejecutarse en CLI y GitHub Actions.

## Referencias

- Migrado desde `DEC-001` en [`DECISIONS.md`](../../DECISIONS.md).
- Especificación inicial: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](../superpowers/specs/2027-01-01-allyme-design.md).
