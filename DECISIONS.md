# Registro de Decisiones Técnicas (migrado a `docs/adr/`)

Las decisiones arquitectónicas de `allyme` se gestionan ahora como **ADR individuales** (formato MADR ligero) en [`docs/adr/README.md`](docs/adr/README.md).

Equivalencia de los registros anteriores:

| ID anterior | Nuevo ADR                                                         |
| ----------- | ----------------------------------------------------------------- |
| `DEC-001`   | [`ADR-0001`](docs/adr/0001-electron-sobre-monorepo-typescript.md) |
| `DEC-002`   | [`ADR-0002`](docs/adr/0002-axe-core-inyectado-con-playwright.md)  |

Para crear o validar decisiones nuevas, consulta [`docs/adr/README.md`](docs/adr/README.md) (`npm run adr:new`, `npm run adr:sync`, `npm run adr:check`).
