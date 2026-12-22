# Procedimiento: llevar las migraciones de Capaz a Neon

**Para:** el agente que ejecuta esto (sesión distinta del constructor del código) · **Fecha:** 2026-11-14 · **Autorizado por el usuario** («otro agente haga las migraciones contra Neon ya»).
**Proyecto de Neon:** `erp-microsevicios` (`holy-mouse-14612443`), región aws-sa-east-1 (São Paulo), PostgreSQL 18.7, rama `production`, base `neondb`. Hoy está **vacía** (solo el esquema `neon_auth` que trae Neon).

## 0. Reparto de trabajo (para no pisarse)

| Quién | Toca | No toca |
|---|---|---|
| **Constructor del código** (esta sesión: modules-a4) | `apps/api/src/**`, `apps/api/drizzle/**`, `packages/**`, `docs/PLAN-*`, `docs/RELEVO.md` | Neon |
| **Agente de Neon** (tú) | Neon (por MCP, `neon` CLI o `psql`), `.env` (solo variables `NEON_*`), este documento (sección 8), `apps/api/scripts/verificar-neon.ts` (nuevo, si lo escribes) | `src/**`, `drizzle/**`, `docker-compose.yml`, `AGENTS.md` |

El constructor puede agregar migraciones nuevas (`0005`, `0006`…) mientras trabajas. Aplica solo lo que exista al momento; el diario (`core.migraciones`) hace que una segunda corrida aplique lo que falte.

## 1. Reglas que no se rompen

1. **Nunca imprimas, registres ni pegues contraseñas ni URLs de conexión** en la conversación, en archivos del repositorio ni en el informe. Solo en `.env` (ignorado por git, permisos 600).
2. **No ejecutes `neon init` ni `neon deploy`, ni actives Neon Auth** (choca con Better Auth).
3. **No cambies la contraseña de `neondb_owner`** ni lo uses para nada más que preparar roles y base.
4. **Ningún rol de Capaz con `SUPERUSER`, `BYPASSRLS` ni `CREATEROLE`.** Si algo «solo funciona» con uno de esos, para y reporta: es un diseño equivocado (ADR-011).
5. **Nada de `drizzle-kit push`.** Las migraciones se aplican con `apps/api/scripts/migrar.ts`.
6. **Las pruebas de integración del repositorio no se apuntan a Neon** (se niegan por diseño). La verificación en Neon son las consultas de la sección 5.
7. **Primero ensayo en una rama, después producción.** No aplicar nada en `production` sin que el ensayo haya pasado entero.
8. Borrar una rama de Neon (aunque la hayas creado tú) se pregunta al usuario.
9. Si algo falla, **para y reporta** con el comando y el error (sin secretos). No improvises un rodeo.

## 2. Preparación

1. Variables en `.env` (raíz del repositorio). Ya existe `NEON_DATABASE_URL_ADMIN` (rol `neondb_owner`, host con `-pooler`). Si hace falta, el usuario ya reseteó o reseteará esa contraseña: léela de `.env`, no la pidas por el chat.
2. Host **directo** (sin `-pooler`) para DDL: es el mismo host quitando `-pooler`. Las migraciones y la preparación de roles usan el directo; la aplicación usará el pooler.
3. Generar **cuatro contraseñas nuevas**, alfanuméricas, 32 caracteres: `openssl rand -hex 16` por rol. Guardarlas solo en `.env` dentro de estas variables nuevas (el servidor aún no las lee):

```
NEON_DATABASE_URL_OWNER=postgres://capaz_owner:<clave>@<host-directo>/neondb?sslmode=require
NEON_DATABASE_URL_AUTH=postgres://capaz_auth:<clave>@<host-pooler>/neondb?sslmode=require
NEON_DATABASE_URL_APP=postgres://capaz_app:<clave>@<host-pooler>/neondb?sslmode=require
NEON_DATABASE_URL_SISTEMA=postgres://capaz_sistema:<clave>@<host-pooler>/neondb?sslmode=require
```

   (`capaz_owner` con host directo; los otros tres con pooler, que es como los usará el servidor.)

## 3. Ensayo en una rama

1. Crear una rama desde `production` llamada `ensayo-migraciones` (herramienta `create_branch` de Neon o `neon branches`). Obtener su cadena de conexión del rol `neondb_owner` **sin imprimirla**.
2. Aplicar en esa rama los pasos 4 a 6. La rama tiene su propio host; sustituye el host en las URL de ensayo.
3. Si todo pasa, repetir 4 a 6 en `production`. Preguntar al usuario si borrar la rama de ensayo.

## 4. Roles y base

Con las URL de `neondb_owner` (admin) y de los cuatro roles exportadas **solo para este comando** (los valores de `.env`, sin mostrarlos):

```bash
cd apps/api
DATABASE_URL_ADMIN="$NEON_ADMIN_DIRECTA" \
DATABASE_URL_OWNER="$NEON_OWNER" DATABASE_URL_AUTH="$NEON_AUTH" \
DATABASE_URL_APP="$NEON_APP" DATABASE_URL_SISTEMA="$NEON_SISTEMA" \
node scripts/preparar-base.ts --solo-roles
```

(`process.loadEnvFile` no pisa variables ya definidas, así que el `.env` local no interfiere.) El script crea o actualiza los cuatro roles con `login nosuperuser nobypassrls nocreaterole nocreatedb noinherit` y **falla si alguno trae privilegios prohibidos**.

Después, con `neondb_owner` (por `psql` o `run_sql`), lo que el script no hace en Neon, porque allí no hay superusuario:

```sql
-- capaz_owner debe poder crear esquemas y objetos en neondb y ser su dueño.
grant capaz_owner to neondb_owner;                 -- necesario para cambiar el dueño
alter database neondb owner to capaz_owner;
revoke all on database neondb from public;
grant connect on database neondb to capaz_owner, capaz_auth, capaz_app, capaz_sistema;
```

Si `alter database … owner` falla por permisos, probar `grant create on database neondb to capaz_owner;` y reportar cuál fue la vía que funcionó. Si `capaz_owner` no puede crear `pg_trgm`, que `neondb_owner` ejecute `create extension if not exists pg_trgm;` antes (la migración 0000 usa `if not exists`).

## 5. Migrar

```bash
cd apps/api
DATABASE_URL_OWNER="$NEON_OWNER_DIRECTA" node scripts/migrar.ts
DATABASE_URL_OWNER="$NEON_OWNER_DIRECTA" node scripts/migrar.ts   # segunda vez: debe ser idempotente
```

El script comprueba que existen los cuatro roles, que ninguno es superusuario ni tiene `BYPASSRLS`, y que corre como `capaz_owner`. Debe imprimir «Migraciones aplicadas en neondb».

## 6. Verificación (solo lectura, como `capaz_owner` salvo donde se indica)

Escribe el resultado de cada una en el informe (sin secretos). Todas deben cumplirse:

1. **Diario:** `select count(*) from core.migraciones;` = número de archivos en `apps/api/drizzle/*.sql` (hoy 6: 0000 a 0005; el constructor puede haber agregado más).
2. **Roles:** `select rolname, rolsuper, rolbypassrls, rolcreaterole from pg_roles where rolname like 'capaz_%';` → los cuatro con `false/false/false`.
3. **Aislamiento:** toda tabla con `tenant_id` en `core`, `registro`, `cotizador` tiene `relrowsecurity` y `relforcerowsecurity` y la política `aislamiento` (misma consulta de `catalogo.int.spec.ts`, primera prueba).
4. **Llaves compuestas, índices por empresa y funciones:** las otras consultas de `apps/api/src/infra/database/catalogo.int.spec.ts` (llaves foráneas, índices que empiezan por `tenant_id`, ninguna función `security definer` ni ejecutable por `PUBLIC`).
5. **Lista de plataforma:** `capaz_sistema` tiene exactamente los permisos de `PERMITIDO` en `contratacion.int.spec.ts`, y `capaz_app` no puede leer ninguna tabla de `auth`.
6. **`uuidv7()`:** `select uuidv7();` devuelve un uuid.
7. **Aislamiento real con el pooler** (como `capaz_app`, host con `-pooler`): en una transacción `begin; select set_config('app.tenant_id','prueba-a',true); select current_setting('app.tenant_id',true); commit;` devuelve `prueba-a`, y **en una conexión nueva sin `set_config`** `select current_setting('app.tenant_id', true);` devuelve vacío (la variable no se filtra entre transacciones).
8. **Latencia** (para el ADR-003 y la fase 10a): desde esta máquina, 20 veces `select 1` como `capaz_app` por el pooler y por el host directo; anotar mediana y máximo. No es un criterio de paso; es un dato.

Si quieres automatizar 1 a 6, escribe `apps/api/scripts/verificar-neon.ts` (solo lectura, lee `NEON_DATABASE_URL_OWNER`) reutilizando esas consultas; no cambies las pruebas de integración.

## 7. Lo que NO debes hacer al terminar

- No pongas las URL de Neon en `DATABASE_URL_APP` ni en las demás `DATABASE_URL_*` del `.env`: el servidor local debe seguir usando la base de Docker hasta la fase 10a.
- No crees datos de negocio en Neon (empresas, clientes): la base queda con esquema y roles, sin filas propias.
- No hagas commits.

## 8. Registro de ejecución (lo llena el agente de Neon)

| Fecha y hora | Rama | Paso | Resultado | Notas (sin secretos) |
|---|---|---|---|---|
| 2026-11-14 17:56 | ensayo-migraciones | Crear rama desde production | OK | br-raspy-morning-b6liuila |
| 2026-11-14 | ensayo-migraciones | Contraseñas nuevas en .env (NEON_DATABASE_URL_OWNER/AUTH/APP/SISTEMA), permisos 600 | OK | Valores no impresos |
| 2026-11-14 | ensayo-migraciones | 4 (roles + dueño de la base) | OK | `alter database neondb owner to capaz_owner` funcionó directo, tras `grant capaz_owner to neondb_owner` |
| 2026-11-14 | ensayo-migraciones | 5 (migrar, 2 veces) | OK | 6 migraciones (0000-0005); segunda corrida idempotente |
| 2026-11-14 | ensayo-migraciones | 6 (verificaciones 1-8) | OK | Todas pasan |
| 2026-11-14 | production | 4, 5 (2 veces) y 6 | OK | Mismo resultado que el ensayo |
| 2026-11-16 | production | 5 (migraciones 0006–0020, autorizado por el usuario; sin ensayo en rama porque production no tenía datos y el migrador corre en una transacción) | OK | `core.migraciones` = 21 = archivos `.sql`; roles `capaz_*` sin superusuario ni BYPASSRLS; 0 tablas con `tenant_id` sin RLS forzada. Rama `ensayo-migraciones` sigue sin decidir |
| 2026-11-16 | ensayo-0021-0022 (nueva, desde production) | 5 (migraciones 0021–0022, 2 corridas) y verificaciones | OK | `core.migraciones` = 23; 10 verificaciones en verde (roles sin super/bypass/createrole, 0 tablas con `tenant_id` sin RLS forzada y política, 0 funciones `security definer`, 7 columnas de 0021, 2 tablas y 5 funciones de 0022, `uuidv7()`, 0 empresas sin fila de cuenta) |
| 2026-11-16 | production | 5 (migraciones 0021–0022, 2 corridas) y verificaciones | OK | Mismo resultado que el ensayo; production sin empresas ni usuarios al momento de aplicar. Orden directa del usuario en esta conversación. La rama `ensayo-0021-0022` queda pendiente de que el usuario decida si se borra |
| 2026-11-16 | ensayo-migraciones y ensayo-0021-0022 | Borrar ramas de ensayo | OK | Autorizado por el usuario en esta conversación; queda solo `production` |
| 2026-11-16 | ensayo-0023 (nueva, desde production) | 5 (migración 0023, 2 corridas) y verificaciones | OK | `core.migraciones` = 24; 14 verificaciones en verde (las 10 anteriores + `empresa_ficha` existe, `capaz_app` sin ningún permiso sobre ella, `max_usuarios` existe y `capaz_app` no puede escribirla) |
| 2026-11-16 | production | 5 (migración 0023, 2 corridas) y verificaciones | OK | Mismo resultado que el ensayo. Confirmado por el usuario en esta conversación («sí, aplica 0023 y 0024»). La rama `ensayo-0023` se conserva para ensayar la 0024 |
| 2026-11-17 | ensayo-0023 y production | 5 (migración 0024 cotizador, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 25; 7 tablas en `cotizador`, 0 sin RLS forzada, 0 roles `capaz_*` con super/bypass/createrole, 0 funciones `security definer`, `capaz_sistema` sin acceso a cotizador. Orden directa del usuario en esta conversación. La rama `ensayo-0023` sigue sin borrar (pendiente de decisión del usuario) |
| 2026-11-17 | ensayo-0025 (nueva, desde production) y production | 5 (migración 0025 maestros ampliados, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 26; 6 tablas nuevas en `core` con RLS forzada y política `aislamiento`, 6 triggers, 0 roles `capaz_*` con super/bypass/createrole, 0 funciones `security definer`, `capaz_sistema` sin acceso. Orden directa del usuario en esta conversación. La rama `ensayo-0025` se borró por orden del usuario («termina») |
| 2026-11-17 | production (sin rama de ensayo) | 5 (migraciones 0026 inventario y compras, 0027 cotizador taller y enlaces, 0028 personal; 2 corridas) y verificaciones | OK | Orden directa del usuario («ya directo contra neon»): sin ensayo en rama (production sin datos; el migrador corre en una transacción) y con la 0027 del carril Cotizador incluida porque el migrador aplica en orden y la 0028 depende de ella. `core.migraciones` = 29; 75 tablas con `tenant_id`, 0 sin RLS forzada, 0 sin política; 9 tablas nuevas de insumos, compras y personal; 12 tablas en `cotizador`; 0 roles `capaz_*` con super/bypass/createrole; 0 funciones `security definer`; `capaz_sistema` sin acceso a insumos, compras, personal ni cotizador. **Pendiente:** Keny revisa la 0027 y el controlador público del enlace (ficha B3) |
| 2026-11-17 | production (sin rama de ensayo) | 5 (migraciones 0029, 0030 y 0031: esquema `produccion` de órdenes de trabajo; 2 corridas) y verificaciones | OK | Orden directa del usuario. `core.migraciones` = 32; 78 tablas con `tenant_id`, 0 sin RLS forzada, 0 sin política; `produccion` con ordenes, orden_items y orden_eventos; sin las columnas viejas de la 0029 y con `destino_adelanto`; `capaz_app` con uso del esquema y `capaz_sistema` sin acceso; 0 roles `capaz_*` con super/bypass/createrole; 0 funciones `security definer`. Falta la 0032 del carril Cotizador (grant de uso a `capaz_sistema`) |
| 2026-11-17 | ensayo-0032 (nueva, desde production) y production | 5 (migración 0032 cotizador: origen de lista, unidades por empresa y `usage` del esquema para `capaz_sistema`; 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 33; `capaz_sistema` con `usage` y sin `create` sobre `cotizador` (corrige la 0027: el enlace público ya puede resolver el token); `configuracion.unidades`, `listas_de_precio.origen_cotizacion_id` y `origen_version` con sus 3 restricciones; 0 roles `capaz_*` con super/bypass/createrole, 0 funciones `security definer`, 0 tablas con `tenant_id` sin RLS forzada. Orden directa del usuario («aplica la 0032 en neon»). La rama `ensayo-0032` queda pendiente de que el usuario decida si se borra |

**Informe de cierre** (en este documento, debajo de la tabla): qué se hizo · resultado de cada verificación de la sección 6 · vía que funcionó para el dueño de la base · latencias medidas · qué no se hizo y por qué · qué necesita el usuario.

### Informe de cierre (2026-11-14)

**Qué se hizo.** Rama `ensayo-migraciones` desde `production`; en ella y luego en `production`: los cuatro roles `capaz_*` por `preparar-base.ts --solo-roles`, dueño de `neondb` cambiado a `capaz_owner`, `revoke all … from public` y `connect` explícito, y `migrar.ts` aplicado dos veces. Se ejecutó con un script temporal fuera del repositorio que lee `.env` y no imprime URLs. Autorizado por el usuario en esta sesión (ensayo y production).

**Verificaciones (sección 6), iguales en ensayo y production:**
1. Diario: 6 filas = 6 archivos `.sql` (0000-0005). Pasa.
2. Roles: los cuatro con `false/false/false`. Pasa.
3. Aislamiento: 5 tablas con `tenant_id`, todas con RLS habilitada y forzada y la política `aislamiento`. Pasa.
4. Llaves compuestas, 2 índices por empresa que empiezan por `tenant_id`, 11 funciones sin `security definer` ni ejecutables por PUBLIC. Pasa.
5. `capaz_sistema` tiene exactamente `PERMITIDO` (7 tablas); `capaz_app` no lee `auth`. Pasa.
6. `uuidv7()` devuelve uuid. Pasa.
7. Por el pooler: `app.tenant_id` = `prueba-a` dentro de la transacción y vacío en conexión nueva. Pasa.
8. Latencia desde esta máquina (20 × `select 1` como `capaz_app`): ensayo, pooler mediana 88,8 ms / máx 148,1 ms, directo 89,3 / 93,3. Production, pooler 85,9 / 86,6, directo 88,8 / 163,5. Es un dato, no un criterio.

**Vía para el dueño de la base:** `grant capaz_owner to neondb_owner; alter database neondb owner to capaz_owner;` funcionó sin alternativas.

**Qué no se hizo:** no se escribió `verificar-neon.ts` (se usó un script temporal); no se tocó `DATABASE_URL_*` ni `src/**`/`drizzle/**`; no se activó Neon Auth ni se hicieron commits; no se crearon datos de negocio. El doc decía «hoy 5» migraciones: había 6 (0005 nueva) y se aplicaron todas.

**Qué necesita el usuario:** decidir si se borra la rama `ensayo-migraciones` (sigue existiendo; no la borré porque las reglas piden preguntar).

| 2026-11-20 | ensayo-0033-0034 (nueva, desde production) | 5 (migraciones 0033–0034, 2 corridas; la 0035 se excluyó a propósito) y verificaciones | OK | `core.migraciones` = 35; `ordenes.guias` y `guia_lineas` existen; `pedido_eventos` con `detalle` y `guia_id`; 0 tablas con `tenant_id` sin RLS forzada; roles `capaz_*` sin super, bypass ni createrole; 0 funciones `security definer`. Production NO se tocó. La rama queda pendiente de decisión del usuario |
| 2026-11-20 | production | 5 (migraciones 0033–0034, 2 corridas, con diario recortado para excluir la 0035) y verificaciones | OK | Orden directa del usuario («aplica la 0033 y la 0034 en producción») tras el ensayo en rama. `core.migraciones` = 35 (antes 33); `ordenes.guias` y `guia_lineas` existen; `pedido_eventos` con `detalle` y `guia_id`; 0 tablas con `tenant_id` sin RLS forzada; roles `capaz_*` sin super, bypass ni createrole; 0 funciones `security definer`; `pedidos.version` (0035) NO existe en production, como se pretendía |
| 2026-11-20 | ensayo-0033-0034 y ensayo-0032 | Borrar ramas de ensayo | OK | Autorizado por el usuario en esta conversación; queda solo `production` |
| 2026-12-02 | respaldo-antes-de-0041-0042-2026-12-02 | Rama de respaldo sin cómputo, desde production antes de migrar | OK | Pendiente de que el usuario decida cuándo borrarla |
| 2026-12-02 | ensayo-0041-0042 (nueva, desde production) | 5 (migraciones 0041 enlace de seguimiento y 0042 máquinas, 2 corridas) y comparación de catálogo contra la base local verificada | OK | `core.migraciones` = 43; 0 diferencias en columnas, restricciones, índices, políticas, RLS, disparadores, permisos y funciones. Pendiente de decidir si se borra |
| 2026-12-02 | production | 5 (migraciones 0041 y 0042, 2 corridas) y la misma comparación | OK | Orden directa del usuario («súbelo con la base»). `core.migraciones` = 43 (antes 41); 0 diferencias; 0 roles `capaz_*` con super/bypass/createrole, 0 tablas con `tenant_id` sin RLS forzada, 0 funciones `security definer` |
| 2026-12-05 | ensayo-0043 (nueva, desde production) | 5 (migración 0043 conexiones MCP, 2 corridas) y comparación de catálogo contra la base local de pruebas | OK | `core.migraciones` = 44; 5 tablas `core.mcp_*`; 0 diferencias en columnas, restricciones, índices, políticas, RLS, disparadores, permisos y funciones; 0 roles `capaz_*` con super/bypass/createrole, 0 tablas con `tenant_id` sin RLS forzada, 0 funciones `security definer`. Pendiente de decidir si se borra |
| 2026-12-05 | respaldo-antes-de-0043-2026-12-05 | Rama de respaldo sin cómputo, desde production antes de migrar | OK | Pendiente de que el usuario decida cuándo borrarla |
| 2026-12-05 | production | 5 (migración 0043, 2 corridas) y la misma comparación | OK | Orden directa del usuario («sí, publica»). `core.migraciones` = 44 (antes 43); 0 diferencias; 0 roles `capaz_*` con super/bypass/createrole, 0 tablas con `tenant_id` sin RLS forzada, 0 funciones `security definer` |
| 2026-12-14 | ensayo-0048 (nueva, desde production) y production | 5 (migración 0048 constancia de cancelación, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 49; 101 tablas con `tenant_id`, 0 sin RLS forzada ni política; `capaz_app` solo lee e inserta en `registro.constancias` y edita las columnas de anulación; `capaz_sistema` sin acceso; 0 funciones `security definer`; en el ensayo, la anulación automática probada y deshecha. Orden directa del usuario («aplica en Neon y sube a main»). Sin rama de respaldo: el proyecto llegó al límite de ramas; `ensayo-0048` conserva los datos previos y queda pendiente de que el usuario decida si se borra |
| 2026-12-14 | ensayo-0048 (reutilizada) y production | 5 (migración 0049, detalle del trabajo en la constancia, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 50; columna `registro.constancias.trabajo` (jsonb, admite nulo) con su restricción validada; `capaz_app` la lee e inserta y no la edita; `capaz_sistema` sin acceso; RLS forzada; 101 tablas con `tenant_id`, 0 sin RLS forzada ni política. En production, 2 constancias intactas y aún sin detalle. Orden directa del usuario («ya dale, aplica en Neon y sube a main»). Sin rama de respaldo (límite de ramas): el cambio solo agrega una columna |
| 2026-12-14 | ensayo-0048 (reutilizada) y production | 5 (migración 0050, precios de proveedores, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 51; `core.precios_proveedor` con RLS forzada y política `aislamiento`; `capaz_app` lee e inserta, no borra y solo edita `proveedor_id`, `anulado_en` y `anulado_por`; `capaz_sistema` sin acceso; 102 tablas con `tenant_id`, 0 sin RLS forzada. Orden directa del usuario («sube todo a produccion lo que hizo el otro tambien»). Sin rama de respaldo (límite de ramas): el cambio solo agrega una tabla |
| 2026-12-15 | ensayo-0048 (reutilizada) y production | 5 (migraciones 0051 pagos a proveedores en Dinero y 0052 tablero de trabajo, 2 corridas en cada una; ensayo primero; corridas desde una copia limpia de la rama `feature/pagos-y-tablero` para dejar fuera la 0053, que es de otra sesión y no está aplicada) y verificaciones | OK | `core.migraciones` = 53; 9 tablas nuevas (6 en `registro`, `ordenes.pedido_etapas`, `core.apuntes`, `core.apunte_eventos`) y la columna `ordenes.pedidos.etapa_id`; 0 tablas con `tenant_id` sin RLS forzada ni política `aislamiento`; 0 roles `capaz_*` con super/bypass/createrole; `capaz_sistema` sin acceso a las tablas nuevas. Orden del usuario («aplicar 0051 y 0052 en Neon y luego mezclar»); luego se mezcló el pull request 1 y Vercel desplegó `main`. Sin rama de respaldo (límite de ramas): las dos migraciones solo agregan tablas y una columna opcional |
| 2026-12-15 | ensayo-0048 (reutilizada) y production | 5 (migración 0053, teléfono del destinatario en la guía de entrega, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 54; columna `ordenes.guias.destinatario_telefono` (text, admite nulo); RLS forzada y 1 política en `ordenes.guias`; `capaz_app` la lee e inserta y no la edita; `capaz_sistema` sin acceso a la tabla; 111 tablas con `tenant_id`, 0 sin RLS forzada; 0 roles `capaz_*` con super/bypass/createrole; 0 funciones `security definer` en los esquemas de Capaz; 0 guías existentes (la columna queda vacía). Orden directa del usuario («aplica la migración en Neon»). Sin rama de respaldo: la migración solo agrega una columna opcional. Las corridas leyeron los archivos de `apps/api/drizzle` del árbol de trabajo (0000–0053) |
| 2026-12-22 | ensayo-0048 (reutilizada) y production | 5 (migración 0054, quién solicita un módulo, 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 55; vista `core.v_personas_plataforma` legible por `capaz_sistema` y no por `capaz_app`; `capaz_sistema` lee `core.usuario_modulos` (4 columnas) sin escribir; RLS forzada; 0 roles `capaz_*` con super/bypass; la consulta de solicitudes ejecutada como `capaz_sistema` devuelve 4 filas con solicitante. Sin suite de integración. Orden directa del usuario |
| 2026-12-22 | ensayo-0048 (reutilizada) y production | 5 (migraciones 0055 y 0056, pagos al personal; 2 corridas en cada una; ensayo primero) y verificaciones | OK | `core.migraciones` = 57; en production los 55 adelantos vigentes quedaron `anterior_sin_confirmar` (la rama de ensayo no tiene adelantos); 0 tablas con `tenant_id` sin RLS forzada; 0 roles `capaz_*` con super/bypass/createrole; `capaz_sistema` sin acceso a `personal.pagos`. Sin rama de respaldo (límite de ramas): solo agregan tablas y columnas. Sin suite de integración completa. Orden directa del usuario |

## Copias de seguridad y aviso de caídas (2026-12-01)

- `scripts/respaldar-produccion.sh`: copia completa a `~/respaldos-capaz` (las 30 más recientes). La ejecuta una persona; usa `NEON_DATABASE_URL_ADMIN` de `.env`. La copia contiene datos de clientes: no subirla a ningún repositorio. Probado contra la base local, con restauración y los mismos conteos; **pendiente la primera copia de producción**.
- Restaurar siempre en una base vacía (instrucción al inicio del script), nunca encima de producción.
- `.github/workflows/vigilar.yml`: cada 30 minutos comprueba la web y `/api/health`; si falla, GitHub avisa por correo.
- Pendiente de decisión: ampliar el historial de Neon (hoy 6 h) y programar la copia diaria.
