import { describe, expect, it } from 'vitest';
import { puedeArchivarApunte } from './archivar.js';

describe('puedeArchivarApunte', () => {
  const base = { usuarioId: 'u1', creadoPor: 'u1' };

  it('quien lo creó lo archiva, sea cual sea su rol', () => {
    expect(puedeArchivarApunte({ ...base, rol: 'member' })).toBe(true);
    expect(puedeArchivarApunte({ ...base, rol: null })).toBe(true);
  });

  it('el dueño y el administrador archivan los de cualquiera', () => {
    expect(puedeArchivarApunte({ usuarioId: 'u2', creadoPor: 'u1', rol: 'owner' })).toBe(true);
    expect(puedeArchivarApunte({ usuarioId: 'u2', creadoPor: 'u1', rol: 'admin' })).toBe(true);
  });

  it('los demás no archivan lo de otra persona', () => {
    expect(puedeArchivarApunte({ usuarioId: 'u2', creadoPor: 'u1', rol: 'member' })).toBe(false);
    expect(puedeArchivarApunte({ usuarioId: 'u2', creadoPor: 'u1', rol: null })).toBe(false);
  });
});
