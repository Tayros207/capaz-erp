CREATE TABLE "personal"."adelanto_devoluciones" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"adelanto_id" uuid NOT NULL,
	"monto_centimos" bigint NOT NULL,
	"fecha" date NOT NULL,
	"medio_de_pago" text DEFAULT 'efectivo' NOT NULL,
	"nota" text,
	"anulado_en" timestamp with time zone,
	"anulado_por" text,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_adelanto_devoluciones_tenant_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "devolucion_monto" CHECK ("personal"."adelanto_devoluciones"."monto_centimos" > 0),
	CONSTRAINT "devolucion_medio" CHECK ("personal"."adelanto_devoluciones"."medio_de_pago" IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro')),
	CONSTRAINT "devolucion_nota" CHECK ("personal"."adelanto_devoluciones"."nota" is null or length("personal"."adelanto_devoluciones"."nota") between 1 and 300),
	CONSTRAINT "devolucion_anulacion" CHECK (("personal"."adelanto_devoluciones"."anulado_en" is null) = ("personal"."adelanto_devoluciones"."anulado_por" is null) and ("personal"."adelanto_devoluciones"."anulado_en" is null) = ("personal"."adelanto_devoluciones"."motivo_anulacion" is null))
);
--> statement-breakpoint
CREATE TABLE "personal"."pago_comprobantes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"pago_id" uuid NOT NULL,
	"archivo_data_url" text NOT NULL,
	"archivo_nombre" text NOT NULL,
	"subido_por" text NOT NULL,
	"subido_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_pago_comprobante_largo" CHECK (length("personal"."pago_comprobantes"."archivo_data_url") <= 150000),
	CONSTRAINT "personal_pago_comprobante_formato" CHECK ("personal"."pago_comprobantes"."archivo_data_url" ~ '^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/]+=*$'),
	CONSTRAINT "personal_pago_comprobante_nombre" CHECK (length("personal"."pago_comprobantes"."archivo_nombre") between 1 and 120)
);
--> statement-breakpoint
DROP INDEX "personal"."uq_personal_pagos_periodo";--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "pausado" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "personal"."acuerdos_de_pago" ADD COLUMN "por_falta_centimos" bigint;--> statement-breakpoint
ALTER TABLE "personal"."pagos" ADD COLUMN "tipo" text DEFAULT 'periodo' NOT NULL;--> statement-breakpoint
ALTER TABLE "personal"."adelanto_devoluciones" ADD CONSTRAINT "adelanto_devoluciones_adelanto_fk" FOREIGN KEY ("tenant_id","adelanto_id") REFERENCES "personal"."adelantos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal"."pago_comprobantes" ADD CONSTRAINT "personal_pago_comprobantes_pago_fk" FOREIGN KEY ("tenant_id","pago_id") REFERENCES "personal"."pagos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_personal_adelanto_devoluciones_adelanto" ON "personal"."adelanto_devoluciones" USING btree ("tenant_id","adelanto_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_personal_pago_comprobantes_pago" ON "personal"."pago_comprobantes" USING btree ("tenant_id","pago_id","subido_en" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_personal_pagos_periodo" ON "personal"."pagos" USING btree ("tenant_id","colaborador_id","periodo_desde","periodo_hasta") WHERE "personal"."pagos"."estado" <> 'anulado' and "personal"."pagos"."tipo" = 'periodo';--> statement-breakpoint
ALTER TABLE "personal"."acuerdos_de_pago" ADD CONSTRAINT "acuerdo_por_falta" CHECK ("personal"."acuerdos_de_pago"."por_falta_centimos" is null or "personal"."acuerdos_de_pago"."por_falta_centimos" > 0);--> statement-breakpoint
ALTER TABLE "personal"."pagos" ADD CONSTRAINT "pago_tipo" CHECK ("personal"."pagos"."tipo" IN ('periodo', 'suelto'));--> statement-breakpoint
ALTER TABLE "personal"."pagos" ADD CONSTRAINT "pago_suelto" CHECK ("personal"."pagos"."tipo" = 'periodo' or ("personal"."pagos"."periodo_desde" = "personal"."pagos"."periodo_hasta" and "personal"."pagos"."nota" is not null));
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
-- capaz_sistema no recibe nada: la plataforma no ve cuánto se le paga a nadie ni sus comprobantes.

-- Devoluciones de adelanto: se agregan; una mal puesta se anula con su motivo, no se edita ni se borra.
select core.aplicar_aislamiento('personal.adelanto_devoluciones', 'insercion');
--> statement-breakpoint
grant update (anulado_en, anulado_por, motivo_anulacion) on personal.adelanto_devoluciones to capaz_app;
--> statement-breakpoint
create trigger adelanto_devoluciones_modulo before insert or update or delete on personal.adelanto_devoluciones
  for each row execute function core.exigir_modulo_en_escritura('personal');
--> statement-breakpoint

-- Comprobantes de pago: se insertan y nunca se tocan (si se subió mal, se sube otro y vale el último).
select core.aplicar_aislamiento('personal.pago_comprobantes', 'insercion');
--> statement-breakpoint
create trigger pago_comprobantes_inmutable before update or delete on personal.pago_comprobantes
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger pago_comprobantes_modulo before insert or update or delete on personal.pago_comprobantes
  for each row execute function core.exigir_modulo_en_escritura('personal');
--> statement-breakpoint

-- Adelantos: ahora se les cambia la cuota y se ponen en pausa.
grant update (cuota_centimos, pausado) on personal.adelantos to capaz_app;
