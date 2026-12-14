CREATE TABLE "registro"."constancias" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"numero" integer NOT NULL,
	"anio" integer NOT NULL,
	"deuda_id" uuid NOT NULL,
	"cliente_nombre" text NOT NULL,
	"cliente_documento" text,
	"concepto" text NOT NULL,
	"total_original_centimos" bigint NOT NULL,
	"total_centimos" bigint NOT NULL,
	"a_favor_centimos" bigint DEFAULT 0 NOT NULL,
	"pagos" jsonb NOT NULL,
	"ajustes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"estado" text DEFAULT 'vigente' NOT NULL,
	"anulada_en" timestamp with time zone,
	"anulada_por" text,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registro_constancias_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "registro_constancias_numero" UNIQUE("tenant_id","anio","numero"),
	CONSTRAINT "constancia_total" CHECK ("registro"."constancias"."total_centimos" > 0 and "registro"."constancias"."total_original_centimos" > 0 and "registro"."constancias"."a_favor_centimos" >= 0),
	CONSTRAINT "constancia_pagos" CHECK (jsonb_typeof("registro"."constancias"."pagos") = 'array' and jsonb_typeof("registro"."constancias"."ajustes") = 'array'),
	CONSTRAINT "constancia_estado" CHECK ("registro"."constancias"."estado" in ('vigente', 'anulada')),
	CONSTRAINT "constancia_anulacion" CHECK (("registro"."constancias"."estado" = 'anulada') = ("registro"."constancias"."anulada_en" is not null))
);
--> statement-breakpoint
ALTER TABLE "registro"."constancias" ADD CONSTRAINT "constancias_deuda_fk" FOREIGN KEY ("tenant_id","deuda_id") REFERENCES "registro"."deudas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_registro_constancias_vigente" ON "registro"."constancias" USING btree ("tenant_id","deuda_id") WHERE "registro"."constancias"."estado" = 'vigente';--> statement-breakpoint
CREATE INDEX "idx_registro_constancias_deuda" ON "registro"."constancias" USING btree ("tenant_id","deuda_id","creado_en" DESC NULLS LAST);
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('registro.constancias', 'insercion');
--> statement-breakpoint
-- Una constancia no se edita: lo único que cambia es su anulación.
grant update (estado, anulada_en, anulada_por, motivo_anulacion) on registro.constancias to capaz_app;
--> statement-breakpoint
create trigger constancias_modulo before insert or update or delete on registro.constancias
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint
-- ===== Anulación sola =====
-- Vive en la base y no en cada herramienta para que ningún camino presente o futuro deje en pie un «todo pagado» falso.
create or replace function registro.anular_constancia_por_saldo() returns trigger language plpgsql as $$
begin
  update registro.constancias
     set estado = 'anulada', anulada_en = now(), anulada_por = nullif(current_setting('app.user_id', true), ''),
         motivo_anulacion = case when new.estado = 'anulada' then 'Se anuló la deuda'
                                 when new.abonado_centimos < old.abonado_centimos then 'Se anuló un pago de la deuda'
                                 else 'Cambió el total de la deuda' end
   where tenant_id = new.tenant_id and deuda_id = new.id and estado = 'vigente';
  return null;
end $$;
--> statement-breakpoint
create trigger deudas_anula_constancia after update on registro.deudas
  for each row when (
    old.abonado_centimos <> new.abonado_centimos
    or old.total_centimos <> new.total_centimos
    or (new.estado = 'anulada' and old.estado <> 'anulada')
  )
  execute function registro.anular_constancia_por_saldo();
--> statement-breakpoint
-- Un ajuste puede cambiar solo lo que queda a favor del cliente, sin mover el total: también invalida la constancia.
create or replace function registro.anular_constancia_por_ajuste() returns trigger language plpgsql as $$
begin
  update registro.constancias
     set estado = 'anulada', anulada_en = now(), anulada_por = nullif(current_setting('app.user_id', true), ''), motivo_anulacion = 'Se ajustó el total de la deuda'
   where tenant_id = new.tenant_id and deuda_id = new.deuda_id and estado = 'vigente';
  return null;
end $$;
--> statement-breakpoint
create trigger deuda_ajustes_anula_constancia after insert on registro.deuda_ajustes
  for each row execute function registro.anular_constancia_por_ajuste();
