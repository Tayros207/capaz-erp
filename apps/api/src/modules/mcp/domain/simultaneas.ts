// Cuántas llamadas externas pueden estar en curso a la vez, por persona, por empresa y en todo el proceso. No hace
// cola: quien no cabe recibe un rechazo y no se queda ocupando una conexión de la base mientras espera.

export type Maximos = { persona: number; empresa: number; total: number };

export class LlamadasSimultaneas {
  private readonly enCurso = new Map<string, number>();
  private total = 0;

  constructor(private readonly maximos: Maximos) {}

  private cuantas(clave: string): number {
    return this.enCurso.get(clave) ?? 0;
  }

  private sumar(clave: string, n: number): void {
    const queda = this.cuantas(clave) + n;
    if (queda > 0) this.enCurso.set(clave, queda);
    else this.enCurso.delete(clave);
  }

  /** Reserva un lugar y devuelve cómo soltarlo (una sola vez surte efecto), o `null` si no queda. */
  tomar(empresaId: string, usuarioId: string): (() => void) | null {
    const empresa = `e:${empresaId}`;
    const persona = `p:${empresaId}:${usuarioId}`;
    if (this.total >= this.maximos.total || this.cuantas(empresa) >= this.maximos.empresa || this.cuantas(persona) >= this.maximos.persona) return null;
    this.total += 1;
    this.sumar(empresa, 1);
    this.sumar(persona, 1);
    let suelto = false;
    return () => {
      if (suelto) return;
      suelto = true;
      this.total -= 1;
      this.sumar(empresa, -1);
      this.sumar(persona, -1);
    };
  }
}
