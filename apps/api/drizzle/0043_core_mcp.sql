CREATE TABLE "core"."mcp_autorizaciones" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"usuario_id" text NOT NULL,
	"cuenta_id" uuid NOT NULL,
	"estado_hash" text NOT NULL,
	"pendiente_cifrado" text NOT NULL,
	"clave_version" smallint NOT NULL,
	"expira_en" timestamp with time zone NOT NULL,
	"usada_en" timestamp with time zone,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_autorizacion_estado_hash" CHECK ("core"."mcp_autorizaciones"."estado_hash" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "mcp_autorizacion_vence" CHECK ("core"."mcp_autorizaciones"."expira_en" > "core"."mcp_autorizaciones"."creado_en" and "core"."mcp_autorizaciones"."expira_en" <= "core"."mcp_autorizaciones"."creado_en" + interval '15 minutes')
);
--> statement-breakpoint
CREATE TABLE "core"."mcp_cuentas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"usuario_id" text NOT NULL,
	"servidor_id" uuid NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"emisor" text,
	"alcance" text,
	"credenciales_cifradas" text,
	"clave_version" smallint,
	"version_credencial" integer DEFAULT 0 NOT NULL,
	"acceso_expira_en" timestamp with time zone,
	"refrescado_en" timestamp with time zone,
	"ultimo_uso_en" timestamp with time zone,
	"escrituras_enviadas" integer DEFAULT 0 NOT NULL,
	"ultimo_error" text,
	"consentimiento" boolean DEFAULT false NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_cuentas_persona_id" UNIQUE("tenant_id","usuario_id","id"),
	CONSTRAINT "mcp_cuentas_persona_servidor" UNIQUE("tenant_id","usuario_id","servidor_id"),
	CONSTRAINT "mcp_cuenta_estado" CHECK ("core"."mcp_cuentas"."estado" IN ('pendiente', 'activa', 'reconectar', 'desactivada')),
	CONSTRAINT "mcp_cuenta_activa" CHECK ("core"."mcp_cuentas"."estado" <> 'activa' or ("core"."mcp_cuentas"."credenciales_cifradas" is not null and "core"."mcp_cuentas"."clave_version" is not null and "core"."mcp_cuentas"."consentimiento")),
	CONSTRAINT "mcp_cuenta_cifrado" CHECK (("core"."mcp_cuentas"."credenciales_cifradas" is null) = ("core"."mcp_cuentas"."clave_version" is null)),
	CONSTRAINT "mcp_cuenta_version" CHECK ("core"."mcp_cuentas"."version_credencial" >= 0 and "core"."mcp_cuentas"."escrituras_enviadas" >= 0),
	CONSTRAINT "mcp_cuenta_error" CHECK ("core"."mcp_cuentas"."ultimo_error" is null or "core"."mcp_cuentas"."ultimo_error" ~ '^[a-z_]{1,60}$')
);
--> statement-breakpoint
CREATE TABLE "core"."mcp_operaciones" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"servidor_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"hash_esquema" text NOT NULL,
	"definicion" jsonb NOT NULL,
	"clasificacion" text DEFAULT 'escritura' NOT NULL,
	"estado" text DEFAULT 'activa' NOT NULL,
	"revisada_por" text,
	"revisada_en" timestamp with time zone,
	"cambiada" boolean DEFAULT false NOT NULL,
	"vista_en" timestamp with time zone DEFAULT now() NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_operaciones_nombre" UNIQUE("tenant_id","servidor_id","nombre"),
	CONSTRAINT "mcp_operacion_nombre" CHECK ("core"."mcp_operaciones"."nombre" ~ '^[A-Za-z0-9_.-]{1,128}$'),
	CONSTRAINT "mcp_operacion_hash" CHECK ("core"."mcp_operaciones"."hash_esquema" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "mcp_operacion_clasificacion" CHECK ("core"."mcp_operaciones"."clasificacion" IN ('lectura', 'escritura')),
	CONSTRAINT "mcp_operacion_estado" CHECK ("core"."mcp_operaciones"."estado" IN ('activa', 'apagada')),
	CONSTRAINT "mcp_operacion_lectura_revisada" CHECK ("core"."mcp_operaciones"."clasificacion" <> 'lectura' or "core"."mcp_operaciones"."revisada_por" is not null),
	CONSTRAINT "mcp_operacion_revision" CHECK (("core"."mcp_operaciones"."revisada_por" is null) = ("core"."mcp_operaciones"."revisada_en" is null)),
	CONSTRAINT "mcp_operacion_cambiada" CHECK (not "core"."mcp_operaciones"."cambiada" or ("core"."mcp_operaciones"."revisada_por" is null and "core"."mcp_operaciones"."estado" = 'apagada')),
	CONSTRAINT "mcp_operacion_definicion" CHECK (jsonb_typeof("core"."mcp_operaciones"."definicion") = 'object' and octet_length("core"."mcp_operaciones"."definicion"::text) <= 200000)
);
--> statement-breakpoint
CREATE TABLE "core"."mcp_registros" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"servidor_id" uuid NOT NULL,
	"emisor" text NOT NULL,
	"redirect_uri" text NOT NULL,
	"origen" text NOT NULL,
	"registro_cifrado" text NOT NULL,
	"clave_version" smallint NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_registros_emisor" UNIQUE("tenant_id","servidor_id","emisor","redirect_uri"),
	CONSTRAINT "mcp_registro_origen" CHECK ("core"."mcp_registros"."origen" IN ('cimd', 'dinamico'))
);
--> statement-breakpoint
CREATE TABLE "core"."mcp_servidores" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"catalogo" text,
	"url" text,
	"emisor" text,
	"nombre" text NOT NULL,
	"estado" text DEFAULT 'activo' NOT NULL,
	"operaciones_nuevas" text DEFAULT 'apagada' NOT NULL,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mcp_servidores_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "mcp_servidor_origen" CHECK (("core"."mcp_servidores"."catalogo" is null) <> ("core"."mcp_servidores"."url" is null)),
	CONSTRAINT "mcp_servidor_emisor" CHECK (("core"."mcp_servidores"."url" is null) = ("core"."mcp_servidores"."emisor" is null) and ("core"."mcp_servidores"."emisor" is null or length("core"."mcp_servidores"."emisor") <= 2000)),
	CONSTRAINT "mcp_servidor_url" CHECK ("core"."mcp_servidores"."url" is null or (length("core"."mcp_servidores"."url") <= 2000 and "core"."mcp_servidores"."url" ~ '^https?://')),
	CONSTRAINT "mcp_servidor_catalogo" CHECK ("core"."mcp_servidores"."catalogo" is null or "core"."mcp_servidores"."catalogo" ~ '^[a-z][a-z0-9_-]{0,59}$'),
	CONSTRAINT "mcp_servidor_nombre" CHECK (length("core"."mcp_servidores"."nombre") between 1 and 80),
	CONSTRAINT "mcp_servidor_estado" CHECK ("core"."mcp_servidores"."estado" IN ('activo', 'apagado')),
	CONSTRAINT "mcp_servidor_nuevas" CHECK ("core"."mcp_servidores"."operaciones_nuevas" IN ('escritura', 'apagada'))
);
--> statement-breakpoint
ALTER TABLE "core"."mcp_autorizaciones" ADD CONSTRAINT "mcp_autorizaciones_cuenta_fk" FOREIGN KEY ("tenant_id","usuario_id","cuenta_id") REFERENCES "core"."mcp_cuentas"("tenant_id","usuario_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."mcp_cuentas" ADD CONSTRAINT "mcp_cuentas_servidor_fk" FOREIGN KEY ("tenant_id","servidor_id") REFERENCES "core"."mcp_servidores"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."mcp_operaciones" ADD CONSTRAINT "mcp_operaciones_servidor_fk" FOREIGN KEY ("tenant_id","servidor_id") REFERENCES "core"."mcp_servidores"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."mcp_registros" ADD CONSTRAINT "mcp_registros_servidor_fk" FOREIGN KEY ("tenant_id","servidor_id") REFERENCES "core"."mcp_servidores"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_mcp_autorizaciones_estado" ON "core"."mcp_autorizaciones" USING btree ("tenant_id","estado_hash");--> statement-breakpoint
CREATE INDEX "idx_mcp_autorizaciones_vencen" ON "core"."mcp_autorizaciones" USING btree ("tenant_id","expira_en");--> statement-breakpoint
CREATE INDEX "idx_mcp_cuentas_servidor" ON "core"."mcp_cuentas" USING btree ("tenant_id","servidor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_mcp_servidores_catalogo" ON "core"."mcp_servidores" USING btree ("tenant_id","catalogo") WHERE "core"."mcp_servidores"."catalogo" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_mcp_servidores_url" ON "core"."mcp_servidores" USING btree ("tenant_id","url") WHERE "core"."mcp_servidores"."url" is not null;
--> statement-breakpoint

-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
-- Ninguna de las cinco se abre a capaz_sistema: la plataforma no lee credenciales, direcciones de servidores a medida,
-- definiciones ni registros de cliente. Lo de quien sale de la empresa se purga con capaz_app, a nombre de esa persona.
select core.aplicar_aislamiento('core.mcp_servidores', 'completo');
--> statement-breakpoint
select core.aplicar_aislamiento('core.mcp_operaciones', 'completo');
--> statement-breakpoint
select core.aplicar_aislamiento('core.mcp_registros', 'completo');
--> statement-breakpoint

-- Cuentas y autorizaciones en curso: además de la empresa, SOLO la persona dueña.
-- Política RESTRICTIVA (se suma con AND a «aislamiento»); sin cláusula TO: vale para todos los roles,
-- también el dueño de la base. No es una función ni usa security definer (regla 18).
select core.aplicar_aislamiento('core.mcp_cuentas', 'completo');
--> statement-breakpoint
drop policy if exists solo_propias on core.mcp_cuentas;
--> statement-breakpoint
create policy solo_propias on core.mcp_cuentas as restrictive
  using      (usuario_id = nullif(current_setting('app.user_id', true), ''))
  with check (usuario_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint
select core.aplicar_aislamiento('core.mcp_autorizaciones', 'completo');
--> statement-breakpoint
drop policy if exists solo_propias on core.mcp_autorizaciones;
--> statement-breakpoint
create policy solo_propias on core.mcp_autorizaciones as restrictive
  using      (usuario_id = nullif(current_setting('app.user_id', true), ''))
  with check (usuario_id = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint

-- Una escritura en un servicio externo propuesta como borrador lleva contenido de la cuenta de una persona: solo quien
-- la propuso la ve, la corrige, la descarta o la aprueba (y se ejecuta con SU cuenta).
drop policy if exists mcp_solo_propias on core.borradores;
--> statement-breakpoint
create policy mcp_solo_propias on core.borradores as restrictive
  using      (herramienta <> 'mcp_ejecutar' or propuesto_por = nullif(current_setting('app.user_id', true), ''))
  with check (herramienta <> 'mcp_ejecutar' or propuesto_por = nullif(current_setting('app.user_id', true), ''));
--> statement-breakpoint

create trigger mcp_servidores_actualizado before update on core.mcp_servidores
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger mcp_operaciones_actualizado before update on core.mcp_operaciones
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger mcp_cuentas_actualizado before update on core.mcp_cuentas
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint

-- El emisor que el administrador aprobó queda fijado: ni él, ni la dirección, ni el origen de un servidor cambian.
create or replace function core.mcp_servidor_fijo() returns trigger
language plpgsql set search_path = core, pg_temp as $$
begin
  if new.catalogo is distinct from old.catalogo or new.url is distinct from old.url or new.emisor is distinct from old.emisor then
    raise exception 'La dirección y el servidor de autorización de un servidor MCP no se cambian.' using errcode = '42501';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger mcp_servidores_fijo before update on core.mcp_servidores
  for each row execute function core.mcp_servidor_fijo();
--> statement-breakpoint

-- Una revisión vale para UNA definición: cambiar la definición o su huella obliga a quitar la revisión.
create or replace function core.mcp_operacion_revision() returns trigger
language plpgsql set search_path = core, pg_temp as $$
begin
  if (new.hash_esquema is distinct from old.hash_esquema or new.definicion is distinct from old.definicion) and new.revisada_por is not null then
    raise exception 'Una operación que cambia pierde su revisión.' using errcode = '23514';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger mcp_operaciones_revision before update on core.mcp_operaciones
  for each row execute function core.mcp_operacion_revision();
--> statement-breakpoint

-- El `state` es de un solo uso: una autorización usada no vuelve a quedar libre, y lo guardado no se reescribe.
create or replace function core.mcp_autorizacion_un_uso() returns trigger
language plpgsql set search_path = core, pg_temp as $$
begin
  if (old.usada_en is not null and new.usada_en is distinct from old.usada_en)
     or new.estado_hash is distinct from old.estado_hash or new.pendiente_cifrado is distinct from old.pendiente_cifrado
     or new.cuenta_id is distinct from old.cuenta_id or new.expira_en is distinct from old.expira_en then
    raise exception 'Una autorización en curso solo se puede marcar como usada, una vez.' using errcode = '42501';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger mcp_autorizaciones_un_uso before update on core.mcp_autorizaciones
  for each row execute function core.mcp_autorizacion_un_uso();