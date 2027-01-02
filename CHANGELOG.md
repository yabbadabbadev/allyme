# Changelog

## [0.8.0](https://github.com/yabbadabbadev/allyme/compare/v0.7.0...v0.8.0) (2027-01-02)


### Features

* **core:** add per-test agent markdown summary renderer ([fd55fe8](https://github.com/yabbadabbadev/allyme/commit/fd55fe862ac01ae151faeb4ad866ecb1f2ece112))
* **core:** añadir resumen Markdown unitario por test ([bc467bb](https://github.com/yabbadabbadev/allyme/commit/bc467bb0669bd13241a4a9ac01ed19919a2c0e4b))
* **desktop:** add per-test agent markdown endpoint and persist UI run-report.json ([68a3315](https://github.com/yabbadabbadev/allyme/commit/68a3315d72d12120f8af4c13f6ce80fa18a87091))
* **desktop:** endpoint Markdown unitario y persistencia run-report.json ([fd423a6](https://github.com/yabbadabbadev/allyme/commit/fd423a6173a451fc6e3e5954d95d11463f1f9da9))
* **ui:** move agent markdown export into per-test inspector header ([5b8abb4](https://github.com/yabbadabbadev/allyme/commit/5b8abb46f2a8338d05ac1ec5556a77b989e41fea))
* **ui:** mover exportación Markdown a la cabecera de cada test ([b1a5c8c](https://github.com/yabbadabbadev/allyme/commit/b1a5c8cb9361b53a5a650e898bac30d292bf4dad))


### Bug Fixes

* **core:** include pending and running counts in single-test summary header ([2098e07](https://github.com/yabbadabbadev/allyme/commit/2098e07af45d1788c87f4602bf74ea972b06d9ce))

## [0.7.0](https://github.com/yabbadabbadev/allyme/compare/v0.6.0...v0.7.0) (2027-01-02)


### Features

* **core:** pasada de diseño unslop en el informe HTML (Slice 2) ([47e7368](https://github.com/yabbadabbadev/allyme/commit/47e7368cc89651f3d19c47ae709a0e7c26b471a9))

## [0.6.0](https://github.com/yabbadabbadev/allyme/compare/v0.5.0...v0.6.0) (2027-01-02)


### Features

* **ui:** aplicar pasada de diseño unslop con tokens piedra-grafito y acento petróleo ([1205fc2](https://github.com/yabbadabbadev/allyme/commit/1205fc2422997dc1351e765a60273afc5a7d1cee))
* **ui:** pasada de diseño unslop en packages/ui (Slice 1) ([634a250](https://github.com/yabbadabbadev/allyme/commit/634a2505ffd0f9409a16d5e840b32ed133a9c20d))


### Bug Fixes

* **ui:** eliminar barra lateral de acento en la fila seleccionada de TestTable ([c3c96d4](https://github.com/yabbadabbadev/allyme/commit/c3c96d479a132bdc681a77d503f4fc54c36894b4))

## [0.5.0](https://github.com/yabbadabbadev/allyme/compare/v0.4.0...v0.5.0) (2027-01-02)


### Features

* **ui:** simplificar cabecera, jerarquía visual y agrupación de controles ([#22](https://github.com/yabbadabbadev/allyme/issues/22)) ([6f967d4](https://github.com/yabbadabbadev/allyme/commit/6f967d4124e96bdd47916063f65a7a5dd984a2fc))


### Bug Fixes

* **ui:** acotar horizontalmente los popovers dentro del viewport en pantallas estrechas ([be4f505](https://github.com/yabbadabbadev/allyme/commit/be4f50514f0a03148566ddcbefc058218a2428e0))

## [0.4.0](https://github.com/yabbadabbadev/allyme/compare/v0.3.0...v0.4.0) (2027-01-02)


### Features

* **report:** resumen Markdown descargable y copiable para agentes ([#20](https://github.com/yabbadabbadev/allyme/issues/20)) ([c405099](https://github.com/yabbadabbadev/allyme/commit/c40509934968208af6d9ab770f5646f4f2d80bf3))

## [0.3.0](https://github.com/yabbadabbadev/allyme/compare/v0.2.1...v0.3.0) (2027-01-02)


### Features

* **ux:** informes visibles con retención, comparador arrastrable y sincronización SSE en vivo ([#15](https://github.com/yabbadabbadev/allyme/issues/15)) ([c988330](https://github.com/yabbadabbadev/allyme/commit/c988330b0829d9a0c3088cdc2da92eefb50607d8))


### Bug Fixes

* **adr:** address CodeRabbit review feedback ([d738f6f](https://github.com/yabbadabbadev/allyme/commit/d738f6f7246387a8916b03fa5e303a52458574ac))
* resolve code review findings across desktop, mcp, core and ui ([c81c044](https://github.com/yabbadabbadev/allyme/commit/c81c0442471ef51b454a4813ed63e903190af98e))

## [0.2.1](https://github.com/yabbadabbadev/allyme/compare/v0.2.0...v0.2.1) (2027-01-02)


### Bug Fixes

* **desktop:** fijar versión exacta de electron para electron-builder ([9333169](https://github.com/yabbadabbadev/allyme/commit/9333169fdc5c263c971b000bb20c74ce63c05063))
* **desktop:** pin electron version for electron-builder ([178ba58](https://github.com/yabbadabbadev/allyme/commit/178ba58ff270aab546dd5376e7f0b374c599ab4e))

## [0.2.0](https://github.com/yabbadabbadev/allyme/compare/v0.1.0...v0.2.0) (2027-01-02)


### Features

* **core:** add deterministic HTML WebP and Markdown report generator ([0064a4c](https://github.com/yabbadabbadev/allyme/commit/0064a4cb3d945b34604118cd444405066afd2f43))
* **core:** implementar motor headless Playwright + axe-core (slice 2) ([ec92935](https://github.com/yabbadabbadev/allyme/commit/ec929357cf28723b4ae15278ca52cb99587179a9))
* **core:** motor headless Playwright + axe-core (slice 2) ([b29f6e4](https://github.com/yabbadabbadev/allyme/commit/b29f6e4ab1352b8426bc25fc5591753ed7e32587))
* **core:** Slice 3 — Generador de informes visuales deterministas (HTML WebP + Markdown) ([f2fc518](https://github.com/yabbadabbadev/allyme/commit/f2fc5182ad0629750df90a5849c92f9d99d20d85))
* **desktop:** shell Electron, provisión de Chromium, release CI y docs MCP ([b74c366](https://github.com/yabbadabbadev/allyme/commit/b74c366030762083295ef120dc474d1ef44805e5))
* **desktop:** shell Electron, provisión de Chromium, release CI y docs MCP ([#7](https://github.com/yabbadabbadev/allyme/issues/7)) ([6848175](https://github.com/yabbadabbadev/allyme/commit/684817521e58d7c1d196844c80e102bb889dbe16))
* **mcp:** implement local Streamable HTTP MCP server and plan store ([954bfa2](https://github.com/yabbadabbadev/allyme/commit/954bfa2c6b8aac44d5c952253bf05aa6318c0255))
* **mcp:** servidor MCP local Streamable HTTP y gestión de planes ([eb0580b](https://github.com/yabbadabbadev/allyme/commit/eb0580bfb2d34f1010e3da7afe90f1670880ba77))
* scaffold monorepo, @allyme/contracts, tooling and PR CI ([f3f34e7](https://github.com/yabbadabbadev/allyme/commit/f3f34e74a008722ee111fb421afd41977b89b2ff))
* Slice 1 — monorepo TypeScript, @allyme/contracts, tooling y CI base ([129bf39](https://github.com/yabbadabbadev/allyme/commit/129bf39c769822e20aaacd2d2826ae04027ff099))
* **ui:** implement React 19 Vitest-style runner interface ([#5](https://github.com/yabbadabbadev/allyme/issues/5)) ([f4da64d](https://github.com/yabbadabbadev/allyme/commit/f4da64dd815813066c98464ee1352b5733122f8d))
* **ui:** interfaz React 19 estilo Vitest UI (Slice 4) ([bf97ec2](https://github.com/yabbadabbadev/allyme/commit/bf97ec2ddfc863ada48ee2efea7e3e25bdeeb72f))


### Bug Fixes

* **desktop:** resolver 10 hallazgos de CodeRabbit en PR [#13](https://github.com/yabbadabbadev/allyme/issues/13) ([18775fc](https://github.com/yabbadabbadev/allyme/commit/18775fc77b340a72f0688d4815a9ad49cdc38e9f))
* harden ban-ts-comment, relative URL and sparse array validation ([fb7abce](https://github.com/yabbadabbadev/allyme/commit/fb7abce282769a6d52bcd9a82b0589879777f166))
* **release:** ignore CHANGELOG.md in oxfmt and update BEHIND release PRs ([4922778](https://github.com/yabbadabbadev/allyme/commit/4922778a78d25fe5c67a8874e60472c7241a0002))
* **ui:** use background tint and primary title for selected test row ([0d29c84](https://github.com/yabbadabbadev/allyme/commit/0d29c8404a3c93b173a18bf05775034a314edeab))
