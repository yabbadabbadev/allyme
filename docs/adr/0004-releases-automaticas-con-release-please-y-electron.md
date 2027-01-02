# ADR-0004: Releases automáticas con `release-please` encadenado a `electron-builder`

- **Estado:** Aceptada
- **Fecha:** 2027-01-02
- **Alcance:** ci, apps/desktop

## Contexto

Es necesario automatizar el versionado semántico, el `CHANGELOG.md` y la publicación de GitHub Releases con instaladores multiplataforma de Electron (Windows `.exe` NSIS/portable y macOS `.dmg`) sin pasos manuales y respetando la protección de `main` (`PR CI` obligatorio y `strict_required_status_checks_policy`). Además, `GITHUB_TOKEN` no dispara otros workflows al crear PRs o tags.

## Opciones evaluadas

1. **Merge manual solo con `GITHUB_TOKEN`:** introduce fricción en cada release (disparar checks y mergear manualmente).
2. **Versionado en _lockstep_ de todo el monorepo:** actualiza 6 `package.json` y múltiples entradas en `package-lock.json` en cada release aunque el único artefacto distribuible es la app Electron.
3. **Dos workflows separados disparados por tag:** obliga a pasar `RELEASE_PLEASE_TOKEN` a `release-please-action`, acoplando la publicación de releases y builds al PAT.
4. **`release-please` en un workflow encadenado (`release` → `build` → `attach-assets`)** versionando solo raíz + `apps/desktop` vía `extra-files` (JSONPath en `package-lock.json`), más `release-automerge.yml` con `RELEASE_PLEASE_TOKEN` para destrabar `PR CI` y activar _squash auto-merge_.

## Decisión

Adoptar la opción 4: versionar únicamente el paquete raíz y `apps/desktop` (junto con sus entradas en `package-lock.json`), encadenar los jobs `release`, `build` y `attach-assets` dentro de `.github/workflows/release.yml` usando `GITHUB_TOKEN`, y aislar el uso de `RELEASE_PLEASE_TOKEN` en `.github/workflows/release-automerge.yml`.

## Consecuencias

- **Positivas:**
  - `npm ci` y `electron-builder` se mantienen sincronizados con la versión exacta del tag.
  - Los artefactos `.exe` y `.dmg` se suben con `gh release upload --clobber` sin sobrescribir las notas generadas por `release-please`.
  - La creación de releases y builds no queda acoplada a la validez de `RELEASE_PLEASE_TOKEN`.
- **Negativas / trade-offs:**
  - Los paquetes internos `packages/{contracts,core,mcp,ui}` conservan su versión interna fija en `0.1.0`.
  - El auto-merge de la Release PR depende de que `RELEASE_PLEASE_TOKEN` esté configurado como secreto de organización/repositorio.

## Referencias

- Diseño completo: [`docs/superpowers/specs/2027-01-02-release-please-design.md`](../superpowers/specs/2027-01-02-release-please-design.md).
- Workflows: [`.github/workflows/release.yml`](../../.github/workflows/release.yml) y [`.github/workflows/release-automerge.yml`](../../.github/workflows/release-automerge.yml).
- Configuración: [`release-please-config.json`](../../release-please-config.json) y [`.release-please-manifest.json`](../../.release-please-manifest.json).
