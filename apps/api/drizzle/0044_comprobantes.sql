CREATE TABLE "registro"."comprobantes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"sentido" text NOT NULL,
	"tipo" text NOT NULL,
	"serie" text NOT NULL,
	"numero" text NOT NULL,
	"fecha_emision" date NOT NULL,
	"fecha_vencimiento" date,
	"contacto_id" uuid,
	"base_centimos" bigint NOT NULL,
	"igv_centimos" bigint NOT NULL,
	"no_gravado_centimos" bigint DEFAULT 0 NOT NULL,
	"total_centimos" bigint NOT NULL,
	"moneda" text DEFAULT 'PEN' NOT NULL,
	"tipo_cambio_milesimas" bigint,
	"modifica_tipo" text,
	"modifica_serie" text,
	"modifica_numero" text,
	"origen_tipo" text,
	"origen_id" text,
	"notas" text,
	"estado" text DEFAULT 'vigente' NOT NULL,
	"anulado_por" text,
	"anulado_en" timestamp with time zone,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registro_comprobantes_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "comprobante_sentido" CHECK ("registro"."comprobantes"."sentido" in ('venta', 'compra')),
	CONSTRAINT "comprobante_tipo" CHECK ("registro"."comprobantes"."tipo" in ('01', '03', '07', '08', '12', '14', '00')),
	CONSTRAINT "comprobante_serie" CHECK (length("registro"."comprobantes"."serie") between 1 and 20),
	CONSTRAINT "comprobante_numero" CHECK ("registro"."comprobantes"."numero" ~ '^[0-9]{1,20}$'),
	CONSTRAINT "comprobante_moneda" CHECK ("registro"."comprobantes"."moneda" in ('PEN', 'USD', 'EUR')),
	CONSTRAINT "comprobante_tipo_cambio" CHECK (("registro"."comprobantes"."moneda" = 'PEN' and "registro"."comprobantes"."tipo_cambio_milesimas" is null) or ("registro"."comprobantes"."moneda" <> 'PEN' and ("registro"."comprobantes"."tipo_cambio_milesimas" is null or "registro"."comprobantes"."tipo_cambio_milesimas" > 0))),
	CONSTRAINT "comprobante_importes" CHECK ("registro"."comprobantes"."base_centimos" >= 0 and "registro"."comprobantes"."igv_centimos" >= 0 and "registro"."comprobantes"."no_gravado_centimos" >= 0 and "registro"."comprobantes"."total_centimos" >= 0),
	CONSTRAINT "comprobante_total" CHECK ("registro"."comprobantes"."total_centimos" = "registro"."comprobantes"."base_centimos" + "registro"."comprobantes"."igv_centimos" + "registro"."comprobantes"."no_gravado_centimos"),
	CONSTRAINT "comprobante_vencimiento" CHECK ("registro"."comprobantes"."fecha_vencimiento" is null or "registro"."comprobantes"."fecha_vencimiento" >= "registro"."comprobantes"."fecha_emision"),
	CONSTRAINT "comprobante_modifica" CHECK ("registro"."comprobantes"."tipo" in ('07', '08') or ("registro"."comprobantes"."modifica_tipo" is null and "registro"."comprobantes"."modifica_serie" is null and "registro"."comprobantes"."modifica_numero" is null)),
	CONSTRAINT "comprobante_origen" CHECK (("registro"."comprobantes"."origen_tipo" is null) = ("registro"."comprobantes"."origen_id" is null)),
	CONSTRAINT "comprobante_notas" CHECK ("registro"."comprobantes"."notas" is null or length("registro"."comprobantes"."notas") <= 500),
	CONSTRAINT "comprobante_estado" CHECK ("registro"."comprobantes"."estado" in ('vigente', 'anulado')),
	CONSTRAINT "comprobante_anulacion" CHECK (("registro"."comprobantes"."estado" = 'vigente' and "registro"."comprobantes"."anulado_en" is null and "registro"."comprobantes"."anulado_por" is null) or ("registro"."comprobantes"."estado" = 'anulado' and "registro"."comprobantes"."anulado_en" is not null and "registro"."comprobantes"."anulado_por" is not null))
);
--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD CONSTRAINT "comprobantes_contacto_fk" FOREIGN KEY ("tenant_id","contacto_id") REFERENCES "core"."clientes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_registro_comprobantes_numero" ON "registro"."comprobantes" USING btree ("tenant_id","sentido","tipo","serie","numero",coalesce(case when "sentido" = 'compra' then "contacto_id" end, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE "registro"."comprobantes"."estado" = 'vigente';--> statement-breakpoint
CREATE INDEX "idx_registro_comprobantes_periodo" ON "registro"."comprobantes" USING btree ("tenant_id","sentido","fecha_emision");--> statement-breakpoint
CREATE INDEX "idx_registro_comprobantes_origen" ON "registro"."comprobantes" USING btree ("tenant_id","origen_tipo","origen_id");--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('registro.comprobantes', 'completo');
--> statement-breakpoint
create trigger comprobantes_actualizado before update on registro.comprobantes
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger comprobantes_modulo before insert or update or delete on registro.comprobantes
  for each row execute function core.exigir_modulo_en_escritura('registro');
