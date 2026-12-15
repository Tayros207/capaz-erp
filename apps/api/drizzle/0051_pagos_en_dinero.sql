CREATE TABLE "registro"."config_de_pagos" (
	"tenant_id" text NOT NULL,
	"moneda" text NOT NULL,
	"max_por_pago_centimos" bigint NOT NULL,
	"max_por_dia_centimos" bigint NOT NULL,
	"segunda_aprobacion_desde_centimos" bigint NOT NULL,
	"un_solo_usuario" boolean DEFAULT false NOT NULL,
	"horarios" text,
	"actualizado_por" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "config_de_pagos_pkey" PRIMARY KEY("tenant_id","moneda"),
	CONSTRAINT "config_pagos_moneda" CHECK ("registro"."config_de_pagos"."moneda" IN ('PEN', 'USD')),
	CONSTRAINT "config_pagos_tope_por_pago" CHECK ("registro"."config_de_pagos"."max_por_pago_centimos" between 1 and 100000000000),
	CONSTRAINT "config_pagos_tope_por_dia" CHECK ("registro"."config_de_pagos"."max_por_dia_centimos" between "registro"."config_de_pagos"."max_por_pago_centimos" and 100000000000),
	CONSTRAINT "config_pagos_segunda" CHECK ("registro"."config_de_pagos"."segunda_aprobacion_desde_centimos" between 1 and 100000000000),
	CONSTRAINT "config_pagos_horarios" CHECK ("registro"."config_de_pagos"."horarios" is null or length("registro"."config_de_pagos"."horarios") <= 200)
);
--> statement-breakpoint
CREATE TABLE "registro"."cuentas_de_proveedor" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"banco" text NOT NULL,
	"tipo_numero" text NOT NULL,
	"numero_cifrado" text NOT NULL,
	"clave_version" integer NOT NULL,
	"ultimos4" text NOT NULL,
	"titular" text NOT NULL,
	"moneda" text DEFAULT 'PEN' NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"reemplaza_a_id" uuid,
	"creada_por" text NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"verificada_por" text,
	"verificada_en" timestamp with time zone,
	"inactivada_por" text,
	"inactivada_en" timestamp with time zone,
	"motivo_inactivacion" text,
	CONSTRAINT "registro_cuentas_de_proveedor_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "cuenta_proveedor_banco" CHECK ("registro"."cuentas_de_proveedor"."banco" IN ('bcp', 'interbank', 'bbva', 'scotiabank', 'nacion', 'yape', 'plin', 'otro')),
	CONSTRAINT "cuenta_proveedor_tipo_numero" CHECK ("registro"."cuentas_de_proveedor"."tipo_numero" IN ('cuenta', 'cci', 'celular')),
	CONSTRAINT "cuenta_proveedor_moneda" CHECK ("registro"."cuentas_de_proveedor"."moneda" IN ('PEN', 'USD')),
	CONSTRAINT "cuenta_proveedor_estado" CHECK ("registro"."cuentas_de_proveedor"."estado" IN ('pendiente', 'verificada', 'inactiva')),
	CONSTRAINT "cuenta_proveedor_ultimos4" CHECK ("registro"."cuentas_de_proveedor"."ultimos4" ~ '^[0-9]{4}$'),
	CONSTRAINT "cuenta_proveedor_titular" CHECK (length("registro"."cuentas_de_proveedor"."titular") between 1 and 120),
	CONSTRAINT "cuenta_proveedor_verificacion" CHECK ("registro"."cuentas_de_proveedor"."estado" <> 'verificada' or ("registro"."cuentas_de_proveedor"."verificada_por" is not null and "registro"."cuentas_de_proveedor"."verificada_en" is not null)),
	CONSTRAINT "cuenta_proveedor_inactivacion" CHECK (("registro"."cuentas_de_proveedor"."estado" = 'inactiva') = ("registro"."cuentas_de_proveedor"."inactivada_en" is not null and "registro"."cuentas_de_proveedor"."inactivada_por" is not null)),
	CONSTRAINT "cuenta_proveedor_motivo" CHECK ("registro"."cuentas_de_proveedor"."motivo_inactivacion" is null or length("registro"."cuentas_de_proveedor"."motivo_inactivacion") <= 300)
);
--> statement-breakpoint
CREATE TABLE "registro"."lotes_de_pago" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"numero" integer NOT NULL,
	"anio" integer NOT NULL,
	"fecha" date NOT NULL,
	"estado" text DEFAULT 'armado' NOT NULL,
	"moneda" text NOT NULL,
	"total_centimos" bigint DEFAULT 0 NOT NULL,
	"cuenta_id" uuid,
	"cuenta_pagadora_alias" text,
	"cuenta_pagadora_banco" text,
	"cuenta_pagadora_ultimos4" text,
	"exportado_por" text,
	"exportado_en" timestamp with time zone,
	"cerrado_en" timestamp with time zone,
	"anulado_por" text,
	"anulado_en" timestamp with time zone,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registro_lotes_de_pago_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "registro_lotes_de_pago_numero" UNIQUE("tenant_id","anio","numero"),
	CONSTRAINT "lote_pago_estado" CHECK ("registro"."lotes_de_pago"."estado" IN ('armado', 'exportado', 'cerrado', 'anulado')),
	CONSTRAINT "lote_pago_moneda" CHECK ("registro"."lotes_de_pago"."moneda" IN ('PEN', 'USD')),
	CONSTRAINT "lote_pago_total" CHECK ("registro"."lotes_de_pago"."total_centimos" >= 0),
	CONSTRAINT "lote_pago_exportacion" CHECK (("registro"."lotes_de_pago"."exportado_en" is null) = ("registro"."lotes_de_pago"."exportado_por" is null)),
	CONSTRAINT "lote_pago_anulacion" CHECK (("registro"."lotes_de_pago"."estado" = 'anulado') = ("registro"."lotes_de_pago"."anulado_en" is not null)),
	CONSTRAINT "lote_pago_pagadora" CHECK ("registro"."lotes_de_pago"."cuenta_pagadora_ultimos4" is null or "registro"."lotes_de_pago"."cuenta_pagadora_ultimos4" ~ '^[0-9]{1,4}$')
);
--> statement-breakpoint
CREATE TABLE "registro"."pago_comprobantes" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"pago_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"numero_de_operacion" text,
	"archivo_data_url" text,
	"archivo_nombre" text,
	"subido_por" text NOT NULL,
	"subido_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pago_comprobante_tipo" CHECK ("registro"."pago_comprobantes"."tipo" IN ('factura', 'comprobante')),
	CONSTRAINT "pago_comprobante_contenido" CHECK ("registro"."pago_comprobantes"."numero_de_operacion" is not null or "registro"."pago_comprobantes"."archivo_data_url" is not null),
	CONSTRAINT "pago_comprobante_operacion" CHECK ("registro"."pago_comprobantes"."numero_de_operacion" is null or length("registro"."pago_comprobantes"."numero_de_operacion") between 1 and 60),
	CONSTRAINT "pago_comprobante_largo" CHECK ("registro"."pago_comprobantes"."archivo_data_url" is null or length("registro"."pago_comprobantes"."archivo_data_url") <= 150000),
	CONSTRAINT "pago_comprobante_formato" CHECK ("registro"."pago_comprobantes"."archivo_data_url" is null or "registro"."pago_comprobantes"."archivo_data_url" ~ '^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/]+=*$'),
	CONSTRAINT "pago_comprobante_archivo" CHECK (("registro"."pago_comprobantes"."archivo_data_url" is null) = ("registro"."pago_comprobantes"."archivo_nombre" is null)),
	CONSTRAINT "pago_comprobante_nombre" CHECK ("registro"."pago_comprobantes"."archivo_nombre" is null or length("registro"."pago_comprobantes"."archivo_nombre") between 1 and 120)
);
--> statement-breakpoint
CREATE TABLE "registro"."pago_eventos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"entidad" text NOT NULL,
	"pago_id" uuid,
	"lote_id" uuid,
	"cuenta_id" uuid,
	"accion" text NOT NULL,
	"estado_anterior" text,
	"estado_nuevo" text,
	"usuario_id" text NOT NULL,
	"motivo" text,
	"datos" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pago_evento_entidad" CHECK ("registro"."pago_eventos"."entidad" IN ('pago', 'lote', 'cuenta', 'config')),
	CONSTRAINT "pago_evento_referencia" CHECK (("registro"."pago_eventos"."entidad" = 'pago' and "registro"."pago_eventos"."pago_id" is not null and "registro"."pago_eventos"."cuenta_id" is null) or ("registro"."pago_eventos"."entidad" = 'lote' and "registro"."pago_eventos"."lote_id" is not null and "registro"."pago_eventos"."cuenta_id" is null and "registro"."pago_eventos"."pago_id" is null) or ("registro"."pago_eventos"."entidad" = 'cuenta' and "registro"."pago_eventos"."cuenta_id" is not null and "registro"."pago_eventos"."pago_id" is null and "registro"."pago_eventos"."lote_id" is null) or ("registro"."pago_eventos"."entidad" = 'config' and "registro"."pago_eventos"."pago_id" is null and "registro"."pago_eventos"."lote_id" is null and "registro"."pago_eventos"."cuenta_id" is null)),
	CONSTRAINT "pago_evento_accion" CHECK ("registro"."pago_eventos"."accion" IN ('programado', 'editado', 'primera_aprobacion', 'aprobado', 'rechazado', 'anulado', 'en_lote', 'sacado_del_lote', 'exportado', 'pagado', 'fallo', 'comprobante', 'lote_armado', 'lote_anulado', 'lote_cerrado', 'cuenta_creada', 'cuenta_verificada', 'cuenta_desactivada', 'numero_visto', 'config_cambiada')),
	CONSTRAINT "pago_evento_motivo" CHECK ("registro"."pago_eventos"."motivo" is null or length("registro"."pago_eventos"."motivo") <= 300)
);
--> statement-breakpoint
CREATE TABLE "registro"."pagos" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"numero" integer NOT NULL,
	"anio" integer NOT NULL,
	"deuda_id" uuid NOT NULL,
	"cuenta_destino_id" uuid,
	"monto_centimos" bigint NOT NULL,
	"moneda" text DEFAULT 'PEN' NOT NULL,
	"concepto" text NOT NULL,
	"vence_en" date NOT NULL,
	"estado" text DEFAULT 'pendiente' NOT NULL,
	"aprobadores" text[] DEFAULT '{}'::text[] NOT NULL,
	"aprobado_en" timestamp with time zone,
	"lote_id" uuid,
	"movimiento_id" uuid,
	"pagado_por" text,
	"pagado_en" timestamp with time zone,
	"rechazado_por" text,
	"rechazado_en" timestamp with time zone,
	"motivo_rechazo" text,
	"anulado_por" text,
	"anulado_en" timestamp with time zone,
	"motivo_anulacion" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "registro_pagos_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "registro_pagos_numero" UNIQUE("tenant_id","anio","numero"),
	CONSTRAINT "pago_monto" CHECK ("registro"."pagos"."monto_centimos" > 0),
	CONSTRAINT "pago_moneda" CHECK ("registro"."pagos"."moneda" IN ('PEN', 'USD')),
	CONSTRAINT "pago_concepto" CHECK (length("registro"."pagos"."concepto") between 1 and 200),
	CONSTRAINT "pago_estado" CHECK ("registro"."pagos"."estado" IN ('pendiente', 'aprobado', 'en_lote', 'pagado', 'rechazado', 'anulado')),
	CONSTRAINT "pago_aprobadores" CHECK (cardinality("registro"."pagos"."aprobadores") <= 5),
	CONSTRAINT "pago_cuenta_para_aprobar" CHECK ("registro"."pagos"."estado" NOT IN ('aprobado', 'en_lote', 'pagado') or "registro"."pagos"."cuenta_destino_id" is not null),
	CONSTRAINT "pago_aprobacion" CHECK (("registro"."pagos"."estado" IN ('aprobado', 'en_lote', 'pagado')) = ("registro"."pagos"."aprobado_en" is not null)),
	CONSTRAINT "pago_lote" CHECK (("registro"."pagos"."estado" IN ('en_lote', 'pagado')) = ("registro"."pagos"."lote_id" is not null)),
	CONSTRAINT "pago_pagado" CHECK (("registro"."pagos"."estado" = 'pagado') = ("registro"."pagos"."movimiento_id" is not null and "registro"."pagos"."pagado_en" is not null and "registro"."pagos"."pagado_por" is not null)),
	CONSTRAINT "pago_rechazo" CHECK ("registro"."pagos"."estado" <> 'rechazado' or ("registro"."pagos"."motivo_rechazo" is not null and "registro"."pagos"."rechazado_en" is not null and "registro"."pagos"."rechazado_por" is not null)),
	CONSTRAINT "pago_anulacion" CHECK (("registro"."pagos"."estado" = 'anulado') = ("registro"."pagos"."anulado_en" is not null and "registro"."pagos"."anulado_por" is not null and "registro"."pagos"."motivo_anulacion" is not null))
);
--> statement-breakpoint
ALTER TABLE "registro"."cuentas_de_proveedor" ADD CONSTRAINT "cuentas_de_proveedor_proveedor_fk" FOREIGN KEY ("tenant_id","proveedor_id") REFERENCES "core"."clientes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."cuentas_de_proveedor" ADD CONSTRAINT "cuentas_de_proveedor_reemplaza_fk" FOREIGN KEY ("tenant_id","reemplaza_a_id") REFERENCES "registro"."cuentas_de_proveedor"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."lotes_de_pago" ADD CONSTRAINT "lotes_de_pago_cuenta_fk" FOREIGN KEY ("tenant_id","cuenta_id") REFERENCES "registro"."cuentas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pago_comprobantes" ADD CONSTRAINT "pago_comprobantes_pago_fk" FOREIGN KEY ("tenant_id","pago_id") REFERENCES "registro"."pagos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pago_eventos" ADD CONSTRAINT "pago_eventos_pago_fk" FOREIGN KEY ("tenant_id","pago_id") REFERENCES "registro"."pagos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pago_eventos" ADD CONSTRAINT "pago_eventos_lote_fk" FOREIGN KEY ("tenant_id","lote_id") REFERENCES "registro"."lotes_de_pago"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pago_eventos" ADD CONSTRAINT "pago_eventos_cuenta_fk" FOREIGN KEY ("tenant_id","cuenta_id") REFERENCES "registro"."cuentas_de_proveedor"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pagos" ADD CONSTRAINT "pagos_deuda_fk" FOREIGN KEY ("tenant_id","deuda_id") REFERENCES "registro"."deudas"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pagos" ADD CONSTRAINT "pagos_cuenta_destino_fk" FOREIGN KEY ("tenant_id","cuenta_destino_id") REFERENCES "registro"."cuentas_de_proveedor"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pagos" ADD CONSTRAINT "pagos_lote_fk" FOREIGN KEY ("tenant_id","lote_id") REFERENCES "registro"."lotes_de_pago"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro"."pagos" ADD CONSTRAINT "pagos_movimiento_fk" FOREIGN KEY ("tenant_id","movimiento_id") REFERENCES "registro"."movimientos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_registro_cuentas_de_proveedor_proveedor" ON "registro"."cuentas_de_proveedor" USING btree ("tenant_id","proveedor_id","estado");--> statement-breakpoint
CREATE INDEX "idx_registro_lotes_de_pago_fecha" ON "registro"."lotes_de_pago" USING btree ("tenant_id","estado","fecha" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_registro_pago_comprobantes_pago" ON "registro"."pago_comprobantes" USING btree ("tenant_id","pago_id","subido_en" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_registro_pago_eventos_pago" ON "registro"."pago_eventos" USING btree ("tenant_id","pago_id","creado_en" DESC NULLS LAST) WHERE "registro"."pago_eventos"."pago_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pago_eventos_lote" ON "registro"."pago_eventos" USING btree ("tenant_id","lote_id","creado_en" DESC NULLS LAST) WHERE "registro"."pago_eventos"."lote_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pago_eventos_cuenta" ON "registro"."pago_eventos" USING btree ("tenant_id","cuenta_id","creado_en" DESC NULLS LAST) WHERE "registro"."pago_eventos"."cuenta_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pago_eventos_creado" ON "registro"."pago_eventos" USING btree ("tenant_id","creado_en" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "uq_registro_pagos_movimiento" ON "registro"."pagos" USING btree ("tenant_id","movimiento_id") WHERE "registro"."pagos"."movimiento_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pagos_estado" ON "registro"."pagos" USING btree ("tenant_id","estado","vence_en");--> statement-breakpoint
CREATE INDEX "idx_registro_pagos_deuda" ON "registro"."pagos" USING btree ("tenant_id","deuda_id","estado");--> statement-breakpoint
CREATE INDEX "idx_registro_pagos_lote" ON "registro"."pagos" USING btree ("tenant_id","lote_id") WHERE "registro"."pagos"."lote_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pagos_aprobado" ON "registro"."pagos" USING btree ("tenant_id","moneda","aprobado_en") WHERE "registro"."pagos"."aprobado_en" is not null;--> statement-breakpoint
CREATE INDEX "idx_registro_pagos_creado" ON "registro"."pagos" USING btree ("tenant_id","creado_en" DESC NULLS LAST,"id" DESC NULLS LAST);
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
-- Ninguna de estas tablas se ofrece a la plataforma (`abrir_a_plataforma`): Datayros no ve cuentas ni pagos de una empresa.

-- Cuentas de proveedor: se pueden leer, agregar y cambiar de estado, nunca editar ni borrar (D10).
select core.aplicar_aislamiento('registro.cuentas_de_proveedor', 'completo');
--> statement-breakpoint
create or replace function registro.proteger_cuenta_de_proveedor() returns trigger language plpgsql set search_path = registro, pg_temp as $$
begin
  if new.id is distinct from old.id or new.tenant_id is distinct from old.tenant_id
     or new.banco is distinct from old.banco or new.tipo_numero is distinct from old.tipo_numero
     or new.numero_cifrado is distinct from old.numero_cifrado or new.clave_version is distinct from old.clave_version
     or new.ultimos4 is distinct from old.ultimos4 or new.titular is distinct from old.titular
     or new.moneda is distinct from old.moneda or new.reemplaza_a_id is distinct from old.reemplaza_a_id
     or new.creada_por is distinct from old.creada_por or new.creada_en is distinct from old.creada_en then
    raise exception 'Una cuenta de proveedor no se edita: crea otra y verifícala.' using errcode = '42501';
  end if;
  if (old.estado = 'inactiva' and new.estado <> 'inactiva') or (old.estado = 'verificada' and new.estado = 'pendiente') then
    raise exception 'Una cuenta de proveedor no vuelve a un estado anterior.' using errcode = '42501';
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger cuentas_de_proveedor_inmutable before update on registro.cuentas_de_proveedor
  for each row execute function registro.proteger_cuenta_de_proveedor();
--> statement-breakpoint
create trigger cuentas_de_proveedor_sin_borrado before delete on registro.cuentas_de_proveedor
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger cuentas_de_proveedor_modulo before insert or update or delete on registro.cuentas_de_proveedor
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint

-- Lotes y pagos: cambian de estado, nunca se borran.
select core.aplicar_aislamiento('registro.lotes_de_pago', 'completo');
--> statement-breakpoint
create trigger lotes_de_pago_actualizado before update on registro.lotes_de_pago
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger lotes_de_pago_sin_borrado before delete on registro.lotes_de_pago
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger lotes_de_pago_modulo before insert or update or delete on registro.lotes_de_pago
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint
select core.aplicar_aislamiento('registro.pagos', 'completo');
--> statement-breakpoint
create trigger pagos_actualizado before update on registro.pagos
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger pagos_sin_borrado before delete on registro.pagos
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger pagos_modulo before insert or update or delete on registro.pagos
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint

-- Historial de pagos: solo se agrega (D11). Ni el dueño de la base, con la empresa fijada, puede cambiarlo: lo frena el disparador.
select core.aplicar_aislamiento('registro.pago_eventos', 'insercion');
--> statement-breakpoint
create trigger pago_eventos_inmutable before update or delete on registro.pago_eventos
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger pago_eventos_modulo before insert or update or delete on registro.pago_eventos
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint

-- Comprobantes: se agregan, no se editan ni se borran.
select core.aplicar_aislamiento('registro.pago_comprobantes', 'insercion');
--> statement-breakpoint
create trigger pago_comprobantes_inmutable before update or delete on registro.pago_comprobantes
  for each row execute function core.rechazar_cambio();
--> statement-breakpoint
create trigger pago_comprobantes_modulo before insert or update or delete on registro.pago_comprobantes
  for each row execute function core.exigir_modulo_en_escritura('registro');
--> statement-breakpoint

-- Configuración: una fila por moneda; se lee, se agrega y se cambian sus límites, nunca se borra.
select core.aplicar_aislamiento('registro.config_de_pagos', 'insercion');
--> statement-breakpoint
grant update (max_por_pago_centimos, max_por_dia_centimos, segunda_aprobacion_desde_centimos, un_solo_usuario, horarios, actualizado_por, actualizado_en) on registro.config_de_pagos to capaz_app;
--> statement-breakpoint
create trigger config_de_pagos_actualizado before update on registro.config_de_pagos
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger config_de_pagos_modulo before insert or update or delete on registro.config_de_pagos
  for each row execute function core.exigir_modulo_en_escritura('registro');
