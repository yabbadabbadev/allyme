# Diseño: releases automáticas con `release-please` e integración con Electron

- **Issue:** [yabbadabbadev/allyme#14](https://github.com/yabbadabbadev/allyme/issues/14)
- **Fecha:** 2027-01-02
- **Tamaño:** Cambio pequeño (configuración de `release-please` y GitHub Actions, sin cambios en el código de aplicación)

## Intención y por qué

Automatizar el versionado semántico, la generación de `CHANGELOG.md` y la publicación de GitHub Releases en `allyme` siguiendo el patrón de `yabbadabbadev/yabbadabbadev`, garantizando que los instaladores multiplataforma de Electron (Windows `.exe` NSIS/portable y macOS `.dmg`) se compilen con la versión exacta del tag y se adjunten a cada release sin intervención manual.

## Objetivos, no objetivos y anti-objetivos

**Objetivos**
- Mantener una Release PR automática en `main` con el bump semántico y `CHANGELOG.md` mediante `googleapis/release-please-action`.
- Sincronizar la versión de `package.json` raíz, `apps/desktop/package.json` y sus entradas en `package-lock.json` en el mismo commit de release para que `npm ci` siga pasando y `electron-builder` empaquete la versión del tag.
- Compilar los instaladores de Windows y macOS del commit exacto del tag cuando `release-please` publique una release y adjuntarlos sin sobrescribir las notas de release.
- Destrabar `PR CI` y habilitar `squash` auto-merge en la Release PR mediante `release-automerge.yml` y `RELEASE_PLEASE_TOKEN`.
- Mantener la ejecución manual (`workflow_dispatch`) para generar artefactos de prueba sin crear release.

**No objetivos**
- Publicar paquetes en npm (todos los paquetes son `private: true`).
- Versionar los paquetes internos `packages/{contracts,core,mcp,ui}` ni sus referencias internas `"@allyme/*"`; se quedan en `0.1.0`.
- Cambiar la versión fija `'0.1.0'` de `packages/mcp/src/server.ts`.
- Configurar firma de código de pago para Windows o macOS.

**Anti-objetivos**
- Romper `npm ci` en `PR CI` o en el build de Electron por desfase entre `package.json` y `package-lock.json`.
- Acoplar la creación de releases o el disparo del build de Electron a la disponibilidad de `RELEASE_PLEASE_TOKEN`.
- Sobrescribir el cuerpo o título de la GitHub Release generados por `release-please` al subir los instaladores.
- Usar actions sin fijar a su commit SHA completo de 40 caracteres.

## Restricciones del repositorio

- Rama por defecto: `main`, protegida por `main-ruleset` (requiere PR, resolución de hilos, check obligatorio `Test, lint, format y build` y rama al día). `allow_auto_merge` y `allow_squash_merge` están activos.
- No hay tags git todavía; la versión actual en todos los `package.json` es `0.1.0`.
- No hay secrets configurados todavía en el repositorio; `RELEASE_PLEASE_TOKEN` debe crearlo el propietario del repo (paso manual fuera de Git).
- `GITHUB_TOKEN` no dispara otros workflows (`pull_request` ni `push: tags`).
- Convenciones: GitHub Actions fijadas a commit SHA completo de 40 caracteres + comentario de versión, y `node-version-file: .nvmrc`.
- Repositorio público: sin tokens, credenciales ni datos privados.

## Enfoques considerados

### 1. Auto-merge de la Release PR
- **Elegido — Auto-merge con `RELEASE_PLEASE_TOKEN`:** replica `yabbadabbadev/yabbadabbadev` con `.github/workflows/release-automerge.yml`. Destraba `PR CI` y activa squash auto-merge automáticamente. Requiere crear el secret `RELEASE_PLEASE_TOKEN`.
- **Descartado — Merge manual solo con `GITHUB_TOKEN`:** añade fricción manual en cada release (disparar/reabrir `PR CI` si no arranca y mergear a mano).

### 2. Alcance de versionado y sincronización de `package-lock.json`
- **Elegido — Solo raíz + `apps/desktop` con `extra-files` (JSONPath):** `release-type: "node"` actualiza `package.json` y `extra-files` actualiza `apps/desktop/package.json` (`$.version`) y `package-lock.json` (`$.version`, `$.packages[''].version` y `$.packages['apps/desktop'].version`) en el mismo commit. Los `packages/*` internos se quedan en `0.1.0`.
- **Descartado — Monorepo completo en lockstep:** toca 6 `package.json` y múltiples referencias/entradas en `package-lock.json` en cada release sin necesidad práctica, porque el único artefacto distribuible es la app Electron.

### 3. Integración con el build de Electron
- **Elegido — Opción A: todo encadenado en `.github/workflows/release.yml`:** el job `release` corre `release-please-action` con `GITHUB_TOKEN`; el job `build` (`windows-latest` + `macos-latest`) depende de `release` y hace checkout del tag exacto; el job `attach-assets` sube `.exe` y `.dmg` a la release ya creada.
- **Descartado — Opción B: dos workflows separados disparados por tag:** exigiría pasar `RELEASE_PLEASE_TOKEN` a `release-please-action`, acoplando también la publicación de releases y builds al PAT.

## Diseño acordado

1. **`release-please-config.json`**
   - Paquete raíz `.` con:
     - `release-type`: `"node"`
     - `changelog-path`: `"CHANGELOG.md"`
     - `include-component-in-tag`: `false`
     - `bump-minor-pre-major`: `true`
     - `bump-patch-for-minor-pre-major`: `false`
     - `initial-version`: `"0.1.0"`
     - `extra-files`:
       - `apps/desktop/package.json` (`type: "json"`, `jsonpath: "$.version"`)
       - `package-lock.json` (`type: "json"`, `jsonpath: "$.version"`)
       - `package-lock.json` (`type: "json"`, `jsonpath: "$.packages[''].version"`)
       - `package-lock.json` (`type: "json"`, `jsonpath: "$.packages['apps/desktop'].version"`)
2. **`.release-please-manifest.json`**
   - `{ ".": "0.1.0" }`
3. **`.github/workflows/release.yml`** (`name: release`)
   - Triggers: `push: branches: [main]` y `workflow_dispatch`.
   - `permissions: contents: read` a nivel de workflow; permisos ampliados solo en los jobs que los necesitan.
   - `concurrency` por workflow/ref sin cancelar en progreso (`cancel-in-progress: false`).
   - Job `release` (`ubuntu-latest`, `permissions: contents/pull-requests/issues: write`, `if: github.event_name == 'push'`): ejecuta `googleapis/release-please-action@27f1e904f8f8f51ba798e71484ab92895a74d0dc # v5.0.4` con el `GITHUB_TOKEN` por defecto y expone outputs `release_created` y `tag_name`.
   - Job `build` (`windows-latest` + `macos-latest`, `needs: release`, `if: always() && (github.event_name == 'workflow_dispatch' || needs.release.outputs.release_created == 'true')`): hace checkout del `tag_name` cuando viene de `release`, instala con `npm ci` usando `.nvmrc`, ejecuta `npm run build`, empaqueta con `electron-builder` sin firma de pago y sube `allyme-windows` / `allyme-macos` como artefactos.
   - Job `attach-assets` (`ubuntu-latest`, `needs: [release, build]`, `if: needs.release.outputs.release_created == 'true'`, `permissions: contents: write`): descarga los artefactos (`actions/download-artifact`) y los sube con `gh release upload "$TAG_NAME" dist-artifacts/*.exe dist-artifacts/*.dmg --clobber` para no modificar el título ni las notas generadas por `release-please`.
4. **`.github/workflows/release-automerge.yml`** (`name: release-automerge`)
   - Trigger: `workflow_run` sobre `workflows: ['release']`, `types: [completed]`.
   - Condición: `github.event.workflow_run.event == 'push' && github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_branch == 'main'`.
   - Usa `RELEASE_PLEASE_TOKEN` para localizar la PR abierta de `release-please--branches--main` (autor `app/github-actions`, etiqueta `autorelease: pending`, no fork).
   - Comprueba los runs de `pr.yml` para `headRefOid` con `GITHUB_TOKEN`; si no existe ningún run activo ni completado (ni siquiera disparado, o atascado en `action_required`), cierra y reabre la PR para lanzar `PR CI`.
   - Activa `gh pr merge --auto --squash` (o `gh pr merge --squash` directo si `mergeStateStatus == 'CLEAN'`).
   - Falla explícitamente con `::error::` si `RELEASE_PLEASE_TOKEN` no está configurado.
5. **Documentación / nota operativa**
   - Incluir en la descripción de la PR la instrucción manual para crear el secret `RELEASE_PLEASE_TOKEN` en GitHub (fine-grained PAT con permisos `contents: write` y `pull-requests: write` sobre `yabbadabbadev/allyme`).

## Decisiones que quedan para la implementación

- Comprobar localmente en la fase de implementación que `npm ci` acepta los JSONPath actualizados (simulando un bump de versión en `package.json`, `apps/desktop/package.json` y `package-lock.json` sin commitear el bump).
- Verificar los SHAs completos de las actions ya presentes en `release.yml` (`actions/checkout`, `actions/setup-node`, `actions/upload-artifact`, `actions/download-artifact`) y reutilizarlos tal cual.
- Validar la sintaxis YAML de los workflows y ejecutar `npm run lint`, `npm run format:check`, `npm test -- --run` y `npm run build` antes de abrir la PR en Draft.
- Recordar el requisito `strict_required_status_checks_policy`: si `release-please` actualiza la Release PR mientras entra otro commit a `main`, la rama de la Release PR se actualiza en el siguiente push o automáticamente desde GitHub.
