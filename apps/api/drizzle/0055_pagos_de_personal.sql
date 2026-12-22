CREATE TABLE "personal"."acuerdos_de_pago" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"colaborador_id" uuid NOT NULL,
	"periodo" text NOT NULL,
	"monto_centimos" bigint NOT NULL,
	"medio_habitual" text DEFAULT 'efectivo' NOT NULL,
	"vigente_desde" date NOT NULL,
	"cerrado_en" timestamp with time zone,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_acuerdos_de_pago_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "acuerdo_periodo" CHECK ("personal"."acuerdos_de_pago"."periodo" IN ('semanal', 'quincenal', 'mensual')),
	CONSTRAINT "acuerdo_monto" CHECK ("personal"."acuerdos_de_pago"."monto_centimos" > 0),
	CONSTRAINT "acuerdo_medio" CHECK ("personal"."acuerdos_de_pago"."medio_habitual" IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro'))
);
--> statement-breakpoint
CREATE TABLE "personal"."pago_conceptos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"pago_id" uuid NOT NULL,
	"orden" integer NOT NULL,
	"tipo" text NOT NULL,
	"clase" text NOT NULL,
	"monto_centimos" bigint NOT NULL,
	"descripcion" text,
	"adelanto_id" uuid,
	CONSTRAINT "personal_pago_conceptos_orden" UNIQUE("tenant_id","pago_id","orden"),
	CONSTRAINT "pago_concepto_orden" CHECK ("personal"."pago_conceptos"."orden" >= 0 and "personal"."pago_conceptos"."orden" < 60),
	CONSTRAINT "pago_concepto_tipo" CHECK ("personal"."pago_conceptos"."tipo" IN ('extra', 'descuento')),
	CONSTRAINT "pago_concepto_clase" CHECK (("personal"."pago_conceptos"."tipo" = 'extra' and "personal"."pago_conceptos"."clase" IN ('bono', 'horas_extra', 'movilidad', 'otro_extra')) or ("personal"."pago_conceptos"."tipo" = 'descuento' and "personal"."pago_conceptos"."clase" IN ('adelanto', 'falta', 'tardanza', 'dano', 'retencion', 'otro_descuento'))),
	CONSTRAINT "pago_concepto_monto" CHECK ("personal"."pago_conceptos"."monto_centimos" > 0),
	CONSTRAINT "pago_concepto_descripcion" CHECK ("personal"."pago_conceptos"."descripcion" is null or length("personal"."pago_conceptos"."descripcion") between 1 and 200),
	CONSTRAINT "pago_concepto_adelanto" CHECK (("personal"."pago_conceptos"."clase" = 'adelanto') = ("personal"."pago_conceptos"."adelanto_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "personal"."pagos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"numero" integer,
	"anio" integer,
	"colaborador_id" uuid NOT NULL,
	"periodo_desde" date NOT NULL,
	"periodo_hasta" date NOT NULL,
	"base_centimos" bigint NOT NULL,
	"extras_centimos" bigint DEFAULT 0 NOT NULL,
	"descuentos_centimos" bigint DEFAULT 0 NOT NULL,
	"a_pagar_centimos" bigint NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"pagado_el" date,
	"medio_de_pago" text,
	"numero_de_operacion" text,
	"pagado_por" text,
	"pagado_en" timestamp with time zone,
	"nota" text,
	"reemplaza_a" uuid,
	"anulado_en" timestamp with time zone,
	"anulado_por" text,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "personal_pagos_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "personal_pagos_numero" UNIQUE("tenant_id","anio","numero"),
	CONSTRAINT "pago_periodo" CHECK ("personal"."pagos"."periodo_hasta" >= "personal"."pagos"."periodo_desde"),
	CONSTRAINT "pago_montos" CHECK ("personal"."pagos"."base_centimos" >= 0 and "personal"."pagos"."extras_centimos" >= 0 and "personal"."pagos"."descuentos_centimos" >= 0 and "personal"."pagos"."a_pagar_centimos" >= 0),
	CONSTRAINT "pago_a_pagar" CHECK ("personal"."pagos"."a_pagar_centimos" = "personal"."pagos"."base_centimos" + "personal"."pagos"."extras_centimos" - "personal"."pagos"."descuentos_centimos"),
	CONSTRAINT "pago_estado" CHECK ("personal"."pagos"."estado" IN ('pendiente', 'pagado', 'anulado')),
	CONSTRAINT "pago_medio" CHECK ("personal"."pagos"."medio_de_pago" is null or "personal"."pagos"."medio_de_pago" IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro')),
	CONSTRAINT "pago_numero" CHECK (("personal"."pagos"."numero" is null) = ("personal"."pagos"."pagado_en" is null) and ("personal"."pagos"."numero" is null) = ("personal"."pagos"."anio" is null)),
	CONSTRAINT "pago_pagado" CHECK (("personal"."pagos"."pagado_en" is null) = ("personal"."pagos"."pagado_el" is null) and ("personal"."pagos"."pagado_en" is null) = ("personal"."pagos"."medio_de_pago" is null) and ("personal"."pagos"."pagado_en" is null) = ("personal"."pagos"."pagado_por" is null)),
	CONSTRAINT "pago_estado_pagado" CHECK ("personal"."pagos"."estado" <> 'pagado' or "personal"."pagos"."pagado_en" is not null),
	CONSTRAINT "pago_estado_pendiente" CHECK ("personal"."pagos"."estado" <> 'pendiente' or "personal"."pagos"."pagado_en" is null),
	CONSTRAINT "pago_anulacion" CHECK (("personal"."pagos"."estado" = 'anulado') = ("personal"."pagos"."anulado_en" is not null))
);
--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "cuota_centimos" bigint;--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "medio_de_pago" text DEFAULT 'efectivo' NOT NULL;--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "saldado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "saldado_por" text;--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD COLUMN "motivo_saldado" text;--> statement-breakpoint
-- A mano: los adelantos que YA existen nacen «anteriores sin confirmar» (el servidor no los descuenta de ningún pago hasta
-- que una persona confirme el paso «Adelantos anteriores»). Se hace con el valor por defecto, sin `update`: la tabla tiene
-- RLS forzada y permisos de columna. Los que se registren desde ahora nacen en falso.
ALTER TABLE "personal"."adelantos" ADD COLUMN "anterior_sin_confirmar" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ALTER COLUMN "anterior_sin_confirmar" SET DEFAULT false;--> statement-breakpoint
ALTER TABLE "personal"."acuerdos_de_pago" ADD CONSTRAINT "acuerdos_de_pago_colaborador_fk" FOREIGN KEY ("tenant_id","colaborador_id") REFERENCES "personal"."colaboradores"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal"."pago_conceptos" ADD CONSTRAINT "pago_conceptos_pago_fk" FOREIGN KEY ("tenant_id","pago_id") REFERENCES "personal"."pagos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal"."pago_conceptos" ADD CONSTRAINT "pago_conceptos_adelanto_fk" FOREIGN KEY ("tenant_id","adelanto_id") REFERENCES "personal"."adelantos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal"."pagos" ADD CONSTRAINT "pagos_colaborador_fk" FOREIGN KEY ("tenant_id","colaborador_id") REFERENCES "personal"."colaboradores"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal"."pagos" ADD CONSTRAINT "pagos_reemplaza_fk" FOREIGN KEY ("tenant_id","reemplaza_a") REFERENCES "personal"."pagos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_personal_acuerdos_de_pago_vigente" ON "personal"."acuerdos_de_pago" USING btree ("tenant_id","colaborador_id") WHERE "personal"."acuerdos_de_pago"."cerrado_en" is null;--> statement-breakpoint
CREATE INDEX "idx_personal_acuerdos_de_pago_colaborador" ON "personal"."acuerdos_de_pago" USING btree ("tenant_id","colaborador_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_personal_pago_conceptos_adelanto" ON "personal"."pago_conceptos" USING btree ("tenant_id","adelanto_id") WHERE "personal"."pago_conceptos"."adelanto_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_personal_pagos_periodo" ON "personal"."pagos" USING btree ("tenant_id","colaborador_id","periodo_desde","periodo_hasta") WHERE "personal"."pagos"."estado" <> 'anulado';--> statement-breakpoint
CREATE INDEX "idx_personal_pagos_colaborador" ON "personal"."pagos" USING btree ("tenant_id","colaborador_id","periodo_hasta" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_personal_pagos_estado" ON "personal"."pagos" USING btree ("tenant_id","estado","periodo_hasta" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_personal_pagos_creado" ON "personal"."pagos" USING btree ("tenant_id","creado_en" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD CONSTRAINT "adelanto_cuota" CHECK ("personal"."adelantos"."cuota_centimos" is null or ("personal"."adelantos"."cuota_centimos" > 0 and "personal"."adelantos"."cuota_centimos" <= "personal"."adelantos"."monto_centimos"));--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD CONSTRAINT "adelanto_medio" CHECK ("personal"."adelantos"."medio_de_pago" IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro'));--> statement-breakpoint
ALTER TABLE "personal"."adelantos" ADD CONSTRAINT "adelanto_saldado" CHECK (("personal"."adelantos"."saldado_en" is null) = ("personal"."adelantos"."saldado_por" is null) and ("personal"."adelantos"."saldado_en" is null) = ("personal"."adelantos"."motivo_saldado" is null));
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
-- capaz_sistema no recibe nada: la plataforma no ve cuánto gana ni cuánto se le paga a nadie.

-- Acuerdos de pago: se agregan; cambiar uno es cerrarlo y crear otro.
select core.aplicar_aislamiento('personal.acuerdos_de_pago', 'insercion');
--> statement-breakpoint
grant update (cerrado_en) on personal.acuerdos_de_pago to capaz_app;
--> statement-breakpoint
create trigger acuerdos_de_pago_modulo before insert or update or delete on personal.acuerdos_de_pago
  for each row execute function core.exigir_modulo_en_escritura('personal');
--> statement-breakpoint

-- Pagos: inmutables salvo marcar pagado y anular (ADR-012).
select core.aplicar_aislamiento('personal.pagos', 'insercion');
--> statement-breakpoint
grant update (estado, numero, anio, pagado_el, medio_de_pago, numero_de_operacion, pagado_por, pagado_en, anulado_en, anulado_por, motivo_anulacion) on personal.pagos to capaz_app;
--> statement-breakpoint
create trigger pagos_modulo before insert or update or delete on personal.pagos
  for each row execute function core.exigir_modulo_en_escritura('personal');
--> statement-breakpoint
-- Candado de estados: de «pendiente» se pasa a «pagado» o «anulado»; de «pagado», solo a «anulado»; un anulado no se toca.
-- Con permisos de quien llama (regla 18: ninguna función `security definer` sobre tablas con RLS).
create or replace function personal.cuidar_estado_del_pago() returns trigger language plpgsql set search_path = personal, pg_temp as $$
begin
  if old.estado = 'anulado' then
    raise exception 'Un pago anulado no se puede cambiar.' using errcode = 'check_violation';
  end if;
  if old.estado = 'pagado' and (new.estado <> 'anulado' or new.numero is distinct from old.numero or new.anio is distinct from old.anio
      or new.pagado_el is distinct from old.pagado_el or new.medio_de_pago is distinct from old.medio_de_pago
      or new.numero_de_operacion is distinct from old.numero_de_operacion or new.pagado_por is distinct from old.pagado_por
      or new.pagado_en is distinct from old.pagado_en) then
    raise exception 'Un pago ya pagado solo se puede anular.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
--> statement-breakpoint
revoke all on function personal.cuidar_estado_del_pago() from public;
--> statement-breakpoint
create trigger pagos_estado before update on personal.pagos
  for each row execute function personal.cuidar_estado_del_pago();
--> statement-breakpoint

-- Líneas del pago: se insertan con él y nunca se tocan.
select core.aplicar_aislamiento('personal.pago_conceptos', 'insercion');
--> statement-breakpoint
create trigger pago_conceptos_inmutable before update or delete on personal.pago_conceptos
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger pago_conceptos_modulo before insert or update or delete on personal.pago_conceptos
  for each row execute function core.exigir_modulo_en_escritura('personal');
--> statement-breakpoint

-- Adelantos: además de anularse, ahora se saldan a mano y se confirma si un adelanto anterior se debe todavía.
grant update (saldado_en, saldado_por, motivo_saldado, anterior_sin_confirmar) on personal.adelantos to capaz_app;
