CREATE TABLE "registro"."politica_fiscal" (
	"tenant_id" text NOT NULL,
	"regimen" text DEFAULT 'rmt' NOT NULL,
	"tasa_renta_milesimas" integer,
	"tasa_igv_milesimas" integer DEFAULT 18000 NOT NULL,
	"meses_para_usar_credito" integer DEFAULT 12 NOT NULL,
	"reglas_de_serie" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"actualizado_por" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "politica_fiscal_pkey" PRIMARY KEY("tenant_id"),
	CONSTRAINT "politica_fiscal_regimen" CHECK ("registro"."politica_fiscal"."regimen" in ('nrus', 'rer', 'rmt', 'general')),
	CONSTRAINT "politica_fiscal_renta" CHECK ("registro"."politica_fiscal"."tasa_renta_milesimas" is null or "registro"."politica_fiscal"."tasa_renta_milesimas" between 0 and 30000),
	CONSTRAINT "politica_fiscal_igv" CHECK ("registro"."politica_fiscal"."tasa_igv_milesimas" between 0 and 30000),
	CONSTRAINT "politica_fiscal_meses" CHECK ("registro"."politica_fiscal"."meses_para_usar_credito" between 1 and 12),
	CONSTRAINT "politica_fiscal_reglas" CHECK (jsonb_typeof("registro"."politica_fiscal"."reglas_de_serie") = 'array' and jsonb_array_length("registro"."politica_fiscal"."reglas_de_serie") <= 30)
);
--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD COLUMN "periodo" text;--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD CONSTRAINT "comprobante_periodo" CHECK ("registro"."comprobantes"."periodo" is null or ("registro"."comprobantes"."periodo" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and "registro"."comprobantes"."periodo" >= to_char("registro"."comprobantes"."fecha_emision", 'YYYY-MM')));--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('registro.politica_fiscal', 'completo');
--> statement-breakpoint
create trigger politica_fiscal_actualizado before update on registro.politica_fiscal
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger politica_fiscal_modulo before insert or update or delete on registro.politica_fiscal
  for each row execute function core.exigir_modulo_en_escritura('registro');
