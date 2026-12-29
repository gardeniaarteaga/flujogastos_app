import { NgClass, NgFor, NgIf } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { debounceTime, firstValueFrom, timeout } from 'rxjs';

import { apiUrl } from '../../shared/config/api.config';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';
import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import {
  CatalogoFormaPago,
  CatalogoParticipante,
  CatalogosTransaccionService,
} from '../../shared/services/catalogos-transaccion.service';
import { getCurrentUserId, loadUserProfile } from '../../shared/user-profile';
import { AnalisisFinancieroResolvedData } from '../analisis-financiero/analisis-financiero.resolver';

type ExpenseSourceType = 'own' | 'assigned';

interface ParticipanteDetalleListado {
  id: number;
  id_participante: number;
  id_usuario_relacionado: number | null;
  nombre_participante: string | null;
  monto: number;
  monto_pagado: number;
  interes_pagado: number;
  interes_pendiente: number;
  saldo_pendiente: number;
  fecha_pago: string | null;
  fecha_programada: string | null;
  numero_cuota: number;
  total_cuotas: number;
  id_metodo_pago: number;
  nombre_forma_pago: string | null;
  id_estado: number;
  nombre_estado: string | null;
  fecha_creacion: string;
  es_titular: boolean;
}

interface TransaccionListado {
  id_transaccion: number;
  es_propietario: boolean;
  fecha: string;
  monto: number;
  id_tipo_transaccion: number;
  id_metodo_pago: number;
  nombre_forma_pago: string | null;
  id_categoria: number;
  nombre_categoria: string | null;
  nombre_subcategoria: string | null;
  nombre_estado: string | null;
  nombre_estado_registro: string | null;
  descripcion: string | null;
  enviado_por?: string | null;
  remitente?: string | null;
  nombre_remitente?: string | null;
  participantes_detalle: ParticipanteDetalleListado[];
}

/** Un gasto (transaccion) con el monto que le corresponde al usuario logueado. */
interface MerchantExpenseRecord {
  transactionId: number;
  date: Date;
  description: string;
  descriptionKey: string;
  /** Monto del gasto (sin intereses). */
  amount: number;
  paidAmount: number;
  interestPaid: number;
  interestPending: number;
  pendingAmount: number;
  cuotas: number;
  /** Categoria y subcategoria juntas ("Categoria / Subcategoria"), para mostrar. */
  categoryName: string;
  /** Solo la categoria, para el filtro del detalle. */
  mainCategoryName: string;
  /** Solo la subcategoria (vacia si no tiene), para el filtro del detalle. */
  subcategoryName: string;
  paymentMethodName: string;
  statusName: string;
  originLabel: string;
  sourceType: ExpenseSourceType;
  /** Cuotas individuales del usuario en esta transaccion, cada una con su propio estado. */
  cuotaRows: MerchantCuotaRow[];
}

/** Una cuota individual del usuario logueado, para la tabla de detalle. */
interface MerchantCuotaRow {
  /** PARTICIPANTE_PROPIO o el id del participante al que pertenece la cuota. */
  participanteKey: string;
  participanteName: string;
  descriptionKey: string;
  rowId: number;
  transactionId: number;
  /** Fecha programada de la cuota (o la de la transaccion si no tiene). */
  date: Date;
  transactionDate: Date;
  description: string;
  numeroCuota: number;
  totalCuotas: number;
  categoryName: string;
  mainCategoryName: string;
  subcategoryName: string;
  paymentMethodName: string;
  /** Estado de la cuota (no el estado general de la transaccion). */
  statusName: string;
  originLabel: string;
  sourceType: ExpenseSourceType;
  amount: number;
  paidAmount: number;
  interestPaid: number;
  interestPending: number;
  pendingAmount: number;
}

/** Clave del usuario logueado en el filtro de participante del detalle. */
const PARTICIPANTE_PROPIO = 'yo';

type DetalleEstadoFiltro = 'todo' | 'pendiente' | 'pagado';

/** Totales de las cuotas filtradas, para las tarjetas KPI y el avance de pago. */
/** Totales de una categoria o subcategoria para la seccion "Por categoria". */
interface CategoryTotals {
  name: string;
  amount: number;
  paidAmount: number;
  pendingAmount: number;
  /** Intereses (pagados y pendientes). */
  interest: number;
  /** Cantidad de transacciones distintas. */
  count: number;
  /** Participacion sobre el total gastado del reporte (0..1). */
  share: number;
}

interface CategoryBreakdown extends CategoryTotals {
  subcategories: CategoryTotals[];
}

interface FilteredSummary {
  gastado: number;
  intereses: number;
  interesesPagados: number;
  interesesPendientes: number;
  pagado: number;
  pendiente: number;
  propio: number;
  recibido: number;
  transacciones: number;
  promedio: number;
  ratio: number;
}

interface MerchantGroup {
  key: string;
  name: string;
  amount: number;
  paidAmount: number;
  interestPaid: number;
  count: number;
  share: number;
}

interface MerchantReport {
  hasData: boolean;
  totalAmount: number;
  paidAmount: number;
  interestPaid: number;
  interestPending: number;
  pendingAmount: number;
  /** Pagado / (gastado + intereses pagados + intereses pendientes). */
  paidRatio: number;
  ownAmount: number;
  assignedAmount: number;
  totalTransactions: number;
  averageTicket: number;
  merchants: MerchantGroup[];
  transactions: MerchantExpenseRecord[];
}

@Component({
  selector: 'app-gastos-por-comercio-page',
  imports: [ReactiveFormsModule, NgIf, NgFor, NgClass, SessionStripComponent, AppSidebarComponent],
  templateUrl: './gastos-por-comercio.page.html',
  styleUrls: [
    './gastos-por-comercio.base.css',
    './gastos-por-comercio.page.css',
  ],
})
export class GastosPorComercioPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  // La app es zoneless: tras await/debounce hay que avisar a Angular que repinte.
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly catalogosService = inject(CatalogosTransaccionService);
  private readonly apiUrl = apiUrl('transacciones');
  private readonly timeoutMs = 10000;
  private readonly currencyFormatter = new Intl.NumberFormat('es-SV', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  private readonly percentFormatter = new Intl.NumberFormat('es-SV', {
    style: 'percent',
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });

  readonly userProfile = loadUserProfile();
  readonly filtrosForm = this.fb.group({
    comercio: [''],
    fechaDesde: [this.toInputDate(new Date(new Date().getFullYear(), 0, 1))],
    fechaHasta: [this.toInputDate(new Date())],
  });

  loading = false;
  errorMessage = '';
  sidebarCollapsed = false;
  currentUserId = getCurrentUserId();
  report: MerchantReport = this.createEmptyReport();
  /** Comercio elegido en el ranking para ver solo sus transacciones. */
  selectedMerchantKey = '';
  /** Descripciones distintas del usuario, para el autocompletado del buscador. */
  merchantSuggestions: string[] = [];
  /** Filtro de la tabla de detalle: todas, solo con saldo pendiente o solo pagadas. */
  detalleEstadoFiltro: DetalleEstadoFiltro = 'todo';
  readonly detalleEstadoOpciones: Array<{ value: DetalleEstadoFiltro; label: string }> = [
    { value: 'todo', label: 'Todo' },
    { value: 'pendiente', label: 'Pendiente' },
    { value: 'pagado', label: 'Pagado' },
  ];
  /** Filtros de categoria/subcategoria del detalle ('' = todas). */
  detalleCategoria = '';
  detalleSubcategoria = '';
  /** Filtro de participante del detalle ('' = todos). Por defecto, solo la parte propia. */
  readonly participantePropio = PARTICIPANTE_PROPIO;
  detalleParticipante = PARTICIPANTE_PROPIO;
  /** La seccion de detalle arranca abierta (visible). */
  detalleExpanded = true;
  /** La seccion de coincidencias (ranking de comercios) arranca colapsada; solo se ve su cabecera. */
  coincidenciasExpanded = false;
  /** Paginacion de la tabla de detalle (cuotas). */
  readonly detallePageSize = 25;
  detallePage = 1;

  private formasPago: CatalogoFormaPago[] = [];
  private participantes: CatalogoParticipante[] = [];
  private records: MerchantExpenseRecord[] = [];
  /** Cuotas de otros participantes en las transacciones propias: solo para el detalle. */
  private otrasCuotas: MerchantCuotaRow[] = [];
  /** Cuotas (propias y de otros) del periodo y comercio elegidos: base del detalle. */
  private detalleRows: MerchantCuotaRow[] = [];
  /** Cuotas propias del periodo, sin el filtro de comercio: base de "Por categoria". */
  private categoriaRows: MerchantCuotaRow[] = [];
  /** Seccion "Por categoria": arranca colapsada; dentro, cada categoria se despliega aparte. */
  categoriasExpanded = false;
  private categoriasAbiertas = new Set<string>();
  /** Filtros propios de la seccion "Por categoria" ('' = todas). */
  seccionCategoria = '';
  seccionSubcategoria = '';
  private categoryBreakdownCache: { source: MerchantCuotaRow[]; rows: CategoryBreakdown[] } | null = null;
  private detalleCuotasCache: { report: MerchantReport; key: string; rows: MerchantCuotaRow[] } | null =
    null;
  private filteredSummaryCache: { rows: MerchantCuotaRow[]; summary: FilteredSummary } | null = null;

  get periodLabel(): string {
    const { start, end } = this.getSelectedRange();
    return `${this.formatDate(start)} al ${this.formatDate(end)}`;
  }

  get searchTerm(): string {
    return (this.filtrosForm.controls.comercio.value ?? '').trim();
  }

  get selectedMerchantName(): string {
    return this.report.merchants.find((item) => item.key === this.selectedMerchantKey)?.name ?? '';
  }

  /**
   * Cuotas individuales del detalle, filtradas por categoria/subcategoria y por el
   * estado de cada cuota. Ordenadas por ID de transaccion ascendente y luego por cuota.
   */
  get detalleCuotas(): MerchantCuotaRow[] {
    const cacheKey = `${this.detalleParticipante}|${this.detalleCategoria}|${this.detalleSubcategoria}|${this.detalleEstadoFiltro}`;
    if (this.detalleCuotasCache?.report !== this.report || this.detalleCuotasCache.key !== cacheKey) {
      this.detalleCuotasCache = { report: this.report, key: cacheKey, rows: this.computeDetalleCuotas() };
    }
    return this.detalleCuotasCache.rows;
  }

  /**
   * Resumen (tarjetas KPI y "Gastado vs. pagado") calculado sobre las cuotas que dejan
   * pasar los filtros del detalle (categoria, subcategoria y estado).
   */
  get avanceResumen(): FilteredSummary {
    const rows = this.detalleCuotas;
    if (this.filteredSummaryCache?.rows === rows) {
      return this.filteredSummaryCache.summary;
    }

    const sum = (items: MerchantCuotaRow[], pick: (row: MerchantCuotaRow) => number) =>
      this.roundMoney(items.reduce((total, row) => total + pick(row), 0));
    const gastado = sum(rows, (row) => row.amount);
    const interesesPagados = sum(rows, (row) => row.interestPaid);
    const interesesPendientes = sum(rows, (row) => row.interestPending);
    const intereses = this.roundMoney(interesesPagados + interesesPendientes);
    const pagado = sum(rows, (row) => row.paidAmount);
    const costoTotal = gastado + intereses;
    const transacciones = new Set(rows.map((row) => row.transactionId)).size;

    const summary: FilteredSummary = {
      gastado,
      intereses,
      interesesPagados,
      interesesPendientes,
      pagado,
      pendiente: sum(rows, (row) => row.pendingAmount),
      propio: sum(rows.filter((row) => row.sourceType === 'own'), (row) => row.amount),
      recibido: sum(rows.filter((row) => row.sourceType === 'assigned'), (row) => row.amount),
      transacciones,
      promedio: transacciones > 0 ? this.roundMoney(gastado / transacciones) : 0,
      ratio: costoTotal > 0 ? Math.min(1, pagado / costoTotal) : 0,
    };
    this.filteredSummaryCache = { rows, summary };
    return summary;
  }

  private computeDetalleCuotas(): MerchantCuotaRow[] {
    return this.detalleRowsDelParticipante
      .filter(
        (row) =>
          (!this.detalleCategoria || row.mainCategoryName === this.detalleCategoria) &&
          (!this.detalleSubcategoria || row.subcategoryName === this.detalleSubcategoria) &&
          this.matchesDetalleEstado(row),
      )
      .sort(
        (a, b) =>
          a.transactionId - b.transactionId ||
          a.participanteName.localeCompare(b.participanteName) ||
          a.numeroCuota - b.numeroCuota,
      );
  }

  private get detalleRowsDelParticipante(): MerchantCuotaRow[] {
    return this.detalleParticipante
      ? this.detalleRows.filter((row) => row.participanteKey === this.detalleParticipante)
      : this.detalleRows;
  }

  /** Otros participantes con cuotas en las transacciones propias (de cualquier periodo). */
  otrosParticipantes: Array<{ key: string; name: string }> = [];

  onDetalleParticipanteChange(value: string): void {
    this.detalleParticipante = value;
    this.syncDetalleCategoriaFiltros();
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  get detalleTotalPages(): number {
    return Math.max(1, Math.ceil(this.detalleCuotas.length / this.detallePageSize));
  }

  /** Pagina actual, acotada por si los filtros redujeron el numero de paginas. */
  get detalleCurrentPage(): number {
    return Math.min(Math.max(1, this.detallePage), this.detalleTotalPages);
  }

  get detallePageItems(): MerchantCuotaRow[] {
    const start = (this.detalleCurrentPage - 1) * this.detallePageSize;
    return this.detalleCuotas.slice(start, start + this.detallePageSize);
  }

  get detallePageStart(): number {
    return this.detalleCuotas.length === 0
      ? 0
      : (this.detalleCurrentPage - 1) * this.detallePageSize + 1;
  }

  get detallePageEnd(): number {
    return Math.min(this.detalleCurrentPage * this.detallePageSize, this.detalleCuotas.length);
  }

  changeDetallePage(delta: number): void {
    this.detallePage = Math.min(
      this.detalleTotalPages,
      Math.max(1, this.detalleCurrentPage + delta),
    );
    this.cdr.markForCheck();
  }

  get detalleTotals(): { amount: number; paidAmount: number; interestPaid: number; pendingAmount: number } {
    const items = this.detalleCuotas;
    const sum = (pick: (item: MerchantCuotaRow) => number) =>
      this.roundMoney(items.reduce((total, item) => total + pick(item), 0));
    return {
      amount: sum((item) => item.amount),
      paidAmount: sum((item) => item.paidAmount),
      interestPaid: sum((item) => item.interestPaid),
      pendingAmount: sum((item) => item.pendingAmount),
    };
  }

  setDetalleEstadoFiltro(value: DetalleEstadoFiltro): void {
    this.detalleEstadoFiltro = value;
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  /** Categorias presentes en las transacciones del reporte, ordenadas alfabeticamente. */
  get detalleCategoriaOpciones(): string[] {
    return this.uniqueSorted(this.detalleRowsDelParticipante.map((item) => item.mainCategoryName));
  }

  /** Subcategorias de la categoria elegida (o de todas si no hay categoria elegida). */
  get detalleSubcategoriaOpciones(): string[] {
    return this.uniqueSorted(
      this.detalleRowsDelParticipante
        .filter((item) => !this.detalleCategoria || item.mainCategoryName === this.detalleCategoria)
        .map((item) => item.subcategoryName),
    );
  }

  onDetalleCategoriaChange(value: string): void {
    this.detalleCategoria = value;
    this.detalleSubcategoria = '';
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  /** Vuelve a "Todas las categorias" y "Todas las subcategorias". */
  resetDetalleCategorias(): void {
    this.detalleCategoria = '';
    this.detalleSubcategoria = '';
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  onDetalleSubcategoriaChange(value: string): void {
    this.detalleSubcategoria = value;
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  /**
   * Gasto por categoria y subcategoria del periodo, sumando las cuotas del usuario.
   * No depende del comercio buscado o elegido. Ordenado de mayor a menor gasto.
   */
  get categoryBreakdown(): CategoryBreakdown[] {
    if (this.categoryBreakdownCache?.source === this.categoriaRows) {
      return this.categoryBreakdownCache.rows;
    }

    const rows = this.categoriaRows;
    const total = rows.reduce((sum, row) => sum + row.amount, 0);

    const buildTotals = (name: string, items: MerchantCuotaRow[]): CategoryTotals => {
      const amount = this.roundMoney(items.reduce((sum, row) => sum + row.amount, 0));
      return {
        name,
        amount,
        paidAmount: this.roundMoney(items.reduce((sum, row) => sum + row.paidAmount, 0)),
        pendingAmount: this.roundMoney(items.reduce((sum, row) => sum + row.pendingAmount, 0)),
        interest: this.roundMoney(
          items.reduce((sum, row) => sum + row.interestPaid + row.interestPending, 0),
        ),
        count: new Set(items.map((row) => row.transactionId)).size,
        share: total > 0 ? amount / total : 0,
      };
    };

    const groupBy = (items: MerchantCuotaRow[], key: (row: MerchantCuotaRow) => string) => {
      const groups = new Map<string, MerchantCuotaRow[]>();
      for (const row of items) {
        const groupKey = key(row);
        groups.set(groupKey, [...(groups.get(groupKey) ?? []), row]);
      }
      return groups;
    };

    const breakdown = Array.from(groupBy(rows, (row) => row.mainCategoryName))
      .map(([categoria, items]) => ({
        ...buildTotals(categoria, items),
        subcategories: Array.from(groupBy(items, (row) => row.subcategoryName || 'Sin subcategoria'))
          .map(([subcategoria, subItems]) => buildTotals(subcategoria, subItems))
          .sort((a, b) => b.amount - a.amount),
      }))
      .sort((a, b) => b.amount - a.amount);

    this.categoryBreakdownCache = { source: this.categoriaRows, rows: breakdown };
    return breakdown;
  }

  /** Lista de la seccion "Por categoria" aplicando sus propios filtros de categoria/subcategoria. */
  get categoryBreakdownFiltrado(): CategoryBreakdown[] {
    const categoria = this.seccionCategoria;
    const subcategoria = this.seccionSubcategoria;

    return this.categoryBreakdown
      .filter((item) => !categoria || item.name === categoria)
      .flatMap((item) => {
        if (!subcategoria) {
          return [item];
        }
        const sub = item.subcategories.find((s) => s.name === subcategoria);
        // Con subcategoria elegida, la fila de la categoria muestra solo lo de esa subcategoria.
        return sub ? [{ ...sub, name: item.name, subcategories: [sub] }] : [];
      });
  }

  /** Totales de la seccion "Por categoria" segun sus filtros. */
  get seccionTotales(): { gastado: number; pagado: number; pendiente: number; intereses: number } {
    const items = this.categoryBreakdownFiltrado;
    const sum = (pick: (item: CategoryBreakdown) => number) =>
      this.roundMoney(items.reduce((total, item) => total + pick(item), 0));
    return {
      gastado: sum((item) => item.amount),
      pagado: sum((item) => item.paidAmount),
      pendiente: sum((item) => item.pendingAmount),
      intereses: sum((item) => item.interest),
    };
  }

  get seccionCategoriaOpciones(): string[] {
    return this.categoryBreakdown.map((item) => item.name).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' }),
    );
  }

  get seccionSubcategoriaOpciones(): string[] {
    return this.uniqueSorted(
      this.categoryBreakdown
        .filter((item) => !this.seccionCategoria || item.name === this.seccionCategoria)
        .flatMap((item) => item.subcategories.map((sub) => sub.name)),
    );
  }

  onSeccionCategoriaChange(value: string): void {
    this.seccionCategoria = value;
    this.seccionSubcategoria = '';
    // Al elegir una categoria se despliegan sus subcategorias.
    if (value) {
      this.categoriasAbiertas.add(value);
    }
    this.cdr.markForCheck();
  }

  onSeccionSubcategoriaChange(value: string): void {
    this.seccionSubcategoria = value;
    if (value) {
      this.categoryBreakdownFiltrado.forEach((item) => this.categoriasAbiertas.add(item.name));
    }
    this.cdr.markForCheck();
  }

  resetSeccionCategorias(): void {
    this.seccionCategoria = '';
    this.seccionSubcategoria = '';
    this.cdr.markForCheck();
  }

  toggleCategorias(): void {
    this.categoriasExpanded = !this.categoriasExpanded;
    this.cdr.markForCheck();
  }

  isCategoriaAbierta(name: string): boolean {
    return this.categoriasAbiertas.has(name);
  }

  toggleCategoria(name: string): void {
    if (this.categoriasAbiertas.has(name)) {
      this.categoriasAbiertas.delete(name);
    } else {
      this.categoriasAbiertas.add(name);
    }
    this.cdr.markForCheck();
  }

  toggleCoincidencias(): void {
    this.coincidenciasExpanded = !this.coincidenciasExpanded;
    this.cdr.markForCheck();
  }

  toggleDetalle(): void {
    this.detalleExpanded = !this.detalleExpanded;
    this.cdr.markForCheck();
  }

  /** Pendiente = cuota pendiente o con pago parcial; Pagado = cuota pagada. Usa el estado de la cuota. */
  private matchesDetalleEstado(row: MerchantCuotaRow): boolean {
    if (this.detalleEstadoFiltro === 'todo') {
      return true;
    }
    const estado = this.normalizeText(row.statusName);
    const pagada = estado === 'pagado' || estado === 'pagada';
    return this.detalleEstadoFiltro === 'pagado' ? pagada : !pagada;
  }

  trackCuotaRow(_index: number, row: MerchantCuotaRow): string {
    return `${row.transactionId}-${row.rowId}`;
  }

  private uniqueSorted(values: string[]): string[] {
    return Array.from(new Set(values.filter(Boolean))).sort((a, b) =>
      a.localeCompare(b, 'es', { sensitivity: 'base' }),
    );
  }

  /** Si tras recalcular el reporte la categoria/subcategoria elegida ya no existe, vuelve a "Todas". */
  private syncDetalleCategoriaFiltros(): void {
    if (this.detalleCategoria && !this.detalleCategoriaOpciones.includes(this.detalleCategoria)) {
      this.detalleCategoria = '';
    }
    if (
      this.detalleSubcategoria &&
      !this.detalleSubcategoriaOpciones.includes(this.detalleSubcategoria)
    ) {
      this.detalleSubcategoria = '';
    }
  }

  /** Igual para los filtros de la seccion "Por categoria". */
  private syncSeccionCategoriaFiltros(): void {
    if (this.seccionCategoria && !this.seccionCategoriaOpciones.includes(this.seccionCategoria)) {
      this.seccionCategoria = '';
    }
    if (
      this.seccionSubcategoria &&
      !this.seccionSubcategoriaOpciones.includes(this.seccionSubcategoria)
    ) {
      this.seccionSubcategoria = '';
    }
  }

  get participantePropioNombre(): string {
    return this.currentUserParticipante?.nombre_participante?.trim() || this.userProfile.fullName;
  }

  get currentUserParticipante(): CatalogoParticipante | null {
    const candidateNames = [this.userProfile.fullName, this.userProfile.username]
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => this.normalizeText(value));

    return (
      this.participantes.find((p) => p.id_usuario_titular === this.currentUserId) ??
      this.participantes.find(
        (p) =>
          p.id_usuario === this.currentUserId &&
          candidateNames.includes(this.normalizeText(p.nombre_participante)),
      ) ??
      this.participantes.find((p) => p.id_usuario === this.currentUserId) ??
      null
    );
  }

  ngOnInit(): void {
    this.filtrosForm.valueChanges
      .pipe(debounceTime(200), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.selectedMerchantKey = '';
        this.rebuildReport();
      });

    this.route.data.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((data) => {
      const resolvedData = (data['initialData'] as AnalisisFinancieroResolvedData | null) ?? null;

      if (resolvedData) {
        this.applyResolvedData(resolvedData);
        return;
      }

      void this.loadPage();
    });
  }

  async loadPage(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.markForCheck();

    try {
      const resolvedUserId = await this.catalogosService.syncCurrentUserId();
      this.currentUserId = resolvedUserId > 0 ? resolvedUserId : this.currentUserId;

      const [catalogos, transacciones] = await Promise.all([
        this.catalogosService.loadCatalogos(true),
        firstValueFrom(
          this.http
            .get<TransaccionListado[]>(this.apiUrl, {
              params: { id_usuario: this.currentUserId, incluir_historial: true },
            })
            .pipe(timeout(this.timeoutMs)),
        ),
      ]);

      this.applyResolvedData({ currentUserId: this.currentUserId, catalogos, transacciones });
    } catch {
      this.records = [];
      this.otrasCuotas = [];
      this.otrosParticipantes = [];
      this.detalleRows = [];
      this.categoriaRows = [];
      this.report = this.createEmptyReport();
      this.errorMessage = 'No se pudo construir el reporte de gastos.';
    } finally {
      this.loading = false;
      this.cdr.markForCheck();
    }
  }

  resetFilters(): void {
    this.filtrosForm.setValue({
      comercio: '',
      fechaDesde: this.toInputDate(new Date(new Date().getFullYear(), 0, 1)),
      fechaHasta: this.toInputDate(new Date()),
    });
  }

  selectMerchant(key: string): void {
    this.selectedMerchantKey = this.selectedMerchantKey === key ? '' : key;
    this.rebuildReport();
  }

  formatCurrency(value: number): string {
    return this.currencyFormatter.format(Number.isFinite(value) ? value : 0);
  }

  formatPercent(value: number): string {
    return this.percentFormatter.format(Number.isFinite(value) ? value : 0);
  }

  formatDate(value: Date | null | undefined): string {
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      return '-';
    }

    const day = String(value.getDate()).padStart(2, '0');
    const month = String(value.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}/${value.getFullYear()}`;
  }

  getEstadoClass(statusName: string | null | undefined): string {
    switch (this.normalizeText(statusName ?? '')) {
      case 'pago parcial':
        return 'status-pill-parcial';
      case 'pendiente':
        return 'status-pill-pendiente';
      case 'pagado':
      case 'pagada':
        return 'status-pill-completado';
      default:
        return 'status-pill-default';
    }
  }

  private applyResolvedData(data: AnalisisFinancieroResolvedData): void {
    this.loading = false;
    this.errorMessage = '';
    this.currentUserId = data.currentUserId > 0 ? data.currentUserId : this.currentUserId;
    this.formasPago = data.catalogos.formasPago;
    this.participantes = data.catalogos.participantes;
    const transacciones = Array.isArray(data.transacciones)
      ? (data.transacciones as TransaccionListado[])
      : [];
    this.records = this.buildRecords(transacciones, (item) => this.getDetallesDelUsuario(item));
    this.otrasCuotas = this.buildRecords(transacciones, (item) =>
      item.es_propietario
        ? (item.participantes_detalle ?? []).filter((detail) => !detail.es_titular)
        : [],
    ).flatMap((record) => record.cuotaRows);
    this.otrosParticipantes = Array.from(
      new Map(this.otrasCuotas.map((row) => [row.participanteKey, row.participanteName])),
      ([key, name]) => ({ key, name }),
    ).sort((a, b) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }));
    if (
      this.detalleParticipante &&
      this.detalleParticipante !== PARTICIPANTE_PROPIO &&
      !this.otrosParticipantes.some((item) => item.key === this.detalleParticipante)
    ) {
      this.detalleParticipante = PARTICIPANTE_PROPIO;
    }
    this.merchantSuggestions = this.buildMerchantSuggestions(this.records);
    this.rebuildReport();
  }

  private rebuildReport(): void {
    const { start, end } = this.getSelectedRange();
    const term = this.normalizeText(this.searchTerm);

    const inRange = (date: Date): boolean =>
      date.getTime() >= start.getTime() && date.getTime() <= end.getTime();
    const recordsDelPeriodo = this.records.filter((record) => inRange(record.date));
    const matching = recordsDelPeriodo.filter(
      (record) => !term || record.descriptionKey.includes(term),
    );
    const otrasDelComercio = this.otrasCuotas.filter(
      (row) => inRange(row.transactionDate) && (!term || row.descriptionKey.includes(term)),
    );

    // "Por categoria" es independiente del comercio: solo respeta el periodo.
    this.categoriaRows = recordsDelPeriodo.flatMap((record) => record.cuotaRows);

    if (matching.length === 0 && otrasDelComercio.length === 0) {
      this.detalleRows = [];
      this.report = this.createEmptyReport();
      this.syncSeccionCategoriaFiltros();
      this.cdr.markForCheck();
      return;
    }

    const merchants = this.buildMerchantGroups(matching);

    if (this.selectedMerchantKey && !merchants.some((m) => m.key === this.selectedMerchantKey)) {
      this.selectedMerchantKey = '';
    }

    const scoped = this.selectedMerchantKey
      ? matching.filter((record) => record.descriptionKey === this.selectedMerchantKey)
      : matching;

    this.detalleRows = [
      ...scoped.flatMap((record) => record.cuotaRows),
      ...otrasDelComercio.filter(
        (row) => !this.selectedMerchantKey || row.descriptionKey === this.selectedMerchantKey,
      ),
    ];

    const sum = (items: MerchantExpenseRecord[], pick: (r: MerchantExpenseRecord) => number) =>
      this.roundMoney(items.reduce((total, item) => total + pick(item), 0));

    const totalAmount = sum(scoped, (r) => r.amount);
    const paidAmount = sum(scoped, (r) => r.paidAmount);
    const interestPaid = sum(scoped, (r) => r.interestPaid);
    const interestPending = sum(scoped, (r) => r.interestPending);
    const totalCost = totalAmount + interestPaid + interestPending;

    this.report = {
      hasData: true,
      totalAmount,
      paidAmount,
      interestPaid,
      interestPending,
      pendingAmount: sum(scoped, (r) => r.pendingAmount),
      paidRatio: totalCost > 0 ? Math.min(1, paidAmount / totalCost) : 0,
      ownAmount: sum(scoped.filter((r) => r.sourceType === 'own'), (r) => r.amount),
      assignedAmount: sum(scoped.filter((r) => r.sourceType === 'assigned'), (r) => r.amount),
      totalTransactions: scoped.length,
      averageTicket: scoped.length > 0 ? this.roundMoney(totalAmount / scoped.length) : 0,
      merchants,
      transactions: [...scoped].sort((a, b) => b.date.getTime() - a.date.getTime()),
    };
    this.syncDetalleCategoriaFiltros();
    this.syncSeccionCategoriaFiltros();
    this.detallePage = 1;
    this.cdr.markForCheck();
  }

  /** Una sugerencia por descripcion distinta, las mas usadas primero. */
  private buildMerchantSuggestions(records: MerchantExpenseRecord[]): string[] {
    const counts = new Map<string, { name: string; count: number }>();

    for (const record of records) {
      if (record.description === 'Sin descripcion') {
        continue;
      }
      const entry = counts.get(record.descriptionKey) ?? { name: record.description, count: 0 };
      entry.count += 1;
      counts.set(record.descriptionKey, entry);
    }

    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .map((entry) => entry.name);
  }

  private buildMerchantGroups(records: MerchantExpenseRecord[]): MerchantGroup[] {
    const total = records.reduce((sum, record) => sum + record.amount, 0);
    const groups = new Map<
      string,
      { name: string; amount: number; paidAmount: number; interestPaid: number; count: number }
    >();

    for (const record of records) {
      const group = groups.get(record.descriptionKey) ?? {
        name: record.description,
        amount: 0,
        paidAmount: 0,
        interestPaid: 0,
        count: 0,
      };
      group.amount += record.amount;
      group.paidAmount += record.paidAmount;
      group.interestPaid += record.interestPaid;
      group.count += 1;
      groups.set(record.descriptionKey, group);
    }

    return Array.from(groups.entries())
      .map(([key, group]) => ({
        key,
        name: group.name,
        amount: this.roundMoney(group.amount),
        paidAmount: this.roundMoney(group.paidAmount),
        interestPaid: this.roundMoney(group.interestPaid),
        count: group.count,
        share: total > 0 ? group.amount / total : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  /**
   * Un registro por transaccion de gasto (no ingresos, no anuladas). El monto es la
   * suma de las cuotas que elige `getDetalles`, fechado con la fecha de la
   * transaccion (fecha de compra).
   */
  private buildRecords(
    transacciones: TransaccionListado[],
    getDetalles: (transaction: TransaccionListado) => ParticipanteDetalleListado[],
  ): MerchantExpenseRecord[] {
    const formsById = new Map(this.formasPago.map((item) => [item.id_forma, item]));

    return transacciones.flatMap<MerchantExpenseRecord>((transaction) => {
      if (transaction.id_tipo_transaccion === 2 || this.isCancelledTransaction(transaction)) {
        return [];
      }

      const date = this.parseDateOnly(transaction.fecha);
      if (!date) {
        return [];
      }

      const paymentMethod = formsById.get(transaction.id_metodo_pago);
      const detalles = getDetalles(transaction).filter((detail) =>
        this.isVisiblePaymentStatus(detail.nombre_estado?.trim() || transaction.nombre_estado || ''),
      );

      if (detalles.length === 0) {
        return [];
      }

      const description = transaction.descripcion?.trim() || 'Sin descripcion';
      const descriptionKey = this.normalizeText(description).replace(/\s+/g, ' ');
      const categoryName =
        [transaction.nombre_categoria, transaction.nombre_subcategoria]
          .map((value) => value?.trim())
          .filter(Boolean)
          .join(' / ') || 'Sin categoria';
      const mainCategoryName = transaction.nombre_categoria?.trim() || 'Sin categoria';
      const subcategoryName = transaction.nombre_subcategoria?.trim() || '';
      const paymentMethodName =
        transaction.nombre_forma_pago?.trim() ||
        paymentMethod?.nombre_forma?.trim() ||
        'Sin metodo de pago';
      const transactionStatus =
        transaction.nombre_estado?.trim() ||
        transaction.nombre_estado_registro?.trim() ||
        'Sin estado';
      const originLabel = transaction.es_propietario
        ? 'Propio'
        : this.resolveSenderLabel(transaction);

      let amount = 0;
      let paidAmount = 0;
      let interestPaid = 0;
      let interestPending = 0;
      let pendingAmount = 0;
      const cuotaRows: MerchantCuotaRow[] = [];
      for (const detail of detalles) {
        const normalized = this.normalizeDetailAmounts(detail, paymentMethod);
        amount += normalized.baseAmount;
        paidAmount += normalized.amountPaid;
        interestPaid += normalized.interestPaid;
        interestPending += normalized.interestPending;
        pendingAmount += normalized.pendingDebt;

        const esPropia = !transaction.es_propietario || detail.es_titular;

        cuotaRows.push({
          participanteKey: esPropia ? PARTICIPANTE_PROPIO : String(detail.id_participante),
          participanteName: esPropia
            ? this.participantePropioNombre
            : detail.nombre_participante?.trim() || `Participante ${detail.id_participante}`,
          descriptionKey,
          rowId: detail.id,
          transactionId: transaction.id_transaccion,
          date: this.parseDateOnly(detail.fecha_programada) ?? date,
          transactionDate: date,
          description,
          numeroCuota: detail.numero_cuota || 1,
          totalCuotas: detail.total_cuotas || detalles.length,
          categoryName,
          mainCategoryName,
          subcategoryName,
          paymentMethodName: detail.nombre_forma_pago?.trim() || paymentMethodName,
          statusName: detail.nombre_estado?.trim() || transactionStatus,
          originLabel,
          sourceType: transaction.es_propietario ? 'own' : 'assigned',
          amount: this.roundMoney(normalized.baseAmount),
          paidAmount: this.roundMoney(normalized.amountPaid),
          interestPaid: this.roundMoney(normalized.interestPaid),
          interestPending: this.roundMoney(normalized.interestPending),
          pendingAmount: this.roundMoney(normalized.pendingDebt),
        });
      }

      return [
        {
          transactionId: transaction.id_transaccion,
          date,
          description,
          descriptionKey,
          amount: this.roundMoney(amount),
          paidAmount: this.roundMoney(paidAmount),
          interestPaid: this.roundMoney(interestPaid),
          interestPending: this.roundMoney(interestPending),
          pendingAmount: this.roundMoney(pendingAmount),
          cuotas: detalles.length,
          categoryName,
          mainCategoryName,
          subcategoryName,
          paymentMethodName,
          statusName: transactionStatus,
          originLabel,
          sourceType: transaction.es_propietario ? 'own' : 'assigned',
          cuotaRows,
        },
      ];
    });
  }

  private getDetallesDelUsuario(transaction: TransaccionListado): ParticipanteDetalleListado[] {
    const detalles = Array.isArray(transaction.participantes_detalle)
      ? transaction.participantes_detalle
      : [];

    if (transaction.es_propietario) {
      return detalles.filter((detail) => detail.es_titular);
    }

    const participanteId = this.currentUserParticipante?.id_participante ?? null;
    return detalles.filter(
      (detail) =>
        detail.id_usuario_relacionado === this.currentUserId ||
        (participanteId !== null && detail.id_participante === participanteId),
    );
  }

  private resolveSenderLabel(transaction: TransaccionListado): string {
    const sender =
      transaction.enviado_por?.trim() ||
      transaction.remitente?.trim() ||
      transaction.nombre_remitente?.trim() ||
      '';
    return sender ? `Recibido de ${sender.split(/\s+/)[0]}` : 'Recibido';
  }

  private normalizeDetailAmounts(
    detail: ParticipanteDetalleListado,
    paymentMethod?: CatalogoFormaPago | null,
  ): {
    baseAmount: number;
    amountPaid: number;
    interestPaid: number;
    interestPending: number;
    pendingDebt: number;
  } {
    // Regla de montos por cuota (intereses incluidos en lo pagado cuando aplica).
    const baseAmount = Math.max(0, this.normalizeAmount(detail.monto));
    const amountPaid = Math.max(0, this.normalizeAmount(detail.monto_pagado));
    const interestPaid = Math.max(0, this.normalizeAmount(detail.interes_pagado));
    const interestPending = Math.max(0, this.normalizeAmount(detail.interes_pendiente));
    const pendingDebt = Math.max(0, this.normalizeAmount(detail.saldo_pendiente));
    const appliesInterest =
      paymentMethod?.calcula_interes === true && (detail.id_estado === 3 || detail.id_estado === 4);

    if (!appliesInterest) {
      return { baseAmount, amountPaid, interestPaid, interestPending, pendingDebt };
    }

    return {
      baseAmount,
      amountPaid: amountPaid + interestPaid,
      interestPaid,
      interestPending,
      pendingDebt: Math.max(0, baseAmount + interestPending - amountPaid),
    };
  }

  private getSelectedRange(): { start: Date; end: Date } {
    const today = new Date();
    const start =
      this.parseDateOnly(this.filtrosForm.controls.fechaDesde.value) ??
      new Date(today.getFullYear(), 0, 1);
    const end =
      this.parseDateOnly(this.filtrosForm.controls.fechaHasta.value) ??
      new Date(today.getFullYear(), today.getMonth(), today.getDate());

    return start <= end ? { start, end } : { start: end, end: start };
  }

  private createEmptyReport(): MerchantReport {
    return {
      hasData: false,
      totalAmount: 0,
      paidAmount: 0,
      interestPaid: 0,
      interestPending: 0,
      pendingAmount: 0,
      paidRatio: 0,
      ownAmount: 0,
      assignedAmount: 0,
      totalTransactions: 0,
      averageTicket: 0,
      merchants: [],
      transactions: [],
    };
  }

  private isCancelledTransaction(transaction: TransaccionListado): boolean {
    const status = this.normalizeText(
      transaction.nombre_estado_registro ?? transaction.nombre_estado ?? '',
    );
    return status === 'anulado' || status === 'anulada';
  }

  private isVisiblePaymentStatus(statusName: string): boolean {
    const normalized = this.normalizeText(statusName);
    return ['pagado', 'pagada', 'pendiente', 'pago parcial'].includes(normalized);
  }

  private parseDateOnly(value: string | null | undefined): Date | null {
    if (!value) {
      return null;
    }

    const plainValue = value.includes('T') ? value.slice(0, 10) : value;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(plainValue);

    if (!match) {
      const fallback = new Date(value);
      return Number.isNaN(fallback.getTime())
        ? null
        : new Date(fallback.getFullYear(), fallback.getMonth(), fallback.getDate());
    }

    const [, year, month, day] = match;
    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  private toInputDate(value: Date): string {
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${value.getFullYear()}-${month}-${day}`;
  }

  private normalizeAmount(value: number | null | undefined): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private roundMoney(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private normalizeText(value: string | null | undefined): string {
    return (value ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim()
      .toLowerCase();
  }
}
