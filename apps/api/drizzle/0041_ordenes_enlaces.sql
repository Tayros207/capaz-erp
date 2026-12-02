CREATE TABLE "ordenes"."enlaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"pedido_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"vence_en" timestamp with time zone NOT NULL,
	"revocado_en" timestamp with time zone,
	"vistas" integer DEFAULT 0 NOT NULL,
	"ultima_vista_en" timestamp with time zone,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ordenes_enlaces_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "uq_ordenes_enlaces_token" UNIQUE("token_hash"),
	CONSTRAINT "ordenes_enlace_vistas" CHECK ("ordenes"."enlaces"."vistas" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ordenes"."enlaces" ADD CONSTRAINT "ordenes_enlaces_pedido_fk" FOREIGN KEY ("tenant_id","pedido_id") REFERENCES "ordenes"."pedidos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ordenes_enlaces_pedido" ON "ordenes"."enlaces" USING btree ("tenant_id","pedido_id","creado_en" DESC NULLS LAST);--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('ordenes.enlaces', 'completo');
--> statement-breakpoint
create trigger enlaces_actualizado before update on ordenes.enlaces
  for each row execute function core.tocar_actualizado_en();
--> statement-breakpoint
create trigger enlaces_modulo before insert or update or delete on ordenes.enlaces
  for each row execute function core.exigir_modulo_en_escritura('ordenes');
--> statement-breakpoint
-- El grupo de sistema solo resuelve de qué empresa es un token: estas columnas, solo lectura (patrón de la 0027 y la 0032).
select core.abrir_a_plataforma('ordenes.enlaces', null, 'token_hash, tenant_id, pedido_id, vence_en, revocado_en');
--> statement-breakpoint
grant usage on schema ordenes to capaz_sistema;
