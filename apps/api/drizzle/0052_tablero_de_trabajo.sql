CREATE TABLE "core"."apunte_eventos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"apunte_id" uuid NOT NULL,
	"accion" text NOT NULL,
	"dia_anterior" date,
	"dia_nuevo" date,
	"usuario_id" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apunte_evento_accion" CHECK ("core"."apunte_eventos"."accion" IN ('creado', 'editado', 'movido', 'hecho', 'reabierto', 'archivado'))
);
--> statement-breakpoint
CREATE TABLE "core"."apuntes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"titulo" text NOT NULL,
	"detalle" text,
	"dia" date,
	"responsable_id" text,
	"etiqueta" text,
	"pasos" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"enlace_tipo" text,
	"enlace_id" text,
	"posicion" double precision DEFAULT 0 NOT NULL,
	"visibilidad" text DEFAULT 'empresa' NOT NULL,
	"hecho_en" timestamp with time zone,
	"hecho_por" text,
	"archivado_en" timestamp with time zone,
	"archivado_por" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "apuntes_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "apunte_titulo" CHECK (length("core"."apuntes"."titulo") between 1 and 200 and "core"."apuntes"."titulo" = btrim("core"."apuntes"."titulo")),
	CONSTRAINT "apunte_detalle" CHECK ("core"."apuntes"."detalle" is null or (length("core"."apuntes"."detalle") between 1 and 2000 and "core"."apuntes"."detalle" = btrim("core"."apuntes"."detalle"))),
	CONSTRAINT "apunte_etiqueta" CHECK ("core"."apuntes"."etiqueta" is null or (length("core"."apuntes"."etiqueta") between 1 and 30 and "core"."apuntes"."etiqueta" = btrim("core"."apuntes"."etiqueta"))),
	CONSTRAINT "apunte_dia" CHECK ("core"."apuntes"."dia" is null or "core"."apuntes"."dia" between date '2000-01-01' and date '2100-12-31'),
	CONSTRAINT "apunte_pasos" CHECK (jsonb_typeof("core"."apuntes"."pasos") = 'array' and jsonb_array_length("core"."apuntes"."pasos") <= 20 and jsonb_array_length("core"."apuntes"."pasos") = jsonb_array_length(jsonb_path_query_array("core"."apuntes"."pasos", '$[*] ? (@.type() == "object" && @.texto.type() == "string" && @.hecho.type() == "boolean" && @.texto like_regex "^[^ ].{0,199}$" flag "s")'))),
	CONSTRAINT "apunte_enlace" CHECK (("core"."apuntes"."enlace_tipo" is null) = ("core"."apuntes"."enlace_id" is null)),
	CONSTRAINT "apunte_enlace_tipo" CHECK ("core"."apuntes"."enlace_tipo" is null or "core"."apuntes"."enlace_tipo" IN ('pedido', 'cliente', 'deuda', 'pago')),
	CONSTRAINT "apunte_enlace_id" CHECK ("core"."apuntes"."enlace_id" is null or length("core"."apuntes"."enlace_id") between 1 and 100),
	CONSTRAINT "apunte_posicion" CHECK ("core"."apuntes"."posicion" > -1e12 and "core"."apuntes"."posicion" < 1e12),
	CONSTRAINT "apunte_visibilidad" CHECK ("core"."apuntes"."visibilidad" IN ('empresa')),
	CONSTRAINT "apunte_hecho" CHECK (("core"."apuntes"."hecho_en" is null) = ("core"."apuntes"."hecho_por" is null)),
	CONSTRAINT "apunte_archivado" CHECK (("core"."apuntes"."archivado_en" is null) = ("core"."apuntes"."archivado_por" is null))
);
--> statement-breakpoint
CREATE TABLE "ordenes"."pedido_etapas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"nombre" text NOT NULL,
	"nombre_normalizado" text NOT NULL,
	"estado" text NOT NULL,
	"posicion" integer DEFAULT 0 NOT NULL,
	"activa" boolean DEFAULT true NOT NULL,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pedido_etapas_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "pedido_etapa_nombre" CHECK (length("ordenes"."pedido_etapas"."nombre") between 1 and 60 and length("ordenes"."pedido_etapas"."nombre_normalizado") between 1 and 60),
	CONSTRAINT "pedido_etapa_estado" CHECK ("ordenes"."pedido_etapas"."estado" IN ('confirmado', 'en_proceso', 'listo', 'entregado')),
	CONSTRAINT "pedido_etapa_posicion" CHECK ("ordenes"."pedido_etapas"."posicion" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ordenes"."pedido_eventos" DROP CONSTRAINT "evento_tipo";--> statement-breakpoint
ALTER TABLE "ordenes"."pedidos" ADD COLUMN "etapa_id" uuid;--> statement-breakpoint
ALTER TABLE "core"."apunte_eventos" ADD CONSTRAINT "apunte_eventos_apunte_fk" FOREIGN KEY ("tenant_id","apunte_id") REFERENCES "core"."apuntes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_apunte_eventos_apunte" ON "core"."apunte_eventos" USING btree ("tenant_id","apunte_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_apuntes_dia" ON "core"."apuntes" USING btree ("tenant_id","dia","posicion") WHERE "core"."apuntes"."archivado_en" is null;--> statement-breakpoint
CREATE INDEX "idx_apuntes_responsable" ON "core"."apuntes" USING btree ("tenant_id","responsable_id") WHERE "core"."apuntes"."archivado_en" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_pedido_etapas_nombre" ON "ordenes"."pedido_etapas" USING btree ("tenant_id","nombre_normalizado") WHERE "ordenes"."pedido_etapas"."activa";--> statement-breakpoint
CREATE INDEX "idx_pedido_etapas_estado" ON "ordenes"."pedido_etapas" USING btree ("tenant_id","estado","posicion");--> statement-breakpoint
ALTER TABLE "ordenes"."pedidos" ADD CONSTRAINT "pedidos_etapa_fk" FOREIGN KEY ("tenant_id","etapa_id") REFERENCES "ordenes"."pedido_etapas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ordenes_pedidos_etapa" ON "ordenes"."pedidos" USING btree ("tenant_id","etapa_id");--> statement-breakpoint
ALTER TABLE "ordenes"."pedido_eventos" ADD CONSTRAINT "evento_tipo" CHECK ("ordenes"."pedido_eventos"."tipo" IN ('creado', 'editado', 'confirmado', 'estado', 'cancelado', 'nota', 'datos_editados', 'corregido', 'guia_emitida', 'guia_anulada', 'etapa'));
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
-- capaz_sistema no recibe nada en estas tablas.

-- Etapas de producción: se crean, renombran y archivan, pero no se borran. Solo con el módulo Pedidos activo.
select core.aplicar_aislamiento('ordenes.pedido_etapas', 'completo');
--> statement-breakpoint
create trigger pedido_etapas_actualizado before update on ordenes.pedido_etapas
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger pedido_etapas_modulo before insert or update or delete on ordenes.pedido_etapas
  for each row execute function core.exigir_modulo_en_escritura('ordenes');
--> statement-breakpoint
create trigger pedido_etapas_sin_borrado before delete on ordenes.pedido_etapas
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint

-- Apuntes: viven en el núcleo (siempre activo, sin disparador de módulo). Se editan y se archivan; nunca se borran.
select core.aplicar_aislamiento('core.apuntes', 'completo');
--> statement-breakpoint
create trigger apuntes_actualizado before update on core.apuntes
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger apuntes_sin_borrado before delete on core.apuntes
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint

-- Historial de un apunte: solo se agrega (ADR-012).
select core.aplicar_aislamiento('core.apunte_eventos', 'insercion');
--> statement-breakpoint
create trigger apunte_eventos_inmutable before update or delete on core.apunte_eventos
  for each row execute function core.rechazar_cambio();
