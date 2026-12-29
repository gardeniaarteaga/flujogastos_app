import { NgFor, NgIf, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, HostListener, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, timeout } from 'rxjs';

import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import { apiUrl } from '../../shared/config/api.config';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';
import { getCurrentUserId } from '../../shared/user-profile';
import { FiltroTipoComponent } from '../cierre-anual/filtro-tipo.component';
import { MontoSignoComponent } from '../cierre-anual/monto-signo.component';
import {
  agruparPorTipo,
  FiltroTipoMovimiento,
  getTipoMovimiento,
  GrupoTipo,
  TipoMovimiento,
} from '../cierre-anual/tipo-movimiento';

/**
 * Fila del resumen anual: mismo formato que el consolidado del cierre anual.
 * Una fila por anio + participante + tipo de transaccion + forma de pago.
 */
interface ResumenAnualItem {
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
  /**
   * Ids de forma de pago que se juntaron en esta fila: cada usuario tiene sus
   * propias formas de pago (p. ej. varios "Efectivo"), se agrupan por nombre.
   */
  ids_metodo_pago?: number[];
}

type ParticipanteFila = Pick<
  ResumenAnualItem,
  'id_participante' | 'nombre_participante' | 'id_usuario' | 'nombre_usuario' | 'es_titular'
>;

/** Respuesta de GET cierre-anual/reporte: datos propios o, si es administrador, de todos. */
interface ReporteAnualResponse {
  anio: number;
  /** Usuario mostrado (null = todos, solo administrador). */
  id_usuario_filtro: number | null;
  /** Usuarios que puede elegir el administrador; vacio para los demas roles. */
  usuarios: { id_usuario: number; nombre: string }[];
  /** Catalogo de participantes: da el nombre y quien es titular. */
  participantes: ParticipanteFila[];
  transacciones: number;
  cuotas: number;
  resumen: ResumenAnualItem[];
  transacciones_por_forma_pago: {
    id_metodo_pago: number;
    id_tipo_transaccion: number;
    transacciones: number;
  }[];
  transacciones_por_tipo: { id_tipo_transaccion: number; transacciones: number }[];
  transacciones_por_participante?: {
    id_usuario: number;
    id_participante: number;
    id_tipo_transaccion: number;
    transacciones: number;
  }[];
  consolidado: ResumenAnualItem[];
}

interface ParticipanteOpcion {
  key: string;
  nombre: string;
}

/**
 * Clave del usuario mostrado en el filtro de participante: junta su registro de titular con los
 * registros que otros usuarios crearon para compartirle transacciones.
 */
const PARTICIPANTE_PROPIO = 'yo';

interface ResumenAnualDetalleItem {
  id_transaccion: number;
  id_detalle: number;
  fecha: string;
  descripcion: string | null;
  comentario: string | null;
  nombre_categoria: string | null;
  numero_cuota: number;
  total_cuotas: number;
  fecha_pago: string | null;
  nombre_estado: string | null;
  monto: number | string;
  monto_pagado: number | string;
  intereses_generados: number | string;
  intereses_pagados: number | string;
  total_pagado: number | string;
  /** Se completa en el navegador: tipo de la fila de la que viene la cuota. */
  id_tipo_transaccion?: number;
  nombre_tipo_transaccion?: string | null;
  es_credito?: boolean;
}

interface DetalleModal {
  fila: ResumenAnualItem;
  nombre_forma_pago: string;
  loading: boolean;
  error: string | null;
  items: ResumenAnualDetalleItem[];
}

interface ResumenTotales {
  transacciones: number;
  cuotas: number;
  gastado: number;
  pagado: number;
  intereses: number;
  totalPagado: number;
}

/** Tablas de la pagina que usan acordeon. */
export type TablaResumen = 'resumen' | 'consolidado';

interface SeccionFormaPago {
  key: string;
  tipo: TipoMovimiento;
  nombre: string;
  items: ResumenAnualItem[];
  totales: ResumenTotales;
  transacciones: number | null;
}

/** Solo se puede consultar el anio actual y 1 anio hacia atras. */
const ANIOS_HACIA_ATRAS = 1;

@Component({
  selector: 'app-resumen-anual-page',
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
  templateUrl: './resumen-anual.page.html',
  styleUrls: ['../cierre-anual/cierre-anual.page.css', './resumen-anual.page.css'],
})
export class ResumenAnualPage {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly apiUrl = apiUrl('cierre-anual');

  readonly aniosDisponibles: number[] = Array.from(
    { length: ANIOS_HACIA_ATRAS + 1 },
    (_value, index) => new Date().getFullYear() - index,
  );

  sidebarCollapsed = false;
  anioSeleccionado = new Date().getFullYear();

  loading = false;
  error: string | null = null;

  reporte: ReporteAnualResponse | null = null;
  resumenSecciones: SeccionFormaPago[] = [];
  /** Totales por tipo: Debito y Credito no se suman entre si. */
  resumenGrupos: GrupoTipo<ResumenTotales>[] = [];

  /** Filtro por tipo ('' = todos). */
  tipoSeleccionado: FiltroTipoMovimiento = '';

  /** Filtro por usuario, solo administrador (null = todos). */
  usuarioSeleccionado: number | null = null;
  usuariosDisponibles: ReporteAnualResponse['usuarios'] = [];

  /** Filtro por participante ('' = todos). */
  participanteSeleccionado = '';
  participantesDisponibles: ParticipanteOpcion[] = [];
  private idsParticipantePropio = new Set<number>();

  consolidadoSecciones: SeccionFormaPago[] = [];
  consolidadoGrupos: GrupoTipo<ResumenTotales>[] = [];

  detalleModal: DetalleModal | null = null;

  /** Secciones (forma de pago) abiertas en cada tabla. Al cargar se abren todas. */
  private seccionesAbiertas: Record<TablaResumen, Set<string>> = {
    resumen: new Set<string>(),
    consolidado: new Set<string>(),
  };

  /** Evita que una respuesta lenta de otro anio pise la del anio actual. */
  private requestId = 0;

  constructor() {
    void this.loadReporte();
  }

  get hayResumen(): boolean {
    return (this.reporte?.resumen.length ?? 0) > 0;
  }

  get hayConsolidado(): boolean {
    return (this.reporte?.consolidado.length ?? 0) > 0;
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

  /** Totales del modal separados por tipo: Debito (gastos) y Credito (ingresos). */
  get detalleTotalesPorTipo(): {
    debito: number;
    credito: number;
    cuotasDebito: number;
    cuotasCredito: number;
  } {
    return (this.detalleModal?.items ?? []).reduce(
      (acc, cuota) =>
        cuota.es_credito
          ? {
              ...acc,
              credito: acc.credito + this.toNumber(cuota.total_pagado),
              cuotasCredito: acc.cuotasCredito + 1,
            }
          : {
              ...acc,
              debito: acc.debito + this.toNumber(cuota.total_pagado),
              cuotasDebito: acc.cuotasDebito + 1,
            },
      { debito: 0, credito: 0, cuotasDebito: 0, cuotasCredito: 0 },
    );
  }

  /** La fila abierta en el modal es de Credito (ingreso). */
  get detalleEsCredito(): boolean {
    return this.detalleModal ? this.esCredito(this.detalleModal.fila) : false;
  }

  isSeccionAbierta(tabla: TablaResumen, key: string): boolean {
    return this.seccionesAbiertas[tabla].has(key);
  }

  toggleSeccion(tabla: TablaResumen, key: string): void {
    const abiertas = this.seccionesAbiertas[tabla];

    if (abiertas.has(key)) {
      abiertas.delete(key);
    } else {
      abiertas.add(key);
    }
  }

  expandirTodo(tabla: TablaResumen): void {
    const secciones = tabla === 'resumen' ? this.resumenSecciones : this.consolidadoSecciones;
    this.seccionesAbiertas[tabla] = new Set(secciones.map((seccion) => seccion.key));
  }

  colapsarTodo(tabla: TablaResumen): void {
    this.seccionesAbiertas[tabla] = new Set<string>();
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
    void this.loadReporte();
  }

  onUsuarioChange(): void {
    void this.loadReporte();
  }

  onFiltroChange(): void {
    this.aplicarFiltros();
  }

  /** Recalcula tarjetas y tablas con las filas del participante y tipo elegidos. */
  private aplicarFiltros(): void {
    if (!this.reporte) {
      return;
    }

    const participante = this.participanteSeleccionado;
    const tipo = this.tipoSeleccionado;
    const filtrar = (items: ResumenAnualItem[]): ResumenAnualItem[] =>
      items.filter(
        (item) =>
          (!participante || this.getParticipanteKey(item) === participante) &&
          (!tipo || getTipoMovimiento(item) === tipo),
      );
    const calcularTotales = (items: ResumenAnualItem[]) => this.calcularTotales(items);
    const resumen = filtrar(this.reporte.resumen);
    const consolidado = filtrar(this.reporte.consolidado);

    if (participante) {
      this.resumenSecciones = this.seccionarPorFormaPago(resumen).map((seccion) => ({
        ...seccion,
        transacciones: seccion.totales.transacciones,
      }));
      this.resumenGrupos = agruparPorTipo(
        resumen,
        calcularTotales,
        this.reporte.transacciones_por_participante?.filter(
          (item) => this.getParticipanteKey(item) === participante,
        ),
      );
    } else {
      const transaccionesPorMetodo = new Map(
        this.reporte.transacciones_por_forma_pago.map((item) => [
          `${item.id_metodo_pago}|${item.id_tipo_transaccion}`,
          item.transacciones,
        ]),
      );
      this.resumenSecciones = this.seccionarPorFormaPago(resumen, transaccionesPorMetodo);
      this.resumenGrupos = agruparPorTipo(
        resumen,
        calcularTotales,
        this.reporte.transacciones_por_tipo,
      );
    }

    this.consolidadoSecciones = this.seccionarPorFormaPago(consolidado);
    this.consolidadoGrupos = agruparPorTipo(consolidado, calcularTotales);
    // Por defecto todas las formas de pago se muestran expandidas.
    this.expandirTodo('resumen');
    this.expandirTodo('consolidado');
  }

  /**
   * Viendo a un usuario, de las transacciones de otros el API solo devuelve sus
   * cuotas, asi que esas filas siempre son propias. Viendo a todos (administrador)
   * cada participante se distingue por su id.
   */
  private getParticipanteKey(
    item: Pick<ResumenAnualItem, 'id_usuario' | 'id_participante'>,
  ): string {
    const idUsuario = this.reporte?.id_usuario_filtro ?? null;

    if (idUsuario === null) {
      return String(item.id_participante);
    }

    return item.id_usuario !== idUsuario ||
      this.idsParticipantePropio.has(item.id_participante)
      ? PARTICIPANTE_PROPIO
      : String(item.id_participante);
  }

  /** Opciones del filtro: solo participantes con cobros o ingresos en el anio. */
  private actualizarParticipantes(movimientos: ParticipanteFila[]): void {
    const catalogo = this.reporte?.participantes ?? [];
    const items = [...catalogo, ...movimientos];
    const idUsuario = this.reporte?.id_usuario_filtro ?? null;
    // Manda el catalogo: una cuota puede estar marcada como titular aunque su
    // participante sea otra persona, y no debe juntarse con el usuario.
    const titularEnCatalogo = new Map(
      catalogo.map((item) => [item.id_participante, item.es_titular]),
    );
    this.idsParticipantePropio = new Set(
      items
        .filter(
          (item) =>
            item.id_usuario === idUsuario &&
            (titularEnCatalogo.get(item.id_participante) ?? item.es_titular),
        )
        .map((item) => item.id_participante),
    );

    const conMovimientos = new Set(movimientos.map((item) => this.getParticipanteKey(item)));
    const opciones = new Map<string, string>();
    // Primero las filas propias: su nombre tiene prioridad sobre el que usan otros.
    for (const item of [
      ...items.filter((fila) => fila.id_usuario === idUsuario),
      ...items.filter((fila) => fila.id_usuario !== idUsuario),
    ]) {
      const key = this.getParticipanteKey(item);

      if (conMovimientos.has(key) && !opciones.has(key)) {
        const nombre =
          item.nombre_participante?.trim() || `Participante ${item.id_participante}`;
        // Con todos los usuarios los nombres se repiten: se indica de quien es.
        opciones.set(
          key,
          idUsuario === null
            ? `${nombre} (${item.nombre_usuario || 'Usuario ' + item.id_usuario})`
            : nombre,
        );
      }
    }

    this.participantesDisponibles = [...opciones]
      .map(([key, nombre]) => ({ key, nombre }))
      .sort((left, right) => left.nombre.localeCompare(right.nombre));

    if (!opciones.has(this.participanteSeleccionado)) {
      this.participanteSeleccionado = '';
    }
  }

  async loadReporte(): Promise<void> {
    const requestId = ++this.requestId;
    this.loading = true;
    this.error = null;
    this.detalleModal = null;

    try {
      const reporte = await firstValueFrom(
        this.http
          .get<ReporteAnualResponse>(`${this.apiUrl}/reporte`, {
            params: { anio: this.anioSeleccionado, ...this.filtroUsuarioParams() },
          })
          .pipe(timeout(30000)),
      );

      if (requestId !== this.requestId) {
        return;
      }

      this.reporte = {
        ...reporte,
        // Un API sin este campo solo devuelve datos del usuario de la sesion.
        id_usuario_filtro:
          reporte?.id_usuario_filtro === undefined
            ? getCurrentUserId()
            : reporte.id_usuario_filtro,
        usuarios: Array.isArray(reporte?.usuarios) ? reporte.usuarios : [],
        participantes: Array.isArray(reporte?.participantes) ? reporte.participantes : [],
        resumen: Array.isArray(reporte?.resumen) ? reporte.resumen : [],
        consolidado: Array.isArray(reporte?.consolidado) ? reporte.consolidado : [],
        transacciones_por_forma_pago: Array.isArray(reporte?.transacciones_por_forma_pago)
          ? reporte.transacciones_por_forma_pago
          : [],
        transacciones_por_tipo: Array.isArray(reporte?.transacciones_por_tipo)
          ? reporte.transacciones_por_tipo
          : [],
      };

      this.usuariosDisponibles = this.reporte.usuarios;
      this.actualizarParticipantes([...this.reporte.resumen, ...this.reporte.consolidado]);
      this.aplicarFiltros();
    } catch (error) {
      if (requestId !== this.requestId) {
        return;
      }

      this.limpiar();
      this.error = this.getErrorMessage(error, 'No se pudo generar el resumen anual.');
      console.error(error);
    } finally {
      if (requestId === this.requestId) {
        this.loading = false;
        this.cdr.detectChanges();
      }
    }
  }

  /**
   * Abre el modal con las cuotas de la fila (participante + tipo) en esa forma
   * de pago. Solo trae el tipo de la fila: Debito o Credito.
   */
  async verDetalle(fila: ResumenAnualItem, seccion: SeccionFormaPago): Promise<void> {
    const modal: DetalleModal = {
      fila,
      nombre_forma_pago: seccion.nombre,
      loading: true,
      error: null,
      items: [],
    };
    this.detalleModal = modal;

    const filasDelParticipante = [fila];

    try {
      const consultas = filasDelParticipante.flatMap((item) =>
        (item.ids_metodo_pago?.length ? item.ids_metodo_pago : [item.id_metodo_pago]).map(
          async (idMetodo) => {
            const items = await firstValueFrom(
              this.http
                .get<ResumenAnualDetalleItem[]>(`${this.apiUrl}/reporte/detalle`, {
                  params: {
                    anio: item.anio,
                    id_usuario_fila: item.id_usuario,
                    id_participante: item.id_participante,
                    id_tipo_transaccion: item.id_tipo_transaccion,
                    id_metodo_pago: idMetodo,
                    ...this.filtroUsuarioParams(),
                  },
                })
                .pipe(timeout(20000)),
            );

            return (Array.isArray(items) ? items : []).map((cuota) => ({
              ...cuota,
              id_tipo_transaccion: item.id_tipo_transaccion,
              nombre_tipo_transaccion: item.nombre_tipo_transaccion,
              es_credito: this.esCredito(item),
            }));
          },
        ),
      );

      modal.items = (await Promise.all(consultas))
        .flat()
        // Por fecha de pago; las cuotas sin pagar van al final.
        .sort(
          (left, right) =>
            Number(!left.fecha_pago) - Number(!right.fecha_pago) ||
            (left.fecha_pago ?? '').localeCompare(right.fecha_pago ?? '') ||
            left.fecha.localeCompare(right.fecha) ||
            left.id_transaccion - right.id_transaccion ||
            left.numero_cuota - right.numero_cuota ||
            left.id_detalle - right.id_detalle,
        );
    } catch (error) {
      modal.error = this.getErrorMessage(error, 'No se pudo cargar el detalle.');
      console.error(error);
    } finally {
      modal.loading = false;
      this.cdr.detectChanges();
    }
  }

  private filtroUsuarioParams(): { id_usuario_filtro?: number } {
    return this.usuarioSeleccionado === null
      ? {}
      : { id_usuario_filtro: this.usuarioSeleccionado };
  }

  /** tipo_transaccion: 1 = Debito (gasto), 2 = Credito (ingreso). */
  private esCredito(item: ResumenAnualItem): boolean {
    return getTipoMovimiento(item) === 'credito';
  }

  getEstadoClass(nombreEstado: string | null): string {
    const estado = this.normalizarNombre(nombreEstado ?? '');

    if (estado.includes('PARCIAL')) {
      return 'parcial';
    }

    if (estado.includes('PENDIENTE')) {
      return 'pendiente';
    }

    return estado === 'PAGADO' ? 'pagado' : '';
  }

  cerrarDetalle(): void {
    this.detalleModal = null;
  }

  toNumber(value: number | string | null | undefined): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  trackSeccion = (_index: number, seccion: SeccionFormaPago): string => seccion.key;

  trackFila = (_index: number, item: ResumenAnualItem): string =>
    `${item.id_usuario}|${item.id_participante}|${item.id_tipo_transaccion}`;

  private limpiar(): void {
    this.reporte = null;
    this.resumenSecciones = [];
    this.resumenGrupos = [];
    this.participantesDisponibles = [];
    this.consolidadoSecciones = [];
    this.consolidadoGrupos = [];
  }

  /**
   * Agrupa las filas por tipo (Debito o Credito) y NOMBRE de forma de pago (cada usuario
   * tiene sus propios registros, p. ej. varios "Efectivo"): una sola seccion por ambos, y dentro
   * de ella se juntan las filas del mismo usuario + participante + tipo.
   */
  private seccionarPorFormaPago(
    items: ResumenAnualItem[],
    transaccionesPorMetodo?: Map<string, number>,
  ): SeccionFormaPago[] {
    const secciones = new Map<
      string,
      {
        nombre: string;
        tipo: TipoMovimiento;
        filas: Map<string, ResumenAnualItem>;
        ids: Set<string>;
      }
    >();

    for (const item of items) {
      const nombre = (item.nombre_metodo_pago ?? '').trim() || 'Sin forma de pago';
      const tipo = getTipoMovimiento(item);
      const key = `${tipo}|${this.normalizarNombre(nombre)}`;
      const seccion = secciones.get(key) ?? {
        nombre,
        tipo,
        filas: new Map<string, ResumenAnualItem>(),
        ids: new Set<string>(),
      };
      secciones.set(key, seccion);
      seccion.ids.add(`${item.id_metodo_pago}|${item.id_tipo_transaccion}`);

      const filaKey = `${item.id_usuario}|${item.id_participante}|${item.id_tipo_transaccion}`;
      const actual = seccion.filas.get(filaKey);

      if (!actual) {
        seccion.filas.set(filaKey, { ...item, ids_metodo_pago: [item.id_metodo_pago] });
        continue;
      }

      seccion.filas.set(filaKey, {
        ...actual,
        es_titular: actual.es_titular || item.es_titular,
        ids_metodo_pago: [...(actual.ids_metodo_pago ?? []), item.id_metodo_pago],
        cantidad_transacciones: actual.cantidad_transacciones + item.cantidad_transacciones,
        cantidad_cuotas: actual.cantidad_cuotas + item.cantidad_cuotas,
        monto_gastado: this.toNumber(actual.monto_gastado) + this.toNumber(item.monto_gastado),
        monto_pagado: this.toNumber(actual.monto_pagado) + this.toNumber(item.monto_pagado),
        intereses_generados:
          this.toNumber(actual.intereses_generados) + this.toNumber(item.intereses_generados),
        intereses_pagados:
          this.toNumber(actual.intereses_pagados) + this.toNumber(item.intereses_pagados),
        total_pagado: this.toNumber(actual.total_pagado) + this.toNumber(item.total_pagado),
      });
    }

    return [...secciones.entries()]
      .map(([key, seccion]) => {
        const filas = [...seccion.filas.values()];
        const transacciones = transaccionesPorMetodo
          ? [...seccion.ids].reduce(
              (total, id) => total + (transaccionesPorMetodo.get(id) ?? 0),
              0,
            )
          : null;

        return {
          key,
          tipo: seccion.tipo,
          nombre: seccion.nombre,
          items: filas,
          totales: this.calcularTotales(filas),
          transacciones,
        };
      })
      .sort(
        (left, right) =>
          Number(left.tipo === 'credito') - Number(right.tipo === 'credito') ||
          left.nombre.localeCompare(right.nombre),
      );
  }

  private normalizarNombre(nombre: string): string {
    return nombre
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase();
  }

  private calcularTotales(items: ResumenAnualItem[]): ResumenTotales {
    return items.reduce<ResumenTotales>(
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

  private totalesVacios(): ResumenTotales {
    return { transacciones: 0, cuotas: 0, gastado: 0, pagado: 0, intereses: 0, totalPagado: 0 };
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 404) {
        return 'El servidor aun no tiene habilitado el resumen anual.';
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
