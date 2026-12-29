import { Injectable } from '@angular/core';
import Swal, { SweetAlertIcon } from 'sweetalert2';

export interface DetailRow {
  label: string;
  value: string | number | boolean | null | undefined;
}

@Injectable({ providedIn: 'root' })
export class SweetAlertService {
  async success(title: string, text: string): Promise<void> {
    await this.fire('success', title, text);
  }

  async error(title: string, text: string): Promise<void> {
    await this.fire('error', title, text);
  }

  async warning(title: string, text: string): Promise<void> {
    await this.fire('warning', title, text);
  }

  async info(title: string, text: string): Promise<void> {
    await this.fire('info', title, text);
  }

  async detail(
    title: string,
    rows: DetailRow[],
    options?: {
      subtitle?: string;
      width?: string;
      confirmButtonText?: string;
    },
  ): Promise<void> {
    const rowsHtml = rows
      .map((row) => {
        const label = this.escapeHtml(row.label);
        const value = this.escapeHtml(this.normalizeDetailValue(row.value));

        return `
          <div style="display:grid;gap:0.2rem;">
            <span style="font-size:0.78rem;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#6b7a90;">${label}</span>
            <span style="font-size:0.98rem;color:#23364d;white-space:pre-wrap;word-break:break-word;">${value}</span>
          </div>
        `;
      })
      .join('');

    const subtitleHtml = options?.subtitle
      ? `<p style="margin:0 0 1rem 0;color:#5c6b77;font-size:0.95rem;">${this.escapeHtml(options.subtitle)}</p>`
      : '';

    await Swal.fire({
      title,
      html: `
        <div style="text-align:left;">
          ${subtitleHtml}
          <div style="display:grid;gap:0.9rem;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));max-height:60vh;overflow-y:auto;padding-right:0.5rem;">
            ${rowsHtml}
          </div>
        </div>
      `,
      confirmButtonText: options?.confirmButtonText ?? 'Cerrar',
      confirmButtonColor: '#2563eb',
      width: options?.width ?? '48rem',
      heightAuto: false,
    });
  }

  async confirmDelete(entityLabel: string, entityName: string): Promise<boolean> {
    const result = await Swal.fire({
      title: 'Confirmar eliminacion',
      text: `Se eliminara ${entityLabel} "${entityName}".`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Si, eliminar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#6b7280',
      heightAuto: false,
    });

    return result.isConfirmed;
  }

  async confirm(
    title: string,
    text: string,
    confirmButtonText: string,
    options?: {
      cancelButtonText?: string;
      confirmButtonColor?: string;
      cancelButtonColor?: string;
      icon?: SweetAlertIcon;
    },
  ): Promise<boolean> {
    const result = await Swal.fire({
      title,
      text,
      icon: options?.icon ?? 'warning',
      showCancelButton: true,
      confirmButtonText,
      cancelButtonText: options?.cancelButtonText ?? 'Cancelar',
      reverseButtons: true,
      confirmButtonColor: options?.confirmButtonColor ?? '#dc2626',
      cancelButtonColor: options?.cancelButtonColor ?? '#6b7280',
      heightAuto: false,
    });

    return result.isConfirmed;
  }

  /** Indica si hay un dialogo abierto (para no cerrar modales propios con Escape). */
  isOpen(): boolean {
    return Swal.isVisible();
  }

  /**
   * Pide un numero entero entre min y max. Retorna el numero o null si se cancela.
   */
  async promptInteger(
    title: string,
    text: string,
    options: {
      min: number;
      max: number;
      defaultValue?: number;
      confirmButtonText?: string;
      inputLabel?: string;
    },
  ): Promise<number | null> {
    const result = await Swal.fire({
      title,
      text,
      icon: 'question',
      input: 'number',
      inputLabel: options.inputLabel,
      inputValue: String(options.defaultValue ?? options.min),
      inputAttributes: {
        min: String(options.min),
        max: String(options.max),
        step: '1',
      },
      showCancelButton: true,
      confirmButtonText: options.confirmButtonText ?? 'Aceptar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#6b7280',
      heightAuto: false,
      inputValidator: (value) => {
        const numero = Number(value);

        if (!value || !Number.isInteger(numero)) {
          return 'Ingresa un numero entero.';
        }

        if (numero < options.min || numero > options.max) {
          return `Ingresa un numero entre ${options.min} y ${options.max}.`;
        }

        return null;
      },
    });

    if (!result.isConfirmed) {
      return null;
    }

    return Number(result.value);
  }

  /**
   * Pide los datos para crear mas cuotas de una transaccion ya pagada.
   * Cantidad y fecha inician vacias; la fecha se escribe DD/MM/AAAA y se retorna en ISO.
   * Con `montosBloqueados` (pagos variables) los montos se muestran en 0.00 sin editar.
   */
  async promptRenovacionCuotas(options: {
    titulo: string;
    texto: string;
    /** Periodicidad que traia la transaccion y la fecha que le sigue (ISO). */
    periodicidad: string;
    fechaSugerida: string;
    maxCantidad: number;
    /** Fecha (ISO) de la ultima cuota segun la primera fecha y la cantidad. */
    calcularFechaFin: (fecha: string, cantidad: number) => string;
    personas: { id_participante: number; nombre: string; monto: number }[];
    montosBloqueados: boolean;
  }): Promise<{
    cantidad: number;
    fecha: string;
    montos: { id_participante: number; monto: number }[];
  } | null> {
    const campo = (id: string, label: string, attrs: string): string => `
      <label for="${id}" style="display:grid;gap:.3rem;font-size:.85rem;font-weight:600;color:#33475b;">
        ${this.escapeHtml(label)}
        <input id="${id}" class="swal2-input" style="margin:0;width:100%;box-sizing:border-box;font-size:1rem;height:2.6rem;" ${attrs} />
      </label>
    `;
    const montosHtml = options.personas
      .map((persona, index) =>
        campo(
          `renovar-monto-${index}`,
          `Monto por cuota - ${persona.nombre}`,
          `type="number" step="0.01" min="0.01" value="${persona.monto.toFixed(2)}"` +
            (options.montosBloqueados ? ' disabled' : ''),
        ),
      )
      .join('');
    const fechaSugerida = options.fechaSugerida.split('-').reverse().join('/');
    const valor = (id: string): string =>
      (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';

    const result = await Swal.fire({
      title: options.titulo,
      html: `
        <p style="margin:0 0 1rem;font-size:.95rem;color:#5c6b77;">${this.escapeHtml(options.texto)}</p>
        <p style="margin:0 0 1rem;padding:.6rem .8rem;border-radius:.6rem;background:#eef4ff;font-size:.88rem;color:#2457b8;text-align:left;">
          <strong>Periodicidad actual:</strong> ${this.escapeHtml(options.periodicidad)}.
        </p>
        <div style="display:grid;gap:.8rem;text-align:left;">
          ${campo('renovar-cantidad', 'Cantidad de cuotas', `type="number" step="1" min="1" max="${options.maxCantidad}"`)}
          <div style="position:relative;">
            ${campo('renovar-fecha', 'Fecha de la primera cuota', 'type="text" inputmode="numeric" maxlength="10" placeholder="DD/MM/AAAA" autocomplete="off"')}
            <input id="renovar-fecha-picker" type="date" tabindex="-1" aria-hidden="true" style="position:absolute;right:.6rem;bottom:0;width:1px;height:1px;opacity:0;border:0;padding:0;pointer-events:none;" />
            <button id="renovar-fecha-boton" type="button" aria-label="Abrir calendario" style="position:absolute;right:.35rem;bottom:.3rem;width:2rem;height:2rem;min-width:0 !important;min-height:0 !important;padding:0 !important;border:0 !important;background:transparent !important;box-shadow:none !important;color:#33475b;cursor:pointer;display:grid;place-items:center;">
              <svg viewBox="0 0 24 24" width="18" height="18" style="display:block;" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                <rect x="4" y="5.5" width="16" height="14.5" rx="2" /><path d="M4 10h16M8 3.5v4M16 3.5v4" />
              </svg>
            </button>
          </div>
          <span style="margin-top:-.45rem;font-size:.82rem;color:#5c6b77;">
            Fecha sugerida: <strong>${this.escapeHtml(fechaSugerida)}</strong>
            <button id="renovar-fecha-sugerida" type="button" style="min-height:0 !important;padding:0 .3rem !important;border:0 !important;background:transparent !important;box-shadow:none !important;color:#2563eb;font:inherit;font-weight:700;text-decoration:underline;cursor:pointer;">Usar</button>
          </span>
          <span id="renovar-fecha-fin" role="status" style="margin-top:-.45rem;font-size:.85rem;color:#2457b8;" hidden></span>
          ${montosHtml}
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Crear cuotas',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#6b7280',
      heightAuto: false,
      didOpen: () => {
        const texto = document.getElementById('renovar-fecha') as HTMLInputElement;
        const picker = document.getElementById('renovar-fecha-picker') as HTMLInputElement;
        const cantidadInput = document.getElementById('renovar-cantidad') as HTMLInputElement;
        const fin = document.getElementById('renovar-fecha-fin') as HTMLElement;
        const actualizarFin = (): void => {
          const cantidad = Number(cantidadInput.value);
          const fecha = this.parseFechaTexto(texto.value);
          const valido =
            fecha !== null &&
            Number.isInteger(cantidad) &&
            cantidad >= 1 &&
            cantidad <= options.maxCantidad;

          fin.hidden = !valido;
          fin.textContent = valido
            ? `Finaliza el ${options.calcularFechaFin(fecha, cantidad).split('-').reverse().join('/')} ` +
              `(${cantidad} ${cantidad === 1 ? 'cuota' : 'cuotas'}).`
            : '';
        };

        texto.addEventListener('input', (event) => {
          // Al borrar no se vuelven a poner las barras.
          if ((event as InputEvent).inputType?.startsWith('delete')) {
            return;
          }

          const digitos = texto.value.replace(/\D/g, '').slice(0, 8);
          texto.value = [digitos.slice(0, 2), digitos.slice(2, 4), digitos.slice(4)]
            .filter(Boolean)
            .join('/');
        });
        // Despues del formateo de arriba; al borrar tambien se recalcula.
        texto.addEventListener('input', actualizarFin);
        cantidadInput.addEventListener('input', actualizarFin);
        picker.addEventListener('change', () => {
          texto.value = picker.value.split('-').reverse().join('/');
          actualizarFin();
        });
        document.getElementById('renovar-fecha-boton')?.addEventListener('click', () => {
          picker.value = this.parseFechaTexto(texto.value) ?? '';
          picker.showPicker();
        });
        document.getElementById('renovar-fecha-sugerida')?.addEventListener('click', () => {
          texto.value = fechaSugerida;
          actualizarFin();
        });
        cantidadInput.focus();
      },
      preConfirm: () => {
        const cantidad = Number(valor('renovar-cantidad'));
        const fecha = this.parseFechaTexto(valor('renovar-fecha'));
        const montos = options.personas.map((persona, index) => ({
          id_participante: persona.id_participante,
          monto: Math.round(Number(valor(`renovar-monto-${index}`)) * 100) / 100,
        }));

        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > options.maxCantidad) {
          Swal.showValidationMessage(`La cantidad debe estar entre 1 y ${options.maxCantidad}.`);
          return false;
        }

        if (!fecha) {
          Swal.showValidationMessage('Ingresa una fecha valida en formato DD/MM/AAAA.');
          return false;
        }

        if (!options.montosBloqueados && montos.some((item) => !(item.monto > 0))) {
          Swal.showValidationMessage('El monto de cada cuota debe ser mayor que 0.');
          return false;
        }

        return { cantidad, fecha, montos };
      },
    });

    return result.isConfirmed && result.value ? result.value : null;
  }

  /** Lista de opciones con casillas (ninguna marcada). Retorna los ids elegidos o null. */
  async promptSeleccion(
    title: string,
    text: string,
    items: { id: number; label: string }[],
    confirmButtonText: string,
  ): Promise<number[] | null> {
    const casilla = (attrs: string, label: string): string => `
      <label style="display:flex;align-items:center;gap:.6rem;padding:.4rem .2rem;font-size:.9rem;color:#33475b;cursor:pointer;">
        <input type="checkbox" ${attrs} /> <span>${this.escapeHtml(label)}</span>
      </label>
    `;
    const getCasillas = (): HTMLInputElement[] =>
      Array.from(document.querySelectorAll<HTMLInputElement>('input[data-seleccion]'));

    const result = await Swal.fire({
      title,
      html: `
        <p style="margin:0 0 .8rem;font-size:.95rem;color:#5c6b77;">${this.escapeHtml(text)}</p>
        <div style="text-align:left;">
          <div style="font-weight:700;border-bottom:1px solid #dfe5ee;">${casilla('id="seleccion-todas"', 'Seleccionar todas')}</div>
          <div style="max-height:16rem;overflow-y:auto;">
            ${items.map((item) => casilla(`data-seleccion="${item.id}"`, item.label)).join('')}
          </div>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText,
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      confirmButtonColor: '#2563eb',
      cancelButtonColor: '#6b7280',
      heightAuto: false,
      didOpen: () => {
        const todas = document.getElementById('seleccion-todas') as HTMLInputElement;
        todas.addEventListener('change', () =>
          getCasillas().forEach((item) => (item.checked = todas.checked)),
        );
        getCasillas().forEach((item) =>
          item.addEventListener('change', () => {
            todas.checked = getCasillas().every((casillaItem) => casillaItem.checked);
          }),
        );
      },
      preConfirm: () => {
        const ids = getCasillas()
          .filter((item) => item.checked)
          .map((item) => Number(item.dataset['seleccion']));

        if (ids.length === 0) {
          Swal.showValidationMessage('Selecciona al menos una cuota.');
          return false;
        }

        return ids;
      },
    });

    return result.isConfirmed && result.value ? result.value : null;
  }

  /**
   * Dialogo con dos opciones y cancelar.
   * Retorna 'confirm' (boton principal), 'deny' (boton secundario) o null si se cancela.
   */
  async choose(
    title: string,
    text: string,
    confirmButtonText: string,
    denyButtonText: string,
    options?: {
      cancelButtonText?: string;
      icon?: SweetAlertIcon;
    },
  ): Promise<'confirm' | 'deny' | null> {
    const result = await Swal.fire({
      title,
      text,
      icon: options?.icon ?? 'question',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText,
      denyButtonText,
      cancelButtonText: options?.cancelButtonText ?? 'Cancelar',
      confirmButtonColor: '#2563eb',
      denyButtonColor: '#0f766e',
      cancelButtonColor: '#6b7280',
      heightAuto: false,
    });

    if (result.isConfirmed) {
      return 'confirm';
    }

    if (result.isDenied) {
      return 'deny';
    }

    return null;
  }

  /** Convierte DD/MM/AAAA a ISO; null si esta incompleta o no existe (p. ej. 31/02). */
  private parseFechaTexto(value: string): string | null {
    const [, dia, mes, anio] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim()) ?? [];

    if (!anio || Number(anio) < 2000) {
      return null;
    }

    const fecha = new Date(Number(anio), Number(mes) - 1, Number(dia));
    return fecha.getMonth() === Number(mes) - 1 && fecha.getDate() === Number(dia)
      ? `${anio}-${mes}-${dia}`
      : null;
  }

  private async fire(icon: SweetAlertIcon, title: string, text: string): Promise<void> {
    await Swal.fire({
      icon,
      title,
      text,
      confirmButtonText: 'Aceptar',
      confirmButtonColor: '#2563eb',
      heightAuto: false,
    });
  }

  private normalizeDetailValue(value: DetailRow['value']): string {
    if (value === null || value === undefined || value === '') {
      return '-';
    }

    if (typeof value === 'boolean') {
      return value ? 'Si' : 'No';
    }

    return String(value);
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
}
