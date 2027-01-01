# allyme

Aplicación de escritorio y motor _headless_ de testing real de accesibilidad (WCAG) e interacción web, construida sobre Playwright, `axe-core`, React 19, Electron y MCP.

> **Estado actual:** Fase 1 en desarrollo (Slice 1: monorepo base, `@allyme/contracts`, tooling y CI).

## Estructura del monorepo

- [`packages/contracts`](packages/contracts): tipos TypeScript compartidos y validación de planes (`@allyme/contracts`).
- `packages/core` _(próximamente)_: motor Playwright + `@axe-core/playwright` y generador de informes visuales deterministas (`embedded_html` y Markdown).
- `packages/ui` _(próximamente)_: interfaz gráfica estilo Vitest UI en React 19 + Vite.
- `packages/mcp` _(próximamente)_: servidor MCP local (Streamable HTTP en `127.0.0.1`).
- `apps/desktop` _(próximamente)_: aplicación de escritorio Electron para Windows y macOS.

## Requisitos de desarrollo

- Node.js LTS según [`.nvmrc`](.nvmrc) (fuente única de verdad).
- npm workspaces (incluido con Node.js).

## Comandos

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
```

## Documentación

- Especificación de diseño: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](docs/superpowers/specs/2027-01-01-allyme-design.md)
- Decisiones técnicas: [`DECISIONS.md`](DECISIONS.md)
- Guía para agentes y convenciones del repositorio: [`AGENTS.md`](AGENTS.md)

## Privacidad

Este repositorio es público. No subas credenciales, datos personales, nombres reales ni URLs privadas de clientes en código, tests, ejemplos o documentación.
