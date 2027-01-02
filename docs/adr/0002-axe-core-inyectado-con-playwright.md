# ADR-0002: Auditoría de accesibilidad mediante `axe-core` inyectado con Playwright

- **Estado:** Aceptada
- **Fecha:** 2027-01-01
- **Alcance:** packages/core

## Contexto

Las auditorías manuales con extensiones de navegador (como axe DevTools) no son repetibles de forma autónoma, no se integran en flujos interactivos ni generan evidencia automática antes/después en CI o en ejecuciones desatendidas.

## Opciones evaluadas

1. **Cargar una extensión de Chrome manualmente en cada instalación:** depende de configuración por máquina y no funciona de forma desatendida en CI.
2. **Inyectar `axe-core` programáticamente mediante `@axe-core/playwright`** sobre un Chromium gestionado por `allyme`.

## Decisión

Inyectar `axe-core` con Playwright (`@axe-core/playwright`) sin depender de extensiones externas de navegador.

## Consecuencias

- **Positivas:**
  - Cero instalación manual de extensiones para la persona usuaria.
  - Ejecución repetible e idéntica en local y en GitHub Actions.
  - Soporte de sitios públicos (contexto efímero) y páginas privadas/borrador (perfil persistente local en `userData`, nunca versionado en Git).
- **Negativas / trade-offs:**
  - `allyme` debe gestionar la provisión y actualización del binario de Chromium en la máquina local.
  - En Fase 1 se utilizan los metadatos localizados de `axe-core` (`es`/`en`) junto con capturas anotadas antes/después, sin explicaciones generadas por un LLM propio (ver ADR-0003).

## Referencias

- Migrado desde `DEC-002` en [`DECISIONS.md`](../../DECISIONS.md).
- Especificación inicial: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](../superpowers/specs/2027-01-01-allyme-design.md).
