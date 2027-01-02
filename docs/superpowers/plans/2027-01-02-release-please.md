# Release Please e integración con Electron — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Configurar `release-please` para automatizar versionado semántico, `CHANGELOG.md`, auto-merge de la Release PR y publicación de instaladores multiplataforma Electron (Windows `.exe` NSIS/portable y macOS `.dmg`).

**Architecture:** Dos archivos de configuración en raíz (`release-please-config.json` y `.release-please-manifest.json`) sincronizan `package.json`, `apps/desktop/package.json` y sus entradas en `package-lock.json` mediante `extra-files` (JSONPath). `.github/workflows/release.yml` encadena `release` (`release-please-action` con `GITHUB_TOKEN`) → `build` (checkout del tag exacto en `windows-latest` y `macos-latest`) → `attach-assets` (`gh release upload --clobber` sin tocar notas ni título). `.github/workflows/release-automerge.yml` reacciona al fin de `release`, desbloquea `pr.yml` si no hay runs activos ni completados y activa `squash` auto-merge con el organization secret `RELEASE_PLEASE_TOKEN`.

**Tech Stack:** GitHub Actions, `googleapis/release-please-action` (`v5.0.4`), `gh` CLI, `jq`, npm workspaces (`package-lock.json` v3), `electron-builder`.

**Spec:** [`docs/superpowers/specs/2027-01-02-release-please-design.md`](../specs/2027-01-02-release-please-design.md)

## Global Constraints

- Rama por defecto: `main`, protegida por `main-ruleset` (PR obligatoria, resolución de hilos, check `Test, lint, format y build`, rama al día).
- `RELEASE_PLEASE_TOKEN` ya existe como organization secret asignado a `yabbadabbadev/allyme`.
- Todas las GitHub Actions fijadas a commit SHA completo de 40 caracteres + comentario de versión.
- `node-version-file: .nvmrc` en todo job que use Node.js.
- Solo se versionan `package.json` raíz, `apps/desktop/package.json` y sus entradas en `package-lock.json`; `packages/*` y `packages/mcp/src/server.ts` permanecen en `0.1.0`.
- `release-please-action` usa `GITHUB_TOKEN` (no `RELEASE_PLEASE_TOKEN`).
- No modificar título ni cuerpo de la GitHub Release al subir instaladores.
- Repositorio público: sin tokens, credenciales ni datos privados.
- Validación final del repo con `npm test -- --run && npm run lint && npm run format:check && npm run build`.

## Review Focus

- `npm ci` falla si las 3 expresiones JSONPath sobre `package-lock.json` (`$.version`, `$.packages[''].version`, `$.packages['apps/desktop'].version`) no cubren todo lo que valida npm lockfile v3 -> cubierto por prueba temporal de bump + `npm ci --dry-run` (sin dejar cambios) en Task 1.
- En `workflow_dispatch`, el job `release` se omite (`skipped`) y `build` necesita `always()` + fallback `github.ref` en checkout para no omitirse ni fallar con `ref: ""` -> cubierto en Task 2.
- En `attach-assets`, no hay `actions/checkout`, por lo que `gh release upload` fallaría sin `GH_REPO: ${{ github.repository }}` -> cubierto en Task 2.
- Si `pr.yml` nunca llega a dispararse (`total_count == 0`) en la Release PR creada por `GITHUB_TOKEN`, comprobar solo `action_required` dejaría la PR bloqueada indefinidamente -> `release-automerge.yml` hace close/reopen cuando `has_active_or_done == 0` en Task 3.
- El campo `workflows: ['release']` en `release-automerge.yml` debe coincidir literalmente con `name: release` de `release.yml`, o el auto-merge jamás se disparará -> comprobado explícitamente en Task 3.

---

## Estructura de archivos

- Crear: `release-please-config.json` — configuración de `release-please` y `extra-files` JSONPath.
- Crear: `.release-please-manifest.json` — versión inicial `0.1.0`.
- Modificar: `.github/workflows/release.yml` — renombrar a `name: release`, añadir job `release`, encadenar `build` (checkout del tag exacto) y reemplazar publicación por `attach-assets` (`gh release upload --clobber`).
- Crear: `.github/workflows/release-automerge.yml` — auto-merge con `RELEASE_PLEASE_TOKEN` y reactivación de `pr.yml` si no hay runs activos ni completados.

---

### Task 1: Configurar `release-please` y manifest inicial

**Files:**
- Create: `release-please-config.json`
- Create: `.release-please-manifest.json`

**Interfaces:**
- Consumes: versión actual `0.1.0` de `package.json`, `apps/desktop/package.json` y `package-lock.json`.
- Produces: configuración leída por `googleapis/release-please-action@27f1e904f8f8f51ba798e71484ab92895a74d0dc` en Task 2.

- [ ] **Step 1: Crear `release-please-config.json`**

Escribir con formato de 2 espacios y esquema oficial:
```json
{
  "$schema": "https://raw.githubusercontent.com/googleapis/release-please/main/schemas/config.json",
  "packages": {
    ".": {
      "release-type": "node",
      "changelog-path": "CHANGELOG.md",
      "include-component-in-tag": false,
      "bump-minor-pre-major": true,
      "bump-patch-for-minor-pre-major": false,
      "initial-version": "0.1.0",
      "extra-files": [
        {
          "type": "json",
          "path": "apps/desktop/package.json",
          "jsonpath": "$.version"
        },
        {
          "type": "json",
          "path": "package-lock.json",
          "jsonpath": "$.version"
        },
        {
          "type": "json",
          "path": "package-lock.json",
          "jsonpath": "$.packages[''].version"
        },
        {
          "type": "json",
          "path": "package-lock.json",
          "jsonpath": "$.packages['apps/desktop'].version"
        }
      ]
    }
  }
}
```

- [ ] **Step 2: Crear `.release-please-manifest.json`**

```json
{
  ".": "0.1.0"
}
```

- [ ] **Step 3: Verificar validez JSON, formato `oxfmt` y consistencia de `package-lock.json` ante un bump simulado**

1. Ejecutar `npx oxfmt --check release-please-config.json .release-please-manifest.json` (si requiere formato, formatear con `npx oxfmt`).
2. Ejecutar un script temporal en Node que compruebe en un directorio temporal (sin modificar el repo) que tras cambiar `0.1.0` -> `0.2.0` únicamente en `package.json`, `apps/desktop/package.json` y los 3 campos de `package-lock.json` (`version`, `packages[''].version`, `packages['apps/desktop'].version`), `npm ci --dry-run` (con `--ignore-scripts`) termina con código 0 y sin error de desincronización de lockfile.
Expected: código de salida 0 y sin error `EUSAGE` / `in sync`.

- [ ] **Step 4: Commit**

```bash
git add release-please-config.json .release-please-manifest.json
git commit -m "chore(release): add release-please config and manifest"
```

---

### Task 2: Encadenar `release-please` con el build de Electron en `.github/workflows/release.yml`

**Files:**
- Modify: `.github/workflows/release.yml`

**Interfaces:**
- Consumes: `release-please-config.json` y `.release-please-manifest.json` (Task 1); SHAs existentes en `.github/workflows/release.yml`.
- Produces: workflow llamado literalmente `release`, con trigger `push` en `main` y `workflow_dispatch`, consumido por `release-automerge.yml` en Task 3.

- [ ] **Step 1: Actualizar `.github/workflows/release.yml`**

Estructura exacta:
- `name: release`
- `on`: `push: branches: [main]` y `workflow_dispatch`.
- `permissions`: `contents: read` (a nivel de workflow).
- `concurrency`: `group: release-${{ github.workflow }}-${{ github.ref }}`, `cancel-in-progress: false`.
- Job `release`:
  - `name: Release Please`
  - `if: github.event_name == 'push'`
  - `runs-on: ubuntu-latest`
  - `timeout-minutes: 10`
  - `permissions`: `contents: write`, `pull-requests: write`, `issues: write`
  - `outputs`:
    - `release_created: ${{ steps.release.outputs.release_created }}`
    - `tag_name: ${{ steps.release.outputs.tag_name }}`
  - Step: `googleapis/release-please-action@27f1e904f8f8f51ba798e71484ab92895a74d0dc # v5.0.4` con `id: release` (sin pasar `token`, usa `GITHUB_TOKEN`).
- Job `build`:
  - `name: Build (${{ matrix.os }})`
  - `needs: release`
  - `if: always() && (github.event_name == 'workflow_dispatch' || needs.release.outputs.release_created == 'true')`
  - `runs-on: ${{ matrix.os }}`, misma `strategy.matrix` (`windows-latest` / `allyme-windows` / `--win` y `macos-latest` / `allyme-macos` / `--mac`, `fail-fast: false`).
  - Checkout con `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1` y `with: ref: ${{ needs.release.outputs.tag_name || github.ref }}`.
  - Resto de pasos idénticos a los actuales (`actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0` con `node-version-file: .nvmrc` y `cache: npm`, `npm ci`, `npm run build`, `electron-builder` sin firma de pago, `actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2`).
- Job `attach-assets`:
  - `name: Adjuntar instaladores a GitHub Release`
  - `needs: [release, build]`
  - `if: needs.release.outputs.release_created == 'true'`
  - `runs-on: ubuntu-latest`
  - `timeout-minutes: 10`
  - `permissions`: `contents: write`
  - Step 1: `actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333 # v8.0.2` a `dist-artifacts` con `merge-multiple: true`.
  - Step 2: ejecutar `gh release upload "$TAG_NAME" dist-artifacts/*.exe dist-artifacts/*.dmg --clobber` con `env`: `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `GH_REPO: ${{ github.repository }}`, `TAG_NAME: ${{ needs.release.outputs.tag_name }}`.

- [ ] **Step 2: Verificar sintaxis YAML, SHAs fijados y ausencia de `softprops/action-gh-release`**

Comprobar que:
- El YAML parsea sin errores (y con `actionlint` si está disponible en la máquina).
- Toda línea `uses:` coincide con `@[0-9a-f]{40} # v`.
- `GH_REPO` está presente en `attach-assets`.
- `name: release` está en la línea 1.
Expected: todas las comprobaciones pasan sin error.

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/release.yml
git commit -m "ci(release): chain release-please with Electron build and asset upload"
```

---

### Task 3: Crear `.github/workflows/release-automerge.yml`

**Files:**
- Create: `.github/workflows/release-automerge.yml`

**Interfaces:**
- Consumes: workflow `release` (Task 2), workflow `pr.yml` y organization secret `RELEASE_PLEASE_TOKEN`.
- Produces: auto-merge de la Release PR con reactivación de `PR CI`.

- [ ] **Step 1: Crear `.github/workflows/release-automerge.yml`**

Adaptar el patrón de `yabbadabbadev/yabbadabbadev` a la rama `main`:
- `name: release-automerge`
- `on`: `workflow_run: workflows: ['release'], types: [completed]`
- `permissions`: `contents: read` (workflow); `contents: read` y `actions: read` (job).
- `concurrency`: `group: release-automerge`, `cancel-in-progress: false`.
- Job `automerge` (`ubuntu-latest`, `timeout-minutes: 10`):
  - `if: github.event.workflow_run.event == 'push' && github.event.workflow_run.conclusion == 'success' && github.event.workflow_run.head_branch == 'main'`
  - Step con `GH_TOKEN: ${{ secrets.RELEASE_PLEASE_TOKEN }}`, `ACTIONS_READ_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `REPO: ${{ github.repository }}`:
    1. Comprueba que `GH_TOKEN` no esté vacío (`::error::` + `exit 1`).
    2. Lista PRs abiertas hacia `--base main` filtrando `isCrossRepository == false`, `baseRefName == "main"`, `author.login == "app/github-actions"`, `headRefName | startswith("release-please--branches--main")` y etiqueta `"autorelease: pending"`.
    3. Si no hay ninguna PR elegible, imprime mensaje y sale con 0.
    4. Para cada PR, consulta `repos/$REPO/actions/workflows/pr.yml/runs?head_sha=$head_sha&per_page=20` usando `ACTIONS_READ_TOKEN`.
    5. Si `has_active_or_done == 0` (cubre tanto `total_count == 0` como runs en `action_required`), hace `gh pr close "$pr_url"` y `gh pr reopen "$pr_url"` para disparar `PR CI`.
    6. Consulta `mergeStateStatus`: si es `'CLEAN'`, ejecuta `gh pr merge --squash "$pr_url" || gh pr merge --auto --squash "$pr_url"`; en caso contrario ejecuta `gh pr merge --auto --squash "$pr_url"`.

- [ ] **Step 2: Verificar sintaxis YAML y coincidencia con `release.yml` y `pr.yml`**

Comprobar:
- YAML válido (y `actionlint` si está disponible).
- `workflows: ['release']` coincide con `name: release` en `.github/workflows/release.yml`.
- Sintaxis bash válida con `bash -n` sobre el bloque `run:`.
Expected: todas las comprobaciones pasan sin error.

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/release-automerge.yml
git commit -m "ci(release): add release-automerge workflow for main"
```

---

### Task 4: Validación completa del repositorio

**Files:**
- Ningún archivo nuevo esperado (solo verificación).

- [ ] **Step 1: Ejecutar la validación obligatoria del monorepo**

Run: `npm test -- --run && npm run lint && npm run format:check && npm run build`
Expected: todos los comandos terminan con código 0.

- [ ] **Step 2: Revisar `git status` y `git diff main...HEAD`**

Comprobar que solo están los archivos previstos del diseño y del plan, sin cambios residuales, secretos ni datos privados.
Expected: árbol de trabajo limpio y diff acotado.
