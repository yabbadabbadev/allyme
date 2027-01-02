## Resumen

<!-- Describe qué cambia esta PR y por qué. -->

Closes #
Parte de #

## Decisiones arquitectónicas (ADR)

- [ ] No introduce ni cambia decisiones arquitectónicas.
- [ ] Crea o actualiza un ADR en `docs/adr/` (validado con `npm run adr:check`).

## Verificación

```bash
npm ci && npm test -- --run && npm run lint && npm run format:check && npm run adr:check && npm run build
```

- [ ] Tests en verde (`npm test -- --run`)
- [ ] Lint y formato en verde (`npm run lint && npm run format:check`)
- [ ] ADRs válidos y sincronizados (`npm run adr:check`)
- [ ] Build en verde (`npm run build`)
