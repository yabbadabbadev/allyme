# Registro de Decisiones Arquitectónicas (ADR)

Este directorio contiene las decisiones arquitectónicas relevantes de `allyme` siguiendo una adaptación ligera de **MADR** (_Markdown Architectural Decision Records_).

## Índice de decisiones

<!-- adr-index:start -->

| ID                                                                     | Decisión                                                                  | Estado   | Fecha      | Alcance                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------- | -------- | ---------- | -------------------------- |
| [ADR-0001](0001-electron-sobre-monorepo-typescript.md)                 | Electron sobre monorepo TypeScript modular                                | Aceptada | 2027-01-01 | repo                       |
| [ADR-0002](0002-axe-core-inyectado-con-playwright.md)                  | Auditoría de accesibilidad mediante `axe-core` inyectado con Playwright   | Aceptada | 2027-01-01 | packages/core              |
| [ADR-0003](0003-mcp-local-streamable-http-sin-llm-embebido.md)         | Servidor MCP local por Streamable HTTP sin LLM embebido                   | Aceptada | 2027-01-01 | packages/mcp, apps/desktop |
| [ADR-0004](0004-releases-automaticas-con-release-please-y-electron.md) | Releases automáticas con `release-please` encadenado a `electron-builder` | Aceptada | 2027-01-02 | ci, apps/desktop           |

<!-- adr-index:end -->

> La tabla entre `<!-- adr-index:start -->` y `<!-- adr-index:end -->` se genera automáticamente con `npm run adr:sync` y se verifica en CI con `npm run adr:check`.

## Cuándo crear un ADR (y cuándo no)

- **Sí crear un ADR** cuando una decisión sea difícil de revertir o afecte a varios paquetes, al contrato público/MCP, a la arquitectura de CI/releases, a la seguridad o a restricciones del proyecto (por ejemplo, elegir una librería central, cambiar el formato de persistencia o modificar la frontera entre `core` y `desktop`).
- **No crear un ADR** para refactors locales, correcciones de bugs, ajustes de estilo o planes puntuales de implementación. Los diseños temporales de una _feature_ o cambio grande viven en `docs/superpowers/specs/`.

## Ciclo de vida e inmutabilidad

Estados válidos:

- `Propuesta`: en discusión o pendiente de aprobar en una PR.
- `Aceptada`: decisión vigente.
- `Rechazada`: opción descartada documentada para evitar repetir el debate.
- `Obsoleta`: ya no aplica porque el contexto o la funcionalidad dejó de existir.
- `Superada por ADR-XXXX`: reemplazada por una decisión posterior (debe referenciar un ADR existente).

Los ADR aceptados son **inmutables en su fondo**: si una decisión cambia, no reescribas el archivo original. Crea un ADR nuevo que explique el cambio y actualiza únicamente el campo **Estado** del ADR antiguo a `Superada por ADR-XXXX`.

## Comandos

```bash
# Crear un nuevo ADR a partir de docs/adr/0000-plantilla.md y actualizar el índice
npm run adr:new -- "Título de la decisión" --alcance packages/core

# Regenerar el índice en docs/adr/README.md
npm run adr:sync

# Validar numeración, formato, metadatos, referencias cruzadas e índice
npm run adr:check
```

## Referencias en código y trabajo en paralelo

- En el código fuente, enlaza decisiones no obvias mediante comentarios `// ADR-XXXX` (por ejemplo, `// ADR-0001`).
- Si dos subworktrees/PRs en paralelo toman el mismo número `NNNN`, al hacer _rebase_ sobre `main` renumera tu archivo al siguiente entero libre, actualiza el encabezado `# ADR-NNNN:` y todas las referencias al ID o archivo anterior (metadatos `Superada por ADR-XXXX`, enlaces Markdown y comentarios `// ADR-XXXX` en código), ejecuta `npm run adr:sync` y comprueba `npm run adr:check`.
