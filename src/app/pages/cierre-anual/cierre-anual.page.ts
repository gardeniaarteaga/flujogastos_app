import { NgFor, NgIf, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, HostListener, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, timeout } from 'rxjs';

import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import { apiUrl } from '../../shared/config/api.config';
import { SweetAlertService } from '../../shared/services/sweet-alert.service';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';
import { FiltroTipoComponent } from './filtro-tipo.component';
import { MontoSignoComponent } from './monto-signo.component';
import {
  agruparPorTipo,
  FiltroTipoMovimiento,
  getTipoMovimiento,
  GrupoTipo,
  TipoMovimiento,
} from './tipo-movimiento';

/**
 * Fila del consolidado anual (tabla consolidado_anual_participantes).
 * Una fila por anio + usuario + participante + tipo de transaccion + forma de pago.
 */
export interface ConsolidadoAnualItem {
  anio: number;
  id_usuario: number;
  nombre_usuario: string | null;
  id_participante: number;
  nombre_participante: string | null;
  es_titular: boolean;
  id_tipo_transaccion: number;
  nombre_tipo_transaccion: string | null;
  id_metodo_pago: number;
  nombre_metodo_pago: string | null;
  cantidad_transacciones: number;
  cantidad_cuotas: number;
  monto_gastado: number | string;
  monto_pagado: number | string;
  intereses_generados: number | string;
  intereses_pagados: number | string;
  total_pagado: number | string;
}

/** Como quedaria cada fila del consolidado despues del cierre. */
type EstadoFilaProyeccion = 'nueva' | 'acumulada' | 'sin_cambios';

interface ConsolidadoProyeccionItem extends ConsolidadoAnualItem {
  estado_fila: EstadoFilaProyeccion;
}

/** Respuesta de la vista previa: lo que se consolidaria, sin tocar datos. */
interface CierreAnualPreview {
  anio: number;
  usuarios: number;
  transacciones: number;
  cuotas: number;
  notificaciones: number;
  resumen: ConsolidadoAnualItem[];
  transacciones_por_forma_pago: {
    id_metodo_pago: number;
    id_tipo_transaccion: number;
    transacciones: number;
  }[];
  transacciones_por_tipo: { id_tipo_transaccion: number; transacciones: number }[];
  proyeccion: ConsolidadoProyeccionItem[];
}

/** Respuesta al ejecutar el cierre. */
interface CierreAnualResultado {
  anio: number;
  usuarios: number;
  transacciones_eliminadas: number;
  cuotas_eliminadas: number;
  notificaciones_eliminadas: number;
  consolidado: ConsolidadoAnualItem[];
  reporte: {
    nombre_archivo: string;
    contenido: string;
    ruta_servidor: string | null;
  };
}

/** Cuota que forma parte de una fila de la vista previa. */
interface CierreAnualDetalleItem {
  id_transaccion: number;
  id_detalle: number;
  fecha: string;
  descripcion: string | null;
  comentario: string | null;
  nombre_categoria: string | null;
  numero_cuota: number;
  total_cuotas: number;
  fecha_pago: string | null;
  monto: number | string;
  monto_pagado: number | string;
  intereses_generados: number | string;
  intereses_pagados: number | string;
  total_pagado: number | string;
}

/** Modal con las cuotas que forman una fila de la vista previa. */
interface DetalleModal {
  fila: ConsolidadoAnualItem;
  loading: boolean;
  error: string | null;
  items: CierreAnualDetalleItem[];
}

interface ConsolidadoTotales {
  transacciones: number;
  cuotas: number;
  gastado: number;
  pagado: number;
  intereses: number;
  totalPagado: number;
}

/**
 * Seccion de la tabla: un tipo (Debito o Credito) + forma de pago con su subtotal.
 * `transacciones` es el conteo de transacciones distintas (null si no se conoce):
 * una transaccion repartida entre participantes aparece en varias filas.
 */
interface SeccionFormaPago {
  key: string;
  tipo: TipoMovimiento;
  nombre: string;
  items: ConsolidadoAnualItem[];
  totales: ConsolidadoTotales;
  transacciones: number | null;
}

const ANIOS_HACIA_ATRAS = 5;

@Component({
  selector: 'app-cierre-anual-page',
  imports: [
    FormsModule,
    NgIf,
    NgFor,
    NgTemplateOutlet,
    FiltroTipoComponent,
    MontoSignoComponent,
    SessionStripComponent,
    AppSidebarComponent,
  ],
  templateUrl: './cierre-anual.page.html',
  styleUrl: './cierre-anual.page.css',
})
export class CierreAnualPage {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly alerts = inject(SweetAlertService);
  private readonly apiUrl = apiUrl('cierre-anual');

  readonly aniosDisponibles: number[] = Array.from(
    { length: ANIOS_HACIA_ATRAS + 1 },
    (_value, index) => new Date().getFullYear() - index,
  );

  readonly estadoFilaLabels: Record<EstadoFilaProyeccion, string> = {
    nueva: 'Nueva',
    acumulada: 'Se suma',
    sin_cambios: 'Sin cambios',
  };

  sidebarCollapsed = false;
  anioSeleccionado = new Date().getFullYear();

  /** Filtro de las tablas ('' = todos). No cambia lo que cierra el cierre anual. */
  tipoSeleccionado: FiltroTipoMovimiento = '';

  loadingPreview = false;
  loadingConsolidado = false;
  ejecutando = false;

  preview: CierreAnualPreview | null = null;
  previewSecciones: SeccionFormaPago[] = [];
  /** Totales por tipo: Debito y Credito no se suman entre si. */
  previewGrupos: GrupoTipo<ConsolidadoTotales>[] = [];

  consolidado: ConsolidadoAnualItem[] = [];
  consolidadoSecciones: SeccionFormaPago[] = [];
  consolidadoGrupos: GrupoTipo<ConsolidadoTotales>[] = [];

  detalleModal: DetalleModal | null = null;

  /** Ultimo cierre ejecutado en esta sesion (para volver a descargar el reporte). */
  ultimoCierre: CierreAnualResultado | null = null;

  /** Resultado de cada fila del resumen al guardarse (nueva o se suma). */
  private estadoPorFila = new Map<string, EstadoFilaProyeccion>();

  constructor() {
    void this.loadConsolidado();
  }

  get hayPendientesDeCierre(): boolean {
    return (this.preview?.transacciones ?? 0) > 0;
  }

  get detalleTotales(): { monto: number; pagado: number; intereses: number; total: number } {
    return (this.detalleModal?.items ?? []).reduce(
      (acc, cuota) => ({
        monto: acc.monto + this.toNumber(cuota.monto),
        pagado: acc.pagado + this.toNumber(cuota.monto_pagado),
        intereses: acc.intereses + this.toNumber(cuota.intereses_pagados),
        total: acc.total + this.toNumber(cuota.total_pagado),
      }),
      { monto: 0, pagado: 0, intereses: 0, total: 0 },
    );
  }

  /** Tipo de la fila abierta en el modal. */
  get tipoDetalle(): TipoMovimiento {
    return this.detalleModal ? getTipoMovimiento(this.detalleModal.fila) : 'debito';
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.cerrarDetalle();
  }

  onAnioChange(): void {
    this.limpiarPreview();
    void this.loadConsolidado();
  }

  onTipoChange(): void {
    this.actualizarPreview();
    this.actualizarConsolidado();
  }

  async loadPreview(): Promise<void> {
    this.loadingPreview = true;
    this.limpiarPreview();

    try {
      const preview = await firstValueFrom(
        this.http
          .get<CierreAnualPreview>(`${this.apiUrl}/preview`, {
            params: { anio: this.anioSeleccionado },
          })
          .pipe(timeout(30000)),
      );

      this.preview = {
        ...preview,
        usuarios: preview?.usuarios ?? 0,
        notificaciones: preview?.notificaciones ?? 0,
        resumen: Array.isArray(preview?.resumen) ? preview.resumen : [],
        transacciones_por_forma_pago: Array.isArray(preview?.transacciones_por_forma_pago)
          ? preview.transacciones_por_forma_pago
          : [],
        transacciones_por_tipo: Array.isArray(preview?.transacciones_por_tipo)
          ? preview.transacciones_por_tipo
          : [],
        proyeccion: Array.isArray(preview?.proyeccion) ? preview.proyeccion : [],
      };

      for (const fila of this.preview.proyeccion) {
        this.estadoPorFila.set(this.filaKey(fila), fila.estado_fila);
      }

      this.actualizarPreview();
    } catch (error) {
      this.limpiarPreview();
      await this.alerts.error(
        'No se pudo generar la vista previa',
        this.getErrorMessage(error, 'No se pudo consultar las transacciones a cerrar.'),
      );
      console.error(error);
    } finally {
      this.loadingPreview = false;
      this.cdr.detectChanges();
    }
  }

  async loadConsolidado(): Promise<void> {
    this.loadingConsolidado = true;

    try {
      const consolidado = await firstValueFrom(
        this.http
          .get<ConsolidadoAnualItem[]>(`${this.apiUrl}/consolidado`, {
            params: { anio: this.anioSeleccionado },
          })
          .pipe(timeout(20000)),
      );

      this.consolidado = Array.isArray(consolidado) ? consolidado : [];
    } catch (error) {
      // El consolidado es informativo: si falla no se interrumpe la pantalla.
      this.consolidado = [];
      console.error(error);
    } finally {
      this.actualizarConsolidado();
      this.loadingConsolidado = false;
      this.cdr.detectChanges();
    }
  }

  /** Abre el modal con las cuotas que forman una fila de la vista previa. */
  async verDetalle(fila: ConsolidadoAnualItem): Promise<void> {
    const modal: DetalleModal = { fila, loading: true, error: null, items: [] };
    this.detalleModal = modal;

    try {
      const items = await firstValueFrom(
        this.http
          .get<CierreAnualDetalleItem[]>(`${this.apiUrl}/preview/detalle`, {
            params: {
              anio: fila.anio,
              id_usuario_fila: fila.id_usuario,
              id_participante: fila.id_participante,
              id_tipo_transaccion: fila.id_tipo_transaccion,
              id_metodo_pago: fila.id_metodo_pago,
            },
          })
          .pipe(timeout(20000)),
      );

      modal.items = Array.isArray(items) ? items : [];
    } catch (error) {
      modal.error = this.getErrorMessage(error, 'No se pudo cargar el detalle.');
      console.error(error);
    } finally {
      modal.loading = false;
      this.cdr.detectChanges();
    }
  }

  cerrarDetalle(): void {
    this.detalleModal = null;
  }

  /** Consolida y BORRA las transacciones de la vista previa. Irreversible. */
  async ejecutarCierre(): Promise<void> {
    if (!this.preview || !this.hayPendientesDeCierre || this.ejecutando) {
      return;
    }

    const preview = this.preview;
    const confirmado = await this.alerts.confirm(
      `Cerrar el anio ${preview.anio}`,
      `Se guardaran los montos en el consolidado anual y se BORRARAN de forma permanente ` +
        `${preview.transacciones} transacciones, ${preview.cuotas} cuotas y ` +
        `${preview.notificaciones} notificaciones de ${preview.usuarios} usuario(s). ` +
        'Una vez borrada, la informacion detallada NO se puede recuperar de ninguna forma. ' +
        'Al terminar se descargara un reporte .txt con todo lo que se borro. ' +
        'Deseas continuar?',
      'Si, cerrar y borrar',
      { cancelButtonText: 'Cancelar', confirmButtonColor: '#dc2626', icon: 'warning' },
    );

    if (!confirmado) {
      return;
    }

    this.ejecutando = true;
    this.cdr.detectChanges();

    try {
      const resultado = await firstValueFrom(
        this.http
          .post<CierreAnualResultado>(`${this.apiUrl}/ejecutar`, {
            anio: preview.anio,
            transacciones_esperadas: preview.transacciones,
            cuotas_esperadas: preview.cuotas,
          })
          .pipe(timeout(120000)),
      );

      this.ultimoCierre = resultado;
      this.descargarReporte();

      await this.alerts.success(
        'Cierre anual completado',
        `Se consolidaron y borraron ${resultado.transacciones_eliminadas} transacciones ` +
          `(${resultado.cuotas_eliminadas} cuotas, ${resultado.notificaciones_eliminadas} ` +
          `notificaciones) del ${resultado.anio}. Se descargo el reporte ${resultado.reporte.nombre_archivo}.`,
      );

      this.limpiarPreview();
      await this.loadConsolidado();
    } catch (error) {
      await this.alerts.error(
        'No se pudo cerrar el anio',
        this.getErrorMessage(
          error,
          'Ocurrio un error al ejecutar el cierre anual. No se guardo ni se borro nada.',
        ),
      );
      console.error(error);
    } finally {
      this.ejecutando = false;
      this.cdr.detectChanges();
    }
  }

  /** Descarga el reporte .txt del ultimo cierre ejecutado. */
  descargarReporte(): void {
    const reporte = this.ultimoCierre?.reporte;

    if (!reporte) {
      return;
    }

    const blob = new Blob([reporte.contenido], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = reporte.nombre_archivo;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  estadoFila(item: ConsolidadoAnualItem): EstadoFilaProyeccion | null {
    return this.estadoPorFila.get(this.filaKey(item)) ?? null;
  }

  toNumber(value: number | string | null | undefined): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  trackSeccion = (_index: number, seccion: SeccionFormaPago): string => seccion.key;

  trackFila = (_index: number, item: ConsolidadoAnualItem): string => this.filaKey(item);

  private filaKey(item: ConsolidadoAnualItem): string {
    return `${item.id_usuario}|${item.id_participante}|${item.id_tipo_transaccion}|${item.id_metodo_pago}`;
  }

  private limpiarPreview(): void {
    this.preview = null;
    this.previewSecciones = [];
    this.previewGrupos = [];
    this.detalleModal = null;
    this.estadoPorFila.clear();
  }

  private filtrarPorTipo(items: ConsolidadoAnualItem[]): ConsolidadoAnualItem[] {
    return this.tipoSeleccionado
      ? items.filter((item) => getTipoMovimiento(item) === this.tipoSeleccionado)
      : items;
  }

  private actualizarPreview(): void {
    if (!this.preview) {
      return;
    }

    const resumen = this.filtrarPorTipo(this.preview.resumen);
    const transaccionesPorSeccion = new Map<string, number>();

    for (const item of this.preview.transacciones_por_forma_pago) {
      const key = this.seccionKey(item);
      transaccionesPorSeccion.set(
        key,
        (transaccionesPorSeccion.get(key) ?? 0) + item.transacciones,
      );
    }

    this.previewSecciones = this.seccionarPorFormaPago(resumen, transaccionesPorSeccion);
    this.previewGrupos = agruparPorTipo(
      resumen,
      (items) => this.calcularTotales(items),
      this.preview.transacciones_por_tipo,
    );
  }

  private actualizarConsolidado(): void {
    const consolidado = this.filtrarPorTipo(this.consolidado);
    this.consolidadoSecciones = this.seccionarPorFormaPago(consolidado);
    this.consolidadoGrupos = agruparPorTipo(consolidado, (items) => this.calcularTotales(items));
  }

  private seccionKey(item: { id_metodo_pago: number; id_tipo_transaccion: number }): string {
    return `${getTipoMovimiento(item)}|${item.id_metodo_pago}`;
  }

  /** Agrupa las filas por tipo y forma de pago, cada seccion con su subtotal. */
  private seccionarPorFormaPago(
    items: ConsolidadoAnualItem[],
    transaccionesPorSeccion?: Map<string, number>,
  ): SeccionFormaPago[] {
    const secciones = new Map<string, ConsolidadoAnualItem[]>();

    for (const item of items) {
      const key = this.seccionKey(item);
      secciones.set(key, [...(secciones.get(key) ?? []), item]);
    }

    return [...secciones.entries()]
      .map(([key, filas]) => ({
        key,
        tipo: getTipoMovimiento(filas[0]),
        nombre: filas[0].nombre_metodo_pago || 'Sin forma de pago',
        items: filas,
        totales: this.calcularTotales(filas),
        transacciones: transaccionesPorSeccion?.get(key) ?? null,
      }))
      .sort(
        (left, right) =>
          Number(left.tipo === 'credito') - Number(right.tipo === 'credito') ||
          left.nombre.localeCompare(right.nombre),
      );
  }

  private calcularTotales(items: ConsolidadoAnualItem[]): ConsolidadoTotales {
    return items.reduce<ConsolidadoTotales>(
      (totales, item) => ({
        transacciones: totales.transacciones + this.toNumber(item.cantidad_transacciones),
        cuotas: totales.cuotas + this.toNumber(item.cantidad_cuotas),
        gastado: totales.gastado + this.toNumber(item.monto_gastado),
        pagado: totales.pagado + this.toNumber(item.monto_pagado),
        intereses: totales.intereses + this.toNumber(item.intereses_pagados),
        totalPagado: totales.totalPagado + this.toNumber(item.total_pagado),
      }),
      this.totalesVacios(),
    );
  }

  private totalesVacios(): ConsolidadoTotales {
    return { transacciones: 0, cuotas: 0, gastado: 0, pagado: 0, intereses: 0, totalPagado: 0 };
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 403) {
        return 'Solo el administrador puede usar el cierre anual.';
      }

      if (error.status === 404) {
        return 'El servidor aun no tiene habilitada la funcion de cierre anual.';
      }

      const backendMessage = error.error?.message;

      if (Array.isArray(backendMessage) && backendMessage.length > 0) {
        return backendMessage.join(' ');
      }

      if (typeof backendMessage === 'string' && backendMessage.trim()) {
        return backendMessage;
      }
    }

    return fallback;
  }
}
