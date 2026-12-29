import { formatNumber } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { TipoMovimiento } from './tipo-movimiento';

/**
 * Monto con signo y color segun su tipo: Credito "+" en verde, Debito "-" en rojo.
 * El cero va sin signo ni color.
 */
@Component({
  selector: 'app-monto-signo',
  template: '{{ texto() }}',
  styles: `
    :host { white-space: nowrap; }
    :host(.credito) { color: #15803d; }
    :host(.debito) { color: #c81e1e; }
    :host(.cero) { color: #64748b; }
  `,
  host: { '[class]': 'clase()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MontoSignoComponent {
  readonly valor = input.required<number>();
  readonly tipo = input.required<TipoMovimiento>();

  /** Redondeado a centavos para que un residuo minimo no salga como "-$0.00". */
  private readonly centavos = computed(() => Math.round(this.valor() * 100));

  readonly clase = computed(() => (this.centavos() === 0 ? 'cero' : this.tipo()));

  readonly texto = computed(() => {
    const centavos = this.centavos();
    const monto = `$${formatNumber(Math.abs(centavos) / 100, 'en-US', '1.2-2')}`;

    if (centavos === 0) {
      return monto;
    }

    // Un monto negativo (p. ej. una devolucion) invierte el signo de su tipo.
    return `${(this.tipo() === 'credito') === centavos > 0 ? '+' : '-'}${monto}`;
  });
}
