# Flujo de PRs y Orca

Referencia bajo demanda para gestionar PRs, revisiones, eventos de GitHub, artefactos visuales y cierre de worktrees en `allyme`.

## 1. Hilos de revisión (CodeRabbit y otros revisores)

Tras aplicar, verificar y subir correcciones de revisión:

1. Resuelve los hilos correspondientes en GitHub mediante `resolveReviewThread` vía `gh api graphql`:
   ```bash
   gh api graphql -f query='mutation { resolveReviewThread(input: { threadId: "<THREAD_ID>" }) { thread { id isResolved } } }'
   ```
2. Comprueba que `mergeStateStatus` no quede bloqueado (`gh pr view <num> --json mergeStateStatus`).
3. **Nunca** resuelvas hilos pospuestos, descartados o aún en discusión.

## 2. Seguimiento de PR con `gh event listen`

Nada más abrir una PR en `github.com` (o retomar una abierta a la espera de revisión, CI o merge):

1. Lee el estado actual una vez (`gh pr view <num>` / `gh pr checks <num>`), porque no se reenvían eventos anteriores.
2. Lanza `gh event listen` en segundo plano (sin `--follow` ni bucles de _polling_):
   ```bash
   gh event listen --resource <PR_URL> --event com.github.pull_request.review.submitted.v1,com.github.pull_request.state.changed.v1,com.github.pull_request.check_suite.status.changed.v1
   ```
3. Cuando se dispare un evento, inspecciona qué cambió y vuelve a suscribirte mientras la PR siga abierta.

## 3. PR Artifacts visuales en cambios de UI

En PRs con cambios visibles de UI (`packages/ui` o estilos/plantillas de `packages/core/src/report/`):

- Publica un **PR Artifact** visual con `gh pr-artifact publish` usando un nombre estable (p. ej. `Informe visual de cambios`).
- Incluye capturas reales antes/después (escritorio y ventana mínima `960×640`), métricas si aplican y resumen de verificación.
- Actualiza el artefacto si cambian las pantallas o el commit `HEAD` (`gh pr-artifact edit <pr> <num> --commit <sha>` cuando solo cambien docs/metadatos).
- No uses comentarios ni la descripción de la PR para volcar el informe visual completo, y nunca subas capturas temporales al repositorio.

## 4. Cierre automático del worktree al fusionarse la PR

Cuando `gh event listen` entregue `com.github.pull_request.state.changed.v1` con `state === "MERGED"` (coherente con la skill `close-orca-worktree`, autorizando cierre sin confirmación adicional **solo** si el worktree está limpio y fusionado):

1. Audita el worktree:
   ```bash
   orca worktree current
   git fetch origin
   git status --short --ignored
   git stash list
   git log <baseRef>..HEAD --oneline
   gh pr view <linkedPR> --json state,mergedAt,headRefOid,url
   ```
2. Lee `identity.key`, `baseRef`, `linkedPR` y `childWorktreeIds` de `orca worktree current`.
3. **Nota de _squash-merge_:** con la PR en `MERGED`, `git log <baseRef>..HEAD` puede seguir listando los commits de la rama porque el SHA cambia; comprueba que `HEAD` coincida con (o sea ancestro de) `headRefOid` de la PR fusionada para descartar commits locales posteriores al merge.
4. Confirma que:
   - No hay cambios sin confirmar, archivos sin seguimiento ni stashes.
   - No hay commits locales posteriores al merge ni subworktrees abiertos (`childWorktreeIds` vacío).
   - No hay entradas ignoradas (`!!`) distintas de salidas regenerables (`node_modules/`, `dist/`, `build/`, `out/`, `release/`, `coverage/` o `*.tsbuildinfo`). Cualquier otra (p. ej. `.env*`, `.allyme/`, `artifacts/`) se trata como pendiente.
5. **Decisión:**
   - Si todo está limpio y fusionado, presenta un breve resumen de auditoría y cierra automáticamente el worktree:
     ```bash
     orca worktree rm --worktree "identity:<identity.key>" --delete-branch --json
     ```
     Recuerda que `stopsCaller: true` detiene la sesión actual al ejecutarse desde dentro del propio worktree.
   - Si queda cualquier cosa pendiente, **no** cierres: informa y pide confirmación explícita. Nunca uses `--force` salvo indicación expresa.
