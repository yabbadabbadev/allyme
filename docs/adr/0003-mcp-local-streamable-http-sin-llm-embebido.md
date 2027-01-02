# ADR-0003: Servidor MCP local por Streamable HTTP sin LLM embebido

- **Estado:** Aceptada
- **Fecha:** 2027-01-01
- **Alcance:** packages/mcp, apps/desktop

## Contexto

La usuaria principal opera `allyme` sin conocimientos de programación, pero trabaja con agentes de IA por suscripción (Claude, Antigravity, Cursor, etc.). Incrustar un modelo propio obligaría a gestionar API keys, facturación por uso y almacenamiento de credenciales en una aplicación de escritorio pública. Además, el transporte `stdio` suele introducir fricción de rutas y procesos hijos en Windows para personas no técnicas.

## Opciones evaluadas

1. **LLM embebido con API tokens configurables:** añade coste por token, gestión de secretos y complejidad de soporte dentro de `allyme`.
2. **Servidor MCP local por `stdio`:** exige configurar rutas absolutas al ejecutable de `allyme` o Node.js en cada cliente MCP.
3. **Servidor MCP local por Streamable HTTP en `127.0.0.1` sin LLM embebido:** activo mientras la app está abierta, con puerto preferido `4173`, _fallback_ automático al puerto libre `0` si hay `EADDRINUSE` y archivo de descubrimiento `mcp.json` en `userData`.

## Decisión

Adoptar la opción 3: exponer un servidor MCP local en `http://127.0.0.1:<puerto>/mcp` mediante `StreamableHTTPServerTransport` (puerto preferido `4173` con _fallback_ automático y descubrimiento atómico en `userData/mcp.json`) y mantener todo el razonamiento en lenguaje natural fuera de `allyme`.

## Consecuencias

- **Positivas:**
  - Cero API tokens, secretos ni costes de inferencia gestionados por `allyme`.
  - Integración directa por URL local desde múltiples clientes MCP en macOS y Windows (con puente opcional `mcp-remote` para clientes solo `stdio`).
  - Superficie de red limitada exclusivamente a loopback (`127.0.0.1`).
- **Negativas / trade-offs:**
  - La aplicación de escritorio debe estar abierta para que los agentes externos accedan al servidor MCP.
  - Los agentes deben consultar `mcp.json` (o la barra superior) si el puerto `4173` está ocupado.

## Referencias

- Implementación: [`packages/mcp/src/server.ts`](../../packages/mcp/src/server.ts) y [`apps/desktop/src/main.ts`](../../apps/desktop/src/main.ts).
- Guía de operación MCP: [`AGENTS.md`](../../AGENTS.md).
- Especificación inicial: [`docs/superpowers/specs/2027-01-01-allyme-design.md`](../superpowers/specs/2027-01-01-allyme-design.md).
