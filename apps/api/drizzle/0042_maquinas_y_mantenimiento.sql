CREATE TABLE "produccion"."mantenimientos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"maquina_id" uuid NOT NULL,
	"fecha" date NOT NULL,
	"tipo" text NOT NULL,
	"que_se_hizo" text NOT NULL,
	"costo_centimos" bigint,
	"quien" text,
	"anulado_en" timestamp with time zone,
	"anulado_por" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mantenimiento_tipo" CHECK ("produccion"."mantenimientos"."tipo" IN ('preventivo', 'reparacion')),
	CONSTRAINT "mantenimiento_costo" CHECK ("produccion"."mantenimientos"."costo_centimos" is null or "produccion"."mantenimientos"."costo_centimos" >= 0),
	CONSTRAINT "mantenimiento_anulacion" CHECK (("produccion"."mantenimientos"."anulado_en" is null) = ("produccion"."mantenimientos"."anulado_por" is null))
);
--> statement-breakpoint
CREATE TABLE "produccion"."maquinas" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"nombre" text NOT NULL,
	"nombre_normalizado" text NOT NULL,
	"detalle" text,
	"cada_dias" integer,
	"desde_el" date NOT NULL,
	"parada_desde" date,
	"motivo_parada" text,
	"archivada_en" timestamp with time zone,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "produccion_maquinas_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "maquina_cada_dias" CHECK ("produccion"."maquinas"."cada_dias" is null or "produccion"."maquinas"."cada_dias" between 1 and 3650),
	CONSTRAINT "maquina_parada" CHECK ("produccion"."maquinas"."motivo_parada" is null or "produccion"."maquinas"."parada_desde" is not null)
);
--> statement-breakpoint
ALTER TABLE "produccion"."mantenimientos" ADD CONSTRAINT "mantenimientos_maquina_fk" FOREIGN KEY ("tenant_id","maquina_id") REFERENCES "produccion"."maquinas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_produccion_mantenimientos_maquina" ON "produccion"."mantenimientos" USING btree ("tenant_id","maquina_id","fecha" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_produccion_maquinas_nombre" ON "produccion"."maquinas" USING btree ("tenant_id","nombre_normalizado") WHERE "produccion"."maquinas"."archivada_en" is null;--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('produccion.maquinas', 'completo');
--> statement-breakpoint
create trigger maquinas_actualizado before update on produccion.maquinas
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger maquinas_modulo before insert or update or delete on produccion.maquinas
  for each row execute function core.exigir_modulo_en_escritura('produccion');
--> statement-breakpoint
create trigger maquinas_sin_borrado before delete on produccion.maquinas
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
select core.aplicar_aislamiento('produccion.mantenimientos', 'completo');
--> statement-breakpoint
create trigger mantenimientos_modulo before insert or update or delete on produccion.mantenimientos
  for each row execute function core.exigir_modulo_en_escritura('produccion');
--> statement-breakpoint
create trigger mantenimientos_sin_borrado before delete on produccion.mantenimientos
  for each row execute function core.rechazar_cambio();
