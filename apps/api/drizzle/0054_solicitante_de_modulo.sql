-- La consola de plataforma muestra quién pide un módulo y qué módulos tiene a cargo.

-- Personas vistas desde la plataforma: nombre, correo y rol en su empresa (vista del dueño).
create or replace view core.v_personas_plataforma as
  select m.organization_id as empresa_id, m.user_id as usuario_id, u.name as nombre, u.email as correo, m.role as rol
    from auth.member m
    join auth."user" u on u.id = m.user_id;
--> statement-breakpoint
revoke all on core.v_personas_plataforma from public;
--> statement-breakpoint
grant select on core.v_personas_plataforma to capaz_sistema;
--> statement-breakpoint

-- Asignaciones de módulos: la plataforma solo lee quién tiene qué y con qué nivel.
select core.abrir_a_plataforma('core.usuario_modulos', null, 'tenant_id, usuario_id, modulo, nivel');
