import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { FiltroTipoMovimiento } from './tipo-movimiento';

/** Filtro Todos / Debito / Credito en botones. */
@Component({
  selector: 'app-filtro-tipo',
  template: `
    <div class="filtro-tipo" role="group" aria-label="Tipo">
      @for (opcion of opciones; track opcion.valor) {
        <button
          type="button"
          class="filtro-tipo-boton"
          [class.debito]="opcion.valor === 'debito'"
          [class.credito]="opcion.valor === 'credito'"
          [class.active]="tipo() === opcion.valor"
          [attr.aria-pressed]="tipo() === opcion.valor"
          [disabled]="disabled()"
          (click)="tipo.set(opcion.valor)"
        >{{ opcion.nombre }}</button>
      }
    </div>
  `,
  styles: `
    .filtro-tipo {
      display: inline-flex;
      padding: 0.25rem;
      border: 1px solid #d8e2ee;
      border-radius: 999px;
      background: #f8fafc;
    }

    .filtro-tipo .filtro-tipo-boton {
      min-height: 0;
      padding: 0.45rem 1rem;
      border: 0;
      border-radius: 999px;
      background: transparent;
      box-shadow: none;
      color: #2457b8;
      font-size: 0.85rem;
      font-weight: 700;
      cursor: pointer;
    }

    .filtro-tipo .filtro-tipo-boton.debito { color: #c81e1e; }
    .filtro-tipo .filtro-tipo-boton.credito { color: #15803d; }
    .filtro-tipo .filtro-tipo-boton.active { background: #2457b8; color: #ffffff; }
    .filtro-tipo .filtro-tipo-boton.debito.active { background: #c81e1e; color: #ffffff; }
    .filtro-tipo .filtro-tipo-boton.credito.active { background: #15803d; color: #ffffff; }
    .filtro-tipo .filtro-tipo-boton:disabled { opacity: 0.6; cursor: not-allowed; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FiltroTipoComponent {
  readonly tipo = model.required<FiltroTipoMovimiento>();
  readonly disabled = input(false);

  readonly opciones: { valor: FiltroTipoMovimiento; nombre: string }[] = [
    { valor: '', nombre: 'Todos' },
    { valor: 'debito', nombre: 'Debito' },
    { valor: 'credito', nombre: 'Credito' },
  ];
}
