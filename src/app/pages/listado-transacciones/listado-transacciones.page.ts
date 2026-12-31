import { DatePipe, DecimalPipe, NgClass, NgFor, NgIf, NgTemplateOutlet } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { ActivatedRoute,
  NavigationEnd,
  Router } from '@angular/router';
import { filter, firstValueFrom, timeout } from 'rxjs';

import { apiUrl } from '../../shared/config/api.config';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';
import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import {
  CatalogoCategoria,
  CatalogoEntidadFinanciera,
  CatalogoEstadoTransaccion,
  CatalogoFormaPago,
  CatalogoParticipante,
  CatalogoSubcategoria,
  CatalogoTipoEntidad,
  CatalogosTransaccionService,
} from '../../shared/services/catalogos-transaccion.service';
import { NotificacionesService } from '../../shared/services/notificaciones.service';
import { SweetAlertService } from '../../shared/services/sweet-alert.service';
import { getCurrentUserId, loadUserProfile } from '../../shared/user-profile';
import {
  ParteCuotaFija,
  RepartoCuotaFija,
  cambiarMonto,
  cambiarPorcentaje,
  repartirCuota,
} from '../../shared/cuota-fija';
import {
  ProgramacionCuotaTipo,
  aPeriodicidad,
  desdePeriodicidad,
} from '../../shared/periodicidad';

type TipoTransaccionId = number;
type ModoCuotas = 'fijas' | 'divididas';
// Catalogo tipo_cuotas.
const TIPO_CUOTA_DEFINIDA_ID = 1;
const TIPO_CUOTA_VARIABLE_ID = 2;
const TIPO_CUOTA_FIJA_ID = 3;
const VARIABLE_CUOTAS_MAX_AGREGAR = 60;

interface DetailParticipantSection {
  id_participante: number;
  nombre: string;
  esTitular: boolean;
  esUsuarioLogueado: boolean;
  cuotas: ParticipanteDetalleListado[];
}

interface VariableCuotasPatron {
  tipo: 'dia_mes' | 'quincenal' | 'fin_mes' | 'intervalo';
  dia: number | null;
  intervaloDias: number | null;
}
const ESTADO_TRANSACCION_ANULADA_ID = 2;
const PRIORITY_WINDOW_DAYS = 7;
const QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS = 15;
const QUICK_PAY_PRIORITY_FILTER_STORAGE_KEY =
  'flujo-gastos.quick-pay.prioritarios';
const QUICK_PAY_FILTERS_COLLAPSED_KEY = 'flujo-gastos.quick-pay.filters-collapsed';
const QUICK_PAY_OTROS_PARTICIPANTE_NOMBRE = 'otros';
const ESTADOS_LISTADO_PERMITIDOS = new Set(['pagado', 'pendiente', 'anulado']);
const ESTADOS_FILTRO_DISPONIBLES = new Set([...ESTADOS_LISTADO_PERMITIDOS]);

interface CuotaPayload {
  monto: number;
  fecha_programada: string | null;
}

type CuotaMontoForm = FormGroup<{
  monto: FormControl<number | null>;
  fecha_programada: FormControl<string | null>;
}>;

type ParticipanteDetalleForm = FormGroup<{
  id_participante: FormControl<number | null>;
  nombre_mostrado: FormControl<string>;
  es_titular: FormControl<boolean>;
  dividir_monto: FormControl<boolean>;
  cuotas_mixtas: FormControl<boolean>;
  primera_cuota_pagada: FormControl<boolean>;
  modo_cuotas: FormControl<ModoCuotas>;
  cantidad_cuotas: FormControl<number | null>;
  tipo_programacion: FormControl<ProgramacionCuotaTipo>;
  dia_programado: FormControl<number | null>;
  porcentaje: FormControl<number | null>;
  monto: FormControl<number | null>;
  id_metodo_pago: FormControl<number | null>;
  nota: FormControl<string | null>;
  cuotas: FormArray<CuotaMontoForm>;
}>;

interface CuotaPageItem {
  index: number;
  control: CuotaMontoForm;
}

type PagoDetalleForm = FormGroup<{
  id_detalle: FormControl<number>;
  id_participante: FormControl<number>;
  nombre_mostrado: FormControl<string>;
  es_titular: FormControl<boolean>;
  numero_cuota: FormControl<number>;
  total_cuotas: FormControl<number>;
  monto_cuota: FormControl<number>;
  monto_pagado: FormControl<number>;
  interes_pagado: FormControl<number>;
  interes_pendiente: FormControl<number>;
  saldo_pendiente: FormControl<number>;
  monto_aplicar: FormControl<string | number | null>;
  fecha_pago: FormControl<string | null>;
  fecha_programada: FormControl<string | null>;
  nombre_estado: FormControl<string>;
}>;

interface ParticipanteDetalleListado {
  id: number;
  id_participante: number;
  id_usuario_relacionado: number | null;
  nombre_participante: string | null;
  monto: number;
  /** Monto de la cuota sin interes; solo existe cuando `monto` ya lo incluye. */
  monto_sin_interes?: number;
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
  id_referencia_banco: string | null;
  nota?: string | null;
  id_tipo_periodicidad?: number | null;
  dia_programado?: number | null;
  fecha_creacion: string;
  es_titular: boolean;
}

interface TransaccionListado {
  id_transaccion: number;
  es_propietario: boolean;
  id_usuario_origen?: number;
  enviado_por?: string | null;
  fecha: string;
  monto: number;
  intereses: number;
  cuotas_sin_intereses?: boolean;
  recordatorio_pago?: boolean;
  tasa_interes_anual?: number | null;
  saldo_pendiente: number;
  id_tipo_transaccion: TipoTransaccionId;
  id_tipo_cuota?: number | null;
  nombre_tipo_transaccion: string | null;
  id_metodo_pago: number;
  nombre_forma_pago: string | null;
  id_categoria: number;
  nombre_categoria: string | null;
  id_subcategoria: number | null;
  nombre_subcategoria: string | null;
  id_estado: number;
  nombre_estado: string | null;
  id_estado_registro: number | null;
  nombre_estado_registro: string | null;
  descripcion: string | null;
  comentario: string | null;
  pagocompartido: boolean;
  fecha_ultimo_pago: string | null;
  fecha_creacion: string;
  titular: string | null;
  cantidad_participantes: number;
  participantes_detalle: ParticipanteDetalleListado[];
  /** Ciclos ya pagados guardados en el historial (misma transaccion renovada). */
  ciclos_historial?: number;
  ciclo?: number;
}

interface DetalleTransaccionListadoRow {
  transaccion: TransaccionListado;
  detalle: ParticipanteDetalleListado;
  nombre_mostrado: string;
  descripcion: string;
  metodo_pago: string | null;
  quickPayGroupKey: string;
  quickPayMetodoPagoId: number | null;
  quickPayMetodoPagoNombre: string;
  quickPayCanPagar: boolean;
  quickPaySinMontoAsignado: boolean;
  quickPayCanSelectBase: boolean;
  quickPayIsOwnedByCurrentUser: boolean;
  quickPaySelected: boolean;
  quickPaySelectionDisabled: boolean;
  quickPaySelectionHint: string;
  quickPayIsVencido: boolean;
  quickPayFechaProgramadaLabel: string;
  quickPayFechaPagoLabel: string;
  quickPayMontoLabel: string;
  quickPayInteresPendienteLabel: string;
  quickPayMontoPagadoLabel: string;
  quickPaySaldoPendienteLabel: string;
  quickPayEstadoClass: string;
  quickPayEstadoLabel: string;
  quickPayTitle: string;
  categoria: string | null;
  subcategoria: string | null;
}

interface UpdateTransaccionPayload {
  fecha: string;
  monto: number;
  id_tipo_cuota: number;
  pago_variable?: boolean;
  intereses?: number;
  cuotas_sin_intereses: boolean;
  recordatorio_pago?: boolean;
  id_tipo_transaccion: TipoTransaccionId;
  id_metodo_pago: number;
  id_categoria: number;
  id_subcategoria?: number | null;
  id_estado: number;
  descripcion?: string | null;
  comentario?: string | null;
  pagocompartido: boolean;
  titular_primera_cuota_pagada?: boolean;
  aplicar_metodo_pago_a_pagadas?: boolean;
  cantidad_cuotas_titular: number;
  cuotas_titular: CuotaPayload[];
  id_tipo_periodicidad_titular?: number | null;
  dia_programado_titular?: number | null;
  participantes_detalle?: Array<{
    id_participante: number;
    monto: number;
    cantidad_cuotas: number;
    cuotas: CuotaPayload[];
    id_metodo_pago?: number;
    primera_cuota_pagada?: boolean;
    nota?: string | null;
    id_tipo_periodicidad?: number | null;
    dia_programado?: number | null;
  }>;
}

interface ApplyPagosPayload {
  pagos: Array<{
    id_detalle: number;
    monto: number;
    fecha_pago?: string;
    id_referencia_banco?: string;
  }>;
  cuotas_actualizadas?: Array<{
    id_detalle: number;
    monto: number;
  }>;
}

interface CalculoInteresesDetalleItem {
  id_transaccion: number;
  id_participante?: number;
  descripcion: string | null;
  participante: string;
  es_titular?: boolean;
  interes_generado: number;
  saldo_pendiente: number;
  intereses_a_la_fecha: number;
}

interface CalculoInteresesGrupoParticipante {
  participante: string;
  es_titular: boolean;
  items: CalculoInteresesDetalleItem[];
  total_saldo_pendiente: number;
  total_intereses_a_la_fecha: number;
  total_interes_generado: number;
}

interface CalculoInteresesResponse {
  fecha_calculo: string;
  origen: 'manual' | 'scheduler';
  registros_procesados: number;
  total_intereses_generados: number;
  detalle: CalculoInteresesDetalleItem[];
}

interface PagoDetalleGroupView {
  id_participante: number;
  nombre_mostrado: string;
  es_titular: boolean;
  cuotas: PagoDetalleForm[];
  saldo_pendiente_total: number;
  monto_pagado_total: number;
}

interface QuickPaySubtotalSummary {
  pendiente: number;
  pagado: number;
  ingresos: number;
}

interface QuickPayAccentPalette {
  accent: string;
  border: string;
  soft: string;
  glow: string;
  chipBorder: string;
  chipBg: string;
  chipColor: string;
  methodBorder: string;
  methodBg: string;
  methodColor: string;
}

interface QuickPayMetodoGroup {
  key: string;
  metodoPagoId: number | null;
  metodoPagoNombre: string;
  oldestScheduledDate: string | null;
  rows: DetalleTransaccionListadoRow[];
  totalPendiente: number;
  expanded: boolean;
  currentPage: number;
  selectableCount: number;
  selectedCount: number;
  selectionDisabled: boolean;
  fullySelected: boolean;
  partiallySelected: boolean;
}

type FiltroDateControlName = 'fechaDesde' | 'fechaHasta';
type QuickPaySortColumn = 'fecha_transaccion' | 'fecha_programada';
type QuickPaySortDirection = 'asc' | 'desc';
type ListadoSortColumn = 'id' | 'fecha' | 'descripcion' | 'monto' | 'intereses' | 'metodo' | 'pago';

@Component({
  selector: 'app-listado-transacciones-page',
    imports: [
      FormsModule,
      ReactiveFormsModule,
      NgIf,
    NgFor,
    NgClass,
    NgTemplateOutlet,
    DatePipe,
    DecimalPipe,
    SessionStripComponent, AppSidebarComponent,
  ],
  templateUrl: './listado-transacciones.page.html',
  styleUrl: './listado-transacciones.page.css',
})
export class ListadoTransaccionesPage implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly alerts = inject(SweetAlertService);
  private readonly notificacionesService = inject(NotificacionesService);
  /** Avisos sin leer de ultima cuota pagada, por transaccion. */
  private accionesPendientes = new Map<number, number[]>();
  private readonly catalogosService = inject(CatalogosTransaccionService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly apiUrl = apiUrl('transacciones');
  private readonly interesesApiUrl = apiUrl('intereses', 'calcular');
  private readonly quickPayCurrencyFormatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  private readonly monthYearFormatter = new Intl.DateTimeFormat('es-SV', {
    month: 'long',
    year: 'numeric',
  });
  readonly viewMode =
    this.route.snapshot.data['viewMode'] === 'detalle' ? 'detalle' : 'transacciones';
  readonly today = new Date();
  readonly todayFilterValue = this.formatDateInput(this.today);
  readonly currentMonthStartValue = this.formatDateInput(this.getStartOfMonth(this.today));
  readonly currentMonthEndValue = this.formatDateInput(this.getEndOfMonth(this.today));
  readonly mesesNombreFiltroOptions: Array<{ value: number; label: string }> = [
    { value: 1, label: 'Enero' },
    { value: 2, label: 'Febrero' },
    { value: 3, label: 'Marzo' },
    { value: 4, label: 'Abril' },
    { value: 5, label: 'Mayo' },
    { value: 6, label: 'Junio' },
    { value: 7, label: 'Julio' },
    { value: 8, label: 'Agosto' },
    { value: 9, label: 'Septiembre' },
    { value: 10, label: 'Octubre' },
    { value: 11, label: 'Noviembre' },
    { value: 12, label: 'Diciembre' },
  ];
  readonly aniosFiltroOptions: number[] = Array.from(
    { length: 8 },
    (_, index) => this.today.getFullYear() - index,
  );
  readonly tiposTransaccion: Array<{ value: TipoTransaccionId; label: string }> = [
    { value: 1, label: 'Debito' },
    { value: 2, label: 'Credito' },
  ];
  readonly tiposProgramacionCuota: Array<{
    value: Exclude<ProgramacionCuotaTipo, 'ninguna'>;
    label: string;
  }> = [
    { value: 'dia_mes', label: 'Dia fijo del mes' },
    { value: 'quincenal', label: 'Cada quincena' },
    { value: 'fin_mes', label: 'Fin de mes' },
  ];
  readonly modosCuotas: Array<{ value: ModoCuotas; label: string }> = [
    { value: 'fijas', label: 'Cuotas fijas' },
    { value: 'divididas', label: 'Variables / divididas' },
  ];
  readonly diasProgramacion = Array.from({ length: 31 }, (_, index) => index + 1);
  readonly filtrosForm = this.fb.group({
    todos: [this.viewMode !== 'detalle'],
    soloHoy: [false],
    mesActual: [false],
    mesFiltro: [null as number | null],
    anioFiltro: [null as number | null],
    prioritarios: [this.getInitialQuickPayPriorityFilterValue()],
    vencidos: [this.viewMode === 'detalle'],
    todosDetalle: [false],
    hastaHoy: [false],
    fechaTipoFiltro: ['transaccion' as 'programada' | 'transaccion'],
    diasPrioridad: [
      this.viewMode === 'detalle'
        ? QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS
        : PRIORITY_WINDOW_DAYS,
    ],
    pendientePago: [false],
    excluirPagados: [this.viewMode !== 'detalle'],
    enviadas: [false],
    propios: [false],
    compartidos: [false],
    pendienteRegistro: [false],
    fechaDesde: ['', [this.dateDisplayValidator()]],
    fechaHasta: ['', [this.dateDisplayValidator()]],
    estado: [this.viewMode === 'detalle' ? 'PENDIENTE' : null as string | null],
    tipoTransaccion: [null as 'credito' | 'debito' | null],
    tipoParticipacion: [null as 'individual' | 'compartido' | null],
    idMetodoPago: [null as number | null],
    idParticipante: [null as number | null],
    idCategoria: [null as number | null],
    idSubcategoria: [null as number | null],
    busquedaDescripcion: [''],
    busquedaId: [''],
  });

  sidebarCollapsed = false;
  transactionsOpen = true;
  loading = false;
  loadingCatalogos = false;
  calculatingIntereses = false;
  interesesModalOpen = false;
  interesesModalFecha = '';
  interesesModalRegistros = 0;
  interesesModalTotal = 0;
  interesesModalDetalle: CalculoInteresesDetalleItem[] = [];
  interesesModalGrupos: CalculoInteresesGrupoParticipante[] = [];
  interesesModalTotalSaldo = 0;
  interesesModalTotalALaFecha = 0;
  saving = false;
  private pageEnterLoadPromise: Promise<void> | null = null;
  editModalOpen = false;
  applyingFullPayment = false;
  applyingPaymentDetailId: number | null = null;
  applyingPaymentGroupId: number | null = null;
  completingId: number | null = null;
  paymentModalOpen = false;
  notaTooltipText: string | null = null;
  notaTooltipX = 0;
  notaTooltipY = 0;
  private paymentModalOpenedAt = 0;
  detailModalTransaccion: TransaccionListado | null = null;
  readonly detailModalCuotasPageSize = 10;
  private detailSeccionesAbiertas = new Map<number, boolean>();
  private detailSeccionesPagina = new Map<number, number>();
  applyingBulkQuickPayments = false;
  selectedQuickPayDetalleIds = new Set<number>();
  montoAplicarDrafts: Record<number, string> = {};
  referenciaBancoDrafts: Record<number, string> = {};
  showAdvancedFilters = false;
  quickPayFiltersCollapsed = false;
  listadoCurrentPage = 1;
  errorMessage = '';
  successMessage = '';
  selectedFormaPago: CatalogoFormaPago | null = null;
  editingTransaccionId: number | null = null;
  paymentTransaccionId: number | null = null;
  selectedTransaccion: TransaccionListado | null = null;
  paymentModalTransaccion: TransaccionListado | null = null;
  quickPayBulkReferenciaBanco = '';
  pagosDetalleGroupViews: PagoDetalleGroupView[] = [];
  private expandedPaidCuotasGroups = new Set<number>();
  editorDetallesOriginales: ParticipanteDetalleListado[] = [];
  private hasManualEstadoSelectionInEdit = false;
  private isSyncingEstadoTransaccion = false;
  titularSectionDismissed = false;
  zeroBalanceFuturePeriodsExpanded = false;
  zeroBalancePaidPeriodsExpanded = false;
  private titularManualOverride = false;
  private syncingSharedExpenseCalculatedMonto = false;
  private sharedParticipantFilterAutoReset = false;
  private readonly manualAmountGroups = new WeakSet<ParticipanteDetalleForm>();
  private readonly pendingDismissedTitularFullShareGroups = new WeakSet<ParticipanteDetalleForm>();
  private readonly cuotasPageByGroup = new WeakMap<ParticipanteDetalleForm, number>();
  private readonly zeroBalancePeriodPercentagesByGroup = new WeakMap<
    ParticipanteDetalleForm,
    number[]
  >();
  private autoOpenPaymentHandledKey: string | null = null;
  private autoOpenDetailHandledKey: string | null = null;
  private cameFromDashboardReminder = false;
  private readonly quickPayMetodoGroupExpansionState: Record<string, boolean> = {};
  /** true cuando el usuario fijo la cuota; si no, la cuota es la suma de las partes. */
  private cuotaFijaDefinida = false;
  private syncingCantidadCuotasFijas = false;
  /** Fecha de la transaccion con la que se programaron las cuotas del editor. */
  private fechaBaseProgramacion: string | null = null;
  readonly listadoPageSize = 10;
  readonly cuotasPageSize = 12;

  transacciones: TransaccionListado[] = [];
  formasPago: CatalogoFormaPago[] = [];
  entidadesFinancieras: CatalogoEntidadFinanciera[] = [];
  tiposEntidad: CatalogoTipoEntidad[] = [];
  participantes: CatalogoParticipante[] = [];
  quickPayParticipantesFiltro: CatalogoParticipante[] = [];
  categorias: CatalogoCategoria[] = [];
  subcategorias: CatalogoSubcategoria[] = [];
  filteredSubcategoriasFiltro: CatalogoSubcategoria[] = [];
  estadosTransaccion: CatalogoEstadoTransaccion[] = [];
  private detalleTransaccionRowsCache: DetalleTransaccionListadoRow[] = [];
  private filteredDetalleTransaccionesCache: DetalleTransaccionListadoRow[] = [];
  private quickPayBulkSelectedRowsCache: DetalleTransaccionListadoRow[] = [];
  private quickPayBulkSelectedCountCache = 0;
  private quickPayBulkSelectedMontoTotalCache = 0;
  private quickPayBulkSelectedMetodoPagoIdCache: number | null = null;
  private quickPayBulkSelectedMetodoPagoCache = '';
  private canApplyQuickPayBulkCache = false;
  private quickPayFilteredSubtotalSummaryCache: QuickPaySubtotalSummary = {
    pendiente: 0,
    pagado: 0,
    ingresos: 0,
  };
  private quickPayDetalleMetodoGroupsCache: QuickPayMetodoGroup[] = [];
  quickPayBulkAccentPalette: QuickPayAccentPalette =
    this.getQuickPayMethodAccentPalette(null, '');
  quickPaySortColumn: QuickPaySortColumn | null =
    this.viewMode === 'detalle' ? 'fecha_transaccion' : null;
  quickPaySortDirection: QuickPaySortDirection = 'asc';
  listadoSortColumn: ListadoSortColumn = 'id';
  listadoSortDirection: 'asc' | 'desc' = 'desc';

  readonly transaccionForm = this.fb.group({
    fecha_transaccion: ['', [Validators.required, this.dateDisplayValidator()]],
    id_tipo_transaccion: [null as TipoTransaccionId | null, [Validators.required]],
    forma_pago: [null as number | null, [Validators.required]],
    id_categoria: [null as number | null, [Validators.required]],
    id_subcategoria: [null as number | null],
    entidad_financiera: [{ value: '', disabled: true }],
    tipo_entidad: [{ value: '', disabled: true }],
    usar_participantes: [false],
    cuotas_sin_intereses: [false],
    recordatorio_pago: [false],
    cuotas_fijas: [false],
    monto_cuota: [null as number | null, [this.maxTwoDecimalsValidator()]],
    participantes_detalle: this.fb.array<ParticipanteDetalleForm>([]),
    id_estado: [null as number | null, [Validators.required]],
    intereses: [{ value: 0 as number | null, disabled: true }, [Validators.min(0), this.maxTwoDecimalsValidator()]],
    monto: [
      null as number | null,
      [Validators.required, Validators.min(0.01), this.maxTwoDecimalsValidator()],
    ],
    descripcion: ['', [Validators.maxLength(250)]],
    comentario: [null as string | null, [Validators.maxLength(75)]],
  });

  readonly aplicarPagosForm = this.fb.group({
    pagos_detalle: this.fb.array<PagoDetalleForm>([]),
  });

  ngOnInit(): void {
    try {
      const stored = window.sessionStorage.getItem(QUICK_PAY_FILTERS_COLLAPSED_KEY);
      if (stored !== null) this.quickPayFiltersCollapsed = stored === 'true';
    } catch { /* Ignore storage errors */ }

    this.syncQuickPayPriorityControlState(this.filtrosForm.controls.prioritarios.value);

    this.filtrosForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (!this.isDetalleViewMode) {
        this.listadoCurrentPage = 1;
      }

      this.syncListadoTodosControlState();
      this.syncSelectedTransaccionWithFilters();
      this.syncQuickPayBulkSelectionWithFilters();
    });

    this.filtrosForm.controls.prioritarios.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((isEnabled) => {
        this.persistQuickPayPriorityFilterPreference(isEnabled);
        this.syncQuickPayPriorityControlState(isEnabled);
      });

    this.filtrosForm.controls.idParticipante.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((participanteId) => {
        if (!this.isDetalleViewMode) {
          return;
        }

        if (!this.filtrosForm.controls.compartidos.value || participanteId !== null) {
          this.sharedParticipantFilterAutoReset = false;
        }
      });

    this.filtrosForm.controls.idCategoria.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshFilteredSubcategoriasFiltro();
        this.syncFiltroSubcategoriaSelection();
      });

    this.transaccionForm.controls.id_tipo_transaccion.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.refreshProgramacionForAllGroups();
        this.refreshEstadoTransaccionForEdit();
      });

    this.transaccionForm.controls.id_estado.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        if (!this.isEditing || this.isSyncingEstadoTransaccion) {
          return;
        }

        this.hasManualEstadoSelectionInEdit = true;
      });

    this.transaccionForm.controls.cuotas_sin_intereses.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((cuotasSinIntereses) => {
        if (!this.isEditingSharedExpenseMode || !this.isEditing) {
          return;
        }

        if (cuotasSinIntereses && this.isCuotasFijasActive) {
          this.desactivarCuotasFijas();
        }

        this.applySharedExpenseCuotaDrivenModeForEdit();
        this.syncCalculatedExpenseMontoForEdit();
      });

    this.aplicarPagosForm.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshPagosDetalleGroups();
    });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        const currentUrl = event.urlAfterRedirects || event.url;

        if (this.isListadoTransaccionesRoute(currentUrl)) {
          void this.loadPageForToday();
        }
      });

    void this.loadPageForToday();
  }

  @HostListener('window:focus')
  handleWindowFocus(): void {
    if (!this.isListadoTransaccionesRoute(this.router.url)) {
      return;
    }

    if (this.editModalOpen) {
      return;
    }

    void this.reloadAll();
  }

  historialModal: {
    transaccion: TransaccionListado;
    ciclos: TransaccionListado[];
    loading: boolean;
    error: string;
  } | null = null;

  @HostListener('document:keydown.escape', ['$event'])
  handleEscapeKey(event: Event): void {
    // Escape en un dialogo (p. ej. pedir cantidad de cuotas) solo cierra el dialogo.
    if (this.alerts.isOpen()) {
      return;
    }

    if (this.particFilterMenuOpen) {
      event.preventDefault();
      this.particFilterMenuOpen = false;
      return;
    }

    if (this.historialModal) {
      event.preventDefault();
      this.historialModal = null;
      return;
    }

    if (this.paymentModalOpen) {
      event.preventDefault();
      this.dismissPaymentModal();
      return;
    }

    if (this.detailModalTransaccion) {
      event.preventDefault();
      this.closeDetailModal();
      return;
    }

    if (this.editModalOpen) {
      event.preventDefault();
      this.closeEditModal();
    }
  }

  @HostListener('document:click')
  closeParticFilterMenu(): void {
    this.particFilterMenuOpen = false;
  }

  particFilterMenuOpen = false;
  particFilterMenuPosition: { top: number; right: number } = { top: 0, right: 0 };

  toggleParticFilterMenu(event: MouseEvent): void {
    event.stopPropagation();

    if (this.particFilterMenuOpen) {
      this.particFilterMenuOpen = false;
      return;
    }

    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    this.particFilterMenuPosition = {
      top: rect.bottom + 6,
      right: Math.max(8, window.innerWidth - rect.right),
    };
    this.particFilterMenuOpen = true;
  }

  selectTipoParticipacionFilter(value: 'individual' | 'compartido' | null): void {
    this.filtrosForm.controls.tipoParticipacion.setValue(value);
    this.particFilterMenuOpen = false;
  }

  showNotaTooltip(text: string | null | undefined, event: MouseEvent): void {
    if (!text) return;
    this.notaTooltipText = text;
    this.notaTooltipX = event.clientX + 14;
    this.notaTooltipY = event.clientY + 14;
  }

  moveNotaTooltip(event: MouseEvent): void {
    if (!this.notaTooltipText) return;
    this.notaTooltipX = event.clientX + 14;
    this.notaTooltipY = event.clientY + 14;
  }

  hideNotaTooltip(): void {
    this.notaTooltipText = null;
  }

  toggleTransactionsMenu(): void {
    this.transactionsOpen = !this.transactionsOpen;
  }

  get isEditing(): boolean {
    return this.editingTransaccionId !== null;
  }

  get filteredTransacciones(): TransaccionListado[] {
    const filtros = this.filtrosForm.getRawValue();
    const fechaDesde = this.normalizeDateInputValue(filtros.fechaDesde ?? '');
    const fechaHasta = this.normalizeDateInputValue(filtros.fechaHasta ?? '');
    const estadoFiltro = this.getNormalizedEstadoFiltro(filtros.estado ?? '');
    const descripcionFiltro = this.normalizeText(filtros.busquedaDescripcion ?? '');
    const idFiltro = (filtros.busquedaId ?? '').trim();
    const mostrarTodas = !!filtros.todos;
    const prioridadActiva = !!filtros.prioritarios;
    const vencidosActivos = !!filtros.vencidos;
    const excluirPagadosActivo = !!filtros.excluirPagados && estadoFiltro !== 'pagado';
    const tipoParticipacionFiltro = filtros.tipoParticipacion;
    const mesFiltro = filtros.mesFiltro;
    const anioFiltro = filtros.anioFiltro;

    if (idFiltro) {
      return this.transacciones
        .filter((transaccion) => String(transaccion.id_transaccion) === idFiltro)
        .sort((left, right) => this.compareTransacciones(left, right));
    }

    return this.transacciones.filter((transaccion) => {
      const fechaTransaccion = this.normalizeDateOnly(transaccion.fecha);
      const estadoTransaccion = this.getNormalizedEstadoListado(transaccion.nombre_estado ?? '');
      const estadoTransaccionFiltro = this.getNormalizedEstadoFiltro(transaccion.nombre_estado ?? '');
      const estadoCoincideFiltro = !!estadoFiltro && estadoTransaccionFiltro === estadoFiltro;
      const descripcionTransaccion = this.normalizeText(transaccion.descripcion ?? '');

      if (
        excluirPagadosActivo &&
        estadoTransaccion === 'pagado' &&
        !this.tieneAccionPendiente(transaccion)
      ) {
        return false;
      }

      if (
        tipoParticipacionFiltro === 'individual' && transaccion.pagocompartido
      ) {
        return false;
      }

      if (
        tipoParticipacionFiltro === 'compartido' && !transaccion.pagocompartido
      ) {
        return false;
      }

      if (
        !mostrarTodas &&
        !this.isEstadoVisibleEnListado(estadoTransaccion) &&
        !estadoCoincideFiltro
      ) {
        return false;
      }

      if (mesFiltro !== null || anioFiltro !== null) {
        const anioTransaccion = Number(fechaTransaccion.slice(0, 4));
        const mesTransaccion = Number(fechaTransaccion.slice(5, 7));

        if (mesFiltro !== null && mesTransaccion !== mesFiltro) {
          return false;
        }

        if (anioFiltro !== null && anioTransaccion !== anioFiltro) {
          return false;
        }
      }

      if (filtros.soloHoy && fechaTransaccion !== this.todayFilterValue) {
        return false;
      }

      if (prioridadActiva || vencidosActivos) {
        const coincideConFiltroRapidoFecha =
          (prioridadActiva && this.hasPriorityPendingSchedule(transaccion)) ||
          (vencidosActivos && this.hasOverduePendingSchedule(transaccion));

        if (!coincideConFiltroRapidoFecha) {
          return false;
        }
      }

      if (
        filtros.pendientePago &&
        estadoTransaccion !== 'pendiente'
      ) {
        return false;
      }

      if (filtros.enviadas !== filtros.propios) {
        if (filtros.enviadas && transaccion.es_propietario) {
          return false;
        }

        if (filtros.propios && !transaccion.es_propietario) {
          return false;
        }
      }

      if (
        filtros.pendienteRegistro &&
        this.normalizeText(transaccion.nombre_estado_registro ?? '') !== 'pendiente'
      ) {
        return false;
      }

      if (fechaDesde || fechaHasta) {
        if (!this.matchesDateRange(fechaTransaccion, fechaDesde, fechaHasta)) {
          return false;
        }
      }

      if (estadoFiltro && estadoTransaccionFiltro !== estadoFiltro) {
        return false;
      }

      if (
        filtros.idMetodoPago !== null &&
        transaccion.id_metodo_pago !== filtros.idMetodoPago
      ) {
        return false;
      }

      if (
        filtros.idParticipante !== null &&
        !this.getParticipantesDetalleSafe(transaccion).some(
          (detalle) => detalle.id_participante === filtros.idParticipante,
        )
      ) {
        return false;
      }

      if (filtros.idCategoria !== null && transaccion.id_categoria !== filtros.idCategoria) {
        return false;
      }

      if (
        filtros.idSubcategoria !== null &&
        transaccion.id_subcategoria !== filtros.idSubcategoria
      ) {
        return false;
      }

      if (descripcionFiltro && !descripcionTransaccion.includes(descripcionFiltro)) {
        return false;
      }

      return true;
    }).sort((left, right) => this.compareTransacciones(left, right));
  }

  private compareTransacciones(
    left: TransaccionListado,
    right: TransaccionListado,
  ): number {
    const direction = this.listadoSortDirection === 'desc' ? -1 : 1;

    switch (this.listadoSortColumn) {
      case 'fecha':
        return (
          this.normalizeDateOnly(left.fecha).localeCompare(this.normalizeDateOnly(right.fecha)) *
          direction
        );
      case 'descripcion':
        return (
          this.getTransaccionTitle(left).localeCompare(this.getTransaccionTitle(right), 'es', {
            sensitivity: 'base',
          }) * direction
        );
      case 'monto':
        return ((left.monto ?? 0) - (right.monto ?? 0)) * direction;
      case 'intereses':
        return ((left.intereses ?? 0) - (right.intereses ?? 0)) * direction;
      case 'metodo':
        return (
          (left.nombre_forma_pago ?? '').localeCompare(right.nombre_forma_pago ?? '', 'es', {
            sensitivity: 'base',
          }) * direction
        );
      case 'pago':
        return (
          this.getEstadoDisplayLabel(left.nombre_estado).localeCompare(
            this.getEstadoDisplayLabel(right.nombre_estado),
            'es',
            { sensitivity: 'base' },
          ) * direction
        );
      case 'id':
      default:
        return (left.id_transaccion - right.id_transaccion) * direction;
    }
  }

  toggleListadoSort(column: ListadoSortColumn): void {
    if (this.listadoSortColumn === column) {
      this.listadoSortDirection = this.listadoSortDirection === 'desc' ? 'asc' : 'desc';
    } else {
      this.listadoSortColumn = column;
      this.listadoSortDirection = 'asc';
    }

    this.listadoCurrentPage = 1;
  }

  getListadoSortIndicator(column: ListadoSortColumn): 'asc' | 'desc' | null {
    return this.listadoSortColumn === column ? this.listadoSortDirection : null;
  }

  get paginatedFilteredTransacciones(): TransaccionListado[] {
    const filtered = this.filteredTransacciones;
    const currentPage = this.getListadoCurrentPage();
    const startIndex = (currentPage - 1) * this.listadoPageSize;

    return filtered.slice(startIndex, startIndex + this.listadoPageSize);
  }

  get isDetalleViewMode(): boolean {
    return this.viewMode === 'detalle';
  }

  get fechaTipoFiltro(): 'programada' | 'transaccion' {
    return (this.filtrosForm.getRawValue().fechaTipoFiltro as 'programada' | 'transaccion') ?? 'transaccion';
  }

  setFechaTipoFiltro(tipo: 'programada' | 'transaccion'): void {
    this.filtrosForm.patchValue({ fechaTipoFiltro: tipo });
  }

  get filteredDetalleTransacciones(): DetalleTransaccionListadoRow[] {
    return this.filteredDetalleTransaccionesCache;
  }

  private computeFilteredDetalleTransacciones(): DetalleTransaccionListadoRow[] {
    const filtros = this.filtrosForm.getRawValue();
    const estadoFiltro = this.getNormalizedEstadoFiltro(filtros.estado ?? '');
    const tipoTransaccionFiltro =
      (this.normalizeText(filtros.tipoTransaccion ?? '') as 'credito' | 'debito' | '') || null;
    const prioridadActiva = !!filtros.prioritarios;
    const vencidosActivos = !!filtros.vencidos;
    const todosDetalleActivo = !!filtros.todosDetalle;
    const fechaDesde = this.normalizeDateInputValue(filtros.fechaDesde ?? '');
    const fechaHasta = this.normalizeDateInputValue(filtros.fechaHasta ?? '');
    const descripcionFiltro = this.normalizeText(filtros.busquedaDescripcion ?? '');
    const idFiltroDetalle = (filtros.busquedaId ?? '').trim();

    return this.detalleTransaccionRowsCache
      .filter((row) => {
        const estadoDetalle = this.getNormalizedEstadoListado(row.detalle.nombre_estado ?? '');
        const estadoDetalleFiltro = this.getNormalizedEstadoFiltro(row.detalle.nombre_estado ?? '');
        const estadoCoincideFiltro = !!estadoFiltro && estadoDetalleFiltro === estadoFiltro;
        const fechaProgramada = this.normalizeDateOnly(row.detalle.fecha_programada);
        const fechaTransaccionDetalle = this.normalizeDateOnly(row.transaccion.fecha);
        const fechaFiltroBase =
          filtros.fechaTipoFiltro === 'transaccion' ? fechaTransaccionDetalle : fechaProgramada;
        const descripcionTransaccion = this.normalizeText(row.descripcion ?? '');

        if (!this.isEstadoVisibleEnListado(estadoDetalle) && !estadoCoincideFiltro) {
          return false;
        }

        if (todosDetalleActivo) {
          if (row.transaccion.cuotas_sin_intereses) {
            const scheduledDate = this.parseIsoDateOnly(row.detalle.fecha_programada);

            if (scheduledDate && scheduledDate > this.getDateOnlyValue(new Date())) {
              return false;
            }
          }
        } else if (prioridadActiva || vencidosActivos) {
          const coincideConFiltroRapidoFecha =
            (prioridadActiva && this.isDetallePrioritario(row.detalle)) ||
            (vencidosActivos && this.isDetalleVencido(row.detalle));

          if (!coincideConFiltroRapidoFecha) {
            return false;
          }
        }

        if (filtros.enviadas !== filtros.propios) {
          if (filtros.enviadas && row.transaccion.es_propietario) {
            return false;
          }

          if (filtros.propios && !row.transaccion.es_propietario) {
            return false;
          }
        }

        if (filtros.compartidos && row.detalle.es_titular) {
          return false;
        }

        if (!this.matchesDateRange(fechaFiltroBase, fechaDesde, fechaHasta)) {
          return false;
        }

        // Con "Todos" y "Vencidos" activos, un detalle vencido (p. ej. PAGO PARCIAL)
        // se muestra aunque no coincida con el filtro de Estado.
        const vencidoIncluidoEnTodos =
          todosDetalleActivo && vencidosActivos && this.isDetalleVencido(row.detalle);

        if (estadoFiltro && estadoDetalleFiltro !== estadoFiltro && !vencidoIncluidoEnTodos) {
          return false;
        }

        if (
          tipoTransaccionFiltro &&
          this.resolveTipoTransaccion(row.transaccion) !== tipoTransaccionFiltro
        ) {
          return false;
        }

        if (
          filtros.idParticipante !== null &&
          row.detalle.id_participante !== filtros.idParticipante
        ) {
          return false;
        }

        if (
          filtros.idMetodoPago !== null &&
          row.quickPayMetodoPagoId !== filtros.idMetodoPago
        ) {
          return false;
        }

        if (descripcionFiltro && !descripcionTransaccion.includes(descripcionFiltro)) {
          return false;
        }

        if (idFiltroDetalle && String(row.transaccion.id_transaccion) !== idFiltroDetalle) {
          return false;
        }

        return true;
      })
      .sort((left, right) => {
        if (this.quickPaySortColumn) {
          const direction = this.quickPaySortDirection === 'asc' ? 1 : -1;
          return this.compareQuickPayRowsByDate(left, right, this.quickPaySortColumn) * direction;
        }

        return this.compareDetalleRowsByFechaTransaccion(left, right);
      });
  }

  isDetalleVencido(detalle: ParticipanteDetalleListado): boolean {
    if (detalle.id_estado === ESTADO_TRANSACCION_ANULADA_ID) {
      return false;
    }

    const estadoNorm = this.normalizeText(detalle.nombre_estado ?? '');
    if (estadoNorm === 'pagado' || estadoNorm === 'pagada') {
      return false;
    }

    const hasPendingSaldo = Number(detalle.saldo_pendiente ?? 0) > 0;
    const isPendingStatus = estadoNorm === 'pendiente' || estadoNorm === 'pago parcial';

    if (!hasPendingSaldo && !isPendingStatus) {
      return false;
    }

    const scheduledDate = this.parseIsoDateOnly(detalle.fecha_programada);

    if (!scheduledDate) {
      return false;
    }

    return scheduledDate < this.getDateOnlyValue(new Date());
  }

  private isDetallePendienteEnPeriodoActual(detalle: ParticipanteDetalleListado): boolean {
    if (detalle.id_estado === ESTADO_TRANSACCION_ANULADA_ID) {
      return false;
    }

    const estadoNorm = this.normalizeText(detalle.nombre_estado ?? '');
    if (estadoNorm === 'pagado' || estadoNorm === 'pagada') {
      return false;
    }

    const hasPendingSaldo = Number(detalle.saldo_pendiente ?? 0) > 0;
    const isPendingStatus = estadoNorm === 'pendiente' || estadoNorm === 'pago parcial';

    if (!hasPendingSaldo && !isPendingStatus) {
      return false;
    }

    const scheduledDate = this.parseIsoDateOnly(detalle.fecha_programada);

    if (!scheduledDate) {
      return false;
    }

    const today = this.getDateOnlyValue(new Date());
    const finDeMesActual = this.getDateOnlyValue(new Date(today.getFullYear(), today.getMonth() + 1, 0));

    return scheduledDate <= finDeMesActual;
  }

  /** Cuota del modal de pago vencida: misma regla que el listado y Pago Rapido. */
  isPagoVencido(group: PagoDetalleForm): boolean {
    const detalle = this.editorDetallesOriginales.find(
      (item) => item.id === group.controls.id_detalle.value,
    );

    return Boolean(detalle && this.isDetalleVencido(detalle));
  }

  readonly isTransaccionVencida = (transaccion: TransaccionListado): boolean =>
    this.getParticipantesDetalleSafe(transaccion).some((detalle) =>
      this.isDetalleVencido(detalle),
    );

  get quickPayBulkSelectedRows(): DetalleTransaccionListadoRow[] {
    return this.quickPayBulkSelectedRowsCache;
  }

  get quickPayBulkSelectedCount(): number {
    return this.quickPayBulkSelectedCountCache;
  }

  get quickPayBulkSelectedMontoTotal(): number {
    return this.quickPayBulkSelectedMontoTotalCache;
  }

  get quickPayBulkSelectedMetodoPago(): string {
    return this.quickPayBulkSelectedMetodoPagoCache;
  }

  private resolveQuickPayBulkAccentPalette(): QuickPayAccentPalette {
    const selectedGroupIndex = this.quickPayDetalleMetodoGroupsCache.findIndex(
      (group) =>
        group.metodoPagoId === this.quickPayBulkSelectedMetodoPagoIdCache &&
        group.metodoPagoNombre === this.quickPayBulkSelectedMetodoPagoCache,
    );

    if (selectedGroupIndex >= 0) {
      return this.getQuickPayGroupAccentPalette(selectedGroupIndex);
    }

    return this.getQuickPayMethodAccentPalette(
      this.quickPayBulkSelectedMetodoPagoIdCache,
      this.quickPayBulkSelectedMetodoPagoCache,
    );
  }

  get canApplyQuickPayBulk(): boolean {
    return this.canApplyQuickPayBulkCache;
  }

  get quickPayFilteredSubtotalSummary(): QuickPaySubtotalSummary {
    return this.quickPayFilteredSubtotalSummaryCache;
  }

  get quickPayDetalleMetodoGroups(): QuickPayMetodoGroup[] {
    return this.quickPayDetalleMetodoGroupsCache;
  }

  get activeQuickPayFilterChips(): string[] {
    if (!this.isDetalleViewMode) return [];
    const f = this.filtrosForm.getRawValue();
    const chips: string[] = [];
    if (f.todosDetalle) chips.push('Todos');
    if (f.prioritarios) chips.push('Proximos 15 dias');
    if (f.vencidos) chips.push('Vencidos');
    if (f.hastaHoy) {
      chips.push(f.fechaTipoFiltro === 'transaccion' ? 'A la fecha (Transaccion)' : 'A la fecha (Programada)');
    }
    if (f.mesActual) {
      chips.push(f.fechaTipoFiltro === 'transaccion' ? 'Mes actual (Transaccion)' : 'Mes actual (Programada)');
    }
    if (f.enviadas) chips.push('Recibidos');
    if (f.propios) chips.push('Propios');
    if (f.compartidos) chips.push('Compartidos');
    if (f.estado) chips.push(String(f.estado));
    if (f.idParticipante !== null && f.idParticipante !== undefined) {
      const p = this.quickPayParticipantesFiltro.find((x) => x.id_participante === f.idParticipante);
      if (p) chips.push(p.nombre_participante);
    }
    return chips;
  }

  private buildQuickPayDetalleMetodoGroups(
    rows: DetalleTransaccionListadoRow[],
  ): QuickPayMetodoGroup[] {
    const groups = new Map<string, QuickPayMetodoGroup>();
    const idMetodoPagoFiltrado = this.filtrosForm.getRawValue().idMetodoPago;

    for (const row of rows) {
      const metodoPagoId = row.quickPayMetodoPagoId;
      const metodoPagoNombre = row.quickPayMetodoPagoNombre;
      const groupKey = row.quickPayGroupKey;
      const saldoPendiente = Number(row.detalle.saldo_pendiente ?? 0);
      const fechaProgramada = this.normalizeDateOnly(row.detalle.fecha_programada);
      const currentGroup = groups.get(groupKey);

      if (currentGroup) {
        currentGroup.rows.push(row);
        currentGroup.totalPendiente = this.roundMoneyValue(
          currentGroup.totalPendiente + saldoPendiente,
        );

        if (
          fechaProgramada &&
          (!currentGroup.oldestScheduledDate ||
            fechaProgramada < currentGroup.oldestScheduledDate)
        ) {
          currentGroup.oldestScheduledDate = fechaProgramada;
        }

        continue;
      }

      const expandedByFilter = idMetodoPagoFiltrado !== null;
      groups.set(groupKey, {
        key: groupKey,
        metodoPagoId,
        metodoPagoNombre,
        oldestScheduledDate: fechaProgramada,
        rows: [row],
        totalPendiente: this.roundMoneyValue(saldoPendiente),
        expanded: expandedByFilter || (this.quickPayMetodoGroupExpansionState[groupKey] ?? false),
        currentPage: 1,
        selectableCount: 0,
        selectedCount: 0,
        selectionDisabled: false,
        fullySelected: false,
        partiallySelected: false,
      });
    }

    return Array.from(groups.values()).sort((left, right) =>
      this.compareQuickPayMetodoGroups(left, right),
    );
  }

  private compareQuickPayRowsByDate(
    left: DetalleTransaccionListadoRow,
    right: DetalleTransaccionListadoRow,
    column: QuickPaySortColumn,
  ): number {
    const leftDate =
      column === 'fecha_transaccion'
        ? this.parseIsoDateOnly(left.transaccion.fecha)
        : this.parseIsoDateOnly(left.detalle.fecha_programada);
    const rightDate =
      column === 'fecha_transaccion'
        ? this.parseIsoDateOnly(right.transaccion.fecha)
        : this.parseIsoDateOnly(right.detalle.fecha_programada);

    if (leftDate && rightDate && leftDate.getTime() !== rightDate.getTime()) {
      return leftDate.getTime() - rightDate.getTime();
    }

    if (leftDate && !rightDate) return -1;
    if (!leftDate && rightDate) return 1;

    return left.detalle.id - right.detalle.id;
  }

  toggleQuickPaySort(column: QuickPaySortColumn): void {
    if (this.quickPaySortColumn === column) {
      this.quickPaySortDirection = this.quickPaySortDirection === 'asc' ? 'desc' : 'asc';
    } else {
      this.quickPaySortColumn = column;
      this.quickPaySortDirection = 'asc';
    }

    this.filteredDetalleTransaccionesCache = this.computeFilteredDetalleTransacciones();
    this.quickPayDetalleMetodoGroupsCache = this.buildQuickPayDetalleMetodoGroups(
      this.filteredDetalleTransaccionesCache,
    );
  }

  getQuickPaySortIndicator(column: QuickPaySortColumn): QuickPaySortDirection | null {
    return this.quickPaySortColumn === column ? this.quickPaySortDirection : null;
  }

  isQuickPayMetodoGroupExpanded(group: QuickPayMetodoGroup, index: number): boolean {
    return group.expanded;
  }

  toggleQuickPayMetodoGroup(group: QuickPayMetodoGroup, index: number): void {
    const nextExpanded = !group.expanded;

    for (const otherGroup of this.quickPayDetalleMetodoGroupsCache) {
      if (otherGroup === group) {
        continue;
      }

      otherGroup.expanded = false;
      this.quickPayMetodoGroupExpansionState[otherGroup.key] = false;
    }

    group.expanded = nextExpanded;
    this.quickPayMetodoGroupExpansionState[group.key] = nextExpanded;
  }

  readonly quickPayGroupPageSize = 10;

  getGroupPagedRows(group: QuickPayMetodoGroup): DetalleTransaccionListadoRow[] {
    const start = (group.currentPage - 1) * this.quickPayGroupPageSize;
    return group.rows.slice(start, start + this.quickPayGroupPageSize);
  }

  getGroupTotalPages(group: QuickPayMetodoGroup): number {
    return Math.max(1, Math.ceil(group.rows.length / this.quickPayGroupPageSize));
  }

  changeGroupPage(group: QuickPayMetodoGroup, delta: number): void {
    const next = group.currentPage + delta;
    const total = this.getGroupTotalPages(group);
    if (next >= 1 && next <= total) {
      group.currentPage = next;
    }
  }

  goToGroupPage(group: QuickPayMetodoGroup, page: number): void {
    const total = this.getGroupTotalPages(group);
    if (page >= 1 && page <= total) {
      group.currentPage = page;
    }
  }

  getGroupVisiblePages(group: QuickPayMetodoGroup): number[] {
    const total = this.getGroupTotalPages(group);
    const current = group.currentPage;
    const windowSize = 5;
    let start = Math.max(1, current - Math.floor(windowSize / 2));
    const end = Math.min(total, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }

  getQuickPayMetodoGroupSelectableCount(group: QuickPayMetodoGroup): number {
    return group.selectableCount;
  }

  getQuickPayMetodoGroupSelectedCount(group: QuickPayMetodoGroup): number {
    return group.selectedCount;
  }

  isQuickPayMetodoGroupSelectionDisabled(group: QuickPayMetodoGroup): boolean {
    return group.selectionDisabled;
  }

  isQuickPayMetodoGroupFullySelected(group: QuickPayMetodoGroup): boolean {
    return group.fullySelected;
  }

  isQuickPayMetodoGroupPartiallySelected(group: QuickPayMetodoGroup): boolean {
    return group.partiallySelected;
  }

  toggleQuickPayMetodoGroupSelection(group: QuickPayMetodoGroup, event?: Event): void {
    event?.stopPropagation();

    if (this.isQuickPayMetodoGroupSelectionDisabled(group)) {
      return;
    }

    const selectableRows = group.rows.filter((row) => !row.quickPaySelectionDisabled);
    const shouldSelectAll = !this.isQuickPayMetodoGroupFullySelected(group);

    selectableRows.forEach((row) => {
      if (shouldSelectAll) {
        this.selectedQuickPayDetalleIds.add(row.detalle.id);
        return;
      }

      this.selectedQuickPayDetalleIds.delete(row.detalle.id);
    });

    this.refreshQuickPaySelectionState();
  }

  getQuickPayMetodoGroupAccentColor(index: number): string {
    const accentPalette = ['#2f6fed', '#ea580c', '#ca8a04', '#0f766e', '#c2410c', '#be185d'];
    return accentPalette[index % accentPalette.length];
  }

  getQuickPayMetodoGroupSurfaceColor(index: number): string {
    const surfacePalette = ['#eaf1ff', '#fff1e8', '#fefce8', '#e8f7f4', '#fff1eb', '#fdebf4'];
    return surfacePalette[index % surfacePalette.length];
  }

  getQuickPayMetodoGroupTextColor(index: number): string {
    const textPalette = ['#1e3a8a', '#9a3412', '#854d0e', '#115e59', '#9a3412', '#9d174d'];
    return textPalette[index % textPalette.length];
  }

  private getQuickPayGroupAccentPalette(index: number): QuickPayAccentPalette {
    const borderPalette = ['#bfd4ff', '#ffd8bf', '#fde68a', '#bfe7df', '#fed7c8', '#f7cad9'];
    const surfacePalette = ['#eaf1ff', '#fff1e8', '#fefce8', '#e8f7f4', '#fff1eb', '#fdebf4'];
    const methodSurfacePalette = ['#dbeafe', '#ffedd5', '#fef9c3', '#ccfbf1', '#ffedd5', '#fce7f3'];
    const methodBorderPalette = ['#93c5fd', '#fdba74', '#fde047', '#5eead4', '#fdba74', '#f9a8d4'];
    const accent = this.getQuickPayMetodoGroupAccentColor(index);
    const text = this.getQuickPayMetodoGroupTextColor(index);

    return {
      accent,
      border: borderPalette[index % borderPalette.length],
      soft: surfacePalette[index % surfacePalette.length],
      glow: 'rgba(15, 23, 42, 0.08)',
      chipBorder: borderPalette[index % borderPalette.length],
      chipBg: 'rgba(255, 255, 255, 0.94)',
      chipColor: text,
      methodBorder: methodBorderPalette[index % methodBorderPalette.length],
      methodBg: methodSurfacePalette[index % methodSurfacePalette.length],
      methodColor: text,
    };
  }

  get pageEyebrow(): string {
    return this.isDetalleViewMode ? 'Resumen' : 'Transacciones';
  }

  get pageTitle(): string {
    return this.isDetalleViewMode ? 'Pago Rapido' : 'Todas las Transacciones';
  }

  get panelTitle(): string {
    return this.isDetalleViewMode ? 'Detalle de cuotas' : 'Transacciones';
  }

  get panelSubtitle(): string {
    return this.isDetalleViewMode ? 'Detalle programado para pago' : 'Todas las Transacciones';
  }

  get currentUserIdValue(): number {
    return getCurrentUserId();
  }

  get fechaDesdeCalendarioValue(): string {
    return this.normalizeDateInputValue(this.filtrosForm.controls.fechaDesde.value ?? '') ?? '';
  }

  get fechaHastaCalendarioValue(): string {
    return this.normalizeDateInputValue(this.filtrosForm.controls.fechaHasta.value ?? '') ?? '';
  }

  get fechaTransaccionCalendarioValue(): string {
    return this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ?? '';
  }

  get showCuotasSinInteresesOption(): boolean {
    return this.selectedFormaPago?.calcula_interes === true;
  }

  get shouldShowEntidadFinancieraNote(): boolean {
    return Boolean(this.transaccionForm.controls.entidad_financiera.value) && !this.isCashFormaPagoSelected;
  }

  get isEditingIncomeMode(): boolean {
    return Number(this.transaccionForm.controls.id_tipo_transaccion.value ?? 0) === 2;
  }

  get isEditingSharedExpenseMode(): boolean {
    return !this.isEditingIncomeMode && Boolean(this.usarParticipantesControl.value);
  }

  get isEditingSharedExpenseCuotasDesdeFechaProgramadaMode(): boolean {
    return this.isEditingSharedExpenseMode && Boolean(this.transaccionForm.controls.cuotas_sin_intereses.value);
  }

  /**
   * Cuotas fijas: se captura la cuota mensual y el monto total se calcula. Con pagos
   * aplicados el total ya no puede cambiar, asi que el reparto queda bloqueado.
   */
  get isCuotasFijasActive(): boolean {
    return (
      this.isEditingSharedExpenseMode &&
      Boolean(this.transaccionForm.controls.cuotas_fijas.value) &&
      !this.hasAppliedPagosInEditor &&
      !this.isVariablePaymentTransactionInEditor
    );
  }

  /** La transaccion es de cuotas fijas, aunque los pagos aplicados bloqueen el reparto. */
  get esCuotasFijasEnEditor(): boolean {
    return (
      this.isEditingSharedExpenseMode &&
      Boolean(this.transaccionForm.controls.cuotas_fijas.value) &&
      !this.isVariablePaymentTransactionInEditor
    );
  }

  get isEditingSharedExpenseTotalEditable(): boolean {
    return Boolean(
      this.isEditingSharedExpenseMode &&
        !this.isCuotasFijasActive &&
        !this.isEditingSharedExpenseCuotasDesdeFechaProgramadaMode &&
        !this.showZeroBalancePeriodGrouping &&
        (this.titularDetalleGroup?.controls.dividir_monto.value || this.isCuotasMixtasActive),
    );
  }

  get isSharedExpenseMontoTotalPending(): boolean {
    if (!this.isEditingSharedExpenseMode || this.isCuotasFijasActive) {
      return false;
    }

    return this.normalizeDecimalValue(Number(this.transaccionForm.controls.monto.value ?? 0)) <= 0;
  }

  get editingIncomeMontoHint(): string {
    const titularGroup = this.titularDetalleGroup;

    if (this.isEditingSharedExpenseMode) {
      return '';
    }

    if (!titularGroup || !this.isIncomeTitularGroup(titularGroup)) {
      return this.isImmediatePaymentSelectedForEdit
        ? ''
        : 'Este campo muestra el monto total acumulado de las cuotas.';
    }

    return this.isFixedCuotasMode(titularGroup)
      ? ''
      : 'El monto principal se toma como monto total y se distribuye automaticamente entre las cuotas.';
  }

  get editingMontoLabel(): string {
    if (this.isEditingSharedExpenseMode) {
      return 'Monto total';
    }

    return this.isEditingIncomeMode ? 'Monto' : 'Monto total';
  }

  get editModalTransactionKindLabel(): string {
    if (this.isEditingIncomeMode) {
      return 'Ingreso';
    }

    return this.usarParticipantesControl.value ? 'Compartido' : 'Individual';
  }

  get hasMultipleCuotasInEditor(): boolean {
    return this.participantesDetalleArray.controls.some(
      (group) => this.getGroupCuotasCount(group) > 1,
    );
  }

  get isVariablePaymentTransactionInEditor(): boolean {
    if (this.isEditingIncomeMode) {
      return false;
    }

    return (
      Number(this.selectedTransaccion?.id_tipo_cuota ?? 0) === TIPO_CUOTA_VARIABLE_ID ||
      this.hasLegacyZeroBalanceCuotasInEditor
    );
  }

  private get hasLegacyZeroBalanceCuotasInEditor(): boolean {
    return this.editorDetallesOriginales.some((detalle) =>
      this.isZeroBalancePlannedDetail(detalle),
    );
  }

  get hasZeroBalanceCuotasInEditor(): boolean {
    return this.isVariablePaymentTransactionInEditor;
  }

  get showZeroBalancePeriodGrouping(): boolean {
    return Boolean(
      this.isEditingSharedExpenseMode &&
      this.hasZeroBalanceCuotasInEditor &&
      this.usarParticipantesControl.value,
    );
  }

  get editModalCuotasKindLabel(): string {
    if (this.isVariablePaymentTransactionInEditor) {
      return 'Pago variable';
    }

    if (this.hasLegacyZeroBalanceCuotasInEditor) {
      return 'Saldos en 0.00';
    }

    if (this.hasMultipleCuotasInEditor) {
      return 'Edita por mes';
    }

    return this.usarParticipantesControl.value ? 'Con cuotas' : 'Cuota unica';
  }

  get participantsEditorTitle(): string {
    if (this.isEditingSharedExpenseMode) {
      return 'Participantes y cuotas';
    }

    if (this.hasMultipleCuotasInEditor || this.hasZeroBalanceCuotasInEditor) {
      return 'Cuotas';
    }

    return 'Detalle';
  }

  get participantsEditorHint(): string {
    if (this.isEditingSharedExpenseMode && this.isVariablePaymentTransactionInEditor) {
      return 'Esta transaccion esta marcada como pago variable. Configura las cuotas una sola vez y cambia el monto desde cada mes.';
    }

    if (this.isEditingSharedExpenseMode) {
      return 'El modal ya detecto que esta transaccion es compartida.';
    }

    if (this.hasZeroBalanceCuotasInEditor) {
      return 'Esta transaccion viene planificada en 0.00 y aqui puedes ajustar cada mes.';
    }

    if (this.hasMultipleCuotasInEditor) {
      return 'Edita las cuotas del titular sin abrir campos extra.';
    }

    return 'Abre el detalle solo si necesitas dividir cuotas o agregar participantes.';
  }

  get shouldShowCompactParticipantsLauncher(): boolean {
    return !Boolean(this.usarParticipantesControl.value);
  }

  get participantsLauncherLabel(): string {
    if (this.isEditingIncomeMode) {
      return 'Editar cuotas';
    }

    return 'Editar cuotas y participantes';
  }

  get dividirMontoLabel(): string {
    return this.isEditingSharedExpenseMode
      ? 'Dividir monto en cuotas/participantes'
      : 'Dividir monto en cuotas';
  }

  get isCuotasMixtasActive(): boolean {
    return Boolean(this.titularDetalleGroup?.controls.cuotas_mixtas.value);
  }

  canMarkPrimeraCuotaPagada(group: ParticipanteDetalleForm): boolean {
    if (!this.isCuotasMixtasActive || this.hasAppliedPagosInEditor) {
      return false;
    }

    const primeraCuota = this.getCuotasArray(group).at(0);

    return this.toCents(Number(primeraCuota?.controls.monto.value ?? 0)) > 0;
  }

  onCuotasMixtasChange(group: ParticipanteDetalleForm): void {
    const gruposObjetivo =
      this.isEditingSharedExpenseMode && group.controls.es_titular.value
        ? this.participantesDetalleArray.controls
        : [group];

    const cuotasMixtasActivado = Boolean(group.controls.cuotas_mixtas.value);

    if (cuotasMixtasActivado && this.isCuotasFijasActive) {
      this.transaccionForm.controls.cuotas_fijas.setValue(false, { emitEvent: false });
    }

    gruposObjetivo.forEach((targetGroup) => {
      targetGroup.controls.cuotas_mixtas.setValue(group.controls.cuotas_mixtas.value, {
        emitEvent: false,
      });
      targetGroup.controls.cuotas_mixtas.updateValueAndValidity({ emitEvent: false });

      if (cuotasMixtasActivado) {
        targetGroup.controls.dividir_monto.setValue(false, { emitEvent: false });
        targetGroup.controls.dividir_monto.updateValueAndValidity({ emitEvent: false });
        targetGroup.controls.modo_cuotas.setValue('fijas', { emitEvent: false });
        targetGroup.controls.modo_cuotas.updateValueAndValidity({ emitEvent: false });

        targetGroup.controls.monto.setValue(0, { emitEvent: false });
        targetGroup.controls.monto.updateValueAndValidity({ emitEvent: false });

        this.getCuotasArray(targetGroup).controls.forEach((cuotaGroup) => {
          cuotaGroup.controls.monto.setValue(0, { emitEvent: false });
          cuotaGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
        });
      }

      targetGroup.controls.primera_cuota_pagada.setValue(false, { emitEvent: false });
      targetGroup.controls.primera_cuota_pagada.updateValueAndValidity({ emitEvent: false });
    });
  }

  get currentUserProfileValue() {
    return loadUserProfile();
  }

  get isImmediatePaymentSelectedForEdit(): boolean {
    return this.selectedFormaPago?.tipo_producto?.pago_inmediato === true;
  }

  get currentUserDisplayName(): string {
    return `${
      this.currentUserProfileValue.fullName || this.currentUserProfileValue.username
    } (Tú)`;
  }

  get transaccionesPagadasCount(): number {
    return this.filteredTransacciones.filter(
      (item) => this.getNormalizedEstadoListado(item.nombre_estado) === 'pagado',
    ).length;
  }

  get transaccionesPagoParcialCount(): number {
    return 0;
  }

  get transaccionesPendientesCount(): number {
    return this.filteredTransacciones.filter(
      (item) => this.getNormalizedEstadoListado(item.nombre_estado) === 'pendiente',
    ).length;
  }

  get transaccionesPendientesRegistroCount(): number {
    return this.filteredTransacciones.filter(
      (item) => item.nombre_estado_registro === 'PENDIENTE',
    ).length;
  }

  getListadoCurrentPage(): number {
    const totalPages = this.getListadoTotalPages();
    const normalizedPage = Math.min(Math.max(1, this.listadoCurrentPage), totalPages);

    if (normalizedPage !== this.listadoCurrentPage) {
      this.listadoCurrentPage = normalizedPage;
    }

    return normalizedPage;
  }

  getListadoTotalPages(): number {
    return Math.max(1, Math.ceil(this.filteredTransacciones.length / this.listadoPageSize));
  }

  getListadoPageStart(): number {
    const totalTransacciones = this.filteredTransacciones.length;

    if (totalTransacciones === 0) {
      return 0;
    }

    return (this.getListadoCurrentPage() - 1) * this.listadoPageSize + 1;
  }

  getListadoPageEnd(): number {
    return Math.min(
      this.getListadoCurrentPage() * this.listadoPageSize,
      this.filteredTransacciones.length,
    );
  }

  changeListadoPage(delta: number): void {
    this.listadoCurrentPage = Math.min(
      this.getListadoTotalPages(),
      Math.max(1, this.getListadoCurrentPage() + delta),
    );
  }

  get isOnlyPagadoFilter(): boolean {
    const estado = this.filtrosForm.getRawValue().estado ?? '';
    return estado.trim().toUpperCase() === 'PAGADO';
  }

  get estadosTransaccionFiltro(): CatalogoEstadoTransaccion[] {
    return this.estadosTransaccion.filter((estado) =>
      this.isEstadoDisponibleEnFiltro(estado.nombre_estado),
    );
  }

  /** Estado mostrado en el encabezado del editor: sigue al estado calculado del formulario. */
  get editModalEstadoHeaderName(): string | null {
    const estadoId = this.transaccionForm.controls.id_estado.value;
    const estado = this.estadosTransaccion.find((item) => item.id_estado === estadoId);

    return estado?.nombre_estado ?? this.selectedTransaccion?.nombre_estado ?? null;
  }

  get estadosPagoEdicionDisponibles(): CatalogoEstadoTransaccion[] {
    const estadoActualId = this.transaccionForm.controls.id_estado.value;

    return this.estadosTransaccion.filter((estado) => {
      const nombreEstado = estado.nombre_estado.trim().toUpperCase();
      return (
        nombreEstado === 'PENDIENTE' ||
        nombreEstado === 'PAGADO' ||
        nombreEstado === 'ANULADO' ||
        nombreEstado === 'ANULADA' ||
        // PAGO PARCIAL solo se muestra cuando es el estado vigente de la
        // transaccion (cuotas pagadas y pendientes); no se elige manualmente.
        (nombreEstado === 'PAGO PARCIAL' && estado.id_estado === estadoActualId)
      );
    });
  }

  get usarParticipantesControl(): FormControl<boolean | null> {
    return this.transaccionForm.get('usar_participantes') as FormControl<boolean | null>;
  }

  get participantesDetalleArray(): FormArray<ParticipanteDetalleForm> {
    return this.transaccionForm.get('participantes_detalle') as FormArray<ParticipanteDetalleForm>;
  }

  get participantesDetalleControls(): ParticipanteDetalleForm[] {
    return this.participantesDetalleArray.controls;
  }

  getCuotasArray(group: ParticipanteDetalleForm): FormArray<CuotaMontoForm> {
    return group.controls.cuotas;
  }

  getProgramacionVisible(group: ParticipanteDetalleForm): boolean {
    return Number(group.controls.cantidad_cuotas.value ?? 1) > 1;
  }

  getFechaProgramadaDisplay(value: string | null | undefined): string {
    return value ? this.formatDateDisplayFromApi(value) : '';
  }

  isCuotaMontoReadonly(group: ParticipanteDetalleForm): boolean {
    if (this.isCuotasFijasActive) {
      return true;
    }

    if (this.isEditingSharedExpenseMode) {
      return this.isIncomeTitularGroup(group);
    }

    return this.isIncomeTitularGroup(group) || this.isFixedCuotasMode(group);
  }

  getEditorParticipanteMontoLabel(group: ParticipanteDetalleForm): string {
    if (this.isCuotasFijasActive) {
      return 'Parte de la cuota';
    }

    if (this.isCuotasMixtasActive) {
      return 'Monto Cuota';
    }

    return this.isFixedCuotasMode(group)
      ? 'Monto por cuota'
      : 'Monto total a dividir';
  }

  getEditorParticipanteMontoHint(group: ParticipanteDetalleForm): string {
    return this.isFixedCuotasMode(group)
      ? ''
      : this.isEditingIncomeMode
        ? 'Este monto total se dividira automaticamente entre las cuotas.'
        : '';
  }

  canGroupUseZeroCuotas(group: ParticipanteDetalleForm): boolean {
    const montoBase = this.normalizeDecimalValue(Number(group.controls.monto.value ?? 0));
    const montoBloqueado = this.getLockedGroupMontoTarget(group);

    return Boolean(
      this.isEditingSharedExpenseMode &&
      group.controls.es_titular.value &&
      !this.isFixedCuotasMode(group) &&
      this.toCents(Math.max(montoBloqueado, montoBase)) === 0,
    );
  }

  canRemoveTitularCuota(group: ParticipanteDetalleForm): boolean {
    return Boolean(
      this.isEditingSharedExpenseMode &&
      group.controls.es_titular.value &&
      !this.hasAppliedPagosInEditor &&
      this.getCuotasArray(group).length > 0,
    );
  }

  shouldShowTitularSection(group: ParticipanteDetalleForm): boolean {
    return !group.controls.es_titular.value || !this.titularSectionDismissed;
  }

  getModoCuotasLabel(group: ParticipanteDetalleForm): string {
    if (this.isCuotasMixtasActive) {
      return 'Cuotas mixtas';
    }

    return (
      this.modosCuotas.find((modo) => modo.value === group.controls.modo_cuotas.value)?.label ??
      'Variables / divididas'
    );
  }

  getEditorParticipanteMontoTotal(group: ParticipanteDetalleForm): number {
    return this.getGroupMontoTarget(group);
  }

  private getEditorParticipanteMontoValidators(esTitular: boolean): ValidatorFn[] {
    const minimumAmount =
      !esTitular && this.isEditingSharedExpenseMode && this.hasZeroBalanceCuotasInEditor
        ? 0
        : (esTitular ? 0 : 0.01);

    return [
      Validators.required,
      Validators.min(minimumAmount),
      this.maxTwoDecimalsValidator(),
    ];
  }

  shouldStartCuotasExpanded(group: ParticipanteDetalleForm): boolean {
    return this.hasZeroBalanceCuotasInEditor || !this.isCuotasTotalValid(group);
  }

  private cuotasAccordionOpenState = new WeakMap<ParticipanteDetalleForm, boolean>();

  // Ultimo participante confirmado en cada fila: permite distinguir un cambio de
  // participante (se conserva monto y cuotas) de la primera seleccion en una fila nueva.
  private participanteSeleccionPrevia = new WeakMap<ParticipanteDetalleForm, number | null>();

  isCuotasAccordionOpen(group: ParticipanteDetalleForm): boolean {
    if (this.shouldStartCuotasExpanded(group)) {
      return true;
    }
    return this.cuotasAccordionOpenState.get(group) ?? true;
  }

  onCuotasSummaryClick(event: Event, group: ParticipanteDetalleForm): void {
    // We own open/closed entirely via cuotasAccordionOpenState. Letting the browser's
    // native <details> toggle also run races with shouldStartCuotasExpanded: if that
    // forced the panel open (or a blur just before this click changed it), the native
    // toggle then immediately flips it back, so the first click looks like a no-op.
    // Preventing the default action makes this click the only thing that flips it.
    event.preventDefault();

    if (this.shouldStartCuotasExpanded(group)) {
      this.cuotasAccordionOpenState.set(group, true);
      return;
    }

    const currentlyOpen = this.cuotasAccordionOpenState.get(group) ?? true;
    this.cuotasAccordionOpenState.set(group, !currentlyOpen);
  }

  get zeroBalanceConfigGroup(): ParticipanteDetalleForm | null {
    return this.titularDetalleGroup ?? this.getZeroBalanceParticipantGroups()[0] ?? null;
  }

  get shouldShowZeroBalanceGeneralDaySelector(): boolean {
    return (
      this.getZeroBalanceGeneralTipoProgramacion() === 'dia_mes' &&
      this.getZeroBalanceGeneralCuotasCount() > 1
    );
  }

  get canAddZeroBalanceGeneralCuota(): boolean {
    return (
      !this.isCashFormaPagoSelected &&
      this.isVariablePaymentTransactionInEditor &&
      this.getZeroBalanceParticipantGroups().length > 0
    );
  }

  getZeroBalanceParticipantGroups(): ParticipanteDetalleForm[] {
    return this.participantesDetalleArray.controls.filter((group) =>
      this.shouldShowTitularSection(group),
    );
  }

  getZeroBalancePeriodIndexes(): number[] {
    const maxCuotas = this.getZeroBalanceParticipantGroups().reduce(
      (max, group) => Math.max(max, this.getCuotasArray(group).length),
      0,
    );

    return Array.from({ length: maxCuotas }, (_value, index) => index);
  }

  getZeroBalanceGeneralCuotasCount(): number {
    return this.getZeroBalancePeriodIndexes().length;
  }

  private zeroBalancePeriodHasValue(periodIndex: number): boolean {
    return (
      this.toCents(this.getZeroBalancePeriodTotal(periodIndex)) > 0 ||
      this.getZeroBalanceGroupsForPeriod(periodIndex).some((group) =>
        this.isCuotaBloqueadaEnEditor(group, periodIndex),
      )
    );
  }

  private zeroBalancePeriodIsFullyPaid(periodIndex: number): boolean {
    const groups = this.getZeroBalanceGroupsForPeriod(periodIndex);

    return (
      groups.length > 0 &&
      groups.every((group) => this.isCuotaBloqueadaEnEditor(group, periodIndex))
    );
  }

  /**
   * Periodo (cuota) cuya fecha programada cae en el mes actual. Si ninguno cae en el
   * mes actual, se toma el primer periodo no pagado a partir de este mes. En pagos
   * variables este periodo siempre se muestra por defecto, aunque su monto sea 0 o
   * ya este pagado.
   */
  getZeroBalanceCurrentPeriodIndex(): number | null {
    const mesActual = this.getCentroamericaTodayIso().slice(0, 7);
    const periodos = this.getZeroBalancePeriodIndexes();

    const periodoMesActual = periodos.find(
      (periodIndex) => this.getZeroBalancePeriodDateIso(periodIndex)?.slice(0, 7) === mesActual,
    );

    if (periodoMesActual !== undefined) {
      return periodoMesActual;
    }

    return (
      periodos.find((periodIndex) => {
        const mesPeriodo = this.getZeroBalancePeriodDateIso(periodIndex)?.slice(0, 7);
        return (
          Boolean(mesPeriodo && mesPeriodo > mesActual) &&
          !this.zeroBalancePeriodIsFullyPaid(periodIndex)
        );
      }) ?? null
    );
  }

  getZeroBalancePeriodsWithValue(): number[] {
    const periodoActual = this.getZeroBalanceCurrentPeriodIndex();

    return this.getZeroBalancePeriodIndexes().filter(
      (periodIndex) =>
        periodIndex === periodoActual ||
        (this.zeroBalancePeriodHasValue(periodIndex) &&
          !this.zeroBalancePeriodIsFullyPaid(periodIndex) &&
          !this.isFechaDeMesFuturo(this.getZeroBalancePeriodDateIso(periodIndex))),
    );
  }

  /** Meses posteriores al actual sin pagar (con o sin monto) y periodos aun en 0.00. */
  getZeroBalanceFuturePeriods(): number[] {
    const periodoActual = this.getZeroBalanceCurrentPeriodIndex();

    return this.getZeroBalancePeriodIndexes().filter(
      (periodIndex) =>
        periodIndex !== periodoActual &&
        (!this.zeroBalancePeriodHasValue(periodIndex) ||
          (!this.zeroBalancePeriodIsFullyPaid(periodIndex) &&
            this.isFechaDeMesFuturo(this.getZeroBalancePeriodDateIso(periodIndex)))),
    );
  }

  private isFechaDeMesFuturo(fechaIso: string | null | undefined): boolean {
    return Boolean(
      fechaIso && fechaIso.slice(0, 7) > this.getCentroamericaTodayIso().slice(0, 7),
    );
  }

  getZeroBalancePaidPeriods(): number[] {
    const periodoActual = this.getZeroBalanceCurrentPeriodIndex();

    return this.getZeroBalancePeriodIndexes().filter(
      (periodIndex) =>
        periodIndex !== periodoActual && this.zeroBalancePeriodIsFullyPaid(periodIndex),
    );
  }

  toggleZeroBalanceFuturePeriods(): void {
    this.zeroBalanceFuturePeriodsExpanded = !this.zeroBalanceFuturePeriodsExpanded;
  }

  toggleZeroBalancePaidPeriods(): void {
    this.zeroBalancePaidPeriodsExpanded = !this.zeroBalancePaidPeriodsExpanded;
  }

  getZeroBalanceGeneralTipoProgramacion(): ProgramacionCuotaTipo {
    return this.zeroBalanceConfigGroup?.controls.tipo_programacion.value ?? 'ninguna';
  }

  getZeroBalanceGeneralDiaProgramado(): number | null {
    return this.zeroBalanceConfigGroup?.controls.dia_programado.value ?? null;
  }

  getZeroBalanceGroupsForPeriod(periodIndex: number): ParticipanteDetalleForm[] {
    return this.getZeroBalanceParticipantGroups().filter(
      (group) => this.getCuotasArray(group).length > periodIndex,
    );
  }

  getZeroBalancePeriodTotal(periodIndex: number): number {
    return this.centsToAmount(
      this.getZeroBalanceGroupsForPeriod(periodIndex).reduce((sum, group) => {
        const cuotaGroup = this.getCuotasArray(group).at(periodIndex);

        if (!cuotaGroup) {
          return sum;
        }

        return sum + this.toCents(this.getCuotaMontoForPayload(group, cuotaGroup, periodIndex));
      }, 0),
    );
  }

  canEditZeroBalancePeriodTotal(periodIndex: number): boolean {
    return this.getZeroBalanceGroupsForPeriod(periodIndex).some(
      (group) => !this.isCuotaBloqueadaEnEditor(group, periodIndex),
    );
  }

  getZeroBalancePeriodTitle(periodIndex: number): string {
    const isoDate = this.getZeroBalancePeriodDateIso(periodIndex);

    if (!isoDate) {
      return `Mes ${periodIndex + 1}`;
    }

    const formatted = this.monthYearFormatter.format(this.parseIsoDate(isoDate));
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }

  getZeroBalancePeriodDateLabel(periodIndex: number): string {
    return this.getFechaProgramadaDisplay(this.getZeroBalancePeriodDateIso(periodIndex));
  }

  getZeroBalanceParticipantLabel(group: ParticipanteDetalleForm): string {
    return group.controls.es_titular.value
      ? (group.controls.nombre_mostrado.value || this.currentUserDisplayName)
      : (group.controls.nombre_mostrado.value || 'Participante por definir');
  }

  getZeroBalancePeriodParticipantMonto(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): number {
    const cuotaGroup = this.getCuotasArray(group).at(periodIndex);
    return this.normalizeDecimalValue(Number(cuotaGroup?.controls.monto.value ?? 0));
  }

  getZeroBalancePeriodParticipantPercentage(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): number {
    return this.ensureZeroBalancePeriodPercentages(group)[periodIndex] ?? 0;
  }

  canEditZeroBalancePeriodParticipantMonto(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): boolean {
    return this.canEditParticipanteMonto(group) && !this.isCuotaBloqueadaEnEditor(group, periodIndex);
  }

  getZeroBalancePeriodParticipantStatus(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): 'pagada' | 'parcial' | 'pendiente' {
    if (!this.isCuotaBloqueadaEnEditor(group, periodIndex)) {
      return 'pendiente';
    }

    const detalle = this.getCuotaDetalleEditor(group, periodIndex);

    if (detalle && this.toCents(Number(detalle.saldo_pendiente ?? 0)) > 0) {
      return 'parcial';
    }

    return 'pagada';
  }

  getZeroBalancePeriodParticipantStatusLabel(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): string {
    switch (this.getZeroBalancePeriodParticipantStatus(group, periodIndex)) {
      case 'pagada':
        return 'Pagada';
      case 'parcial':
        return 'Pago parcial';
      default:
        return 'Pendiente';
    }
  }

  getZeroBalancePeriodParticipantStatusClass(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): string {
    switch (this.getZeroBalancePeriodParticipantStatus(group, periodIndex)) {
      case 'pagada':
        return 'status-pill-completado';
      case 'parcial':
        return 'status-pill-parcial';
      default:
        return 'status-pill-pendiente';
    }
  }

  onZeroBalanceGeneralCuotasInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    if (!rawValue.trim()) {
      return;
    }

    const normalizedValue = Math.trunc(Number(rawValue));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    this.applyZeroBalanceGeneralCuotasCount(normalizedValue);
    this.cdr.detectChanges();
  }

  normalizeZeroBalanceGeneralCuotasInput(): void {
    this.applyZeroBalanceGeneralCuotasCount(this.getZeroBalanceGeneralCuotasCount());
  }

  onZeroBalanceGeneralTipoProgramacionChange(event: Event): void {
    const value = (event.target as HTMLSelectElement | null)?.value;
    const tipoProgramacion: ProgramacionCuotaTipo =
      value === 'dia_mes' || value === 'quincenal' || value === 'fin_mes' || value === 'ninguna'
        ? value
        : 'ninguna';

    this.applyZeroBalanceGeneralProgramacionConfig(
      tipoProgramacion,
      this.getZeroBalanceGeneralDiaProgramado(),
    );
  }

  onZeroBalanceGeneralDiaProgramadoChange(event: Event): void {
    const value = Number((event.target as HTMLSelectElement | null)?.value ?? null);
    const diaProgramado = Number.isNaN(value)
      ? this.getDefaultDiaProgramado()
      : this.normalizeDiaProgramado(value);

    this.applyZeroBalanceGeneralProgramacionConfig(
      this.getZeroBalanceGeneralTipoProgramacion(),
      diaProgramado,
    );
  }

  /**
   * Solo pagos variables: amplia el plazo agregando una cuota en 0.00 al final para
   * todos los participantes, sin recalcular montos ni fechas de las cuotas existentes.
   * Asi no hace falta crear otra transaccion cuando solo se extiende el tiempo.
   */
  async addZeroBalanceGeneralCuota(): Promise<void> {
    if (!this.canAddZeroBalanceGeneralCuota) {
      return;
    }

    const cuotasActuales = this.getZeroBalanceGeneralCuotasCount();
    const patron = this.resolveVariableCuotasPatron();
    const cantidad = await this.alerts.promptInteger(
      'Agregar cuotas',
      `La transaccion tiene ${cuotasActuales} ${cuotasActuales === 1 ? 'cuota' : 'cuotas'}. ` +
        `Las nuevas se crean en 0.00 y siguen el patron: ${this.describeVariableCuotasPatron(patron)}.`,
      {
        min: 1,
        max: VARIABLE_CUOTAS_MAX_AGREGAR,
        defaultValue: 1,
        inputLabel: 'Cantidad de cuotas a agregar',
        confirmButtonText: 'Agregar',
      },
    );

    if (!cantidad || !this.editModalOpen || !this.canAddZeroBalanceGeneralCuota) {
      return;
    }

    this.appendVariableCuotasEnCero(cantidad, patron);
  }

  /**
   * Cuotas de la unica persona de un gasto fijo (el titular solo, o un participante sin
   * parte del titular). Vacio si no aplica: efectivo, pago variable, ingreso, anulada o varias personas.
   */
  private getCuotasFijasDePersonaUnica(): ParticipanteDetalleListado[] {
    const transaccion = this.selectedTransaccion;

    if (
      !transaccion?.es_propietario ||
      transaccion.id_estado === ESTADO_TRANSACCION_ANULADA_ID ||
      this.isCashFormaPagoSelected ||
      this.isEditingIncomeMode ||
      this.isVariablePaymentTransactionInEditor
    ) {
      return [];
    }

    // La cuota en 0.00 que queda al titular sin participacion no cuenta como persona.
    const cuotas = this.editorDetallesOriginales.filter(
      (detalle) =>
        detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID && this.toCents(detalle.monto) > 0,
    );

    return new Set(cuotas.map((detalle) => detalle.id_participante)).size === 1 ? cuotas : [];
  }

  get canAmpliarCuotasFijas(): boolean {
    return this.getCuotasFijasDePersonaUnica().length > 0;
  }

  private hasCambiosSinGuardarEnEditor(cuotas: ParticipanteDetalleListado[]): boolean {
    const group = this.participantesDetalleArray.controls.find(
      (item) => item.controls.id_participante.value === cuotas[0]?.id_participante,
    );

    return (
      this.transaccionForm.dirty ||
      this.participantesDetalleArray.dirty ||
      Boolean(group && this.getCuotasArray(group).length !== cuotas.length)
    );
  }

  /** Cuotas guardadas de un participante que pueden pasar al titular (pagadas o no). */
  private getCuotasParaPasarAlTitular(
    group: ParticipanteDetalleForm,
  ): ParticipanteDetalleListado[] {
    if (
      group.controls.es_titular.value ||
      !this.isEditingSharedExpenseMode ||
      this.isVariablePaymentTransactionInEditor ||
      this.selectedTransaccion?.id_estado === ESTADO_TRANSACCION_ANULADA_ID
    ) {
      return [];
    }

    return this.editorDetallesOriginales
      .filter(
        (detalle) =>
          detalle.id_participante === group.controls.id_participante.value &&
          detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID,
      )
      .sort((left, right) => left.numero_cuota - right.numero_cuota || left.id - right.id);
  }

  canPasarAlTitular(group: ParticipanteDetalleForm): boolean {
    return this.getCuotasParaPasarAlTitular(group).length > 0;
  }

  /**
   * Pasa cuotas de un participante al titular. Se guarda de inmediato en el API, que
   * conserva cada registro y solo cambia la persona.
   */
  async pasarAlTitular(group: ParticipanteDetalleForm): Promise<void> {
    const cuotas = this.getCuotasParaPasarAlTitular(group);
    const idTransaccion = this.editingTransaccionId;

    if (cuotas.length === 0 || idTransaccion === null || this.saving) {
      return;
    }

    const participantesGuardados = new Set(
      this.editorDetallesOriginales
        .filter((detalle) => !detalle.es_titular)
        .map((detalle) => detalle.id_participante),
    );

    if (
      this.hasCambiosSinGuardarEnEditor(cuotas) ||
      this.getAdditionalParticipants().length !== participantesGuardados.size
    ) {
      await this.alerts.warning(
        'Cambios sin guardar',
        'Guarda primero los cambios de la transaccion y luego pasa los pagos al titular.',
      );
      return;
    }

    const nombre = group.controls.nombre_mostrado.value || 'el participante';
    const describir = (cuota: ParticipanteDetalleListado): string =>
      `Cuota ${cuota.numero_cuota} - ` +
      `${this.getFechaProgramadaDisplay(cuota.fecha_programada) || 'sin fecha'} - ` +
      `$${Number(cuota.monto).toFixed(2)} (${this.getEstadoDisplayLabel(cuota.nombre_estado)})`;
    const aviso =
      'Se conservan monto, fechas, pagos y referencia; solo cambia la persona. ' +
      'Se guarda de inmediato.';
    let ids: number[] | null;

    if (cuotas.length === 1) {
      const confirmado = await this.alerts.confirm(
        'Pasar al titular',
        `${nombre}: ${describir(cuotas[0])}. ${aviso}`,
        'Pasar al titular',
        { confirmButtonColor: '#2563eb' },
      );
      ids = confirmado ? [cuotas[0].id] : null;
    } else {
      ids = await this.alerts.promptSeleccion(
        'Pasar al titular',
        `Elige las cuotas de ${nombre} que pasan al titular. ${aviso}`,
        cuotas.map((cuota) => ({ id: cuota.id, label: describir(cuota) })),
        'Pasar al titular',
      );
    }

    if (!ids || !this.editModalOpen || this.editingTransaccionId !== idTransaccion) {
      return;
    }

    this.saving = true;
    this.cdr.detectChanges();

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${idTransaccion}/pasar-al-titular`,
            { ids_detalle: ids },
            { params: { id_usuario: this.currentUserIdValue } },
          )
          .pipe(timeout(10000)),
      );
      await this.loadTransacciones();

      const actualizada = this.transacciones.find(
        (item) => item.id_transaccion === idTransaccion,
      );

      if (actualizada) {
        this.loadTransaccionIntoEditor(actualizada, false);
      } else {
        this.closeEditModal();
      }

      await this.alerts.success(
        'Pagos pasados al titular',
        ids.length === 1
          ? 'Se paso 1 cuota al titular.'
          : `Se pasaron ${ids.length} cuotas al titular.`,
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error, 'No se pudieron pasar las cuotas.');
      await this.alerts.error('No se pudo guardar', this.errorMessage);
    } finally {
      this.saving = false;
      this.cdr.detectChanges();
    }
  }

  /**
   * Pagos fijos de una sola persona: agrega meses con el mismo monto de la ultima cuota.
   * Se guarda de inmediato en el API, que solo anade cuotas al final; el guardado normal
   * del editor repartiria el monto total entre todas las cuotas.
   */
  async ampliarCuotasFijas(): Promise<void> {
    const cuotas = this.getCuotasFijasDePersonaUnica();
    const idTransaccion = this.editingTransaccionId;

    if (cuotas.length === 0 || idTransaccion === null || this.saving) {
      return;
    }

    if (this.hasCambiosSinGuardarEnEditor(cuotas)) {
      await this.alerts.warning(
        'Cambios sin guardar',
        'Guarda primero los cambios de la transaccion y luego agrega las cuotas.',
      );
      return;
    }

    const fechas = Array.from(
      new Set(
        cuotas.map((cuota) => this.normalizeDateOnly(cuota.fecha_programada)).filter(Boolean),
      ),
    ).sort();
    const ultimaFecha = fechas[fechas.length - 1] ?? null;
    // Un pago parcial divide la cuota y deja el saldo con la misma fecha: juntas son el
    // valor original. De las pagadas cuenta lo pagado, porque los pagos parciales antiguos
    // conservan el monto completo en la primera parte.
    const getMontoCentavos = (cuota: ParticipanteDetalleListado): number => {
      const pagado = this.toCents(cuota.monto_pagado);
      const esPagada = this.getNormalizedEstadoListado(cuota.nombre_estado ?? '') === 'pagado';
      return esPagada && pagado > 0 ? pagado : this.toCents(cuota.monto);
    };
    const monto = ultimaFecha
      ? cuotas
          .filter((cuota) => this.normalizeDateOnly(cuota.fecha_programada) === ultimaFecha)
          .reduce((sum, cuota) => sum + getMontoCentavos(cuota), 0) / 100
      : Math.max(...cuotas.map((cuota) => Number(cuota.monto)));
    const patron = this.getPatronGuardado(cuotas) ?? this.inferPatronDesdeFechas(fechas);
    const primeraFecha = this.getNextFechaPorPatron(ultimaFecha, patron);

    const cantidad = await this.alerts.promptInteger(
      'Agregar cuotas',
      `Cada cuota nueva sera de $${monto.toFixed(2)}, ` +
        `${this.describeVariableCuotasPatron(patron)}, desde el ` +
        `${this.getFechaProgramadaDisplay(primeraFecha)}. El monto total aumentara y las ` +
        'cuotas actuales no cambian. Se guarda al presionar Agregar.',
      {
        min: 1,
        max: VARIABLE_CUOTAS_MAX_AGREGAR,
        defaultValue: 1,
        inputLabel: 'Cantidad de cuotas a agregar',
        confirmButtonText: 'Agregar',
      },
    );

    if (!cantidad || !this.editModalOpen || this.editingTransaccionId !== idTransaccion) {
      return;
    }

    const cuotasNuevas: CuotaPayload[] = [];
    let fechaAnterior: string | null = ultimaFecha;

    for (let i = 0; i < cantidad; i += 1) {
      fechaAnterior = this.getNextFechaPorPatron(fechaAnterior, patron);
      cuotasNuevas.push({ monto, fecha_programada: fechaAnterior });
    }

    this.saving = true;
    this.cdr.detectChanges();

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${idTransaccion}/ampliar-cuotas`,
            { cuotas: cuotasNuevas, ...aPeriodicidad(patron.tipo, patron.dia) },
            { params: { id_usuario: this.currentUserIdValue } },
          )
          .pipe(timeout(10000)),
      );
      await this.loadTransacciones();

      // El nuevo estado puede dejarla fuera de los filtros: se recarga el editor siempre.
      const actualizada = this.transacciones.find(
        (item) => item.id_transaccion === idTransaccion,
      );

      if (actualizada) {
        this.loadTransaccionIntoEditor(actualizada, false);
      } else {
        this.closeEditModal();
      }

      await this.alerts.success(
        'Cuotas agregadas',
        cantidad === 1 ? 'Se agrego 1 cuota.' : `Se agregaron ${cantidad} cuotas.`,
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error, 'No se pudieron agregar las cuotas.');
      await this.alerts.error('No se pudo guardar', this.errorMessage);
    } finally {
      this.saving = false;
      this.cdr.detectChanges();
    }
  }

  /**
   * Cuotas que se renovarian: las de quienes pagan. En pagos fijos se descarta la cuota
   * en 0.00 que queda al titular sin participacion.
   */
  private getCuotasRenovables(transaccion: TransaccionListado): ParticipanteDetalleListado[] {
    const activas = this.getParticipantesDetalleSafe(transaccion).filter(
      (detalle) => detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID,
    );

    if (Number(transaccion.id_tipo_cuota) === TIPO_CUOTA_VARIABLE_ID) {
      return activas;
    }

    const conMonto = new Set(
      activas
        .filter((detalle) => this.toCents(detalle.monto) > 0)
        .map((detalle) => detalle.id_participante),
    );
    return activas.filter((detalle) => conMonto.has(detalle.id_participante));
  }

  /** Gasto propio en estado PAGADO y con todas las cuotas de todos pagadas: se le pueden crear cuotas nuevas desde 1. No aplica en efectivo. */
  canRenovarCuotas(transaccion: TransaccionListado | null): boolean {
    if (
      !transaccion?.es_propietario ||
      this.normalizeText(transaccion.nombre_forma_pago ?? '') === 'efectivo' ||
      this.getNormalizedEstadoListado(transaccion.nombre_estado) !== 'pagado' ||
      this.isCreditoTransaccion(transaccion)
    ) {
      return false;
    }

    const cuotas = this.getCuotasRenovables(transaccion);

    return (
      cuotas.some((detalle) => this.toCents(detalle.monto) > 0) &&
      cuotas.every(
        (detalle) =>
          this.toCents(detalle.saldo_pendiente) <= 0 &&
          this.getNormalizedEstadoListado(detalle.nombre_estado ?? '') === 'pagado',
      )
    );
  }

  /** Pagada por completo y con aviso sin leer: falta finalizar o crear mas cuotas. */
  tieneAccionPendiente(transaccion: TransaccionListado): boolean {
    return (
      this.accionesPendientes.has(transaccion.id_transaccion) &&
      this.canRenovarCuotas(transaccion)
    );
  }

  private async loadAccionesPendientes(): Promise<void> {
    const pendientes = new Map<number, number[]>();

    try {
      for (const item of await this.notificacionesService.loadAccionesPendientes()) {
        pendientes.set(item.id_transaccion, [
          ...(pendientes.get(item.id_transaccion) ?? []),
          item.id_notificacion,
        ]);
      }
    } catch (error) {
      console.error('No se pudieron cargar las acciones pendientes', error);
      return;
    }

    this.accionesPendientes = pendientes;
    this.cdr.detectChanges();
  }

  /** El titular ya decidio: marca sus avisos como leidos y quita el resaltado. */
  private async resolverAccionPendiente(idTransaccion: number): Promise<void> {
    const avisos = this.accionesPendientes.get(idTransaccion) ?? [];

    try {
      await Promise.all(avisos.map((id) => this.notificacionesService.markAsRead(id)));
      this.accionesPendientes.delete(idTransaccion);
    } catch (error) {
      console.error('No se pudo marcar el aviso como leido', error);
    }

    this.cdr.detectChanges();
  }

  async openDetailDesdeListado(transaccion: TransaccionListado, event?: Event): Promise<void> {
    const accionPendiente = this.tieneAccionPendiente(transaccion);
    this.openDetailModal(transaccion, event);

    if (!accionPendiente) {
      return;
    }

    const decision = await this.alerts.choose(
      'Transaccion pagada',
      'Todas las cuotas estan pagadas. Puedes finalizarla o crear mas cuotas.',
      'Crear mas cuotas',
      'Finalizar',
      { cancelButtonText: 'Decidir despues' },
    );

    if (decision === 'deny') {
      await this.resolverAccionPendiente(transaccion.id_transaccion);
      this.closeDetailModal();
      this.cdr.detectChanges();
    } else if (decision === 'confirm') {
      await this.renovarDesdeDetalle();
    }
  }

  /** Tras pagar la ultima cuota: finalizar (como siempre) o crear mas cuotas. */
  private async ofrecerRenovacion(
    transaccion: TransaccionListado,
    mensajePago: string,
    titulo = 'Pago aplicado',
  ): Promise<boolean> {
    const crear = await this.alerts.confirm(
      titulo,
      `${mensajePago} Era la ultima cuota pendiente. Puedes finalizar la transaccion o ` +
        'crear mas cuotas desde la 1 con el mismo ID; lo pagado se guarda en su historial.',
      'Crear mas cuotas',
      { cancelButtonText: 'Finalizar', confirmButtonColor: '#2563eb', icon: 'success' },
    );

    return crear ? this.renovarCuotas(transaccion) : false;
  }

  /** Pide los datos y crea las cuotas nuevas. Retorna true si se renovo. */
  private async renovarCuotas(transaccion: TransaccionListado): Promise<boolean> {
    const cuotas = this.getCuotasRenovables(transaccion);
    const esVariable = Number(transaccion.id_tipo_cuota) === TIPO_CUOTA_VARIABLE_ID;
    const getFechas = (items: ParticipanteDetalleListado[]): string[] =>
      Array.from(
        new Set(
          items.map((item) => this.normalizeDateOnly(item.fecha_programada)).filter(Boolean),
        ),
      ).sort();
    const fechas = getFechas(cuotas);
    const ultimaFecha = fechas[fechas.length - 1] ?? this.normalizeDateOnly(transaccion.fecha);
    const patron =
      this.getPatronGuardado(cuotas) ??
      this.inferPatronDesdeFechas(fechas.length > 0 ? fechas : [ultimaFecha]);
    const periodicidad =
      fechas.length > 1
        ? this.describeVariableCuotasPatron(patron)
        : `era una sola cuota; se toma mensual, ${this.describeVariableCuotasPatron(patron)}`;
    const personas = Array.from(new Set(cuotas.map((item) => item.id_participante))).map((id) => {
      const propias = cuotas.filter((item) => item.id_participante === id);
      const ultima = getFechas(propias).pop();
      // Un pago parcial divide la cuota en dos con la misma fecha: juntas son lo pagado.
      const montoCentavos = propias
        .filter((item) => !ultima || this.normalizeDateOnly(item.fecha_programada) === ultima)
        .reduce((sum, item) => sum + this.toCents(item.monto_pagado || item.monto), 0);

      return {
        id_participante: id,
        nombre: propias[0].nombre_participante ?? 'Titular',
        monto: esVariable ? 0 : montoCentavos / 100,
      };
    });

    const calcularFechas = (fecha: string, cantidad: number): string[] => {
      // En pagos mensuales las siguientes siguen el dia elegido, salvo que ese dia sea solo
      // el recorte del dia habitual (28/02 en un pago que vence los 30).
      const primera = this.parseIsoDate(fecha);
      const esDiaHabitual =
        this.formatDateInput(
          this.createDateWithPreferredDay(
            primera.getFullYear(),
            primera.getMonth(),
            patron.dia ?? primera.getDate(),
          ),
        ) === fecha;
      const patronNuevo: VariableCuotasPatron =
        patron.tipo === 'dia_mes' && !esDiaHabitual
          ? { ...patron, dia: primera.getDate() }
          : patron;
      const fechasNuevas = [fecha];

      while (fechasNuevas.length < cantidad) {
        fechasNuevas.push(
          this.getNextFechaPorPatron(fechasNuevas[fechasNuevas.length - 1], patronNuevo)!,
        );
      }

      return fechasNuevas;
    };

    const datos = await this.alerts.promptRenovacionCuotas({
      titulo: 'Crear mas cuotas',
      texto: esVariable
        ? 'Las cuotas se crean en 0.00; el monto de cada una se define despues, como en todo pago variable.'
        : 'Se propone el mismo monto que se venia pagando. Puedes cambiarlo.',
      periodicidad,
      fechaSugerida: this.getNextFechaPorPatron(ultimaFecha, patron) ?? ultimaFecha,
      maxCantidad: VARIABLE_CUOTAS_MAX_AGREGAR,
      calcularFechaFin: (fecha, cantidad) => calcularFechas(fecha, cantidad).pop()!,
      personas,
      montosBloqueados: esVariable,
    });

    if (!datos) {
      return false;
    }

    const fechasNuevas = calcularFechas(datos.fecha, datos.cantidad);
    const patronFinal =
      fechasNuevas.length > 1 ? this.inferPatronDesdeFechas([...fechasNuevas].sort()) : null;

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${transaccion.id_transaccion}/renovar-cuotas`,
            {
              fechas: fechasNuevas,
              ...(esVariable ? {} : { montos: datos.montos }),
              ...aPeriodicidad(patronFinal?.tipo ?? 'ninguna', patronFinal?.dia),
            },
            { params: { id_usuario: this.currentUserIdValue } },
          )
          .pipe(timeout(10000)),
      );
    } catch (error) {
      await this.alerts.error(
        'No se crearon las cuotas',
        this.getErrorMessage(error, 'La transaccion quedo pagada, sin cuotas nuevas.'),
      );
      return false;
    }

    await this.resolverAccionPendiente(transaccion.id_transaccion);
    await this.alerts.success(
      'Cuotas creadas',
      `La transaccion #${transaccion.id_transaccion} tiene ${datos.cantidad} ` +
        `${datos.cantidad === 1 ? 'cuota nueva' : 'cuotas nuevas'} desde la 1. ` +
        'Lo pagado quedo en su historial.',
    );
    return true;
  }

  async renovarDesdeDetalle(): Promise<void> {
    const transaccion = this.detailModalTransaccion;

    if (!transaccion || !this.canRenovarCuotas(transaccion)) {
      return;
    }

    if (await this.renovarCuotas(transaccion)) {
      this.closeDetailModal();
      await this.loadTransacciones();
    }
  }

  async verHistorial(transaccion: TransaccionListado): Promise<void> {
    const modal = { transaccion, ciclos: [] as TransaccionListado[], loading: true, error: '' };
    this.historialModal = modal;
    this.cdr.detectChanges();

    try {
      modal.ciclos = await firstValueFrom(
        this.http
          .get<TransaccionListado[]>(`${this.apiUrl}/${transaccion.id_transaccion}/historial`, {
            params: { id_usuario: this.currentUserIdValue },
          })
          .pipe(timeout(10000)),
      );
    } catch (error) {
      modal.error = this.getErrorMessage(error, 'No se pudo cargar el historial.');
    } finally {
      modal.loading = false;
      this.cdr.detectChanges();
    }
  }

  getCicloTotalPagado(ciclo: TransaccionListado): number {
    return (
      ciclo.participantes_detalle.reduce(
        (sum, item) => sum + this.toCents(item.monto_pagado) + this.toCents(item.interes_pagado),
        0,
      ) / 100
    );
  }

  /**
   * Agrega `cantidad` cuotas en 0.00 al final para todos los participantes, sin tocar
   * montos ni fechas de las cuotas existentes. Las fechas continuan el patron indicado.
   */
  private appendVariableCuotasEnCero(cantidad: number, patron: VariableCuotasPatron): void {
    const groups = this.getZeroBalanceParticipantGroups();
    const cuotasActuales = this.getZeroBalanceGeneralCuotasCount();
    const fechaUltimaCuota =
      cuotasActuales > 0 ? this.getZeroBalancePeriodDateIso(cuotasActuales - 1) : null;
    const fechasNuevas: Array<string | null> = [];
    let fechaAnterior = fechaUltimaCuota;

    for (let i = 0; i < cantidad; i += 1) {
      const siguiente = this.getNextFechaPorPatron(fechaAnterior, patron);
      fechasNuevas.push(siguiente);
      fechaAnterior = siguiente;
    }

    const totalCuotas = cuotasActuales + cantidad;

    groups.forEach((group) => {
      const cuotasArray = this.getCuotasArray(group);

      while (cuotasArray.length < totalCuotas) {
        const indice = cuotasArray.length;
        // Un participante con menos cuotas que el resto toma la fecha del periodo existente.
        const fecha =
          indice < cuotasActuales
            ? this.getZeroBalancePeriodDateIso(indice)
            : (fechasNuevas[indice - cuotasActuales] ?? null);
        cuotasArray.push(this.createCuotaGroup(0, fecha));
      }

      group.controls.cantidad_cuotas.setValue(cuotasArray.length, { emitEvent: false });
      group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });

      // Se guarda la programacion detectada para que un refresco posterior respete el patron.
      if (group.controls.tipo_programacion.value === 'ninguna' && patron.tipo !== 'intervalo') {
        group.controls.tipo_programacion.setValue(patron.tipo, { emitEvent: false });
        group.controls.dia_programado.setValue(patron.tipo === 'dia_mes' ? patron.dia : null, {
          emitEvent: false,
        });
      }

      this.syncCuotasPage(group);
    });

    this.ensureZeroBalancePeriodPercentagesForAll();
    // Al ampliar el plazo el estado se recalcula (PAGADO -> PAGO PARCIAL) aunque se
    // haya elegido uno a mano antes.
    this.hasManualEstadoSelectionInEdit = false;
    this.syncZeroBalanceSharedStateFromPeriods();
    this.zeroBalanceFuturePeriodsExpanded = true;
    this.cdr.detectChanges();
  }

  /**
   * Patron de fechas para cuotas nuevas: primero la configuracion de programacion de la
   * transaccion; si no tiene, se deduce de las fechas de las cuotas existentes.
   */
  private resolveVariableCuotasPatron(): VariableCuotasPatron {
    const tipoConfigurado = this.getZeroBalanceGeneralTipoProgramacion();

    if (tipoConfigurado === 'quincenal' || tipoConfigurado === 'fin_mes') {
      return { tipo: tipoConfigurado, dia: null, intervaloDias: null };
    }

    const diaConfigurado = this.getZeroBalanceGeneralDiaProgramado();

    if (tipoConfigurado === 'dia_mes' && diaConfigurado) {
      return {
        tipo: 'dia_mes',
        dia: this.normalizeDiaProgramado(Number(diaConfigurado)),
        intervaloDias: null,
      };
    }

    const fechas = this.getZeroBalancePeriodIndexes()
      .map((periodIndex) => this.getZeroBalancePeriodDateIso(periodIndex))
      .filter((fecha): fecha is string => Boolean(fecha));

    return this.inferPatronDesdeFechas(fechas);
  }

  private getPatronGuardado(cuotas: ParticipanteDetalleListado[]): VariableCuotasPatron | null {
    const guardada = desdePeriodicidad(cuotas.find((cuota) => desdePeriodicidad(cuota) !== null));

    return guardada ? { ...guardada, intervaloDias: null } : null;
  }

  /** Deduce el patron a partir de fechas existentes en orden ascendente. */
  private inferPatronDesdeFechas(fechas: string[]): VariableCuotasPatron {
    if (fechas.length === 0) {
      const fechaBase =
        this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
        this.formatDateInput(this.today);
      return {
        tipo: 'dia_mes',
        dia: this.normalizeDiaProgramado(Number(fechaBase.slice(8, 10))),
        intervaloDias: null,
      };
    }

    const recientes = fechas.slice(-3).map((fecha) => this.parseIsoDate(fecha));
    const esFinDeMes = (fecha: Date): boolean =>
      fecha.getDate() === this.getEndOfMonthDate(fecha.getFullYear(), fecha.getMonth()).getDate();

    if (recientes.length >= 2) {
      const ultima = recientes[recientes.length - 1];
      const penultima = recientes[recientes.length - 2];
      const diferenciaDias = Math.round(
        (ultima.getTime() - penultima.getTime()) / (24 * 60 * 60 * 1000),
      );

      if (diferenciaDias > 0 && diferenciaDias <= 20) {
        const esQuincenal = [ultima, penultima].every(
          (fecha) => fecha.getDate() === 15 || esFinDeMes(fecha),
        );

        return esQuincenal
          ? { tipo: 'quincenal', dia: null, intervaloDias: null }
          : { tipo: 'intervalo', dia: null, intervaloDias: diferenciaDias };
      }

      // Todas a fin de mes con al menos una que no sea dia 31 => patron fin de mes.
      if (recientes.every(esFinDeMes) && recientes.some((fecha) => fecha.getDate() !== 31)) {
        return { tipo: 'fin_mes', dia: null, intervaloDias: null };
      }
    }

    // Mensual: el dia mayor de las ultimas fechas evita arrastrar el recorte de febrero.
    const dia = Math.max(...recientes.map((fecha) => fecha.getDate()));
    return { tipo: 'dia_mes', dia: this.normalizeDiaProgramado(dia), intervaloDias: null };
  }

  private describeVariableCuotasPatron(patron: VariableCuotasPatron): string {
    switch (patron.tipo) {
      case 'quincenal':
        return 'quincenal (15 y fin de mes)';
      case 'fin_mes':
        return 'fin de cada mes';
      case 'intervalo':
        return `cada ${patron.intervaloDias} dias`;
      default:
        return `dia ${patron.dia} de cada mes`;
    }
  }

  private getNextFechaPorPatron(
    fechaAnteriorIso: string | null,
    patron: VariableCuotasPatron,
  ): string | null {
    if (!fechaAnteriorIso) {
      const fechaBase =
        this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
        this.formatDateInput(this.today);

      switch (patron.tipo) {
        case 'quincenal':
          return this.buildFechasQuincenales(fechaBase, 1)[0] ?? null;
        case 'fin_mes':
          return this.buildFechasFinMes(fechaBase, 1)[0] ?? null;
        default:
          return (
            this.buildFechasDiaMes(
              fechaBase,
              1,
              patron.dia ?? this.normalizeDiaProgramado(Number(fechaBase.slice(8, 10))),
            )[0] ?? null
          );
      }
    }

    const anterior = this.parseIsoDate(fechaAnteriorIso);
    const year = anterior.getFullYear();
    const nextMonth = anterior.getMonth() + 1;

    switch (patron.tipo) {
      case 'quincenal':
        return this.formatDateInput(this.getNextQuincenalDate(anterior));
      case 'fin_mes':
        return this.formatDateInput(this.getEndOfMonthDate(year, nextMonth));
      case 'intervalo':
        return this.formatDateInput(
          new Date(year, anterior.getMonth(), anterior.getDate() + (patron.intervaloDias ?? 30)),
        );
      default:
        return this.formatDateInput(
          this.createDateWithPreferredDay(year, nextMonth, patron.dia ?? anterior.getDate()),
        );
    }
  }

  onZeroBalancePeriodMontoInput(periodIndex: number, event?: Event): void {
    if (!this.canEditZeroBalancePeriodTotal(periodIndex)) {
      return;
    }

    const input = event?.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    if (!rawValue.trim()) {
      return;
    }

    const normalizedValue = this.normalizeDecimalValue(Number(rawValue));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    this.setZeroBalancePeriodTotal(periodIndex, normalizedValue);
  }

  normalizeZeroBalancePeriodMontoInput(periodIndex: number): void {
    this.setZeroBalancePeriodTotal(periodIndex, this.getZeroBalancePeriodTotal(periodIndex));
  }

  onZeroBalancePeriodParticipantMontoInput(
    group: ParticipanteDetalleForm,
    periodIndex: number,
    event?: Event,
  ): void {
    if (!this.canEditZeroBalancePeriodParticipantMonto(group, periodIndex)) {
      return;
    }

    if (this.isMoneyInputPendingDecimal(event)) {
      return;
    }

    const input = event?.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    if (!rawValue.trim()) {
      return;
    }

    const normalizedValue = this.normalizeDecimalValue(Number(rawValue));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    this.applyZeroBalancePeriodParticipantMonto(group, periodIndex, normalizedValue);
  }

  normalizeZeroBalancePeriodParticipantMontoInput(
    group: ParticipanteDetalleForm,
    periodIndex: number,
  ): void {
    this.applyZeroBalancePeriodParticipantMonto(
      group,
      periodIndex,
      this.getZeroBalancePeriodParticipantMonto(group, periodIndex),
    );
  }

  onZeroBalancePeriodPercentageInput(
    group: ParticipanteDetalleForm,
    periodIndex: number,
    event?: Event,
  ): void {
    const input = event?.target as HTMLInputElement | null;
    const rawValue = this.sanitizePercentageInputValue(input?.value ?? '');

    if (input && input.value !== rawValue) {
      input.value = rawValue;
    }

    // "30." todavia se esta escribiendo: se espera al siguiente digito para no perder el punto.
    if (!rawValue.trim() || this.isPercentageInputPendingDecimal(event)) {
      return;
    }

    const normalizedValue = this.normalizePercentageValue(Math.min(100, Number(rawValue)));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    this.applyZeroBalancePeriodPercentage(group, periodIndex, normalizedValue);
  }

  normalizeZeroBalancePeriodPercentageInput(
    group: ParticipanteDetalleForm,
    periodIndex: number,
    event?: Event,
  ): void {
    const input = event?.target as HTMLInputElement | null;
    const rawValue = this.sanitizePercentageInputValue(input?.value ?? '');
    const porcentaje = rawValue
      ? this.normalizePercentageValue(Math.min(100, Number(rawValue)))
      : this.getZeroBalancePeriodParticipantPercentage(group, periodIndex);

    this.applyZeroBalancePeriodPercentage(group, periodIndex, porcentaje);

    // El [value] solo se repinta si cambia el numero; se sincroniza el texto
    // (p. ej. "30." -> "30" o "150" -> "100").
    if (input) {
      input.value = String(this.getZeroBalancePeriodParticipantPercentage(group, periodIndex));
    }
  }

  private resolveDetallePercentageFromMonto(
    transaccionMonto: number,
    detalleMonto: number,
  ): number {
    if (transaccionMonto <= 0) {
      return 0;
    }

    return this.normalizePercentageValue((detalleMonto * 100) / transaccionMonto);
  }

  getParticipantePorcentajeSugerido(group: ParticipanteDetalleForm): number | null {
    const participante = this.getCatalogParticipanteForGroup(group);
    const porcentaje = participante?.porcentaje_participacion;

    if (porcentaje === null || porcentaje === undefined) {
      return null;
    }

    return this.normalizePercentageValue(Number(porcentaje));
  }

  canEditParticipantePorcentaje(group: ParticipanteDetalleForm): boolean {
    if (this.isEditingSharedExpenseMode && group.controls.es_titular.value) {
      return true;
    }

    if (!this.hasAppliedPagosInEditor) {
      return true;
    }

    return this.getCuotasArray(group).controls.some(
      (_cuotaGroup, index) => !this.isCuotaBloqueadaEnEditor(group, index),
    );
  }

  canEditParticipanteMonto(group: ParticipanteDetalleForm): boolean {
    if (this.isEditingSharedExpenseCuotasDesdeFechaProgramadaMode) {
      return false;
    }

    if (!this.hasAppliedPagosInEditor) {
      return true;
    }

    return this.getCuotasArray(group).controls.some(
      (_cuotaGroup, index) => !this.isCuotaBloqueadaEnEditor(group, index),
    );
  }

  private getPorcentajeValidatorsForEditor(): ValidatorFn[] {
    return [Validators.min(0), Validators.max(100), this.maxSixDecimalsValidator()];
  }

  /** Participantes con las cuotas futuras desplegadas; por defecto van colapsadas. */
  private readonly cuotasFuturasExpandidas = new WeakSet<ParticipanteDetalleForm>();

  /**
   * Indices de las cuotas sin pagar de meses posteriores al actual. Si no hay ninguna
   * cuota por pagar este mes, la proxima por pagar no cuenta como futura: queda a la vista.
   */
  getCuotasFuturasIndexes(group: ParticipanteDetalleForm): number[] {
    const mesActual = this.getCentroamericaTodayIso().slice(0, 7);
    const cuotas = this.getCuotasArray(group).controls;
    const futuras = cuotas
      .map((_cuota, index) => index)
      .filter(
        (index) =>
          this.isFechaDeMesFuturo(cuotas[index].controls.fecha_programada.value) &&
          !this.isCuotaBloqueadaEnEditor(group, index),
      );
    const hayCuotaDelMes = cuotas.some(
      (cuota, index) =>
        cuota.controls.fecha_programada.value?.slice(0, 7) === mesActual &&
        !this.isCuotaPagadaEnEditor(group, index),
    );

    return hayCuotaDelMes ? futuras : futuras.slice(1);
  }

  private isCuotaPagadaEnEditor(group: ParticipanteDetalleForm, index: number): boolean {
    return (
      this.isCuotaBloqueadaEnEditor(group, index) &&
      (this.getCuotaDetalleEditor(group, index)?.saldo_pendiente ?? 0) <= 0
    );
  }

  isCuotasFuturasExpanded(group: ParticipanteDetalleForm): boolean {
    // Si los montos no cuadran se despliegan (y quedan asi) para poder corregirlos.
    if (!this.isCuotasTotalValid(group)) {
      this.cuotasFuturasExpandidas.add(group);
    }

    return this.cuotasFuturasExpandidas.has(group);
  }

  toggleCuotasFuturas(group: ParticipanteDetalleForm): void {
    if (this.isCuotasFuturasExpanded(group)) {
      this.cuotasFuturasExpandidas.delete(group);
      this.syncCuotasPage(group);
      return;
    }

    // Lleva a la pagina donde empieza la primera cuota futura.
    const visibles = this.getCuotasVisiblesIndexes(group).length;
    this.cuotasFuturasExpandidas.add(group);
    this.cuotasPageByGroup.set(group, Math.floor(visibles / this.cuotasPageSize) + 1);
  }

  /** Cuotas por pagar que se listan: vencidas y del mes; al desplegar, tambien las futuras. */
  private getCuotasVisiblesIndexes(group: ParticipanteDetalleForm): number[] {
    const futurasOcultas = new Set(
      this.isCuotasFuturasExpanded(group) ? [] : this.getCuotasFuturasIndexes(group),
    );

    return this.getCuotasArray(group)
      .controls.map((_cuota, index) => index)
      .filter(
        (index) => !futurasOcultas.has(index) && !this.isCuotaPagadaEnEditor(group, index),
      );
  }

  getCuotasVisiblesCount(group: ParticipanteDetalleForm): number {
    return this.getCuotasVisiblesIndexes(group).length;
  }

  getPaginatedCuotas(group: ParticipanteDetalleForm): CuotaPageItem[] {
    const cuotasArray = this.getCuotasArray(group);
    const currentPage = this.getCuotasCurrentPage(group);
    const startIndex = (currentPage - 1) * this.cuotasPageSize;

    return this.getCuotasVisiblesIndexes(group)
      .slice(startIndex, startIndex + this.cuotasPageSize)
      .map((index) => ({ index, control: cuotasArray.at(index) }));
  }

  getCuotasCurrentPage(group: ParticipanteDetalleForm): number {
    const totalPages = this.getCuotasTotalPages(group);
    const currentPage = this.cuotasPageByGroup.get(group) ?? 1;
    const normalizedPage = Math.min(Math.max(1, currentPage), totalPages);

    if (normalizedPage !== currentPage) {
      this.cuotasPageByGroup.set(group, normalizedPage);
    }

    return normalizedPage;
  }

  getCuotasTotalPages(group: ParticipanteDetalleForm): number {
    return Math.max(1, Math.ceil(this.getCuotasVisiblesCount(group) / this.cuotasPageSize));
  }

  getCuotasPageStart(group: ParticipanteDetalleForm): number {
    const totalCuotas = this.getCuotasVisiblesCount(group);

    if (totalCuotas === 0) {
      return 0;
    }

    return (this.getCuotasCurrentPage(group) - 1) * this.cuotasPageSize + 1;
  }

  getCuotasPageEnd(group: ParticipanteDetalleForm): number {
    return Math.min(
      this.getCuotasCurrentPage(group) * this.cuotasPageSize,
      this.getCuotasVisiblesCount(group),
    );
  }

  changeCuotasPage(group: ParticipanteDetalleForm, delta: number): void {
    const nextPage = Math.min(
      this.getCuotasTotalPages(group),
      Math.max(1, this.getCuotasCurrentPage(group) + delta),
    );

    this.cuotasPageByGroup.set(group, nextPage);
  }

  trackCuotaPageItem(_index: number, item: CuotaPageItem): number {
    return item.index;
  }

  canAddCuotaToParticipante(group: ParticipanteDetalleForm): boolean {
    if (!this.hasAppliedPagosInEditor) {
      return true;
    }

    return this.toCents(this.getGroupMontoTarget(group)) > this.getCuotasBloqueadasTotalCentavos(group);
  }

  async addCuotaToParticipante(group: ParticipanteDetalleForm): Promise<void> {
    if (!this.canAddCuotaToParticipante(group)) {
      return;
    }

    const cantidad = await this.preguntarCantidadCuotas();

    if (cantidad > 0 && this.participantesDetalleArray.controls.includes(group)) {
      this.agregarCuotas(group, cantidad);
    }
  }

  /** Devuelve 0 si se cancela o si el editor cambio mientras se preguntaba. */
  private async preguntarCantidadCuotas(): Promise<number> {
    const idTransaccion = this.editingTransaccionId;
    const cantidad = await this.alerts.promptInteger(
      'Agregar cuotas',
      'Se agregan al final. Se guardan al actualizar la transaccion.',
      {
        min: 1,
        max: VARIABLE_CUOTAS_MAX_AGREGAR,
        defaultValue: 1,
        inputLabel: 'Cuantas cuotas quieres agregar?',
        confirmButtonText: 'Agregar',
      },
    );

    return cantidad && this.editModalOpen && this.editingTransaccionId === idTransaccion
      ? cantidad
      : 0;
  }

  private agregarCuotas(group: ParticipanteDetalleForm, cantidad: number): void {
    if (!this.canAddCuotaToParticipante(group)) {
      return;
    }

    // La cuota nueva suele ser futura: se despliegan para que se vea.
    this.cuotasFuturasExpandidas.add(group);

    if (this.hasAppliedPagosInEditor) {
      this.appendEditableCuotaForAppliedPayments(group, cantidad);
      this.cdr.detectChanges();
      return;
    }

    const siguienteCantidad =
      this.normalizeCuotasCountValue(group, group.controls.cantidad_cuotas.value) + cantidad;

    group.controls.cantidad_cuotas.setValue(siguienteCantidad, { emitEvent: false });
    group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasCount(group);
    this.cdr.detectChanges();
  }

  /** En cuotas fijas la cuota es de todos: al agregarla a uno se sincroniza a los demas. */
  async addCuotaFijaGeneral(): Promise<void> {
    if (!this.isCuotasFijasActive) {
      return;
    }

    const cantidad = await this.preguntarCantidadCuotas();

    if (cantidad === 0 || !this.isCuotasFijasActive) {
      return;
    }

    const groups = this.participantesDetalleArray.controls.filter((group) =>
      this.shouldShowTitularSection(group),
    );

    if (groups.length === 0) {
      return;
    }

    groups.forEach((group) => this.cuotasFuturasExpandidas.add(group));
    this.agregarCuotas(groups[0], cantidad);
  }

  canRemoveCuotaFromParticipante(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): boolean {
    const cuotasArray = this.getCuotasArray(group);

    if (cuotasArray.length === 0 || this.isCuotaBloqueadaEnEditor(group, cuotaIndex)) {
      return false;
    }

    return cuotasArray.length - 1 >= this.getMinimumCuotasAllowedForGroup(group);
  }

  removeCuotaFromParticipante(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): void {
    if (!this.canRemoveCuotaFromParticipante(group, cuotaIndex)) {
      return;
    }

    const cuotasActualizadas = this.buildCuotasAfterRemovingIndex(group, cuotaIndex);
    const fechasPrevias = this.getFechasCuotas(group);

    group.controls.cantidad_cuotas.setValue(cuotasActualizadas.length, { emitEvent: false });
    group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    this.replaceCuotasArray(group, cuotasActualizadas);
    this.ensureProgramacionConfig(group);
    this.refreshProgramacionCuotas(group, false, fechasPrevias);

    if (this.isCuotasFijasActive) {
      this.sincronizarCantidadCuotasFijas(group);
      this.syncCalculatedExpenseMontoForEdit();
    }

    this.cdr.detectChanges();
  }

  clearTitularCuota(group: ParticipanteDetalleForm): void {
    if (!this.canRemoveTitularCuota(group)) {
      return;
    }

    const montoParticipantes = this.normalizeDecimalValue(
      this.getAdditionalParticipants().reduce(
        (sum, participanteGroup) => sum + this.getGroupMontoTarget(participanteGroup),
        0,
      ),
    );

    group.controls.porcentaje.setValue(0, { emitEvent: false });
    group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    group.controls.monto.setValue(0, { emitEvent: false });
    group.controls.monto.updateValueAndValidity({ emitEvent: false });
    group.controls.cantidad_cuotas.setValue(0, { emitEvent: false });
    group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    this.transaccionForm.controls.monto.setValue(montoParticipantes, { emitEvent: false });
    this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.markGroupAmountAsManual(group);
    this.titularSectionDismissed = true;
    this.syncCuotasCount(group);
    this.applyDismissedTitularDefaultShare();

    if (this.isCuotasFijasActive) {
      this.repartirCuotaFija();
    }

    this.refreshEstadoTransaccionForEdit();
  }

  /**
   * Indica si el participante (por id) tiene alguna cuota con pagos aplicados en la
   * transaccion que se esta editando. Esas cuotas no pueden pasar a otra persona.
   */
  participanteTienePagosAplicados(idParticipante: number | null | undefined): boolean {
    if (idParticipante === null || idParticipante === undefined) {
      return false;
    }

    return this.editorDetallesOriginales.some(
      (detalle) =>
        detalle.id_participante === idParticipante &&
        this.detalleTienePagosAplicados(detalle),
    );
  }

  isParticipanteSwapLocked(group: ParticipanteDetalleForm): boolean {
    return this.participanteTienePagosAplicados(
      this.participanteSeleccionPrevia.get(group) ?? group.controls.id_participante.value,
    );
  }

  canReasignarTitular(group: ParticipanteDetalleForm): boolean {
    return Boolean(
      group.controls.es_titular.value &&
      this.isEditingSharedExpenseMode &&
      !this.showZeroBalancePeriodGrouping &&
      !this.isVariablePaymentTransactionInEditor &&
      !this.participanteTienePagosAplicados(group.controls.id_participante.value) &&
      this.toCents(this.getGroupMontoTarget(group)) > 0,
    );
  }

  onReasignarTitularChange(event: Event, titularGroup: ParticipanteDetalleForm): void {
    const select = event.target as HTMLSelectElement;
    const idParticipante = Number(select.value);
    select.value = '';

    if (!idParticipante) {
      return;
    }

    this.reasignarTitularAParticipante(titularGroup, idParticipante);
  }

  /**
   * Pasa toda la parte del titular (monto, cuotas, programacion y forma de pago) a otro
   * participante y deja al titular sin participacion en la transaccion.
   */
  reasignarTitularAParticipante(
    titularGroup: ParticipanteDetalleForm,
    idParticipante: number,
  ): void {
    if (
      !this.canReasignarTitular(titularGroup) ||
      this.isParticipanteOptionDisabled(idParticipante, titularGroup)
    ) {
      return;
    }

    const participante =
      this.participantes.find((item) => item.id_participante === idParticipante) ?? null;

    if (!participante) {
      return;
    }

    const titular = titularGroup.controls;
    const cuotasTitular = this.getCuotasPayload(titularGroup);
    const cantidadCuotas = Math.max(1, cuotasTitular.length || Number(titular.cantidad_cuotas.value ?? 1));

    const nuevoGroup = this.registerParticipanteDetalleGroup(this.fb.group({
      id_participante: this.fb.control<number | null>(idParticipante, [Validators.required]),
      nombre_mostrado: this.fb.control(participante.nombre_participante ?? '', { nonNullable: true }),
      es_titular: this.fb.control(false, { nonNullable: true }),
      dividir_monto: this.fb.control(titular.dividir_monto.value, { nonNullable: true }),
      cuotas_mixtas: this.fb.control(titular.cuotas_mixtas.value, { nonNullable: true }),
      primera_cuota_pagada: this.fb.control(titular.primera_cuota_pagada.value, { nonNullable: true }),
      modo_cuotas: this.fb.control<ModoCuotas>(titular.modo_cuotas.value, { nonNullable: true }),
      cantidad_cuotas: this.fb.control<number | null>(cantidadCuotas, [
        Validators.required,
        Validators.min(1),
        this.wholeNumberValidator(),
      ]),
      tipo_programacion: this.fb.control<ProgramacionCuotaTipo>(titular.tipo_programacion.value, {
        nonNullable: true,
      }),
      dia_programado: this.fb.control<number | null>(titular.dia_programado.value),
      porcentaje: this.fb.control<number | null>(
        titular.porcentaje.value,
        this.getPorcentajeValidatorsForEditor(),
      ),
      monto: this.fb.control<number | null>(
        titular.monto.value,
        this.getEditorParticipanteMontoValidators(false),
      ),
      id_metodo_pago: this.fb.control<number | null>(
        titular.id_metodo_pago.value ?? this.transaccionForm.controls.forma_pago.value,
      ),
      nota: this.fb.control<string | null>(null, [Validators.maxLength(75)]),
      cuotas: this.createCuotasArray(
        cuotasTitular,
        this.getGroupMontoTarget(titularGroup),
        cantidadCuotas,
      ),
    }));

    if (this.isGroupAmountManual(titularGroup)) {
      this.markGroupAmountAsManual(nuevoGroup);
    }

    const titularIndex = this.participantesDetalleArray.controls.indexOf(titularGroup);
    this.participantesDetalleArray.insert(titularIndex + 1, nuevoGroup);
    this.participanteSeleccionPrevia.set(nuevoGroup, idParticipante);

    const montoTotalOriginal = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const fechaPrimeraCuota = cuotasTitular[0]?.fecha_programada ?? null;

    // El titular queda sin participacion: una sola cuota en 0 (el backend no genera
    // cuotas para el titular cuando su monto es 0).
    titular.porcentaje.setValue(0, { emitEvent: false });
    titular.porcentaje.updateValueAndValidity({ emitEvent: false });
    titular.monto.setValue(0, { emitEvent: false });
    titular.monto.updateValueAndValidity({ emitEvent: false });
    titular.cantidad_cuotas.setValue(1, { emitEvent: false });
    titular.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    this.replaceCuotasArray(titularGroup, [{ monto: 0, fecha_programada: fechaPrimeraCuota }]);
    this.markGroupAmountAsManual(titularGroup);
    this.titularManualOverride = true;
    this.titularSectionDismissed = true;

    this.transaccionForm.controls.monto.setValue(montoTotalOriginal, { emitEvent: false });
    this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.syncCalculatedExpenseMontoForEdit();
    this.refreshEstadoTransaccionForEdit();
    this.cdr.detectChanges();
  }

  get pagosDetalleArray(): FormArray<PagoDetalleForm> {
    return this.aplicarPagosForm.get('pagos_detalle') as FormArray<PagoDetalleForm>;
  }

  get pagosDetalleControls(): PagoDetalleForm[] {
    return this.pagosDetalleArray.controls;
  }

  get titularDetalleGroup(): ParticipanteDetalleForm | null {
    return (
      this.participantesDetalleArray.controls.find(
        (group) => group.controls.es_titular.value,
      ) ?? null
    );
  }

  isParticipanteAsociado(
    participante: Pick<CatalogoParticipante, 'id_usuario_relacionado' | 'id_usuario_titular'> | null | undefined,
  ): boolean {
    return Boolean(
      participante?.id_usuario_relacionado ?? participante?.id_usuario_titular ?? null,
    );
  }

  getParticipanteDisplayName(
    participante: Pick<
      CatalogoParticipante,
      'nombre_participante' | 'id_usuario_relacionado' | 'id_usuario_titular'
    >,
  ): string {
    return this.isParticipanteAsociado(participante)
      ? `${participante.nombre_participante} ★`
      : participante.nombre_participante;
  }

  isDetalleParticipanteAsociado(detalle: ParticipanteDetalleListado): boolean {
    if (detalle.es_titular) {
      return true;
    }

    if (detalle.id_usuario_relacionado !== null && detalle.id_usuario_relacionado !== undefined) {
      return true;
    }

    const participante =
      this.participantes.find(
        (item) => item.id_participante === detalle.id_participante,
      ) ?? null;

    return this.isParticipanteAsociado(participante);
  }

  tienePagoPendienteUsuario(transaccion: TransaccionListado): boolean {
    if (!transaccion.pagocompartido) {
      return false;
    }

    const detalles = Array.isArray(transaccion.participantes_detalle)
      ? transaccion.participantes_detalle
      : [];
    const ahora = new Date();
    const finMesActual = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59, 999);

    return detalles.some((detalle) => {
      if (
        !this.isDetalleDelUsuarioLogueado(detalle, transaccion.es_propietario) ||
        this.getNormalizedEstadoListado(detalle.nombre_estado) !== 'pendiente' ||
        !detalle.fecha_programada
      ) {
        return false;
      }

      const fechaProgramada = new Date(`${detalle.fecha_programada}T00:00:00`);

      // Vencida o del mes actual: cualquier cuota pendiente cuya fecha programada
      // ya haya llegado o pasado (no cuotas futuras de proximos meses).
      return fechaProgramada.getTime() <= finMesActual.getTime();
    });
  }

  get currentUserParticipante(): CatalogoParticipante | null {
    const candidateNames = [
      this.currentUserProfileValue.fullName,
      this.currentUserProfileValue.username,
    ]
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => this.normalizeText(value));

    const linkedParticipante =
      this.participantes.find(
        (participante) => participante.id_usuario_titular === this.currentUserIdValue,
      ) ?? null;

    if (linkedParticipante) {
      return linkedParticipante;
    }

    return (
      this.participantes.find(
        (participante) =>
          participante.id_usuario === this.currentUserIdValue &&
          candidateNames.includes(this.normalizeText(participante.nombre_participante)),
      ) ??
      this.participantes.find(
        (participante) => participante.id_usuario === this.currentUserIdValue,
      ) ??
      null
    );
  }

  get selectableParticipantes(): CatalogoParticipante[] {
    const currentUserParticipanteId = this.currentUserParticipante?.id_participante ?? null;

    return this.participantes.filter(
      (participante) => participante.id_participante !== currentUserParticipanteId,
    );
  }

  private get otrosParticipante(): CatalogoParticipante | null {
    return (
      this.participantes.find(
        (participante) =>
          this.normalizeText(participante.nombre_participante ?? '') ===
          QUICK_PAY_OTROS_PARTICIPANTE_NOMBRE,
      ) ?? null
    );
  }

  private isOtrosParticipanteDetalle(detalle: ParticipanteDetalleListado): boolean {
    return (
      this.normalizeText(detalle.nombre_participante ?? '') ===
      QUICK_PAY_OTROS_PARTICIPANTE_NOMBRE
    );
  }

  private buildQuickPayParticipantesFiltro(): CatalogoParticipante[] {
    const titular = this.currentUserParticipante;
    const otros = this.otrosParticipante;

    const result: CatalogoParticipante[] = [];

    if (titular) {
      result.push({ ...titular, nombre_participante: 'Titular' });
    }

    if (otros) {
      result.push(otros);
    }

    return result;
  }

  get filteredSubcategorias(): CatalogoSubcategoria[] {
    const categoriaId = this.transaccionForm.controls.id_categoria.value;

    if (!categoriaId) {
      return [];
    }

    return this.subcategorias
      .filter((item) => item.id_categoria === categoriaId)
      .sort((a, b) => a.nombre_subcategoria.localeCompare(b.nombre_subcategoria));
  }

  async loadInitialData(): Promise<void> {
    await this.loadCatalogos(true);
    const resolvedUserId = await this.catalogosService.syncCurrentUserId();
    await this.loadTransacciones(resolvedUserId);
    this.syncSelectedTransaccionWithFilters();
  }

  async loadCatalogos(forceRefresh = false): Promise<void> {
    this.loadingCatalogos = true;

    try {
      const catalogos = await this.catalogosService.loadCatalogos(forceRefresh);

      this.formasPago = catalogos.formasPago
        .filter((item) => item.estado)
        .sort((a, b) => a.nombre_forma.localeCompare(b.nombre_forma));
      this.entidadesFinancieras = catalogos.entidadesFinancieras.filter(
        (item) => item.estado,
      );
      this.tiposEntidad = catalogos.tiposEntidad.filter(
        (item) => item.estado,
      );
      this.participantes = catalogos.participantes.filter(
        (item) => (item.estado ?? 'ACTIVO') === 'ACTIVO',
      );
      this.quickPayParticipantesFiltro = this.buildQuickPayParticipantesFiltro();
      this.categorias = catalogos.categorias
        .filter((item) => item.estado)
        .sort((a, b) => a.nombre_categoria.localeCompare(b.nombre_categoria));
      this.subcategorias = catalogos.subcategorias.filter(
        (item) => item.estado,
      );
      this.refreshFilteredSubcategoriasFiltro();
      this.estadosTransaccion = catalogos.estadosTransaccion.filter(
        (item) => item.estado === 'ACTIVO' && item.flag?.trim().toUpperCase() === 'T',
      );
      this.syncFiltroSubcategoriaSelection();
      this.syncQuickPayParticipantFilterDefault();
      this.onFormaPagoChange();
      this.onCategoriaChange();
    } catch {
      this.errorMessage = 'No se pudieron cargar los catalogos de transacciones.';
    } finally {
      this.loadingCatalogos = false;
      this.cdr.detectChanges();
    }
  }

  async loadTransacciones(userId = this.currentUserIdValue): Promise<void> {
    void this.loadAccionesPendientes();
    this.loading = true;
    this.errorMessage = '';

    try {
      const transacciones = await firstValueFrom(
        this.http
          .get<TransaccionListado[]>(this.apiUrl, {
            params: { id_usuario: userId },
          })
          .pipe(timeout(10000)),
      );
      this.transacciones = transacciones.map((transaccion) => ({
        ...transaccion,
        fecha: this.normalizeDateOnly(transaccion.fecha),
        participantes_detalle: this.getParticipantesDetalleSafe(transaccion),
      }));
      this.syncSelectedTransaccionWithFilters();
      this.refreshQuickPayFilterState(true);
    } catch (error) {
      this.transacciones = [];
      this.refreshQuickPayFilterState(true);
      this.clearSelection(false);
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo cargar el listado de transacciones.',
      );
      await this.alerts.error('Error al cargar', this.errorMessage);
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  async reloadAll(): Promise<void> {
    await this.loadCatalogos(true);
    const resolvedUserId = await this.catalogosService.syncCurrentUserId();
    await this.loadTransacciones(resolvedUserId);
    this.syncSelectedTransaccionWithFilters();
  }

  async calcularIntereses(): Promise<void> {
    if (this.calculatingIntereses) {
      return;
    }

    this.calculatingIntereses = true;
    this.errorMessage = '';
    this.successMessage = '';

    try {
      const result = await firstValueFrom(
        this.http
          .post<CalculoInteresesResponse>(this.interesesApiUrl, {})
          .pipe(timeout(20000)),
      );

      const successText = this.buildCalculoInteresesSuccessMessage(result);
      this.successMessage = successText;

      this.interesesModalFecha = result.fecha_calculo;
      this.interesesModalRegistros = result.registros_procesados;
      this.interesesModalTotal = result.total_intereses_generados;
      this.interesesModalDetalle = result.detalle ?? [];
      this.interesesModalGrupos = this.buildInteresesGruposPorParticipante(
        this.interesesModalDetalle,
      );
      this.interesesModalTotalSaldo = this.sumMontos(
        this.interesesModalGrupos.map((grupo) => grupo.total_saldo_pendiente),
      );
      this.interesesModalTotalALaFecha = this.sumMontos(
        this.interesesModalGrupos.map((grupo) => grupo.total_intereses_a_la_fecha),
      );
      this.interesesModalOpen = true;

      const resolvedUserId = await this.catalogosService.syncCurrentUserId();
      await this.loadTransacciones(resolvedUserId);
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudieron calcular los intereses diarios.',
      );
      await this.alerts.error('No se pudo calcular', this.errorMessage);
    } finally {
      this.calculatingIntereses = false;
      this.cdr.detectChanges();
    }
  }

  closeInteresesModal(): void {
    this.interesesModalOpen = false;
  }

  clearFiltros(): void {
    this.resetDefaultFilters();
  }

  toggleAdvancedFilters(): void {
    this.showAdvancedFilters = !this.showAdvancedFilters;
  }

  toggleQuickPayFiltersCollapsed(): void {
    this.quickPayFiltersCollapsed = !this.quickPayFiltersCollapsed;
    try {
      window.sessionStorage.setItem(QUICK_PAY_FILTERS_COLLAPSED_KEY, String(this.quickPayFiltersCollapsed));
    } catch { /* Ignore storage errors */ }
  }

  onSoloHoyToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;

    if (checked) {
      this.applyTodayQuickFilter();
      return;
    }

    this.syncQuickFilterFlagsWithRange();
  }

  onMesActualToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;

    if (checked) {
      this.applyCurrentMonthQuickFilter();
      return;
    }

    if (this.isDetalleViewMode) {
      this.clearDetalleDateQuickFilters();
      return;
    }

    this.syncQuickFilterFlagsWithRange();
  }

  onPrioritariosToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;
    this.setQuickPayScheduleFilterState('prioritarios', checked);
  }

  onVencidosToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;
    this.setQuickPayScheduleFilterState('vencidos', checked);
  }

  onHastaHoyToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;

    if (checked) {
      this.filtrosForm.patchValue(
        {
          todosDetalle: false,
          prioritarios: false,
          vencidos: false,
          mesActual: false,
          fechaTipoFiltro: 'programada',
          fechaDesde: '',
          fechaHasta: this.formatDateDisplayFromApi(this.todayFilterValue),
        },
        { emitEvent: false },
      );
    } else {
      this.filtrosForm.patchValue({ fechaHasta: '' }, { emitEvent: false });
    }

    this.filtrosForm.controls.hastaHoy.setValue(checked);
  }

  onTodosDetalleToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;

    if (checked) {
      this.filtrosForm.patchValue(
        {
          prioritarios: false,
          vencidos: true,
          mesActual: false,
          hastaHoy: false,
          fechaDesde: '',
          fechaHasta: '',
          enviadas: true,
          propios: true,
        },
        { emitEvent: false },
      );
    }

    this.filtrosForm.controls.todosDetalle.setValue(checked);
  }

  onTodosToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement | null)?.checked ?? false;

    if (checked) {
      this.applyAllListadoQuickFilter();
    }
  }

  onFiltroFechaInput(controlName: FiltroDateControlName, event: Event): void {
    this.handleDateInput(this.getFiltroDateControl(controlName), event);
  }

  onFiltroFechaBlur(controlName: FiltroDateControlName): void {
    const isValid = this.normalizeAndValidateDateControl(
      this.getFiltroDateControl(controlName),
    );

    if (isValid) {
      this.syncQuickFilterFlagsWithRange();
      this.syncQuickPayBulkSelectionWithFilters();
    }
  }

  onFiltroFechaPaste(controlName: FiltroDateControlName, event: ClipboardEvent): void {
    this.handleDatePaste(this.getFiltroDateControl(controlName), event);
  }

  onFiltroFechaCalendarChange(
    controlName: FiltroDateControlName,
    event: Event,
  ): void {
    this.handleDateCalendarChange(this.getFiltroDateControl(controlName), event);
    this.syncQuickFilterFlagsWithRange();
    this.syncQuickPayBulkSelectionWithFilters();
  }

  onFechaTransaccionInput(event: Event): void {
    this.handleDateInput(this.transaccionForm.controls.fecha_transaccion, event);
  }

  onFechaTransaccionBlur(): void {
    const isValid = this.normalizeAndValidateDateControl(this.transaccionForm.controls.fecha_transaccion);

    if (isValid) {
      this.reprogramarSiCambioFechaTransaccion();
    }
  }

  /** Salir del campo sin cambiar la fecha no debe mover las fechas de las cuotas. */
  private reprogramarSiCambioFechaTransaccion(): void {
    const fecha = this.normalizeDateInputValue(
      this.transaccionForm.controls.fecha_transaccion.value ?? '',
    );

    if (!fecha || fecha === this.fechaBaseProgramacion) {
      return;
    }

    this.fechaBaseProgramacion = fecha;
    this.refreshProgramacionForAllGroups(true, true);
  }

  onFechaTransaccionPaste(event: ClipboardEvent): void {
    this.handleDatePaste(this.transaccionForm.controls.fecha_transaccion, event);
  }

  onFechaTransaccionCalendarChange(event: Event): void {
    this.handleDateCalendarChange(this.transaccionForm.controls.fecha_transaccion, event);
    this.reprogramarSiCambioFechaTransaccion();
  }

  openNativeDatePicker(input: HTMLInputElement): void {
    if (typeof input.showPicker === 'function') {
      input.showPicker();
      return;
    }

    input.click();
  }

  editTransaccion(transaccion: TransaccionListado): void {
    if (!this.canEditTransaccion(transaccion)) {
      return;
    }

    void this.openEditModal(transaccion);
  }

  editTransaccionFromAction(transaccion: TransaccionListado, event?: Event): void {
    event?.stopPropagation();

    if (!this.canEditTransaccion(transaccion)) {
      return;
    }

    void this.openEditModal(transaccion);
  }

  async openPaymentModal(
    transaccion: TransaccionListado,
    event?: Event,
    detallesOverride?: ParticipanteDetalleListado[],
  ): Promise<void> {
    event?.preventDefault();
    event?.stopPropagation();
    if (!this.canPagarTransaccion(transaccion)) {
      return;
    }

    try {
      const transaccionParaPago = this.buildPaymentModalTransaccion(transaccion, detallesOverride);
      this.editModalOpen = false;
      this.paymentTransaccionId = transaccion.id_transaccion;
      this.paymentModalTransaccion = transaccionParaPago;
      this.expandedPaidCuotasGroups.clear();
      this.loadTransaccionIntoEditor(transaccionParaPago, false);
      this.paymentModalOpenedAt = Date.now();
      setTimeout(() => {
        this.paymentModalOpen = true;
        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error('Error opening payment modal', error);
      this.errorMessage = 'No se pudieron cargar los datos de la transaccion para pagar.';
      await this.alerts.error('No se pudo abrir pago', this.errorMessage);
    }
  }

  async openPaymentModalForDetalle(
    row: DetalleTransaccionListadoRow,
    event?: Event,
  ): Promise<void> {
    event?.preventDefault();
    event?.stopPropagation();

    if (!this.canPagarDetalle(row)) {
      return;
    }

    try {
      const transaccionParaPago = this.buildPaymentModalTransaccion(
        row.transaccion,
        [row.detalle],
      );
      this.editModalOpen = false;
      this.paymentTransaccionId = row.transaccion.id_transaccion;
      this.paymentModalTransaccion = transaccionParaPago;
      this.expandedPaidCuotasGroups.clear();
      this.loadTransaccionIntoEditor(transaccionParaPago, false);
      this.paymentModalOpenedAt = Date.now();
      setTimeout(() => {
        this.paymentModalOpen = true;
        this.cdr.detectChanges();
      });
    } catch (error) {
      console.error('Error opening detail payment modal', error);
      this.errorMessage = 'No se pudieron cargar los datos del detalle para pagar.';
      await this.alerts.error('No se pudo abrir pago', this.errorMessage);
    }
  }

  openDetailModal(transaccion: TransaccionListado, event?: Event): void {
    event?.stopPropagation();
    this.detailModalTransaccion = this.buildDetailModalTransaccion(transaccion);
    this.detailSeccionesAbiertas = new Map();
    this.detailSeccionesPagina = new Map();

    firstValueFrom(
      this.http
        .get<TransaccionListado>(`${this.apiUrl}/${transaccion.id_transaccion}`)
        .pipe(timeout(10000)),
    )
      .then((full) => {
        if (
          this.detailModalTransaccion?.id_transaccion === transaccion.id_transaccion &&
          full &&
          Array.isArray(full.participantes_detalle)
        ) {
          this.detailModalTransaccion = this.buildDetailModalTransaccion({
            ...transaccion,
            participantes_detalle: full.participantes_detalle,
          });
          this.cdr.detectChanges();
        }
      })
      .catch(() => { /* mantiene datos existentes si falla */ });
  }

  closeDetailModal(): void {
    this.detailModalTransaccion = null;
    this.detailSeccionesAbiertas = new Map();
    this.detailSeccionesPagina = new Map();
  }

  canPagarTransaccion(transaccion: TransaccionListado): boolean {
    if (this.isAnuladaTransaccion(transaccion)) {
      return false;
    }

    return this.getParticipantesDetalleForPayment(transaccion).some(
      (detalle) =>
        detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID &&
        this.toCents(Number(detalle.saldo_pendiente ?? 0)) > 0,
    );
  }

  canPagarDetalle(row: DetalleTransaccionListadoRow): boolean {
    return row.quickPayCanPagar;
  }

  canSelectQuickPayDetalle(row: DetalleTransaccionListadoRow): boolean {
    return this.canSelectQuickPayDetalleForMethod(row, this.quickPayBulkSelectedMetodoPagoIdCache);
  }

  isQuickPayDetalleSelected(row: DetalleTransaccionListadoRow): boolean {
    return row.quickPaySelected;
  }

  isQuickPayDetalleSelectionDisabled(row: DetalleTransaccionListadoRow): boolean {
    return row.quickPaySelectionDisabled;
  }

  getQuickPayDetalleSelectionHint(row: DetalleTransaccionListadoRow): string {
    return row.quickPaySelectionHint;
  }

  getQuickPaySinMontoMensaje(row: DetalleTransaccionListadoRow): string {
    return row.transaccion.es_propietario
      ? 'Cuota sin monto asignado. Edita la transacción e ingresa el monto a cobrar para poder pagarla.'
      : 'Cuota sin monto asignado. El titular debe ingresar el monto a cobrar para poder pagarla.';
  }

  private getQuickPayDetalleSelectionHintText(
    row: DetalleTransaccionListadoRow,
    selectedMetodoPagoNombre: string,
  ): string {
    if (row.quickPaySinMontoAsignado) {
      return this.getQuickPaySinMontoMensaje(row);
    }

    if (!this.canPagarDetalle(row)) {
      return 'La cuota ya no tiene saldo pendiente para pagar.';
    }

    if (!this.hasQuickPayMetodoPagoValido(row)) {
      return 'La cuota no tiene un metodo de pago valido para usar pago masivo.';
    }

    if (!this.isQuickPayMetodoPagoCompatible(row)) {
      return `Solo puedes combinar cuotas del mismo metodo de pago (${selectedMetodoPagoNombre}).`;
    }

    return 'Seleccionar para pago masivo.';
  }

  onQuickPayDetalleSelectionChange(
    row: DetalleTransaccionListadoRow,
    event: Event,
  ): void {
    const checked = (event.target as HTMLInputElement).checked;

    if (!checked) {
      this.selectedQuickPayDetalleIds.delete(row.detalle.id);
      this.refreshQuickPaySelectionState();
      return;
    }

    if (this.isQuickPayDetalleSelectionDisabled(row)) {
      (event.target as HTMLInputElement).checked = false;
      return;
    }

    this.selectedQuickPayDetalleIds.add(row.detalle.id);
    this.refreshQuickPaySelectionState();
  }

  clearQuickPayBulkSelection(): void {
    this.selectedQuickPayDetalleIds.clear();
    this.quickPayBulkReferenciaBanco = '';
    this.refreshQuickPaySelectionState();
  }

  async applyQuickPayBulkSelection(): Promise<void> {
    if (!this.canApplyQuickPayBulk) {
      return;
    }

    const selectedRows = this.quickPayBulkSelectedRows.filter((row) =>
      this.canSelectQuickPayDetalle(row),
    );

    if (selectedRows.length === 0) {
      this.clearQuickPayBulkSelection();
      await this.alerts.warning(
        'Sin pagos seleccionados',
        'Selecciona al menos una cuota valida para aplicar el pago masivo.',
      );
      return;
    }

    if (this.hasMixedQuickPayBulkMethods(selectedRows)) {
      await this.alerts.warning(
        'Metodos de pago incompatibles',
        'El pago masivo en Pago Rapido solo permite cuotas del mismo metodo de pago.',
      );
      return;
    }

    const totalCancelado = this.roundMoneyValue(
      selectedRows.reduce((sum, row) => sum + Number(row.detalle.saldo_pendiente ?? 0), 0),
    );
    const confirmed = await this.alerts.confirm(
      'Confirmar pagos masivos',
      `Se marcaran ${selectedRows.length} cuotas como pagadas por un total de $${totalCancelado.toFixed(2)} con la fecha actual. Deseas continuar?`,
      'Pagar lo seleccionado',
      {
        icon: 'warning',
        confirmButtonColor: '#1f7a46',
      },
    );

    if (!confirmed) {
      return;
    }

    this.applyingBulkQuickPayments = true;
    this.refreshQuickPaySelectionState();
    this.errorMessage = '';
    this.successMessage = '';

    try {
      const referenciaBancoMasivo = this.quickPayBulkReferenciaBanco.trim();

      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/aplicar-pagos-masivos`,
            {
              ids_detalle: selectedRows.map((row) => row.detalle.id),
              ...(referenciaBancoMasivo ? { id_referencia_banco: referenciaBancoMasivo } : {}),
            },
            {
              params: { id_usuario: this.currentUserIdValue },
            },
          )
          .pipe(timeout(10000)),
      );

      this.clearQuickPayBulkSelection();
      await this.loadTransacciones();
      this.successMessage = `Se marcaron ${selectedRows.length} cuotas como pagadas por $${totalCancelado.toFixed(2)}. El detalle se actualizo correctamente.`;
      const idsPagados = new Set(selectedRows.map((row) => row.transaccion.id_transaccion));
      const terminadas = this.transacciones.filter(
        (item) => idsPagados.has(item.id_transaccion) && this.canRenovarCuotas(item),
      );

      if (terminadas.length === 1) {
        if (await this.ofrecerRenovacion(terminadas[0], this.successMessage)) {
          await this.loadTransacciones();
        }
      } else {
        await this.alerts.success(
          'Pagos aplicados',
          terminadas.length === 0
            ? this.successMessage
            : `${this.successMessage} ${terminadas.length} transacciones quedaron pagadas por completo; ` +
                'para crearles mas cuotas abre su detalle en el listado.',
        );
      }
    } catch (error) {
      this.clearQuickPayBulkSelection();
      await this.loadTransacciones();
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudieron aplicar los pagos seleccionados.',
      );
      await this.alerts.error('No se pudieron aplicar los pagos', this.errorMessage);
    } finally {
      this.applyingBulkQuickPayments = false;
      this.refreshQuickPaySelectionState();
    }
  }

  canEditTransaccion(transaccion: TransaccionListado): boolean {
    return transaccion.es_propietario;
  }

  canAnularTransaccion(transaccion: TransaccionListado): boolean {
    return transaccion.es_propietario && !this.isAnuladaTransaccion(transaccion);
  }

  canReactivarTransaccion(transaccion: TransaccionListado): boolean {
    return transaccion.es_propietario && this.isAnuladaTransaccion(transaccion);
  }

  isCreditoTransaccion(
    transaccion: Pick<TransaccionListado, 'id_tipo_transaccion' | 'nombre_tipo_transaccion'>,
  ): boolean {
    return this.resolveTipoTransaccion(transaccion) === 'credito';
  }

  isAnuladaTransaccion(transaccion: TransaccionListado): boolean {
    return this.getNormalizedEstadoListado(transaccion.nombre_estado ?? '') === 'anulado';
  }

  async anularTransaccion(
    transaccion: TransaccionListado,
    event?: Event,
  ): Promise<void> {
    event?.stopPropagation();

    if (!this.canAnularTransaccion(transaccion)) {
      return;
    }

    const confirmed = await this.alerts.confirm(
      'Confirmar anulacion',
      `Se anulara la transaccion ${this.getTransaccionAnularLabel(transaccion)}. Todas las cuotas quedaran ANULADO y se limpiaran los pagos aplicados.`,
      'Si, anular',
      {
        icon: 'warning',
        confirmButtonColor: '#dc2626',
      },
    );

    if (!confirmed) {
      return;
    }

    this.successMessage = '';
    this.errorMessage = '';
    this.completingId = transaccion.id_transaccion;

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${transaccion.id_transaccion}/anular`,
            {},
            {
              params: { id_usuario: this.currentUserIdValue },
            },
          )
          .pipe(timeout(10000)),
      );

      if (this.detailModalTransaccion?.id_transaccion === transaccion.id_transaccion) {
        this.closeDetailModal();
      }

      if (
        this.paymentModalOpen &&
        this.paymentModalTransaccion?.id_transaccion === transaccion.id_transaccion
      ) {
        this.closePaymentModal();
      }

      this.successMessage = 'Transaccion anulada correctamente.';
      await this.alerts.success('Transaccion anulada', this.successMessage);
      await this.loadTransacciones();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo anular la transaccion.',
      );
      await this.alerts.error('No se pudo anular', this.errorMessage);
    } finally {
      this.completingId = null;
    }
  }

  async reactivarTransaccion(
    transaccion: TransaccionListado,
    event?: Event,
  ): Promise<void> {
    event?.stopPropagation();

    if (!this.canReactivarTransaccion(transaccion)) {
      return;
    }

    const confirmed = await this.alerts.confirm(
      'Confirmar cambio a pendiente',
      `La transaccion "${transaccion.nombre_forma_pago || `#${transaccion.id_transaccion}`}" volvera a PENDIENTE. Todas las cuotas se reactivaran y se limpiaran los pagos aplicados.`,
      'Si, dejar pendiente',
      {
        icon: 'question',
        confirmButtonColor: '#1f7a46',
      },
    );

    if (!confirmed) {
      return;
    }

    this.successMessage = '';
    this.errorMessage = '';
    this.completingId = transaccion.id_transaccion;

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${transaccion.id_transaccion}/reactivar`,
            {},
            {
              params: { id_usuario: this.currentUserIdValue },
            },
          )
          .pipe(timeout(10000)),
      );

      if (this.detailModalTransaccion?.id_transaccion === transaccion.id_transaccion) {
        this.closeDetailModal();
      }

      if (
        this.paymentModalOpen &&
        this.paymentModalTransaccion?.id_transaccion === transaccion.id_transaccion
      ) {
        this.closePaymentModal();
      }

      this.successMessage = 'Transaccion actualizada a pendiente correctamente.';
      await this.alerts.success('Transaccion en pendiente', this.successMessage);
      await this.loadTransacciones();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo dejar la transaccion en pendiente.',
      );
      await this.alerts.error('No se pudo actualizar', this.errorMessage);
    } finally {
      this.completingId = null;
    }
  }

  closePaymentModal(): void {
    this.paymentModalOpen = false;
    this.paymentTransaccionId = null;
    this.paymentModalTransaccion = null;
    this.paymentModalOpenedAt = 0;
    this.applyingFullPayment = false;
    this.applyingPaymentDetailId = null;
    this.applyingPaymentGroupId = null;
    this.montoAplicarDrafts = {};
    this.referenciaBancoDrafts = {};
    this.cameFromDashboardReminder = false;
    this.refreshPagosDetalleGroups();
  }

  dismissPaymentModal(): void {
    const shouldReturnToDashboard = this.cameFromDashboardReminder;
    this.closePaymentModal();

    if (shouldReturnToDashboard) {
      void this.router.navigate(['/dashboard']);
    }
  }

  onPaymentBackdropClick(event: MouseEvent): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    if (Date.now() - this.paymentModalOpenedAt < 150) {
      return;
    }

    this.dismissPaymentModal();
  }

  closeEditModal(): void {
    this.clearSelection(false);
  }

  cancelEdit(): void {
    this.closeEditModal();
  }

  completeSelectedRegistro(): void {
    if (!this.selectedTransaccion) {
      return;
    }

    void this.completeRegistro(this.selectedTransaccion);
  }

  setFullPago(group: PagoDetalleForm): void {
    if (this.toCents(group.controls.saldo_pendiente.value) <= 0) {
      return;
    }

    this.setMontoAplicarValue(
      group,
      this.formatMoneyInputValue(group.controls.saldo_pendiente.value),
    );
  }

  clearPago(group: PagoDetalleForm): void {
    this.setMontoAplicarValue(group, null);
  }

  isApplyingPago(group: PagoDetalleForm): boolean {
    return this.applyingPaymentDetailId === group.controls.id_detalle.value;
  }

  isPagoCuotaPagada(group: PagoDetalleForm): boolean {
    return (
      this.toCents(group.controls.saldo_pendiente.value) <= 0 &&
      (this.toCents(group.controls.monto_pagado.value) > 0 ||
        this.toCents(group.controls.interes_pagado.value) > 0)
    );
  }

  getPagoPendientes(group: PagoDetalleGroupView): PagoDetalleForm[] {
    return group.cuotas.filter((cuota) => !this.isPagoCuotaPagada(cuota));
  }

  getPagoPagadas(group: PagoDetalleGroupView): PagoDetalleForm[] {
    return group.cuotas.filter((cuota) => this.isPagoCuotaPagada(cuota));
  }

  isPagoPagadasExpanded(group: PagoDetalleGroupView): boolean {
    return this.expandedPaidCuotasGroups.has(group.id_participante);
  }

  togglePagoPagadasExpanded(group: PagoDetalleGroupView): void {
    if (this.expandedPaidCuotasGroups.has(group.id_participante)) {
      this.expandedPaidCuotasGroups.delete(group.id_participante);
    } else {
      this.expandedPaidCuotasGroups.add(group.id_participante);
    }
  }

  isApplyingPagoGroup(group: PagoDetalleGroupView): boolean {
    return this.applyingPaymentGroupId === group.id_participante;
  }

  canApplyPago(group: PagoDetalleForm): boolean {
    if (
      this.toCents(group.controls.saldo_pendiente.value) <= 0 ||
      this.applyingFullPayment ||
      this.applyingPaymentDetailId !== null ||
      this.applyingPaymentGroupId !== null
    ) {
      return false;
    }

    const montoAplicar = this.getMontoAplicarNumericValue(group);

    return (
      !Number.isNaN(montoAplicar) &&
      this.toCents(montoAplicar) > 0 &&
      this.toCents(montoAplicar) <= this.toCents(group.controls.saldo_pendiente.value)
    );
  }

  canApplyPagoGroup(group: PagoDetalleGroupView): boolean {
    if (
      this.applyingFullPayment ||
      this.applyingPaymentDetailId !== null ||
      this.applyingPaymentGroupId !== null
    ) {
      return false;
    }

    return group.cuotas.some((cuota) => this.canApplyPago(cuota));
  }

  normalizePagoAplicarInput(group: PagoDetalleForm): void {
    const sanitizedValue = this.sanitizeMoneyInputValue(this.getMontoAplicarDisplay(group));

    if (sanitizedValue === '') {
      this.setMontoAplicarValue(group, null);
      return;
    }

    const normalizedValue = this.normalizeDecimalValue(Number(sanitizedValue));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    const montoAcotado = Math.min(normalizedValue, group.controls.saldo_pendiente.value);
    this.setMontoAplicarValue(group, this.formatMoneyInputValue(montoAcotado));
  }

  getMontoAplicarDisplay(group: PagoDetalleForm): string {
    return this.montoAplicarDrafts[group.controls.id_detalle.value] ?? '';
  }

  onMontoAplicarDraftChange(value: string, group: PagoDetalleForm): void {
    const sanitizedValue = this.sanitizeMoneyInputValue(value);
    this.setMontoAplicarValue(group, sanitizedValue === '' ? null : sanitizedValue);
  }

  getReferenciaBancoDisplay(group: PagoDetalleForm): string {
    return this.referenciaBancoDrafts[group.controls.id_detalle.value] ?? '';
  }

  onPagoReferenciaBancoDraftChange(value: string, group: PagoDetalleForm): void {
    this.referenciaBancoDrafts[group.controls.id_detalle.value] = (value ?? '')
      .replace(/\D/g, '')
      .slice(0, 20);
  }

  normalizeMontoCuotaInput(
    paymentGroup: PagoDetalleGroupView,
    cuotaGroup: PagoDetalleForm,
  ): void {
    if (this.toCents(cuotaGroup.controls.saldo_pendiente.value) <= 0) {
      return;
    }

    const editableCuotas = paymentGroup.cuotas.filter(
      (cuota) => this.toCents(cuota.controls.saldo_pendiente.value) > 0,
    );

    if (editableCuotas.length === 0) {
      return;
    }

    if (!editableCuotas.includes(cuotaGroup)) {
      return;
    }

    const otherCuotas = editableCuotas.filter((cuota) => cuota !== cuotaGroup);
    const totalEditableCentavos = editableCuotas.reduce(
      (sum, cuota) => sum + this.toCents(cuota.controls.monto_cuota.value),
      0,
    );
    const minimumCurrentCuota = this.getEditableCuotaMinimumCents(cuotaGroup);
    const minimumsOtherCuotas = otherCuotas.map((cuota) =>
      this.getEditableCuotaMinimumCents(cuota),
    );
    const maxCurrentCuota =
      totalEditableCentavos -
      minimumsOtherCuotas.reduce((sum, minimum) => sum + minimum, 0);
    const desiredCuotaCentavos = Math.min(
      Math.max(
        this.toCents(
          this.normalizeDecimalValue(Number(cuotaGroup.controls.monto_cuota.value ?? 0)),
        ),
        minimumCurrentCuota,
      ),
      maxCurrentCuota,
    );
    const remainingCentavos = totalEditableCentavos - desiredCuotaCentavos;
    const redistributedOtherCuotas = this.distributeCentavosWithMinimums(
      remainingCentavos,
      minimumsOtherCuotas,
    );

    this.updateMontoCuotaState(
      cuotaGroup,
      this.centsToAmount(desiredCuotaCentavos),
    );

    otherCuotas.forEach((cuota, index) => {
      this.updateMontoCuotaState(
        cuota,
        this.centsToAmount(redistributedOtherCuotas[index] ?? 0),
      );
    });
  }

  setFullPagoGroup(group: PagoDetalleGroupView): void {
    group.cuotas.forEach((cuota) => {
      if (this.toCents(cuota.controls.saldo_pendiente.value) <= 0) {
        return;
      }

      this.setMontoAplicarValue(
        cuota,
        this.formatMoneyInputValue(cuota.controls.saldo_pendiente.value),
      );
    });
  }

  clearPagoGroup(group: PagoDetalleGroupView): void {
    group.cuotas.forEach((cuota) => {
      if (this.toCents(cuota.controls.saldo_pendiente.value) <= 0) {
        return;
      }

      this.setMontoAplicarValue(cuota, null);
    });
  }

  async applyPagoDetalle(group: PagoDetalleForm): Promise<void> {
    if (!this.isEditing || this.editingTransaccionId === null) {
      return;
    }

    if (this.toCents(group.controls.saldo_pendiente.value) <= 0) {
      return;
    }

    this.normalizePagoAplicarInput(group);
    group.controls.monto_aplicar.markAsTouched();
    group.controls.monto_aplicar.updateValueAndValidity({ emitEvent: false });

    const montoAplicar = this.getMontoAplicarNumericValue(group);

    if (this.toCents(montoAplicar) <= 0) {
      await this.alerts.warning(
        'Monto requerido',
        `Ingresa un monto valido para aplicar el pago de ${group.controls.nombre_mostrado.value}.`,
      );
      return;
    }

    if (
      this.toCents(montoAplicar) > this.toCents(group.controls.saldo_pendiente.value)
    ) {
      await this.alerts.warning(
        'Monto invalido',
        `El monto a pagar de ${group.controls.nombre_mostrado.value} no puede ser mayor al saldo pendiente.`,
      );
      return;
    }

    const partialSplitConfirmed = await this.confirmPartialSplitIfNeeded([
      {
        nombre: group.controls.nombre_mostrado.value,
        montoAplicar,
        saldoPendiente: group.controls.saldo_pendiente.value,
      },
    ]);

    if (!partialSplitConfirmed) {
      return;
    }

    const payload: ApplyPagosPayload = {
      pagos: [
        {
          id_detalle: group.controls.id_detalle.value,
          monto: montoAplicar,
          fecha_pago: this.getPagoFechaPagoValue(group),
          id_referencia_banco: this.getReferenciaBancoDisplay(group).trim() || undefined,
        },
      ],
    };

    this.applyingPaymentDetailId = group.controls.id_detalle.value;

    try {
      await this.applyPagosToCurrentTransaction(
        payload,
        this.buildPagoSuccessMessage([
          {
            nombre: group.controls.nombre_mostrado.value,
            montoAplicar,
            saldoPendiente: group.controls.saldo_pendiente.value,
          },
        ]),
        'No se pudo aplicar el pago de este item.',
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo aplicar el pago de este item.',
      );
      await this.alerts.error('No se pudo aplicar el pago', this.errorMessage);
    } finally {
      this.applyingPaymentDetailId = null;
    }
  }

  async applyPagosGroup(group: PagoDetalleGroupView): Promise<void> {
    if (!this.isEditing || this.editingTransaccionId === null) {
      return;
    }

    const pagosConContexto = group.cuotas
      .map((cuota) => {
        this.normalizePagoAplicarInput(cuota);
        const montoAplicar = this.getMontoAplicarNumericValue(cuota);

        if (
          Number.isNaN(montoAplicar) ||
          this.toCents(montoAplicar) <= 0 ||
          this.toCents(montoAplicar) > this.toCents(cuota.controls.saldo_pendiente.value)
        ) {
          return null;
        }

        return {
          id_detalle: cuota.controls.id_detalle.value,
          monto: montoAplicar,
          fecha_pago: this.getPagoFechaPagoValue(cuota),
          id_referencia_banco: this.getReferenciaBancoDisplay(cuota).trim() || undefined,
          nombre: cuota.controls.nombre_mostrado.value,
          saldoPendiente: cuota.controls.saldo_pendiente.value,
        };
      })
      .filter(
        (
          pago,
        ): pago is {
          id_detalle: number;
          monto: number;
          fecha_pago: string | undefined;
          id_referencia_banco: string | undefined;
          nombre: string;
          saldoPendiente: number;
        } => pago !== null,
      );

    if (pagosConContexto.length === 0) {
      await this.alerts.warning(
        'Sin pagos capturados',
        `Ingresa al menos un monto valido para ${group.nombre_mostrado}.`,
      );
      return;
    }

    const partialSplitConfirmed = await this.confirmPartialSplitIfNeeded(
      pagosConContexto.map((pago) => ({
        nombre: pago.nombre,
        montoAplicar: pago.monto,
        saldoPendiente: pago.saldoPendiente,
      })),
    );

    if (!partialSplitConfirmed) {
      return;
    }

    const pagos = pagosConContexto.map(({ id_detalle, monto, fecha_pago, id_referencia_banco }) => ({
      id_detalle,
      monto,
      fecha_pago,
      id_referencia_banco,
    }));

    this.applyingPaymentGroupId = group.id_participante;

    try {
      await this.applyPagosToCurrentTransaction(
        { pagos },
        this.buildPagoSuccessMessage(
          pagosConContexto.map((pago) => ({
            nombre: pago.nombre,
            montoAplicar: pago.monto,
            saldoPendiente: pago.saldoPendiente,
          })),
        ),
        'No se pudieron aplicar los pagos capturados.',
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudieron aplicar los pagos capturados.',
      );
      await this.alerts.error('No se pudieron aplicar los pagos', this.errorMessage);
    } finally {
      this.applyingPaymentGroupId = null;
    }
  }

  async applyFullPagoGroup(group: PagoDetalleGroupView): Promise<void> {
    if (!this.isEditing || this.editingTransaccionId === null) {
      return;
    }

    const pagos = group.cuotas
      .filter((cuota) => this.toCents(cuota.controls.saldo_pendiente.value) > 0)
      .map((cuota) => ({
        id_detalle: cuota.controls.id_detalle.value,
        monto: cuota.controls.saldo_pendiente.value,
        fecha_pago: this.getPagoFechaPagoValue(cuota),
        id_referencia_banco: this.getReferenciaBancoDisplay(cuota).trim() || undefined,
      }));

    if (pagos.length === 0) {
      return;
    }

    this.applyingPaymentGroupId = group.id_participante;

    try {
      await this.applyPagosToCurrentTransaction(
        { pagos },
        `${group.nombre_mostrado} quedo pagado completamente.`,
        'No se pudo aplicar el pago completo del participante.',
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo aplicar el pago completo del participante.',
      );
      await this.alerts.error('No se pudo aplicar el pago', this.errorMessage);
    } finally {
      this.applyingPaymentGroupId = null;
    }
  }

  get canApplyFullTransaction(): boolean {
    if (
      this.applyingFullPayment ||
      this.applyingPaymentDetailId !== null ||
      this.applyingPaymentGroupId !== null
    ) {
      return false;
    }

    return this.getFullPagoTransaccionControls().some(
      (cuota) => this.toCents(cuota.controls.saldo_pendiente.value) > 0,
    );
  }

  async applyFullPagoTransaccion(): Promise<void> {
    if (!this.isEditing || this.editingTransaccionId === null || !this.canApplyFullTransaction) {
      return;
    }

    const confirmed = await this.alerts.confirm(
      'Confirmar pago total',
      this.paymentModalTransaccion?.es_propietario
        ? 'Se pagaran todas las cuotas pendientes del titular y de los participantes. Deseas continuar?'
        : 'Se pagaran solo las cuotas pendientes del usuario logueado. Deseas continuar?',
      'Aceptar',
      {
        icon: 'warning',
        confirmButtonColor: '#2563eb',
      },
    );

    if (!confirmed) {
      return;
    }

    const pagos = this.getFullPagoTransaccionControls()
      .filter((cuota) => this.toCents(cuota.controls.saldo_pendiente.value) > 0)
      .map((cuota) => ({
        id_detalle: cuota.controls.id_detalle.value,
        monto: cuota.controls.saldo_pendiente.value,
        fecha_pago: this.getPagoFechaPagoValue(cuota),
        id_referencia_banco: this.getReferenciaBancoDisplay(cuota).trim() || undefined,
      }));

    if (pagos.length === 0) {
      return;
    }

    this.applyingFullPayment = true;

    try {
      await this.applyPagosToCurrentTransaction(
        { pagos },
        this.paymentModalTransaccion?.es_propietario
          ? 'Se pagaron todas las cuotas pendientes del titular y participantes.'
          : 'Se pagaron todas las cuotas pendientes del usuario logueado.',
        'No se pudo aplicar el pago total de la transaccion.',
      );
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo aplicar el pago total de la transaccion.',
      );
      await this.alerts.error('No se pudo aplicar el pago', this.errorMessage);
    } finally {
      this.applyingFullPayment = false;
    }
  }

  private getFullPagoTransaccionControls(): PagoDetalleForm[] {
    if (this.paymentModalTransaccion?.es_propietario) {
      return this.pagosDetalleControls;
    }

    return this.pagosDetalleControls.filter((cuota) =>
      this.isPagoDetalleDelUsuarioLogueado(cuota),
    );
  }

  private isPagoDetalleDelUsuarioLogueado(cuota: PagoDetalleForm): boolean {
    const detalle =
      this.getParticipantesDetalleSafe(this.paymentModalTransaccion).find(
        (item) => item.id === cuota.controls.id_detalle.value,
      ) ?? null;

    if (!detalle) {
      return false;
    }

    return this.isDetalleDelUsuarioLogueado(
      detalle,
      this.paymentModalTransaccion?.es_propietario ?? false,
    );
  }

  private clearSelection(clearMessages = true): void {
    this.editingTransaccionId = null;
    this.paymentTransaccionId = null;
    this.selectedTransaccion = null;
    this.paymentModalTransaccion = null;
    this.editorDetallesOriginales = [];
    this.editModalOpen = false;
    this.applyingFullPayment = false;
    this.applyingPaymentDetailId = null;
    this.applyingPaymentGroupId = null;
    this.paymentModalOpen = false;
    this.selectedFormaPago = null;
    this.montoAplicarDrafts = {};
    this.referenciaBancoDrafts = {};
    this.hasManualEstadoSelectionInEdit = false;
    this.isSyncingEstadoTransaccion = false;
    this.titularManualOverride = false;
    this.zeroBalanceFuturePeriodsExpanded = false;
    this.zeroBalancePaidPeriodsExpanded = false;
    this.participantesDetalleArray.clear();
    this.pagosDetalleArray.clear();
    this.refreshPagosDetalleGroups();
    this.isSyncingEstadoTransaccion = true;
    this.transaccionForm.reset({
      fecha_transaccion: '',
      id_tipo_transaccion: null,
      forma_pago: null,
      id_categoria: null,
      id_subcategoria: null,
      entidad_financiera: '',
      tipo_entidad: '',
      usar_participantes: false,
      cuotas_sin_intereses: false,
      recordatorio_pago: false,
      cuotas_fijas: false,
      monto_cuota: null,
      participantes_detalle: [],
      id_estado: null,
      intereses: 0,
      monto: null,
      descripcion: '',
      comentario: null,
    });
    this.isSyncingEstadoTransaccion = false;

    if (clearMessages) {
      this.successMessage = '';
      this.errorMessage = '';
    }
  }

  private loadTransaccionIntoEditor(
    transaccion: TransaccionListado,
    clearMessages = true,
  ): void {
    if (clearMessages) {
      this.successMessage = '';
      this.errorMessage = '';
    }

    const detalles = [...this.getParticipantesDetalleForEditor(transaccion)].sort((left, right) => {
      if (left.es_titular === right.es_titular) {
        if (left.id_participante === right.id_participante) {
          return left.numero_cuota - right.numero_cuota;
        }

        return left.id_participante - right.id_participante;
      }

      return left.es_titular ? -1 : 1;
    });
    const shouldEnableParticipantesEditor = this.shouldEnableParticipantesEditor(
      transaccion,
      detalles,
    );
    const incomeCuotasMode = this.inferIncomeCuotasMode(transaccion, detalles);

    this.editingTransaccionId = transaccion.id_transaccion;
    this.selectedTransaccion = transaccion;
    this.fechaBaseProgramacion = this.normalizeDateOnly(transaccion.fecha) || null;
    this.editorDetallesOriginales = detalles.map((detalle) => ({ ...detalle }));
    this.participantesDetalleArray.clear();
    this.pagosDetalleArray.clear();
    this.hasManualEstadoSelectionInEdit = false;
    this.isSyncingEstadoTransaccion = true;
    this.titularManualOverride = false;
    this.titularSectionDismissed = false;

    this.transaccionForm.reset({
      fecha_transaccion: this.formatDateDisplayFromApi(this.normalizeDateOnly(transaccion.fecha)),
      id_tipo_transaccion: transaccion.id_tipo_transaccion,
      forma_pago: transaccion.id_metodo_pago,
      id_categoria: transaccion.id_categoria,
      id_subcategoria: transaccion.id_subcategoria,
      entidad_financiera: '',
      tipo_entidad: '',
      usar_participantes: shouldEnableParticipantesEditor,
      cuotas_sin_intereses: Boolean(transaccion.cuotas_sin_intereses),
      recordatorio_pago: Boolean(transaccion.recordatorio_pago),
      cuotas_fijas: Number(transaccion.id_tipo_cuota) === TIPO_CUOTA_FIJA_ID,
      monto_cuota: null,
      participantes_detalle: [],
      id_estado: transaccion.id_estado,
      intereses: transaccion.intereses,
      monto: this.resolveEditorMontoBase(transaccion, detalles, incomeCuotasMode),
      descripcion: transaccion.descripcion ?? '',
      comentario: transaccion.comentario ?? null,
    });
    this.isSyncingEstadoTransaccion = false;
    this.updateEditingMontoValidators();

    const detallesAgrupados = this.summarizeDetallesForEditor(detalles);

    if (this.isCuotasFijasActive && !this.tieneCuotasIguales(detalles)) {
      this.transaccionForm.controls.cuotas_fijas.setValue(false, { emitEvent: false });
    }

    const dividirMontoInicial =
      !this.isCuotasFijasActive &&
      this.shouldStartEditingSharedExpenseWithDividedAmount(transaccion, detallesAgrupados);

    detallesAgrupados.forEach((detalle) => {
      const cuotasParticipante = this.getCuotasForParticipante(detalles, detalle.id_participante);
      const modoCuotas =
        !this.isCreditoTransaccion(transaccion) && shouldEnableParticipantesEditor
          ? (dividirMontoInicial ? 'divididas' : 'fijas')
          : detalle.es_titular && this.isCreditoTransaccion(transaccion)
            ? incomeCuotasMode
            : this.inferEditorCuotasMode(cuotasParticipante);
      // La guardada manda; las transacciones sin ese dato la deducen de sus fechas.
      const programacion =
        desdePeriodicidad(
          detalles.find(
            (item) =>
              item.id_participante === detalle.id_participante && desdePeriodicidad(item) !== null,
          ),
        ) ??
        this.inferProgramacionConfig(
          cuotasParticipante,
          this.normalizeDateOnly(transaccion.fecha),
        );
      const montoParticipante = this.resolveEditorParticipanteMontoBase(
        transaccion,
        detalle,
        cuotasParticipante,
        modoCuotas,
      );

      const participanteGroup = this.registerParticipanteDetalleGroup(this.fb.group({
        id_participante: this.fb.control<number | null>(detalle.id_participante),
        nombre_mostrado: this.fb.control(
          detalle.es_titular
            ? this.currentUserDisplayName
            : (detalle.nombre_participante ?? ''),
          { nonNullable: true },
        ),
        es_titular: this.fb.control(detalle.es_titular, { nonNullable: true }),
        dividir_monto: this.fb.control(
          !this.isCreditoTransaccion(transaccion) && shouldEnableParticipantesEditor
            ? dividirMontoInicial
            : false,
          { nonNullable: true },
        ),
        cuotas_mixtas: this.fb.control(false, { nonNullable: true }),
        primera_cuota_pagada: this.fb.control(false, { nonNullable: true }),
        modo_cuotas: this.fb.control<ModoCuotas>(modoCuotas, {
          nonNullable: true,
        }),
        cantidad_cuotas: this.fb.control<number | null>(detalle.total_cuotas, [
          Validators.required,
          Validators.min(detalle.es_titular ? 0 : 1),
          this.wholeNumberValidator(),
        ]),
        tipo_programacion: this.fb.control<ProgramacionCuotaTipo>(programacion.tipo, {
          nonNullable: true,
        }),
        dia_programado: this.fb.control<number | null>(programacion.dia),
        porcentaje: this.fb.control<number | null>(
          this.resolveDetallePercentageFromMonto(Number(transaccion.monto ?? 0), montoParticipante),
          this.getPorcentajeValidatorsForEditor(),
        ),
        monto: this.fb.control<number | null>(
          montoParticipante,
          this.getEditorParticipanteMontoValidators(detalle.es_titular),
        ),
        // Si el participante usa la misma forma de pago que la transaccion, queda como
        // "Heredar del titular" para que siga cualquier cambio de forma de pago.
        id_metodo_pago: this.fb.control<number | null>(
          this.resolveParticipanteMetodoPagoForEditor(
            detalles,
            detalle.id_participante,
            transaccion.id_metodo_pago,
          ),
        ),
        // La nota se repite en todas las cuotas del participante; el titular no tiene.
        nota: this.fb.control<string | null>(
          detalle.es_titular
            ? null
            : (detalles.find(
                (item) => item.id_participante === detalle.id_participante && item.nota,
              )?.nota ?? null),
          [Validators.maxLength(75)],
        ),
        cuotas: this.createCuotasArray(cuotasParticipante, detalle.monto, detalle.total_cuotas),
      }));

      if (this.isVariablePaymentTransactionInEditor && !detalle.es_titular) {
        const porcentajeConfigurado = this.getParticipantePorcentajeSugerido(participanteGroup);

        if (porcentajeConfigurado !== null) {
          participanteGroup.controls.porcentaje.setValue(porcentajeConfigurado, { emitEvent: false });
          participanteGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
        }
      }

      this.participantesDetalleArray.push(participanteGroup);
    });

    if (this.isVariablePaymentTransactionInEditor) {
      const titularGroup = this.participantesDetalleArray.controls.find(
        (group) => group.controls.es_titular.value,
      );
      const porcentajeOtros = this.participantesDetalleArray.controls
        .filter((group) => !group.controls.es_titular.value)
        .reduce((sum, group) => sum + this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0)), 0);

      if (titularGroup) {
        const porcentajeTitular = this.normalizePercentageValue(Math.max(0, 100 - porcentajeOtros));
        titularGroup.controls.porcentaje.setValue(porcentajeTitular, { emitEvent: false });
        titularGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      }
    }

    if (this.hasAppliedPagosInEditor) {
      this.participantesDetalleArray.controls.forEach((group) => {
        this.syncCuotasWithMonto(group);
      });
    }

    detalles.forEach((detalle) => {
      this.pagosDetalleArray.push(
        this.fb.group({
          id_detalle: this.fb.control(detalle.id, { nonNullable: true }),
          id_participante: this.fb.control(detalle.id_participante, { nonNullable: true }),
          nombre_mostrado: this.fb.control(
            detalle.es_titular
              ? `${detalle.nombre_participante ?? 'Titular'} (Titular)`
              : (detalle.nombre_participante ?? 'Participante'),
            { nonNullable: true },
          ),
          es_titular: this.fb.control(detalle.es_titular, { nonNullable: true }),
          numero_cuota: this.fb.control(detalle.numero_cuota, { nonNullable: true }),
          total_cuotas: this.fb.control(detalle.total_cuotas, { nonNullable: true }),
          monto_cuota: this.fb.control(detalle.monto, {
            nonNullable: true,
            validators: [Validators.min(0.01), this.maxTwoDecimalsValidator()],
          }),
          monto_pagado: this.fb.control(detalle.monto_pagado, { nonNullable: true }),
          interes_pagado: this.fb.control(detalle.interes_pagado ?? 0, {
            nonNullable: true,
          }),
          interes_pendiente: this.fb.control(detalle.interes_pendiente ?? 0, {
            nonNullable: true,
          }),
          saldo_pendiente: this.fb.control(detalle.saldo_pendiente, { nonNullable: true }),
            monto_aplicar: this.fb.control<string | number | null>(null, [
              Validators.min(0.01),
              this.maxTwoDecimalsValidator(),
            ]),
          fecha_pago: this.fb.control<string | null>(
            this.formatDateDisplayFromApi(
              this.normalizeDateOnly(detalle.fecha_pago) || this.getCentroamericaTodayIso(),
            ),
          ),
          fecha_programada: this.fb.control<string | null>(detalle.fecha_programada),
          nombre_estado: this.fb.control(detalle.nombre_estado ?? 'Sin estado', {
            nonNullable: true,
          }),
        }),
      );
      this.montoAplicarDrafts[detalle.id] = '';
      this.referenciaBancoDrafts[detalle.id] = '';
    });

    this.refreshPagosDetalleGroups();

    if (this.participantesDetalleArray.length === 0) {
      this.addTitularDetalle();
    }

    if (this.showZeroBalancePeriodGrouping) {
      this.initializeZeroBalanceBasePercentagesFromCurrentContext();
      this.initializeZeroBalanceGeneralProgramacionFromCurrentCuotas();
      this.initializeZeroBalancePeriodPercentagesFromCurrentCuotas();
    }

    if (this.isCuotasFijasActive) {
      this.cargarCuotaFijaDesdePartes();
    } else if (this.isEditingSharedExpenseMode) {
      this.applySharedExpenseCuotaDrivenModeForEdit();
      this.syncCalculatedExpenseMontoForEdit();
    }

    this.onFormaPagoChange();
    this.onCategoriaChange();
    this.refreshEstadoTransaccionForEdit();

    const diagTitular = this.titularDetalleGroup;
    console.warn('[Editor diagnostico] estado tras cargar', {
      transaccionMonto: transaccion.monto,
      formMonto: this.transaccionForm.controls.monto.value,
      titularMontoControl: diagTitular?.controls.monto.value,
      titularModoCuotas: diagTitular?.controls.modo_cuotas.value,
      titularCantidadCuotas: diagTitular?.controls.cantidad_cuotas.value,
      getGroupMontoTarget: diagTitular ? this.getGroupMontoTarget(diagTitular) : null,
      getCuotasTotal: diagTitular ? this.getCuotasTotal(diagTitular) : null,
      getLockedGroupMontoTarget: diagTitular ? this.getLockedGroupMontoTarget(diagTitular) : null,
      isEditingSharedExpenseMode: this.isEditingSharedExpenseMode,
      isEditingSharedExpenseTotalEditable: this.isEditingSharedExpenseTotalEditable,
      showZeroBalancePeriodGrouping: this.showZeroBalancePeriodGrouping,
      hasAppliedPagosInEditor: this.hasAppliedPagosInEditor,
    });
  }

  private async openEditModal(transaccion: TransaccionListado): Promise<void> {
    try {
      this.loadTransaccionIntoEditor(transaccion);
      this.paymentTransaccionId = null;
      this.paymentModalTransaccion = null;
      this.paymentModalOpen = false;
      this.editModalOpen = true;
      this.cdr.detectChanges();
    } catch (error) {
      console.error('Error opening edit modal', error);
      this.errorMessage = 'No se pudieron cargar los datos de la transaccion para editar.';
      await this.alerts.error('No se pudo abrir edicion', this.errorMessage);
    }
  }

  onUsarParticipantesChange(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.setParticipantesEditorEnabled(checked);
  }

  enableParticipantesEditor(): void {
    if (this.hasAppliedPagosInEditor) {
      return;
    }

    this.setParticipantesEditorEnabled(true);
  }

  private setParticipantesEditorEnabled(enabled: boolean): void {
    this.usarParticipantesControl.setValue(enabled);
    this.updateEditingMontoValidators();

    if (enabled) {
      this.titularManualOverride = false;
      if (this.participantesDetalleArray.length === 0) {
        this.addTitularDetalle();
      }
      this.refreshParticipantesMontos();
      return;
    }

    this.titularManualOverride = false;
    this.participantesDetalleArray.clear();
  }

  addTitularDetalle(): void {
    if (this.titularDetalleGroup) {
      return;
    }

    this.titularSectionDismissed = false;

    const titularMontoInicial = this.isEditingSharedExpenseMode
      ? 0
      : (this.transaccionForm.controls.monto.value ?? 0);
    const titularPorcentajeInicial = this.isEditingSharedExpenseMode ? 0 : 100;

    this.participantesDetalleArray.push(
      this.registerParticipanteDetalleGroup(this.fb.group({
        id_participante: this.fb.control<number | null>(
          this.currentUserParticipante?.id_participante ?? null,
        ),
        nombre_mostrado: this.fb.control(this.currentUserDisplayName, { nonNullable: true }),
        es_titular: this.fb.control(true, { nonNullable: true }),
        dividir_monto: this.fb.control(this.isEditingSharedExpenseMode, { nonNullable: true }),
        cuotas_mixtas: this.fb.control(false, { nonNullable: true }),
        primera_cuota_pagada: this.fb.control(false, { nonNullable: true }),
        modo_cuotas: this.fb.control<ModoCuotas>(
          this.isEditingSharedExpenseMode ? 'divididas' : 'fijas',
          { nonNullable: true },
        ),
        cantidad_cuotas: this.fb.control<number | null>(1, [
          Validators.required,
          Validators.min(0),
          this.wholeNumberValidator(),
        ]),
        tipo_programacion: this.fb.control<ProgramacionCuotaTipo>('ninguna', {
          nonNullable: true,
        }),
        dia_programado: this.fb.control<number | null>(null),
        porcentaje: this.fb.control<number | null>(
          titularPorcentajeInicial,
          this.getPorcentajeValidatorsForEditor(),
        ),
        monto: this.fb.control<number | null>(
          titularMontoInicial,
          this.getEditorParticipanteMontoValidators(true),
        ),
        id_metodo_pago: this.fb.control<number | null>(null),
        nota: this.fb.control<string | null>(null),
        cuotas: this.createCuotasArray(undefined, titularMontoInicial, 1),
      })),
    );
    this.syncCalculatedExpenseMontoForEdit();
  }

  addParticipanteDetalle(): void {
    if (!this.titularDetalleGroup) {
      this.addTitularDetalle();
    }

    const dividirMontoInicial = this.titularDetalleGroup?.controls.dividir_monto.value ?? true;
    const modoCuotasInicial: ModoCuotas = dividirMontoInicial ? 'divididas' : 'fijas';
    const cuotasMixtasInicial = this.titularDetalleGroup?.controls.cuotas_mixtas.value ?? false;
    const cuotasTitularIniciales = this.isCuotasFijasActive
      ? this.getCantidadCuotasFijas()
      : this.normalizeCuotasCountValue(
          this.titularDetalleGroup as ParticipanteDetalleForm,
          this.titularDetalleGroup?.controls.cantidad_cuotas.value ?? 1,
        );
    const tipoProgramacionInicial =
      cuotasTitularIniciales > 1
        ? (this.titularDetalleGroup?.controls.tipo_programacion.value ?? 'dia_mes')
        : 'ninguna';
    const diaProgramadoInicial =
      cuotasTitularIniciales > 1
        ? (this.titularDetalleGroup?.controls.dia_programado.value ?? this.getDefaultDiaProgramado())
        : null;

    const newGroup = this.registerParticipanteDetalleGroup(this.fb.group({
      id_participante: this.fb.control<number | null>(null, [Validators.required]),
      nombre_mostrado: this.fb.control('', { nonNullable: true }),
      es_titular: this.fb.control(false, { nonNullable: true }),
      dividir_monto: this.fb.control(dividirMontoInicial, { nonNullable: true }),
      cuotas_mixtas: this.fb.control(cuotasMixtasInicial, { nonNullable: true }),
      primera_cuota_pagada: this.fb.control(false, { nonNullable: true }),
      modo_cuotas: this.fb.control<ModoCuotas>(modoCuotasInicial, { nonNullable: true }),
      cantidad_cuotas: this.fb.control<number | null>(cuotasTitularIniciales, [
        Validators.required,
        Validators.min(1),
        this.wholeNumberValidator(),
      ]),
      tipo_programacion: this.fb.control<ProgramacionCuotaTipo>(tipoProgramacionInicial, {
        nonNullable: true,
      }),
      dia_programado: this.fb.control<number | null>(diaProgramadoInicial),
      porcentaje: this.fb.control<number | null>(
        this.isEditingSharedExpenseMode ? 0 : null,
        this.getPorcentajeValidatorsForEditor(),
      ),
      monto: this.fb.control<number | null>(
        this.isEditingSharedExpenseMode ? 0 : null,
        this.getEditorParticipanteMontoValidators(false),
      ),
      id_metodo_pago: this.fb.control<number | null>(
        this.transaccionForm.controls.forma_pago.value,
      ),
      nota: this.fb.control<string | null>(null, [Validators.maxLength(75)]),
      cuotas: this.createCuotasArray(undefined, 0, cuotasTitularIniciales),
    }));

    this.participantesDetalleArray.push(newGroup);
    this.applyDismissedTitularDefaultShare(newGroup);

    if (this.showZeroBalancePeriodGrouping) {
      this.applyZeroBalanceGeneralCuotasCount(this.getZeroBalanceGeneralCuotasCount());
      this.syncZeroBalanceSharedStateFromPeriods();
      return;
    }

    this.syncCalculatedExpenseMontoForEdit();
  }

  /** Grupos de participante con el campo de nota desplegado con el boton "+". */
  private readonly notaParticipanteAbierta = new WeakSet<ParticipanteDetalleForm>();

  isNotaParticipanteVisible(group: ParticipanteDetalleForm): boolean {
    if (group.controls.es_titular.value) {
      return false;
    }

    return this.notaParticipanteAbierta.has(group) || Boolean(group.controls.nota.value?.trim());
  }

  /** "+" muestra el campo de nota; "-" lo oculta y deja la nota en null. */
  toggleNotaParticipante(group: ParticipanteDetalleForm): void {
    if (this.isNotaParticipanteVisible(group)) {
      this.notaParticipanteAbierta.delete(group);
      group.controls.nota.setValue(null);
      return;
    }

    this.notaParticipanteAbierta.add(group);
  }

  /**
   * Nota que se muestra para una cuota: la del participante o, si es null, la de la
   * transaccion (titular). Solo es visual: en la tabla la nota del participante sigue null.
   */
  getNotaVisibleDetalle(
    transaccion: Pick<TransaccionListado, 'comentario'> | null | undefined,
    detalle?: Pick<ParticipanteDetalleListado, 'nota'> | null,
  ): string | null {
    return detalle?.nota?.trim() || transaccion?.comentario?.trim() || null;
  }

  /**
   * Nota propia de un participante dentro de una transaccion (sin respaldo a la del
   * titular): se usa en las secciones por participante de los modales.
   */
  getNotaVisibleParticipante(
    transaccion: TransaccionListado | null | undefined,
    idParticipante: number,
  ): string | null {
    const detalleConNota = (transaccion?.participantes_detalle ?? []).find(
      (detalle) => detalle.id_participante === idParticipante && detalle.nota?.trim(),
    );

    return detalleConNota?.nota?.trim() || null;
  }

  /**
   * Nota del encabezado de los modales (detalle, edicion y pago): la del participante
   * del usuario logueado; si no tiene, la del titular (comentario de la transaccion).
   */
  getNotaEncabezadoModal(transaccion: TransaccionListado | null | undefined): string | null {
    if (!transaccion) {
      return null;
    }

    const esPropietario = Boolean(transaccion.es_propietario);
    const detalleConNota = (transaccion.participantes_detalle ?? []).find(
      (detalle) =>
        !detalle.es_titular &&
        detalle.nota?.trim() &&
        this.isDetalleDelUsuarioLogueado(detalle, esPropietario),
    );

    return this.getNotaVisibleDetalle(transaccion, detalleConNota);
  }

  removeParticipanteDetalle(index: number): void {
    this.participantesDetalleArray.removeAt(index);

    if (!this.getAdditionalParticipants().length) {
      this.titularManualOverride = false;
    }

    if (this.showZeroBalancePeriodGrouping) {
      this.redistributeZeroBalancePeriodsFromPercentages();
      return;
    }

    if (this.isCuotasFijasActive) {
      this.repartirCuotaFija();
      return;
    }

    if (this.isEditingSharedExpenseMode) {
      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    this.rebalanceTitularParticipation();
  }

  onFormaPagoChange(forceSingleCuotaDefault = false): void {
    const formaPagoId = this.transaccionForm.controls.forma_pago.value;
    this.selectedFormaPago =
      this.formasPago.find((item) => item.id_forma === formaPagoId) ?? null;

    if (!this.selectedFormaPago) {
      this.transaccionForm.patchValue({
        entidad_financiera: '',
        tipo_entidad: '',
        cuotas_sin_intereses: false,
      });
      if (forceSingleCuotaDefault) {
        this.refreshProgramacionForAllGroups(true);
      }
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (this.isCashFormaPagoSelected) {
      this.transaccionForm.patchValue({
        entidad_financiera: '',
        tipo_entidad: '',
      });

      if (!this.showCuotasSinInteresesOption) {
        this.transaccionForm.controls.cuotas_sin_intereses.setValue(false, {
          emitEvent: false,
        });
      }

      if (forceSingleCuotaDefault) {
        this.refreshProgramacionForAllGroups(true);
      }
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    const entidad =
      this.entidadesFinancieras.find(
        (item) => item.id_entidad === this.selectedFormaPago?.id_entidad,
      ) ?? null;
    const tipoEntidad =
      this.tiposEntidad.find((item) => item.id_tipo_entidad === entidad?.tipo_entidad) ?? null;

    this.transaccionForm.patchValue({
      entidad_financiera: entidad?.nombre_entidad ?? '',
      tipo_entidad: tipoEntidad?.descripcion ?? '',
    });

    if (!this.showCuotasSinInteresesOption) {
      this.transaccionForm.controls.cuotas_sin_intereses.setValue(false, {
        emitEvent: false,
      });
    }

    if (forceSingleCuotaDefault) {
      this.refreshProgramacionForAllGroups(true);
    }
    this.refreshEstadoTransaccionForEdit();
  }

  onCategoriaChange(): void {
    const subcategoriaId = this.transaccionForm.controls.id_subcategoria.value;

    if (
      subcategoriaId &&
      !this.filteredSubcategorias.some((item) => item.id_subcategoria === subcategoriaId)
    ) {
      this.transaccionForm.patchValue({
        id_subcategoria: null,
      });
    }
  }

  private refreshEstadoTransaccionForEdit(): void {
    if (!this.isEditing) {
      return;
    }

    if (this.hasManualEstadoSelectionInEdit) {
      return;
    }

    const estadoName = this.resolveEstadoTransaccionNameForEdit();
    const estadoSeleccionado =
      this.estadosTransaccion.find(
        (item) => item.nombre_estado.trim().toUpperCase() === estadoName,
      ) ?? null;

    if (!estadoSeleccionado) {
      return;
    }

    this.isSyncingEstadoTransaccion = true;
    this.transaccionForm.controls.id_estado.setValue(estadoSeleccionado.id_estado, {
      emitEvent: false,
    });
    this.transaccionForm.controls.id_estado.updateValueAndValidity({
      emitEvent: false,
    });
    this.isSyncingEstadoTransaccion = false;
  }

  private resolveEstadoTransaccionNameForEdit(): string {
    return this.isEditingIncomeMode
      ? this.resolveIncomeEstadoNameForEdit()
      : this.resolveExpenseEstadoNameForEdit();
  }

  private resolveExpenseEstadoNameForEdit(): string {
    if (this.selectedTransaccion && this.isAnuladaTransaccion(this.selectedTransaccion)) {
      return 'ANULADO';
    }

    if (!this.hasAppliedPagosInEditor) {
      return this.isImmediatePaymentSelectedForEdit ? 'PAGADO' : 'PENDIENTE';
    }

    const detalles = this.buildDetallesEstadoSnapshotForEdit();
    const hayPendientes = detalles.some(
      (detalle) => detalle.saldoPendienteCentavos > 0 || detalle.cuotaVariableSinDefinir,
    );
    const hayPagados = detalles.some(
      (detalle) => detalle.montoPagadoTotalCentavos > 0,
    );

    if (!hayPendientes && (hayPagados || this.isImmediatePaymentSelectedForEdit)) {
      return 'PAGADO';
    }

    // Con cuotas pagadas y pendientes el estado es PAGO PARCIAL. Enviar PENDIENTE
    // haria que el API reactive la transaccion y limpie los pagos aplicados.
    return hayPagados ? 'PAGO PARCIAL' : 'PENDIENTE';
  }

  private resolveIncomeEstadoNameForEdit(): string {
    if (this.selectedTransaccion && this.isAnuladaTransaccion(this.selectedTransaccion)) {
      return 'ANULADO';
    }

    const detalles = this.buildDetallesEstadoSnapshotForEdit();

    if (detalles.length === 0) {
      return 'PENDIENTE';
    }

    if (detalles.every((detalle) => detalle.saldoPendienteCentavos === 0)) {
      return 'PAGADO';
    }

    if (
      this.hasAppliedPagosInEditor &&
      detalles.some((detalle) => detalle.montoPagadoTotalCentavos > 0)
    ) {
      return 'PAGO PARCIAL';
    }

    return 'PENDIENTE';
  }

  private buildDetallesEstadoSnapshotForEdit(): Array<{
    fecha_programada: string | null;
    montoPagadoTotalCentavos: number;
    saldoPendienteCentavos: number;
    cuotaVariableSinDefinir: boolean;
  }> {
    const detallesPorParticipante = new Map<number, ParticipanteDetalleListado[]>();

    [...this.editorDetallesOriginales]
      .filter((detalle) => detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID)
      .sort((left, right) => {
        if (left.id_participante !== right.id_participante) {
          return left.id_participante - right.id_participante;
        }

        if (left.numero_cuota !== right.numero_cuota) {
          return left.numero_cuota - right.numero_cuota;
        }

        return left.id - right.id;
      })
      .forEach((detalle) => {
        const detallesParticipante =
          detallesPorParticipante.get(detalle.id_participante) ?? [];
        detallesParticipante.push(detalle);
        detallesPorParticipante.set(detalle.id_participante, detallesParticipante);
      });

    const esPagoVariable = this.isVariablePaymentTransactionInEditor;

    return this.participantesDetalleArray.controls.flatMap((group) => {
      const cuotasActuales = this.getCuotasPayload(group);
      const idParticipante = group.controls.id_participante.value;
      const detallesOriginales =
        idParticipante !== null
          ? (detallesPorParticipante.get(idParticipante) ?? [])
          : [];

      return cuotasActuales.map((cuota, index) => {
        const detalleOriginal = detallesOriginales[index] ?? null;
        const montoCuotaCentavos = this.toCents(
          this.normalizeDecimalValue(Number(cuota.monto ?? 0)),
        );
        const montoPagadoCentavos = this.toCents(
          Number(detalleOriginal?.monto_pagado ?? 0),
        );
        const interesPagadoCentavos = this.toCents(
          Number(detalleOriginal?.interes_pagado ?? 0),
        );
        const interesPendienteCentavos = Math.max(
          0,
          this.toCents(Number(detalleOriginal?.interes_pendiente ?? 0)),
        );

        // Igual que el API (isCuotaVariableSinDefinir): en pagos variables una cuota en
        // 0.00 sin pagos y no marcada como pagada sigue abierta (monto por definir).
        const cuotaVariableSinDefinir =
          esPagoVariable &&
          montoCuotaCentavos === 0 &&
          montoPagadoCentavos + interesPagadoCentavos === 0 &&
          (detalleOriginal?.nombre_estado ?? '').trim().toUpperCase() !== 'PAGADO';

        return {
          fecha_programada:
            cuota.fecha_programada ?? detalleOriginal?.fecha_programada ?? null,
          montoPagadoTotalCentavos:
            Math.max(0, montoPagadoCentavos) + Math.max(0, interesPagadoCentavos),
          saldoPendienteCentavos:
            Math.max(0, montoCuotaCentavos - montoPagadoCentavos) +
            interesPendienteCentavos,
          cuotaVariableSinDefinir,
        };
      });
    });
  }

  async onSubmit(): Promise<void> {
    this.successMessage = '';
    this.errorMessage = '';

    this.normalizeFormForSubmit();
    this.refreshEstadoTransaccionForEdit();

    if (!this.isEditing || this.editingTransaccionId === null) {
      await this.alerts.warning(
        'Selecciona una transaccion',
        'Elige una transaccion del listado antes de guardar cambios.',
      );
      return;
    }

    if (this.usarParticipantesControl.value && this.participantesDetalleArray.length === 0) {
      this.addTitularDetalle();
    }

    if (
      this.usarParticipantesControl.value &&
      !this.hasAppliedPagosInEditor &&
      !this.showZeroBalancePeriodGrouping
    ) {
      this.refreshParticipantesMontos();
    } else if (this.showZeroBalancePeriodGrouping) {
      this.syncZeroBalanceSharedStateFromPeriods();
    }

    this.transaccionForm.markAllAsTouched();
    this.participantesDetalleArray.markAllAsTouched();

    if (this.transaccionForm.invalid) {
      await this.alerts.warning(
        'Formulario incompleto',
        this.buildIncompleteFormMessage(),
      );
      return;
    }

    if (this.isCuotasFijasActive && this.getMontoCuotaFijaCentavos() <= 0) {
      await this.alerts.warning(
        'Monto por cuota requerido',
        'Ingresa el monto de la cuota mensual antes de guardar.',
      );
      return;
    }

    if (!this.validateCuotasConfiguration()) {
      await this.alerts.warning(
        'Cuotas inconsistentes',
        'La suma de cuotas del titular y de cada participante debe cubrir exactamente su monto.',
      );
      return;
    }

    if (!(await this.confirmEstadoMasivoChangeIfNeeded())) {
      return;
    }

    const formValue = this.transaccionForm.getRawValue();
    const participantesDetalle = this.usarParticipantesControl.value
      ? this.participantesDetalleArray.controls
          .filter((group) => !group.controls.es_titular.value)
          .map((group) => ({
            id_participante: group.controls.id_participante.value,
            monto: this.getGroupMontoTarget(group),
            cantidad_cuotas: group.controls.cantidad_cuotas.value,
            cuotas: this.getCuotasPayload(group),
            id_metodo_pago: group.controls.id_metodo_pago.value,
            primera_cuota_pagada:
              this.isCuotasMixtasActive && Boolean(group.controls.primera_cuota_pagada.value),
            nota: group.controls.nota.value?.trim() || null,
            ...aPeriodicidad(
              group.controls.tipo_programacion.value,
              group.controls.dia_programado.value,
            ),
          }))
      : [];
    const hasAdditionalParticipants = participantesDetalle.length > 0;

    if (
      this.usarParticipantesControl.value &&
      hasAdditionalParticipants &&
      participantesDetalle.some(
        (detalle) =>
          detalle.id_participante === null ||
          detalle.monto === null ||
          detalle.cantidad_cuotas === null ||
          detalle.cuotas.length === 0,
      )
    ) {
      await this.alerts.warning(
        'Participantes incompletos',
        'Completa el nombre y el monto de cada participante antes de guardar.',
      );
      return;
    }

    const montoTotal =
      this.hasAppliedPagosInEditor &&
      this.selectedTransaccion &&
      !this.isVariablePaymentTransactionInEditor
        ? Number(this.selectedTransaccion.monto)
        : this.getResolvedSubmitMontoTotal(Number(formValue.monto ?? 0));
    const montoTitular = this.titularDetalleGroup
      ? this.getGroupMontoTarget(this.titularDetalleGroup)
      : 0;
    const montoParticipantes = participantesDetalle.reduce(
      (sum, detalle) => sum + Number(detalle.monto ?? 0),
      0,
    );

    if (
      !this.validateMontoCubiertoPorParticipantes(
        montoTotal,
        montoTitular,
        montoParticipantes,
        hasAdditionalParticipants,
      )
    ) {
      console.warn('[Monto inconsistente] diagnostico', {
        montoTotal,
        montoTitular,
        montoParticipantes,
        hasAdditionalParticipants,
        montoTotalCents: this.toCents(montoTotal),
        montoTitularCents: this.toCents(montoTitular),
        sumaCents: this.toCents(montoTitular + montoParticipantes),
        hasAppliedPagosInEditor: this.hasAppliedPagosInEditor,
        isVariablePaymentTransactionInEditor: this.isVariablePaymentTransactionInEditor,
        hasZeroBalanceCuotasInEditor: this.hasZeroBalanceCuotasInEditor,
        showZeroBalancePeriodGrouping: this.showZeroBalancePeriodGrouping,
        selectedTransaccionMonto: this.selectedTransaccion?.monto,
        selectedTransaccionIdTipoCuota: this.selectedTransaccion?.id_tipo_cuota,
        formValueMonto: formValue.monto,
        transaccionFormMonto: this.transaccionForm.controls.monto.value,
      });
      await this.alerts.warning(
        'Monto inconsistente',
        'La suma del titular y los participantes debe cubrir exactamente el monto total de la transaccion.',
      );
      return;
    }

    // El backend exige al menos una cuota para el titular. Si el titular quedo sin
    // participacion (p. ej. al reasignar su parte a otro participante) se envia una
    // sola cuota en 0; sin grupo de titular se envia el residuo no cubierto.
    const cuotasTitularForm = this.titularDetalleGroup
      ? this.getCuotasPayload(this.titularDetalleGroup)
      : [];
    const cuotasTitular: CuotaPayload[] =
      cuotasTitularForm.length > 0
        ? cuotasTitularForm
        : [{
            monto: this.titularDetalleGroup
              ? 0
              : this.normalizeDecimalValue(Math.max(0, montoTotal - montoParticipantes)),
            fecha_programada: this.getSingleCuotaDefaultFechaProgramada(),
          }];

    const periodicidadTitular = aPeriodicidad(
      this.titularDetalleGroup?.controls.tipo_programacion.value ?? 'ninguna',
      this.titularDetalleGroup?.controls.dia_programado.value,
    );

    const payload: UpdateTransaccionPayload = {
      fecha: this.normalizeDateInputValue(formValue.fecha_transaccion ?? '') ?? '',
      monto: montoTotal,
      id_tipo_cuota: this.isVariablePaymentTransactionInEditor
        ? TIPO_CUOTA_VARIABLE_ID
        : this.esCuotasFijasEnEditor
          ? TIPO_CUOTA_FIJA_ID
          : TIPO_CUOTA_DEFINIDA_ID,
      pago_variable: this.isVariablePaymentTransactionInEditor,
      cuotas_sin_intereses:
        this.showCuotasSinInteresesOption && Boolean(formValue.cuotas_sin_intereses),
      recordatorio_pago: Boolean(formValue.recordatorio_pago),
      // Con pagos aplicados se conserva la marca aunque el reparto este bloqueado.
      id_tipo_transaccion: formValue.id_tipo_transaccion as TipoTransaccionId,
      id_metodo_pago: formValue.forma_pago as number,
      id_categoria: formValue.id_categoria as number,
      id_subcategoria: formValue.id_subcategoria ?? null,
      id_estado: formValue.id_estado as number,
      descripcion: formValue.descripcion ?? '',
      comentario: formValue.comentario?.trim() || null,
      pagocompartido: Boolean(this.usarParticipantesControl.value && hasAdditionalParticipants),
      titular_primera_cuota_pagada: Boolean(
        this.isCuotasMixtasActive && this.titularDetalleGroup?.controls.primera_cuota_pagada.value,
      ),
      cantidad_cuotas_titular: cuotasTitular.length,
      cuotas_titular: cuotasTitular,
      id_tipo_periodicidad_titular: periodicidadTitular.id_tipo_periodicidad,
      dia_programado_titular: periodicidadTitular.dia_programado,
    };

    if (payload.pagocompartido) {
      const titularMetodoPagoId = formValue.forma_pago as number;
      payload.participantes_detalle = participantesDetalle.map((detalle) => {
        const item: {
          id_participante: number;
          monto: number;
          cantidad_cuotas: number;
          cuotas: typeof detalle.cuotas;
          id_metodo_pago?: number;
          primera_cuota_pagada?: boolean;
          nota: string | null;
          id_tipo_periodicidad: number | null;
          dia_programado: number | null;
        } = {
          id_participante: detalle.id_participante as number,
          monto: Number(detalle.monto),
          cantidad_cuotas: Number(detalle.cantidad_cuotas),
          cuotas: detalle.cuotas,
          // Siempre se envia: null limpia la nota (se repite en todas las cuotas).
          nota: detalle.nota,
          id_tipo_periodicidad: detalle.id_tipo_periodicidad,
          dia_programado: detalle.dia_programado,
        };
        const participanteMetodo = detalle.id_metodo_pago;
        if (participanteMetodo && participanteMetodo !== titularMetodoPagoId) {
          item.id_metodo_pago = participanteMetodo;
        }
        if (detalle.primera_cuota_pagada) {
          item.primera_cuota_pagada = true;
        }
        return item;
      });
    } else {
      payload.participantes_detalle = undefined;
    }

    if (
      this.hasAppliedPagosInEditor &&
      this.selectedTransaccion &&
      this.hasCambioFormaPagoEnEditor(payload)
    ) {
      const nuevaForma =
        this.formasPago.find((item) => item.id_forma === payload.id_metodo_pago)?.nombre_forma ??
        'la nueva forma de pago';
      const alcance = await this.alerts.choose(
        'Cambiar forma de pago',
        `Esta transaccion tiene cuotas pagadas. Deseas aplicar "${nuevaForma}" a todas las cuotas (pagadas y pendientes) o solo a las cuotas pendientes?`,
        'Solo pendientes',
        'Todas las cuotas',
      );

      if (alcance === null) {
        return;
      }

      payload.aplicar_metodo_pago_a_pagadas = alcance === 'deny';
    }

    this.saving = true;

    try {
      await firstValueFrom(
        this.http
          .patch(`${this.apiUrl}/${this.editingTransaccionId}`, payload, {
            params: { id_usuario: this.currentUserIdValue },
          })
          .pipe(timeout(10000)),
      );

      this.successMessage = 'Transaccion actualizada correctamente.';
      await this.alerts.success('Transaccion actualizada', this.successMessage);
      await this.loadTransacciones();
      this.closeEditModal();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo actualizar la transaccion.',
      );
      await this.alerts.error('No se pudo guardar', this.errorMessage);
    } finally {
      this.saving = false;
    }
  }

  async completeRegistro(transaccion: TransaccionListado): Promise<void> {
    this.successMessage = '';
    this.errorMessage = '';
    this.completingId = transaccion.id_transaccion;

    try {
      await firstValueFrom(
        this.http
          .patch(
            `${this.apiUrl}/${transaccion.id_transaccion}/completar`,
            {},
            {
              params: { id_usuario: this.currentUserIdValue },
            },
          )
          .pipe(timeout(10000)),
      );

      this.successMessage = 'Registro completado correctamente.';
      await this.alerts.success('Registro completado', this.successMessage);
      await this.loadTransacciones();
    } catch (error) {
      this.errorMessage = this.getErrorMessage(
        error,
        'No se pudo completar el registro de la transaccion.',
      );
      await this.alerts.error('No se pudo completar', this.errorMessage);
    } finally {
      this.completingId = null;
    }
  }

  normalizeMoneyInput(controlName: 'monto'): void;
  normalizeMoneyInput(controlName: 'monto', group: ParticipanteDetalleForm): void;
  normalizeMoneyInput(controlName: 'monto', group?: ParticipanteDetalleForm): void {
    const control = group
      ? (group.get(controlName) as FormControl<number | null>)
      : (this.transaccionForm.get(controlName) as FormControl<number | null>);
    const rawValue = control.value;

    if (rawValue === null || rawValue === undefined) {
      return;
    }

    const normalizedValue = Number(rawValue);

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    control.setValue(this.normalizeDecimalValue(normalizedValue), { emitEvent: false });
    control.updateValueAndValidity({ emitEvent: false });

    if (group) {
      if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
        this.titularManualOverride = true;
      }

      this.markGroupAmountAsManual(group);
      this.updatePorcentajeFromMonto(group, this.shouldRebalanceCounterpart(group));
      this.ajustarCuotaFijaALasPartes();
    } else if (this.usarParticipantesControl.value) {
      if (this.isEditingSharedExpenseTotalEditable) {
        this.syncCalculatedExpenseMontoForEdit();
      } else if (!this.showZeroBalancePeriodGrouping) {
        // En modo pago variable (periodos) los montos por cuota ya estan definidos
        // por periodo; refreshParticipantesMontos() los reconstruye desde el
        // porcentaje agregado del grupo y machaca los valores exactos por periodo.
        this.refreshParticipantesMontos();
      }
    } else {
      this.syncStandaloneMontoToTitular();
    }

    this.refreshEstadoTransaccionForEdit();
  }

  onMontoInput(event?: Event): void {
    if (this.isMoneyInputPendingDecimal(event)) {
      return;
    }

    if (!this.usarParticipantesControl.value) {
      this.syncStandaloneMontoToTitular();
      return;
    }

    if (this.isEditingSharedExpenseTotalEditable) {
      this.syncCalculatedExpenseMontoForEdit();
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    this.refreshParticipantesMontos();
  }

  onMoneyInputActivate(event: Event): void {
    const input = event.target as HTMLInputElement | null;

    if (!input || input.readOnly || input.disabled) {
      return;
    }

    if (input.dataset['sanitize'] === 'percentage') {
      if (input.type === 'number') {
        input.dataset['replaceOnNextInput'] = 'true';
        return;
      }

      setTimeout(() => input.setSelectionRange(0, input.value.length));
      return;
    }

    const sanitizedValue = this.sanitizeMoneyInputValue(input.value);

    if (!sanitizedValue) {
      return;
    }

    const numericValue = Number(sanitizedValue);

    if (Number.isNaN(numericValue) || this.toCents(numericValue) !== 0) {
      return;
    }

    setTimeout(() => input.setSelectionRange(0, input.value.length));
  }

  onMontoKeydown(event: KeyboardEvent): void {
    const input = event.target as HTMLInputElement | null;
    const maxDecimals = Number(input?.dataset['decimals'] ?? '2');
    const sanitizeValue =
      input?.dataset['sanitize'] === 'percentage'
        ? (value: string) => this.sanitizePercentageInputValue(value)
        : (value: string) => this.sanitizeMoneyInputValue(value);

    if (input?.dataset['replaceOnNextInput'] === 'true') {
      const allowedReplacementKeys = new Set(['Backspace', 'Delete']);

      if (/^\d$/.test(event.key) || allowedReplacementKeys.has(event.key)) {
        event.preventDefault();
        input.dataset['replaceOnNextInput'] = 'false';
        input.value = /^\d$/.test(event.key) ? event.key : '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }

      if (this.isDecimalSeparatorKey(event.key)) {
        event.preventDefault();
        input.dataset['replaceOnNextInput'] = 'false';
        input.value = '0.';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
    }

    this.blockDecimalInput(event, Number.isFinite(maxDecimals) ? maxDecimals : 2, sanitizeValue);
  }

  normalizePercentageInput(group: ParticipanteDetalleForm): void {
    const control = group.controls.porcentaje;
    const rawValue = control.value;

    if (this.isEditingSharedExpenseMode) {
      if (this.showZeroBalancePeriodGrouping) {
        this.clearDismissedTitularFullShareDefault(group);
        this.recalculateZeroBalanceSharedPercentageDistribution(group);
        return;
      }

      if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
        this.titularManualOverride = true;
      }

      this.clearDismissedTitularFullShareDefault(group);
      this.recalculateSharedExpensePercentageDistribution(group);
      return;
    }

    if (rawValue === null || rawValue === undefined) {
      if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
        this.titularManualOverride = true;
      }

      this.clearDismissedTitularFullShareDefault(group);
      this.markGroupAmountAsAutomatic(group);
      this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    const normalizedValue = Number(rawValue);

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    const boundedValue = this.normalizePercentageValue(normalizedValue);
    control.setValue(boundedValue, { emitEvent: false });
    control.updateValueAndValidity({ emitEvent: false });

    if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
      this.titularManualOverride = true;
    }

    this.clearDismissedTitularFullShareDefault(group);
    this.markGroupAmountAsAutomatic(group);
    this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
    this.refreshEstadoTransaccionForEdit();
  }

  normalizeCuotasInput(group: ParticipanteDetalleForm): void {
    const control = group.controls.cantidad_cuotas;
    const rawValue = control.value;

    if (rawValue === null || rawValue === undefined) {
      return;
    }

    const normalizedValue = this.normalizeCuotasCountValue(group, rawValue);

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    control.setValue(normalizedValue, { emitEvent: false });
    control.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasCount(group);
  }

  onCuotasInput(event: Event, group: ParticipanteDetalleForm): void {
    const input = event.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    if (!rawValue.trim()) {
      return;
    }

    const normalizedValue = this.normalizeCuotasCountValue(group, rawValue);

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    group.controls.cantidad_cuotas.setValue(normalizedValue, { emitEvent: false });
    group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });

    if (this.getCuotasArray(group).length !== normalizedValue) {
      this.syncCuotasCount(group);
      this.cdr.detectChanges();
    }
  }

  onTipoProgramacionChange(group: ParticipanteDetalleForm): void {
    if (this.hasAppliedPagosInEditor) {
      return;
    }

    this.ensureProgramacionConfig(group);
    this.refreshProgramacionCuotas(group);
    this.refreshEstadoTransaccionForEdit();
  }

  onDiaProgramadoBlur(group: ParticipanteDetalleForm): void {
    if (this.hasAppliedPagosInEditor) {
      return;
    }

    const diaControl = group.controls.dia_programado;
    const rawValue = diaControl.value;

    if (rawValue === null || rawValue === undefined) {
      diaControl.setValue(this.getDefaultDiaProgramado(), { emitEvent: false });
    } else {
      diaControl.setValue(this.normalizeDiaProgramado(Number(rawValue)), { emitEvent: false });
    }

    diaControl.updateValueAndValidity({ emitEvent: false });
    this.refreshProgramacionCuotas(group);
    this.refreshEstadoTransaccionForEdit();
  }

  onDividirMontoChange(group: ParticipanteDetalleForm): void {
    if (
      this.hasAppliedPagosInEditor ||
      this.isEditingSharedExpenseCuotasDesdeFechaProgramadaMode
    ) {
      return;
    }

    if (this.isCuotasFijasActive) {
      this.desactivarCuotasFijas();
      return;
    }

    const gruposObjetivo =
      this.isEditingSharedExpenseMode && group.controls.es_titular.value
        ? this.participantesDetalleArray.controls
        : [group];

    const dividirMontoActivado = Boolean(group.controls.dividir_monto.value);

    gruposObjetivo.forEach((targetGroup) => {
      targetGroup.controls.dividir_monto.setValue(group.controls.dividir_monto.value, {
        emitEvent: false,
      });
      targetGroup.controls.modo_cuotas.setValue(
        group.controls.dividir_monto.value ? 'divididas' : 'fijas',
        { emitEvent: false },
      );
      targetGroup.controls.modo_cuotas.updateValueAndValidity({ emitEvent: false });

      if (dividirMontoActivado) {
        targetGroup.controls.cuotas_mixtas.setValue(false, { emitEvent: false });
        targetGroup.controls.cuotas_mixtas.updateValueAndValidity({ emitEvent: false });
      }

      this.onCuotaModeChange(targetGroup);
    });
  }

  onCuotaModeChange(group: ParticipanteDetalleForm): void {
    if (this.hasAppliedPagosInEditor) {
      return;
    }

    const montoObjetivoActual = this.getCuotasTotal(group);

    if (this.shouldPreserveGroupTargetOnCuotaModeChange(group)) {
      group.controls.monto.setValue(
        this.getMontoInputValueForTarget(group, montoObjetivoActual),
        { emitEvent: false },
      );
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
    }

    if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
      this.titularManualOverride = true;
    }

    if (!this.isEditingIncomeMode) {
      this.updatePorcentajeFromMonto(group, this.shouldRebalanceCounterpart(group));
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (group.controls.es_titular.value) {
      this.syncCuotasWithMonto(group);
    } else {
      this.updatePorcentajeFromMonto(group, this.shouldRebalanceCounterpart(group));
    }
    this.refreshEstadoTransaccionForEdit();
  }

  private shouldPreserveGroupTargetOnCuotaModeChange(
    _group: ParticipanteDetalleForm,
  ): boolean {
    return !this.isEditingIncomeMode;
  }

  onParticipantePorcentajeInput(group: ParticipanteDetalleForm, event?: Event): void {
    if (!this.canEditParticipantePorcentaje(group)) {
      return;
    }

    const input = event?.target as HTMLInputElement | null;

    if (input?.type === 'number') {
      const rawValue = input.value.trim();

      group.controls.porcentaje.setValue(
        (rawValue === '' ? null : Number(rawValue)) as number | null,
        { emitEvent: false },
      );
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });

      if (this.isEditingSharedExpenseMode) {
        if (this.showZeroBalancePeriodGrouping) {
          this.clearDismissedTitularFullShareDefault(group);
          this.recalculateZeroBalanceSharedPercentageDistribution(group);
          return;
        }

        if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
          this.titularManualOverride = true;
        }

        this.clearDismissedTitularFullShareDefault(group);
        this.recalculateSharedExpensePercentageDistribution(group);
        return;
      }

      if (!rawValue) {
        if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
          this.titularManualOverride = true;
        }

        this.clearDismissedTitularFullShareDefault(group);
        this.markGroupAmountAsAutomatic(group);
        this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
        this.refreshEstadoTransaccionForEdit();
        return;
      }

      if (Number.isNaN(Number(rawValue))) {
        return;
      }

      if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
        this.titularManualOverride = true;
      }

      this.clearDismissedTitularFullShareDefault(group);
      this.markGroupAmountAsAutomatic(group);
      this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (input) {
      input.dataset['replaceOnNextInput'] = 'false';
    }

    this.sanitizePercentageInput(group, event);
    this.refreshEstadoTransaccionForEdit();
  }

  onParticipanteMontoInput(group: ParticipanteDetalleForm, event?: Event): void {
    if (!this.canEditParticipanteMonto(group)) {
      return;
    }

    if (this.isMoneyInputPendingDecimal(event)) {
      return;
    }

    if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
      this.titularManualOverride = true;
    }

    this.clearDismissedTitularFullShareDefault(group);
    this.markGroupAmountAsManual(group);
    this.updatePorcentajeFromMonto(group, this.shouldRebalanceCounterpart(group));
    this.refreshEstadoTransaccionForEdit();
  }

  onCuotaMontoInput(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
    event?: Event,
  ): void {
    if (this.isCuotaMontoReadonly(group) || this.isCuotaBloqueadaEnEditor(group, cuotaIndex)) {
      return;
    }

    if (this.isMoneyInputPendingDecimal(event)) {
      return;
    }

    if (!this.isEditingSharedExpenseMode) {
      this.syncLastCuotaWithMonto(group);
      return;
    }

    if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
      this.titularManualOverride = true;
    }

    this.markGroupAmountAsManual(group);
    this.syncSharedExpenseGroupFromCuotas(group);
  }

  normalizeCuotaMontoInput(group: ParticipanteDetalleForm, cuotaIndex: number): void {
    const cuotasArray = this.getCuotasArray(group);
    const cuotaGroup = cuotasArray.at(cuotaIndex);

    if (!cuotaGroup) {
      return;
    }

    const rawValue = cuotaGroup.controls.monto.value;

    if (rawValue === null || rawValue === undefined) {
      return;
    }

    const normalizedValue = this.normalizeDecimalValue(Number(rawValue));

    if (Number.isNaN(normalizedValue)) {
      return;
    }

    cuotaGroup.controls.monto.setValue(normalizedValue, { emitEvent: false });
    cuotaGroup.controls.monto.updateValueAndValidity({ emitEvent: false });

    if (
      this.isEditingSharedExpenseMode &&
      !this.isCuotaMontoReadonly(group) &&
      !this.isCuotaBloqueadaEnEditor(group, cuotaIndex)
    ) {
      if (!this.isEditingIncomeMode && group.controls.es_titular.value) {
        this.titularManualOverride = true;
      }

      this.clearDismissedTitularFullShareDefault(group);
      this.markGroupAmountAsManual(group);
      this.syncSharedExpenseGroupFromCuotas(group);
      return;
    }

    this.syncLastCuotaWithMonto(group);
  }

  onReferenciaBancoInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const sanitized = (input?.value ?? '').replace(/\D/g, '').slice(0, 20);

    this.quickPayBulkReferenciaBanco = sanitized;

    if (input) {
      input.value = sanitized;
    }
  }

  onMontoPaste(event: ClipboardEvent): void {
    const input = event.target as HTMLInputElement | null;
    const sanitizeValue =
      input?.dataset['sanitize'] === 'percentage'
        ? (value: string) => this.sanitizePercentageInputValue(value)
        : (value: string) => this.sanitizeMoneyInputValue(value);

    this.sanitizeDecimalPaste(event, sanitizeValue);
  }

  onParticipanteSelectionChange(group: ParticipanteDetalleForm): void {
    const participanteIdPrevio = this.participanteSeleccionPrevia.get(group) ?? null;
    const participanteId = group.controls.id_participante.value;

    // Las cuotas con pagos aplicados pertenecen a ese participante: no se pueden pasar a otro.
    if (this.participanteTienePagosAplicados(participanteIdPrevio)) {
      group.controls.id_participante.setValue(participanteIdPrevio, { emitEvent: false });
      void this.alerts.warning(
        'No se puede cambiar el participante',
        'Este participante ya tiene pagos aplicados en la transaccion.',
      );
      return;
    }

    const participante =
      this.participantes.find((item) => item.id_participante === participanteId) ?? null;

    group.controls.nombre_mostrado.setValue(participante?.nombre_participante ?? '', {
      emitEvent: false,
    });
    this.participanteSeleccionPrevia.set(group, participanteId);

    // Cambio de un participante por otro: la nueva persona hereda el mismo monto, cuotas
    // y programacion; solo cambia quien debe pagar.
    if (participanteIdPrevio !== null && participanteId !== null) {
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (this.hasAppliedPagosInEditor) {
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (this.shouldDefaultToFullShare(group)) {
      this.assignFullShareToGroup(group);
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    if (
      participante?.porcentaje_participacion !== null &&
      participante?.porcentaje_participacion !== undefined
    ) {
      const porcentajeParticipante = this.normalizePercentageValue(
        Number(participante.porcentaje_participacion),
      );

      group.controls.porcentaje.setValue(porcentajeParticipante, {
        emitEvent: false,
      });
      this.markGroupAmountAsAutomatic(group);

      if (this.isEditingSharedExpenseMode) {
        if (this.showZeroBalancePeriodGrouping) {
          const percentages = this.ensureZeroBalancePeriodPercentages(group);
          for (let index = 0; index < percentages.length; index += 1) {
            percentages[index] = porcentajeParticipante;
          }
          this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
          this.recalculateZeroBalanceSharedPercentageDistribution(group);
        } else {
          this.recalculateSharedExpensePercentageDistribution(group);
        }
      } else {
        this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
      }
    }

    this.refreshEstadoTransaccionForEdit();
  }

  isParticipanteOptionDisabled(
    participanteId: number,
    currentGroup: ParticipanteDetalleForm,
  ): boolean {
    return this.participantesDetalleArray.controls.some(
      (group) =>
        group !== currentGroup &&
        !group.controls.es_titular.value &&
        group.controls.id_participante.value === participanteId,
    );
  }

  trackTransaccion(index: number, transaccion: TransaccionListado): number {
    return transaccion.id_transaccion;
  }

  trackDetalleTransaccion(index: number, row: DetalleTransaccionListadoRow): number {
    return row.detalle.id;
  }

  trackQuickPayMetodoGroup(index: number, group: QuickPayMetodoGroup): string {
    return group.key;
  }

  trackDetalleCuota(_index: number, detalle: ParticipanteDetalleListado): number {
    return detalle.id;
  }

  getDetalleRowParticipanteLabel(row: DetalleTransaccionListadoRow): string {
    if (row.detalle.es_titular) {
      return this.currentUserDisplayName;
    }

    return row.detalle.nombre_participante || 'Participante';
  }

  getDetalleRowCategoriaLabel(row: DetalleTransaccionListadoRow): string {
    const categoria = row.categoria?.trim() || 'Sin categoria';
    const subcategoria = row.subcategoria?.trim();
    return subcategoria ? `${categoria} / ${subcategoria}` : categoria;
  }

  getTransaccionTitle(
    transaccion: Pick<TransaccionListado, 'descripcion' | 'id_transaccion'> | null | undefined,
  ): string {
    const descripcion = transaccion?.descripcion;
    return typeof descripcion === 'string' && descripcion.length > 0
      ? descripcion
      : `Sin descripcion (${transaccion?.id_transaccion ?? '-'})`;
  }

  getTransaccionTableLabel(
    transaccion: Pick<TransaccionListado, 'descripcion' | 'id_transaccion'> | null | undefined,
  ): string {
    return `#${transaccion?.id_transaccion ?? '-'} - ${this.getTransaccionTitle(transaccion)}`;
  }

  getTransaccionModalTitle(
    transaccion: Pick<TransaccionListado, 'descripcion' | 'id_transaccion'> | null | undefined,
  ): string {
    const descripcion =
      typeof transaccion?.descripcion === 'string' && transaccion.descripcion.length > 0
        ? transaccion.descripcion
        : 'Sin descripcion';
    return `${descripcion} #${transaccion?.id_transaccion ?? '-'}`;
  }

  getDetailModalCuotas(): ParticipanteDetalleListado[] {
    if (!this.detailModalTransaccion) {
      return [];
    }

    return this.detailModalTransaccion.participantes_detalle ?? [];
  }

  getDetailModalMontoCuota(): number {
    const vigente = this.getDetailModalCuotaVigente();
    const numeroCuotaVigente = vigente?.numero_cuota ?? 1;

    return this.roundMoneyValue(
      this.getDetailModalCuotas()
        .filter((d) => d.numero_cuota === numeroCuotaVigente)
        .reduce((sum, d) => sum + Number(d.monto ?? 0), 0),
    );
  }

  getDetailModalMontoPagado(): number {
    return this.roundMoneyValue(
      this.getDetailModalCuotas().reduce(
        (sum, d) => sum + this.getDetalleMontoPagadoTotal(d),
        0,
      ),
    );
  }

  private getDetailModalCuotaVigente(): ParticipanteDetalleListado | null {
    const userCuotas = this.getDetailModalCurrentUserCuotas()
      .slice()
      .sort((a, b) => a.numero_cuota - b.numero_cuota);

    if (userCuotas.length === 0) {
      return null;
    }

    const today = this.getDateOnlyValue(new Date());

    return (
      userCuotas.find((d) => {
        const estado = (d.nombre_estado ?? '').toLowerCase();
        const estaPagada = estado.includes('pagado') || estado.includes('anulado');
        if (!estaPagada) {
          return true;
        }

        // Una cuota pagada por adelantado sigue siendo la vigente hasta que llegue su fecha programada.
        const scheduledDate = this.parseIsoDateOnly(d.fecha_programada);
        return scheduledDate ? scheduledDate >= today : false;
      }) ?? userCuotas[userCuotas.length - 1]
    );
  }

  getPaymentModalMontoCuota(): number {
    const transaccionOriginal =
      this.transacciones.find((item) => item.id_transaccion === this.paymentTransaccionId) ??
      this.paymentModalTransaccion;

    if (!transaccionOriginal) {
      return 0;
    }

    const transaccionConInteres = this.buildTransaccionWithInteresEnCuotas(transaccionOriginal);

    return this.roundMoneyValue(
      this.getParticipantesDetalleSafe(transaccionConInteres)
        .filter((d) => d.numero_cuota === 1)
        .reduce((sum, d) => sum + Number(d.monto ?? 0), 0),
    );
  }

  getDetailModalCuotaActual(): string {
    const vigente = this.getDetailModalCuotaVigente();
    return vigente ? `${vigente.numero_cuota}/${vigente.total_cuotas}` : '';
  }

  getDetailModalMetodoPago(): string {
    const cuotaUsuario = this.getDetailModalCurrentUserCuotas()[0];
    return (
      cuotaUsuario?.nombre_forma_pago ||
      this.detailModalTransaccion?.nombre_forma_pago ||
      '-'
    );
  }

  /**
   * Indica si la transaccion del modal de detalle genera intereses: la forma de pago debe
   * calcular intereses y la transaccion no debe estar marcada como cuotas sin intereses.
   */
  getDetailModalCalculaInteres(): { calcula: boolean; motivo: string } {
    const transaccion = this.detailModalTransaccion;
    if (!transaccion) {
      return { calcula: false, motivo: '' };
    }

    const cuotaUsuario = this.getDetailModalCurrentUserCuotas()[0];
    const idMetodo = Number(cuotaUsuario?.id_metodo_pago ?? transaccion.id_metodo_pago);
    const formaPago = this.formasPago.find((item) => item.id_forma === idMetodo) ?? null;

    if (transaccion.cuotas_sin_intereses) {
      return { calcula: false, motivo: 'Cuotas sin intereses' };
    }
    if (formaPago?.calcula_interes !== true) {
      return { calcula: false, motivo: 'La forma de pago no genera intereses' };
    }

    const tasa = Number(transaccion.tasa_interes_anual ?? formaPago.tasa_anual);
    return {
      calcula: true,
      motivo: Number.isFinite(tasa) && tasa > 0 ? `Tasa anual ${tasa.toFixed(2)}%` : 'Segun la forma de pago',
    };
  }

  getPaymentModalMetodoPago(): string {
    const detalles = this.getParticipantesDetalleSafe(this.paymentModalTransaccion);
    const participantesUnicos = new Set(detalles.map((detalle) => detalle.id_participante));
    const detalleParticipante = participantesUnicos.size === 1 ? detalles[0] : null;
    return (
      detalleParticipante?.nombre_forma_pago ||
      this.paymentModalTransaccion?.nombre_forma_pago ||
      '-'
    );
  }

  getDetailModalCurrentUserCuotas(): ParticipanteDetalleListado[] {
    const esPropietario = this.detailModalTransaccion?.es_propietario ?? false;
    return this.getDetailModalCuotas().filter((d) =>
      this.isDetalleDelUsuarioLogueado(d, esPropietario),
    );
  }

  getDetailModalOtherParticipantGroups(): Array<{
    id_participante: number;
    nombre: string;
    cuotas: ParticipanteDetalleListado[];
  }> {
    const esPropietario = this.detailModalTransaccion?.es_propietario ?? false;
    const others = this.getDetailModalCuotas().filter(
      (d) => !this.isDetalleDelUsuarioLogueado(d, esPropietario),
    );
    const groupMap = new Map<
      number,
      { id_participante: number; nombre: string; cuotas: ParticipanteDetalleListado[] }
    >();
    for (const cuota of others) {
      if (!groupMap.has(cuota.id_participante)) {
        groupMap.set(cuota.id_participante, {
          id_participante: cuota.id_participante,
          nombre: cuota.nombre_participante?.trim() || '-',
          cuotas: [],
        });
      }
      groupMap.get(cuota.id_participante)!.cuotas.push(cuota);
    }
    return Array.from(groupMap.values()).map((group) => ({
      ...group,
      cuotas: [...group.cuotas].sort((left, right) => left.numero_cuota - right.numero_cuota),
    }));
  }

  /**
   * Secciones (acordeon) del detalle: primero el usuario logueado, luego el titular y
   * despues cada participante,
   * cada una con todas sus cuotas ordenadas por numero de cuota.
   */
  getDetailModalParticipantSections(): DetailParticipantSection[] {
    const esPropietario = this.detailModalTransaccion?.es_propietario ?? false;
    const secciones = new Map<number, DetailParticipantSection>();

    for (const detalle of this.getDetailModalCuotas()) {
      let seccion = secciones.get(detalle.id_participante);

      if (!seccion) {
        const nombre =
          detalle.nombre_participante?.trim() ||
          (detalle.es_titular ? (esPropietario ? this.currentUserDisplayName : 'Titular') : '-');
        seccion = {
          id_participante: detalle.id_participante,
          nombre,
          esTitular: detalle.es_titular,
          esUsuarioLogueado: this.isDetalleDelUsuarioLogueado(detalle, esPropietario),
          cuotas: [],
        };
        secciones.set(detalle.id_participante, seccion);
      }

      seccion.cuotas.push(detalle);
    }

    return Array.from(secciones.values())
      .map((seccion) => ({
        ...seccion,
        cuotas: [...seccion.cuotas].sort((left, right) => left.numero_cuota - right.numero_cuota),
      }))
      .sort(
        (left, right) =>
          Number(right.esUsuarioLogueado) - Number(left.esUsuarioLogueado) ||
          Number(right.esTitular) - Number(left.esTitular),
      );
  }

  /**
   * Por defecto solo esta abierto el acordeon del usuario logueado (sea titular o
   * participante). Si el usuario no tiene cuotas en la transaccion, se abre el del titular.
   */
  isDetailSectionOpen(seccion: DetailParticipantSection): boolean {
    const abierta = this.detailSeccionesAbiertas.get(seccion.id_participante);
    if (abierta !== undefined) {
      return abierta;
    }
    if (seccion.esUsuarioLogueado) {
      return true;
    }
    return seccion.esTitular && this.getDetailModalCurrentUserCuotas().length === 0;
  }

  toggleDetailSection(seccion: DetailParticipantSection): void {
    this.detailSeccionesAbiertas.set(seccion.id_participante, !this.isDetailSectionOpen(seccion));
  }

  getDetailSectionTotalPages(seccion: DetailParticipantSection): number {
    return Math.max(1, Math.ceil(seccion.cuotas.length / this.detailModalCuotasPageSize));
  }

  getDetailSectionPage(seccion: DetailParticipantSection): number {
    const pagina = this.detailSeccionesPagina.get(seccion.id_participante) ?? 1;
    return Math.min(Math.max(1, pagina), this.getDetailSectionTotalPages(seccion));
  }

  getDetailSectionPageItems(seccion: DetailParticipantSection): ParticipanteDetalleListado[] {
    const inicio = (this.getDetailSectionPage(seccion) - 1) * this.detailModalCuotasPageSize;
    return seccion.cuotas.slice(inicio, inicio + this.detailModalCuotasPageSize);
  }

  getDetailSectionPageStart(seccion: DetailParticipantSection): number {
    return seccion.cuotas.length === 0
      ? 0
      : (this.getDetailSectionPage(seccion) - 1) * this.detailModalCuotasPageSize + 1;
  }

  getDetailSectionPageEnd(seccion: DetailParticipantSection): number {
    return Math.min(
      this.getDetailSectionPage(seccion) * this.detailModalCuotasPageSize,
      seccion.cuotas.length,
    );
  }

  changeDetailSectionPage(seccion: DetailParticipantSection, delta: number): void {
    this.detailSeccionesPagina.set(
      seccion.id_participante,
      Math.min(
        this.getDetailSectionTotalPages(seccion),
        Math.max(1, this.getDetailSectionPage(seccion) + delta),
      ),
    );
  }

  getDetailSectionPagadas(seccion: DetailParticipantSection): number {
    return seccion.cuotas.filter(
      (detalle) => (detalle.nombre_estado ?? '').trim().toUpperCase() === 'PAGADO',
    ).length;
  }

  getDetalleMontoSinInteres(detalle: ParticipanteDetalleListado): number {
    return Number(detalle.monto_sin_interes ?? detalle.monto) || 0;
  }

  /** Total del participante: suma de montos de sus cuotas mas sus intereses. */
  getDetailSectionTotal(seccion: DetailParticipantSection): number {
    const total = seccion.cuotas.reduce(
      (acc, detalle) =>
        acc +
        this.getDetalleMontoSinInteres(detalle) +
        (Number(detalle.interes_pagado) || 0) +
        (Number(detalle.interes_pendiente) || 0),
      0,
    );
    return Math.round(total * 100) / 100;
  }

  trackDetailSection(_index: number, seccion: DetailParticipantSection): number {
    return seccion.id_participante;
  }

  getDetailModalRelationText(
    transaccion: Pick<
      TransaccionListado,
      'pagocompartido' | 'participantes_detalle' | 'es_propietario' | 'enviado_por'
    > | null | undefined,
  ): string {
    if (!transaccion?.pagocompartido) {
      return 'Titular';
    }

    if (!transaccion.es_propietario) {
      return `Recibido de: ${transaccion.enviado_por?.trim() || 'Titular'}`;
    }

    const participantes = Array.from(
      new Set(
        this.getParticipantesDetalleSafe(transaccion)
          .filter((detalle) => !detalle.es_titular)
          .map((detalle) => detalle.nombre_participante?.trim() || 'Participante')
          .filter((value) => value.length > 0),
      ),
    );

    return participantes.length > 0
      ? `Compartido con: ${participantes.join(', ')}`
      : 'Titular';
  }

  getDetailModalSenderDisplay(
    transaccion: Pick<
      TransaccionListado,
      'pagocompartido' | 'participantes_detalle' | 'es_propietario' | 'titular'
    > | null | undefined,
  ): string {
    return this.getDetailModalRelationText(transaccion);
  }

  private getTransaccionAnularLabel(
    transaccion: Pick<
      TransaccionListado,
      'descripcion' | 'id_transaccion' | 'nombre_forma_pago'
    > | null | undefined,
  ): string {
    const descripcion = transaccion?.descripcion?.trim() || `#${transaccion?.id_transaccion ?? '-'}`;
    const metodoPago = transaccion?.nombre_forma_pago?.trim() || 'Sin metodo de pago';
    return `${descripcion} -${metodoPago}`;
  }

  get hasAppliedPagosInEditor(): boolean {
    return this.editorDetallesOriginales.some((detalle) =>
      this.detalleTienePagosAplicados(detalle),
    );
  }

  isCuotaBloqueadaEnEditor(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): boolean {
    const detalle = this.getDetalleEditorPorCuota(group, cuotaIndex);
    return detalle ? this.detalleTienePagosAplicados(detalle) : false;
  }

  getCuotaDetalleEditor(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): ParticipanteDetalleListado | null {
    const detalle = this.getDetalleEditorPorCuota(group, cuotaIndex);

    return detalle ? this.getDetalleWithAdjustedInteres(detalle) : null;
  }

  getPaymentGroupAccentColor(index: number): string {
    const accentPalette = ['#2f6fed', '#ea580c', '#7c3aed', '#0f766e', '#c2410c', '#be185d'];
    return accentPalette[index % accentPalette.length];
  }

  private getQuickPayMethodAccentPalette(
    metodoPagoId: number | null,
    metodoPagoNombre: string | null | undefined,
  ): QuickPayAccentPalette {
    const metodoNormalizado = this.normalizeText(metodoPagoNombre ?? '');

    if (metodoNormalizado.includes('efectivo')) {
      return {
        accent: '#16a34a',
        border: '#bbf7d0',
        soft: '#f0fdf4',
        glow: 'rgba(22, 163, 74, 0.10)',
        chipBorder: '#bbf7d0',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#166534',
        methodBorder: '#86efac',
        methodBg: '#dcfce7',
        methodColor: '#166534',
      };
    }

    if (
      metodoNormalizado.includes('credito') ||
      metodoNormalizado.includes('credit') ||
      metodoNormalizado.includes('tc') ||
      metodoNormalizado.includes('tarjeta')
    ) {
      return {
        accent: '#7c3aed',
        border: '#ddd6fe',
        soft: '#f5f3ff',
        glow: 'rgba(124, 58, 237, 0.10)',
        chipBorder: '#ddd6fe',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#5b21b6',
        methodBorder: '#d8b4fe',
        methodBg: '#f3e8ff',
        methodColor: '#7e22ce',
      };
    }

    if (metodoNormalizado.includes('debito') || metodoNormalizado.includes('débito')) {
      return {
        accent: '#2563eb',
        border: '#bfdbfe',
        soft: '#eff6ff',
        glow: 'rgba(37, 99, 235, 0.10)',
        chipBorder: '#bfdbfe',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#1d4ed8',
        methodBorder: '#93c5fd',
        methodBg: '#dbeafe',
        methodColor: '#1d4ed8',
      };
    }

    if (
      metodoNormalizado.includes('transfer') ||
      metodoNormalizado.includes('deposit') ||
      metodoNormalizado.includes('banco')
    ) {
      return {
        accent: '#0f766e',
        border: '#99f6e4',
        soft: '#f0fdfa',
        glow: 'rgba(15, 118, 110, 0.10)',
        chipBorder: '#99f6e4',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#0f766e',
        methodBorder: '#5eead4',
        methodBg: '#ccfbf1',
        methodColor: '#115e59',
      };
    }

    const paletteCycle: QuickPayAccentPalette[] = [
      {
        accent: '#7c3aed',
        border: '#ddd6fe',
        soft: '#f5f3ff',
        glow: 'rgba(124, 58, 237, 0.10)',
        chipBorder: '#ddd6fe',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#5b21b6',
        methodBorder: '#d8b4fe',
        methodBg: '#f3e8ff',
        methodColor: '#7e22ce',
      },
      {
        accent: '#2563eb',
        border: '#bfdbfe',
        soft: '#eff6ff',
        glow: 'rgba(37, 99, 235, 0.10)',
        chipBorder: '#bfdbfe',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#1d4ed8',
        methodBorder: '#93c5fd',
        methodBg: '#dbeafe',
        methodColor: '#1d4ed8',
      },
      {
        accent: '#0f766e',
        border: '#99f6e4',
        soft: '#f0fdfa',
        glow: 'rgba(15, 118, 110, 0.10)',
        chipBorder: '#99f6e4',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#0f766e',
        methodBorder: '#5eead4',
        methodBg: '#ccfbf1',
        methodColor: '#115e59',
      },
      {
        accent: '#ea580c',
        border: '#fed7aa',
        soft: '#fff7ed',
        glow: 'rgba(234, 88, 12, 0.10)',
        chipBorder: '#fed7aa',
        chipBg: 'rgba(255, 255, 255, 0.94)',
        chipColor: '#c2410c',
        methodBorder: '#fdba74',
        methodBg: '#ffedd5',
        methodColor: '#c2410c',
      },
    ];

    if (metodoPagoId === null) {
      return paletteCycle[0];
    }

    return paletteCycle[Math.abs(metodoPagoId) % paletteCycle.length];
  }

  getTipoTransaccionSign(
    transaccion: Pick<TransaccionListado, 'id_tipo_transaccion' | 'nombre_tipo_transaccion'>,
  ): string {
    const tipo = this.resolveTipoTransaccion(transaccion);

    if (tipo === 'credito') {
      return '+';
    }

    if (tipo === 'debito') {
      return '-';
    }

    return '';
  }

  getTipoTransaccionClass(
    transaccion: Pick<TransaccionListado, 'id_tipo_transaccion' | 'nombre_tipo_transaccion'>,
  ): string {
    const tipo = this.resolveTipoTransaccion(transaccion);

    if (tipo === 'credito') {
      return 'transaction-type-credito';
    }

    if (tipo === 'debito') {
      return 'transaction-type-debito';
    }

    return '';
  }

  getEstadoClass(nombreEstado: string | null | undefined): string {
    const estadoOriginal = this.normalizeText(nombreEstado ?? '');

    if (estadoOriginal === 'pago parcial') {
      return 'status-pill-parcial';
    }

    const estado = this.getNormalizedEstadoListado(nombreEstado ?? '');

    switch (estado) {
      case 'pendiente':
        return 'status-pill-pendiente';
      case 'anulado':
        return 'status-pill-anulada';
      case 'pagado':
        return 'status-pill-completado';
      case 'sin registro':
        return 'status-pill-sin-registro';
      default:
        return 'status-pill-default';
    }
  }

  private syncSelectedTransaccionWithFilters(): void {
    const filtered = this.filteredTransacciones;

    if (filtered.length === 0) {
      this.clearSelection(false);
      return;
    }

    if (
      this.paymentTransaccionId !== null &&
      !this.transacciones.some((item) => item.id_transaccion === this.paymentTransaccionId)
    ) {
      this.closePaymentModal();
    } else if (this.paymentTransaccionId !== null) {
      this.paymentModalTransaccion =
        this.transacciones.find(
          (item) => item.id_transaccion === this.paymentTransaccionId,
        ) ?? null;
    }

    if (
      this.editingTransaccionId !== null &&
      filtered.some((item) => item.id_transaccion === this.editingTransaccionId)
    ) {
      const currentSelection = filtered.find(
        (item) => item.id_transaccion === this.editingTransaccionId,
      );

      if (currentSelection) {
        this.selectedTransaccion = currentSelection;
        this.loadTransaccionIntoEditor(currentSelection, false);
      }

      return;
    }
  }

  private getParticipantesDetalleSafe(
    transaccion: Pick<TransaccionListado, 'participantes_detalle'> | null | undefined,
  ): ParticipanteDetalleListado[] {
    return Array.isArray(transaccion?.participantes_detalle)
      ? transaccion.participantes_detalle
      : [];
  }

  private getParticipantesDetalleForEditor(
    transaccion: Pick<TransaccionListado, 'participantes_detalle'> | null | undefined,
  ): ParticipanteDetalleListado[] {
    return this.getParticipantesDetalleSafe(transaccion)
      .filter((detalle) => detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID)
      .map((detalle) => ({
        ...detalle,
        fecha_pago: this.normalizeDateOnly(detalle.fecha_pago),
        fecha_programada: this.normalizeDateOnly(detalle.fecha_programada),
      }));
  }

  private getParticipantesDetalleForPayment(
    transaccion: Pick<
      TransaccionListado,
      'es_propietario' | 'participantes_detalle'
    > | null | undefined,
  ): ParticipanteDetalleListado[] {
    const detalles = this.getParticipantesDetalleSafe(transaccion).filter(
      (detalle) => detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID,
    );

    if (transaccion?.es_propietario) {
      return detalles;
    }

    const detallesAsociados = detalles.filter((detalle) =>
      this.isDetalleDelUsuarioLogueado(detalle, false),
    );

    return detallesAsociados.length > 0 ? detallesAsociados : detalles;
  }

  private getParticipantesDetalleParaQuickPayRows(
    transaccion: Pick<
      TransaccionListado,
      'es_propietario' | 'participantes_detalle'
    > | null | undefined,
  ): ParticipanteDetalleListado[] {
    const detalles = this.getParticipantesDetalleSafe(transaccion).filter(
      (detalle) => detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID,
    );

    const detallesAsociados = detalles.filter(
      (detalle) =>
        this.isDetalleDelUsuarioLogueado(detalle, !!transaccion?.es_propietario) ||
        this.isOtrosParticipanteDetalle(detalle),
    );

    if (detallesAsociados.length > 0) {
      return detallesAsociados;
    }

    // Sin match: solo mostrar como propio un gasto individual (un unico
    // detalle) que no este explicitamente vinculado a otro usuario. Con
    // varios participantes, mostrarlos todos filtraria pagos ajenos de un
    // gasto compartido.
    if (detalles.length === 1) {
      const unico = detalles[0];
      const vinculadoAOtroUsuario =
        unico.id_usuario_relacionado !== null &&
        unico.id_usuario_relacionado !== undefined &&
        unico.id_usuario_relacionado !== this.currentUserIdValue;

      return vinculadoAOtroUsuario ? [] : detalles;
    }

    return [];
  }

  private syncQuickPayBulkSelectionWithFilters(): void {
    this.refreshQuickPayFilterState(true);
  }

  private refreshQuickPayFilterState(syncSelectionWithFilters = false): void {
    this.detalleTransaccionRowsCache = this.buildDetalleTransaccionRows();
    this.filteredDetalleTransaccionesCache = this.computeFilteredDetalleTransacciones();

    if (syncSelectionWithFilters && this.isDetalleViewMode && this.selectedQuickPayDetalleIds.size > 0) {
      const visibleDetalleIds = new Set(
        this.filteredDetalleTransaccionesCache
          .filter((row) => row.quickPayCanSelectBase)
          .map((row) => row.detalle.id),
      );

      this.selectedQuickPayDetalleIds = new Set(
        Array.from(this.selectedQuickPayDetalleIds).filter((id) => visibleDetalleIds.has(id)),
      );
    }

    this.quickPayFilteredSubtotalSummaryCache =
      this.computeQuickPayFilteredSubtotalSummary(this.filteredDetalleTransaccionesCache);
    this.quickPayDetalleMetodoGroupsCache = this.buildQuickPayDetalleMetodoGroups(
      this.filteredDetalleTransaccionesCache,
    );
    this.refreshQuickPaySelectionState();
  }

  private refreshQuickPaySelectionState(): void {
    if (!this.isDetalleViewMode) {
      this.quickPayBulkSelectedRowsCache = [];
      this.quickPayBulkSelectedCountCache = 0;
      this.quickPayBulkSelectedMontoTotalCache = 0;
      this.quickPayBulkSelectedMetodoPagoIdCache = null;
      this.quickPayBulkSelectedMetodoPagoCache = '';
      this.canApplyQuickPayBulkCache = false;
      this.quickPayBulkAccentPalette = this.resolveQuickPayBulkAccentPalette();
      return;
    }

    const selectedRows: DetalleTransaccionListadoRow[] = [];
    let selectedMontoTotal = 0;
    let selectedMetodoPagoId: number | null = null;
    let selectedMetodoPagoNombre = '';
    const groupCounts = new Map<string, { selectable: number; selected: number }>();

    for (const group of this.quickPayDetalleMetodoGroupsCache) {
      groupCounts.set(group.key, { selectable: 0, selected: 0 });
    }

    for (const row of this.filteredDetalleTransaccionesCache) {
      const rowIsSelected = this.selectedQuickPayDetalleIds.has(row.detalle.id);

      if (rowIsSelected) {
        selectedRows.push(row);
        selectedMontoTotal += Number(row.detalle.saldo_pendiente ?? 0);

        if (selectedMetodoPagoId === null) {
          selectedMetodoPagoId = row.quickPayMetodoPagoId;
          selectedMetodoPagoNombre = row.quickPayMetodoPagoNombre;
        }
      }

      row.quickPaySelected = rowIsSelected;
    }

    this.quickPayBulkSelectedRowsCache = selectedRows;
    this.quickPayBulkSelectedCountCache = selectedRows.length;
    this.quickPayBulkSelectedMontoTotalCache = this.roundMoneyValue(selectedMontoTotal);
    this.quickPayBulkSelectedMetodoPagoIdCache = selectedMetodoPagoId;
    this.quickPayBulkSelectedMetodoPagoCache = selectedMetodoPagoNombre;
    this.quickPayBulkAccentPalette = this.resolveQuickPayBulkAccentPalette();

    for (const row of this.filteredDetalleTransaccionesCache) {
      const rowCanSelect = this.canSelectQuickPayDetalleForMethod(
        row,
        this.quickPayBulkSelectedMetodoPagoIdCache,
      );
      const currentGroupCounts = groupCounts.get(row.quickPayGroupKey);

      row.quickPaySelectionDisabled = this.applyingBulkQuickPayments || !rowCanSelect;
      row.quickPaySelectionHint = this.getQuickPayDetalleSelectionHintText(
        row,
        this.quickPayBulkSelectedMetodoPagoCache,
      );

      if (!currentGroupCounts) {
        continue;
      }

      if (row.quickPayCanSelectBase) {
        currentGroupCounts.selectable += 1;
      }

      if (row.quickPaySelected) {
        currentGroupCounts.selected += 1;
      }
    }

    this.canApplyQuickPayBulkCache =
      this.isDetalleViewMode &&
      !this.applyingBulkQuickPayments &&
      this.quickPayBulkSelectedCountCache > 0 &&
      !this.hasMixedQuickPayBulkMethods(this.quickPayBulkSelectedRowsCache);

    for (const group of this.quickPayDetalleMetodoGroupsCache) {
      const counts = groupCounts.get(group.key) ?? { selectable: 0, selected: 0 };
      group.selectableCount = counts.selectable;
      group.selectedCount = counts.selected;
      group.selectionDisabled =
        this.applyingBulkQuickPayments ||
        counts.selectable === 0 ||
        (this.quickPayBulkSelectedMetodoPagoIdCache !== null &&
          group.metodoPagoId !== this.quickPayBulkSelectedMetodoPagoIdCache);
      group.fullySelected = counts.selectable > 0 && counts.selected === counts.selectable;
      group.partiallySelected = counts.selected > 0 && !group.fullySelected;
    }
  }

  private computeQuickPayFilteredSubtotalSummary(
    rows: DetalleTransaccionListadoRow[],
  ): QuickPaySubtotalSummary {
    const summary = rows.reduce<QuickPaySubtotalSummary>(
      (totals, row) => {
        const detalleAjustado = this.getDetalleWithAdjustedInteres(row.detalle);
        const saldoPendiente = Number(detalleAjustado.saldo_pendiente ?? 0);
        const montoPagado = this.getDetalleMontoPagadoTotal(detalleAjustado);

        totals.pagado += montoPagado;

        if (this.isIngresoDetalleRow(row)) {
          totals.ingresos += montoPagado;
          return totals;
        }

        totals.pendiente += saldoPendiente;
        return totals;
      },
      { pendiente: 0, pagado: 0, ingresos: 0 },
    );

    return {
      pendiente: this.roundMoneyValue(summary.pendiente),
      pagado: this.roundMoneyValue(summary.pagado),
      ingresos: this.roundMoneyValue(summary.ingresos),
    };
  }

  private isDetalleDelUsuarioLogueado(
    detalle: ParticipanteDetalleListado,
    transaccionEsPropietario = false,
  ): boolean {
    const currentUserParticipanteId = this.currentUserParticipante?.id_participante ?? null;

    if (detalle.id_usuario_relacionado === this.currentUserIdValue) {
      return true;
    }

    if (
      currentUserParticipanteId !== null &&
      detalle.id_participante === currentUserParticipanteId
    ) {
      return true;
    }

    const detalleVinculadoAOtroUsuario =
      detalle.id_usuario_relacionado !== null &&
      detalle.id_usuario_relacionado !== undefined &&
      detalle.id_usuario_relacionado !== this.currentUserIdValue;

    if (detalleVinculadoAOtroUsuario) {
      return false;
    }

    return transaccionEsPropietario && detalle.es_titular;
  }

  private buildDetalleTransaccionRows(): DetalleTransaccionListadoRow[] {
    return this.transacciones.flatMap((transaccion) =>
      this.getParticipantesDetalleParaQuickPayRows(transaccion).map((detalle) => {
        const quickPayMetodoPagoId = this.resolveQuickPayMetodoPagoId(detalle, transaccion);
        const quickPayMetodoPagoNombre = this.resolveQuickPayMetodoPagoNombre(
          detalle,
          transaccion,
          quickPayMetodoPagoId,
        );
        const quickPayGroupKey = this.getQuickPayMetodoGroupKey({
          metodoPagoId: quickPayMetodoPagoId,
          metodoPagoNombre: quickPayMetodoPagoNombre,
        });
        const quickPayCanPagar =
          this.canPagarTransaccion(transaccion) &&
          detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID &&
          this.toCents(Number(detalle.saldo_pendiente ?? 0)) > 0;
        const quickPaySinMontoAsignado =
          detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID &&
          this.toCents(Number(detalle.saldo_pendiente ?? 0)) === 0 &&
          this.toCents(Number(detalle.monto_pagado ?? 0)) === 0 &&
          // Solo cuotas vencidas o del mes actual; las futuras aun pueden recibir su monto.
          this.isDetallePendienteEnPeriodoActual(detalle);
        const quickPayIsOwnedByCurrentUser = this.isDetalleDelUsuarioLogueado(
          detalle,
          transaccion.es_propietario,
        );

        return {
          transaccion,
          detalle,
          nombre_mostrado: this.getQuickPayParticipanteGridName(detalle),
          descripcion: this.getTransaccionTitle(transaccion),
          metodo_pago: transaccion.nombre_forma_pago ?? detalle.nombre_forma_pago ?? null,
          quickPayGroupKey,
          quickPayMetodoPagoId,
          quickPayMetodoPagoNombre,
          quickPayCanPagar,
          quickPaySinMontoAsignado,
          quickPayCanSelectBase: quickPayCanPagar && quickPayMetodoPagoId !== null,
          quickPayIsOwnedByCurrentUser,
          quickPaySelected: false,
          quickPaySelectionDisabled: true,
          quickPaySelectionHint: '',
          quickPayIsVencido: this.isDetalleVencido(detalle),
          quickPayFechaProgramadaLabel: this.formatQuickPayDateLabel(detalle.fecha_programada),
          quickPayFechaPagoLabel: this.formatQuickPayDateLabel(detalle.fecha_pago),
          quickPayMontoLabel: this.formatQuickPayCurrencyLabel(detalle.monto),
          quickPayInteresPendienteLabel: this.formatQuickPayCurrencyLabel(detalle.interes_pendiente),
          quickPayMontoPagadoLabel: this.formatQuickPayCurrencyLabel(detalle.monto_pagado),
          quickPaySaldoPendienteLabel: this.formatQuickPayCurrencyLabel(detalle.saldo_pendiente),
          quickPayEstadoClass: this.getEstadoClass(detalle.nombre_estado || 'Sin estado'),
          quickPayEstadoLabel: this.getEstadoDisplayLabel(detalle.nombre_estado),
          quickPayTitle: this.getTransaccionTitle(transaccion),
          categoria: transaccion.nombre_categoria ?? null,
          subcategoria: transaccion.nombre_subcategoria ?? null,
        };
      }),
    );
  }

  private getQuickPayParticipanteGridName(detalle: ParticipanteDetalleListado): string {
    if (typeof detalle.nombre_participante === 'string' && detalle.nombre_participante.length > 0) {
      return detalle.nombre_participante;
    }

    return (
      this.currentUserParticipante?.nombre_participante ||
      this.currentUserProfileValue.fullName ||
      this.currentUserProfileValue.username ||
      'Participante'
    );
  }

  getQuickPayParticipanteDisplay(row: DetalleTransaccionListadoRow): string {
    if (!row.transaccion.es_propietario) {
      return this.getFirstName(row.transaccion.enviado_por) || 'Titular';
    }

    // El creador de la transaccion es siempre el usuario logueado cuando
    // es_propietario es true, sin importar de que participante sea la cuota.
    return 'Titular';
  }

  private getFirstName(fullName: string | null | undefined): string {
    return fullName?.trim().split(/\s+/)[0] ?? '';
  }

  private hasPriorityPendingSchedule(transaccion: TransaccionListado): boolean {
    const today = this.getDateOnlyValue(new Date());
    const limitDate = this.addDays(today, this.getPriorityWindowDays());

    return this.getParticipantesDetalleSafe(transaccion).some((detalle) => {
      if (detalle.id_estado === ESTADO_TRANSACCION_ANULADA_ID) {
        return false;
      }

      if (Number(detalle.saldo_pendiente ?? 0) <= 0) {
        return false;
      }

      const scheduledDate = this.parseIsoDateOnly(detalle.fecha_programada);

      if (!scheduledDate) {
        return false;
      }

      return scheduledDate >= today && scheduledDate <= limitDate;
    });
  }

  private hasOverduePendingSchedule(transaccion: TransaccionListado): boolean {
    return this.getParticipantesDetalleSafe(transaccion).some((detalle) =>
      this.isDetalleVencido(detalle),
    );
  }

  private isDetallePrioritario(detalle: ParticipanteDetalleListado): boolean {
    if (detalle.id_estado === ESTADO_TRANSACCION_ANULADA_ID) {
      return false;
    }

    if (Number(detalle.saldo_pendiente ?? 0) <= 0) {
      return false;
    }

    const today = this.getDateOnlyValue(new Date());
    const limitDate = this.addDays(today, this.getPriorityWindowDays());
    const scheduledDate = this.parseIsoDateOnly(detalle.fecha_programada);

    if (!scheduledDate) {
      return false;
    }

    return scheduledDate >= today && scheduledDate <= limitDate;
  }

  private compareDetalleRowsByFechaProgramada(
    left: DetalleTransaccionListadoRow,
    right: DetalleTransaccionListadoRow,
  ): number {
    const leftDate = this.parseIsoDateOnly(left.detalle.fecha_programada);
    const rightDate = this.parseIsoDateOnly(right.detalle.fecha_programada);

    if (leftDate && rightDate && leftDate.getTime() !== rightDate.getTime()) {
      return leftDate.getTime() - rightDate.getTime();
    }

    if (leftDate && !rightDate) {
      return -1;
    }

    if (!leftDate && rightDate) {
      return 1;
    }

    if (left.transaccion.id_transaccion !== right.transaccion.id_transaccion) {
      return left.transaccion.id_transaccion - right.transaccion.id_transaccion;
    }

    if (left.detalle.numero_cuota !== right.detalle.numero_cuota) {
      return left.detalle.numero_cuota - right.detalle.numero_cuota;
    }

    return left.detalle.id - right.detalle.id;
  }

  private compareDetalleRowsByFechaTransaccion(
    left: DetalleTransaccionListadoRow,
    right: DetalleTransaccionListadoRow,
  ): number {
    const leftTx = this.parseIsoDateOnly(left.transaccion.fecha);
    const rightTx = this.parseIsoDateOnly(right.transaccion.fecha);

    if (leftTx && rightTx && leftTx.getTime() !== rightTx.getTime()) {
      return rightTx.getTime() - leftTx.getTime();
    }

    if (leftTx && !rightTx) return -1;
    if (!leftTx && rightTx) return 1;

    const leftProg = this.parseIsoDateOnly(left.detalle.fecha_programada);
    const rightProg = this.parseIsoDateOnly(right.detalle.fecha_programada);

    if (leftProg && rightProg && leftProg.getTime() !== rightProg.getTime()) {
      return rightProg.getTime() - leftProg.getTime();
    }

    if (left.transaccion.id_transaccion !== right.transaccion.id_transaccion) {
      return right.transaccion.id_transaccion - left.transaccion.id_transaccion;
    }

    if (left.detalle.numero_cuota !== right.detalle.numero_cuota) {
      return left.detalle.numero_cuota - right.detalle.numero_cuota;
    }

    return left.detalle.id - right.detalle.id;
  }

  private compareQuickPayMetodoGroups(
    left: QuickPayMetodoGroup,
    right: QuickPayMetodoGroup,
  ): number {
    const leftDate = this.parseIsoDateOnly(left.oldestScheduledDate);
    const rightDate = this.parseIsoDateOnly(right.oldestScheduledDate);

    if (leftDate && rightDate && leftDate.getTime() !== rightDate.getTime()) {
      return leftDate.getTime() - rightDate.getTime();
    }

    if (leftDate && !rightDate) {
      return -1;
    }

    if (!leftDate && rightDate) {
      return 1;
    }

    return left.metodoPagoNombre.localeCompare(right.metodoPagoNombre);
  }

  private getQuickPayMetodoGroupKey(
    group: Pick<QuickPayMetodoGroup, 'metodoPagoId' | 'metodoPagoNombre'>,
  ): string {
    return group.metodoPagoId === null
      ? `sin-metodo:${group.metodoPagoNombre}`
      : `metodo:${group.metodoPagoId}`;
  }

  private formatQuickPayDateLabel(value: string | null | undefined): string {
    const normalizedValue = this.normalizeDateOnly(value);

    if (!normalizedValue) {
      return '-';
    }

    const [year, month, day] = normalizedValue.split('-');
    return `${day}/${month}/${year}`;
  }

  private formatQuickPayCurrencyLabel(value: number | null | undefined): string {
    const normalizedValue = Number(value ?? 0);
    return `$${this.quickPayCurrencyFormatter.format(normalizedValue)}`;
  }

  private getPriorityWindowDays(): number {
    if (!this.isDetalleViewMode) {
      return PRIORITY_WINDOW_DAYS;
    }

    const selectedDays = Number(this.filtrosForm.controls.diasPrioridad.value ?? QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS);

    if (!Number.isFinite(selectedDays)) {
      return QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS;
    }

    return Math.min(30, Math.max(1, Math.trunc(selectedDays)));
  }

  private detalleTienePagosAplicados(
    detalle: Pick<ParticipanteDetalleListado, 'monto_pagado' | 'interes_pagado' | 'fecha_pago'>,
  ): boolean {
    return (
      this.toCents(Number(detalle.monto_pagado ?? 0)) > 0 ||
      this.toCents(Number(detalle.interes_pagado ?? 0)) > 0 ||
      Boolean(detalle.fecha_pago)
    );
  }

  private getDetalleEditorPorCuota(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): ParticipanteDetalleListado | null {
    const participanteId = group.controls.id_participante.value;

    if (participanteId === null || participanteId === undefined) {
      return null;
    }

    const cuotasParticipante = this.editorDetallesOriginales
      .filter((detalle) => detalle.id_participante === participanteId)
      .sort((left, right) => left.numero_cuota - right.numero_cuota);

    return cuotasParticipante[cuotaIndex] ?? null;
  }

  private shouldEnableParticipantesEditor(
    transaccion: Pick<TransaccionListado, 'pagocompartido' | 'id_tipo_cuota'>,
    detalles: ParticipanteDetalleListado[],
  ): boolean {
    // Los pagos variables siempre abren el editor de cuotas (aunque tengan una sola
    // cuota o ya esten pagadas) para poder ampliar el plazo con cuotas en 0.00.
    if (transaccion.pagocompartido || Number(transaccion.id_tipo_cuota ?? 0) === TIPO_CUOTA_VARIABLE_ID) {
      return true;
    }

    return detalles.some(
      (detalle) =>
        !detalle.es_titular ||
        detalle.total_cuotas > 1 ||
        detalle.numero_cuota > 1 ||
        this.isZeroBalancePlannedDetail(detalle),
    );
  }

  private isZeroBalancePlannedDetail(detalle: ParticipanteDetalleListado): boolean {
    return Boolean(
      !this.detalleTienePagosAplicados(detalle) &&
      this.toCents(Number(detalle.monto ?? 0)) === 0 &&
      this.toCents(Number(detalle.saldo_pendiente ?? 0)) === 0,
    );
  }

  private refreshPagosDetalleGroups(): void {
    const groups = new Map<number, PagoDetalleGroupView>();

    for (const cuota of this.pagosDetalleControls) {
      const participanteId = cuota.controls.id_participante.value;
      const existingGroup = groups.get(participanteId);

      if (existingGroup) {
        existingGroup.cuotas.push(cuota);
        existingGroup.saldo_pendiente_total = this.normalizeDecimalValue(
          existingGroup.saldo_pendiente_total + cuota.controls.saldo_pendiente.value,
        );
        existingGroup.monto_pagado_total = this.normalizeDecimalValue(
          existingGroup.monto_pagado_total + cuota.controls.monto_pagado.value,
        );
        continue;
      }

      groups.set(participanteId, {
        id_participante: participanteId,
        nombre_mostrado: cuota.controls.nombre_mostrado.value,
        es_titular: cuota.controls.es_titular.value,
        cuotas: [cuota],
        saldo_pendiente_total: cuota.controls.saldo_pendiente.value,
        monto_pagado_total: cuota.controls.monto_pagado.value,
      });
    }

    this.pagosDetalleGroupViews = Array.from(groups.values());
  }

  /**
   * Indica si el usuario cambio la forma de pago en el editor: la de la transaccion o la
   * propia de algun participante. Compara contra la forma de pago con la que abrio el editor,
   * no contra las cuotas, porque las cuotas pagadas pueden conservar una forma anterior.
   */
  private hasCambioFormaPagoEnEditor(payload: UpdateTransaccionPayload): boolean {
    const transaccion = this.selectedTransaccion;

    if (!transaccion) {
      return false;
    }

    if (payload.id_metodo_pago !== transaccion.id_metodo_pago) {
      return true;
    }

    return (payload.participantes_detalle ?? []).some((item) => {
      const metodoOriginal =
        this.resolveParticipanteMetodoPagoForEditor(
          this.editorDetallesOriginales,
          item.id_participante,
          transaccion.id_metodo_pago,
        ) ?? transaccion.id_metodo_pago;
      const metodoNuevo = item.id_metodo_pago ?? payload.id_metodo_pago;

      return metodoNuevo !== metodoOriginal;
    });
  }

  /**
   * Forma de pago propia del participante en el editor. Retorna null ("Heredar del
   * titular") cuando alguna de sus cuotas activas usa la forma de pago de la transaccion,
   * asi el participante sigue los cambios de forma de pago. Prioriza las cuotas sin pagos,
   * porque las pagadas pueden conservar una forma de pago anterior.
   */
  private resolveParticipanteMetodoPagoForEditor(
    detalles: ParticipanteDetalleListado[],
    idParticipante: number,
    metodoPagoTransaccion: number,
  ): number | null {
    const cuotas = detalles.filter(
      (detalle) =>
        detalle.id_participante === idParticipante &&
        detalle.id_estado !== ESTADO_TRANSACCION_ANULADA_ID,
    );

    if (
      cuotas.length === 0 ||
      cuotas.some((detalle) => detalle.id_metodo_pago === metodoPagoTransaccion)
    ) {
      return null;
    }

    const cuotaReferencia =
      cuotas.find(
        (detalle) =>
          this.toCents(Number(detalle.monto_pagado ?? 0)) === 0 &&
          this.toCents(Number(detalle.interes_pagado ?? 0)) === 0,
      ) ?? cuotas[0];

    return cuotaReferencia.id_metodo_pago ?? null;
  }

  private summarizeDetallesForEditor(
    detalles: ParticipanteDetalleListado[],
  ): ParticipanteDetalleListado[] {
    const detallesPorParticipante = new Map<number, ParticipanteDetalleListado>();

    for (const detalle of detalles) {
      const existing = detallesPorParticipante.get(detalle.id_participante);

      if (existing) {
        existing.monto = this.normalizeDecimalValue(existing.monto + detalle.monto);
        existing.monto_pagado = this.normalizeDecimalValue(
          existing.monto_pagado + detalle.monto_pagado,
        );
        existing.saldo_pendiente = this.normalizeDecimalValue(
          existing.saldo_pendiente + detalle.saldo_pendiente,
        );
        existing.total_cuotas += 1;
        continue;
      }

      detallesPorParticipante.set(detalle.id_participante, {
        ...detalle,
        numero_cuota: 1,
        total_cuotas: 1,
      });
    }

    return Array.from(detallesPorParticipante.values());
  }

  private getCuotasForParticipante(
    detalles: ParticipanteDetalleListado[],
    participanteId: number,
  ): CuotaPayload[] {
    return detalles
      .filter((detalle) => detalle.id_participante === participanteId)
      .sort((left, right) => left.numero_cuota - right.numero_cuota)
      .map((detalle) => ({
        monto: this.normalizeDecimalValue(Number(detalle.monto ?? 0)),
        fecha_programada: this.normalizeDateOnly(detalle.fecha_programada) || null,
      }));
  }

  private resolveEditorMontoBase(
    transaccion: TransaccionListado,
    detalles: ParticipanteDetalleListado[],
    incomeCuotasMode: ModoCuotas,
  ): number {
    if (!this.isCreditoTransaccion(transaccion)) {
      return transaccion.monto;
    }

    if (incomeCuotasMode === 'divididas') {
      return this.normalizeDecimalValue(Number(transaccion.monto ?? 0));
    }

    const cuotaTitular =
      [...detalles]
        .sort((left, right) => left.numero_cuota - right.numero_cuota)
        .find((detalle) => detalle.es_titular) ?? detalles[0];

    return this.normalizeDecimalValue(Number(cuotaTitular?.monto ?? transaccion.monto ?? 0));
  }

  private inferEditorCuotasMode(cuotas: CuotaPayload[]): ModoCuotas {
    if (cuotas.length <= 1) {
      return 'divididas';
    }

    const primerMontoCentavos = this.toCents(
      this.normalizeDecimalValue(Number(cuotas[0]?.monto ?? 0)),
    );

    return cuotas.every(
      (cuota) =>
        this.toCents(this.normalizeDecimalValue(Number(cuota.monto ?? 0))) ===
        primerMontoCentavos,
    )
      ? 'fijas'
      : 'divididas';
  }

  private shouldStartEditingSharedExpenseWithDividedAmount(
    transaccion: Pick<TransaccionListado, 'pagocompartido' | 'id_tipo_transaccion' | 'nombre_tipo_transaccion'>,
    detalles: ParticipanteDetalleListado[],
  ): boolean {
    if (this.resolveTipoTransaccion(transaccion) === 'credito') {
      return false;
    }

    if (transaccion.pagocompartido || detalles.some((detalle) => !detalle.es_titular)) {
      return true;
    }

    const titular = detalles.find((detalle) => detalle.es_titular) ?? detalles[0];

    if (!titular) {
      return true;
    }

    return (
      this.inferEditorCuotasMode(
        this.getCuotasForParticipante(this.editorDetallesOriginales, titular.id_participante),
      ) === 'divididas'
    );
  }

  private resolveEditorParticipanteMontoBase(
    transaccion: TransaccionListado,
    detalle: ParticipanteDetalleListado,
    cuotas: CuotaPayload[],
    modoCuotas: ModoCuotas,
  ): number {
    const montoTotal = this.normalizeDecimalValue(Number(detalle.monto ?? 0));

    if (detalle.es_titular && this.isCreditoTransaccion(transaccion)) {
      return montoTotal;
    }

    if (modoCuotas !== 'fijas') {
      return montoTotal;
    }

    return this.normalizeDecimalValue(Number(cuotas[0]?.monto ?? montoTotal));
  }

  private inferIncomeCuotasMode(
    transaccion: TransaccionListado,
    detalles: ParticipanteDetalleListado[],
  ): ModoCuotas {
    if (!this.isCreditoTransaccion(transaccion)) {
      return 'divididas';
    }

    const cuotasTitular = [...detalles]
      .filter((detalle) => detalle.es_titular)
      .sort((left, right) => left.numero_cuota - right.numero_cuota);

    if (cuotasTitular.length <= 1) {
      return 'fijas';
    }

    const primerMontoCentavos = this.toCents(
      this.normalizeDecimalValue(Number(cuotasTitular[0]?.monto ?? 0)),
    );

    return cuotasTitular.every(
      (cuota) =>
        this.toCents(this.normalizeDecimalValue(Number(cuota.monto ?? 0))) ===
        primerMontoCentavos,
    )
      ? 'fijas'
      : 'divididas';
  }

  private inferProgramacionConfig(
    cuotas: CuotaPayload[],
    fechaBaseIso: string,
  ): { tipo: ProgramacionCuotaTipo; dia: number | null } {
    if (cuotas.length <= 1) {
      return { tipo: 'ninguna', dia: null };
    }

    const fechasProgramadas = cuotas
      .map((cuota) => this.normalizeDateOnly(cuota.fecha_programada))
      .filter(Boolean) as string[];
    const programacion = this.inferProgramacionFromFechas(
      fechasProgramadas,
      fechaBaseIso,
      cuotas.length,
    );

    if (programacion.tipo !== 'ninguna' || fechasProgramadas.length === 0) {
      return programacion;
    }

    // Fechas a intervalos irregulares: el selector no tiene esa opcion, se toma el dia de la ultima.
    const ultimaFecha = [...fechasProgramadas].sort()[fechasProgramadas.length - 1];
    return { tipo: 'dia_mes', dia: this.normalizeDiaProgramado(Number(ultimaFecha.slice(8, 10))) };
  }

  private inferProgramacionFromFechas(
    fechasProgramadas: string[],
    fechaBaseIso: string,
    cantidadCuotas = fechasProgramadas.length,
  ): { tipo: ProgramacionCuotaTipo; dia: number | null } {
    const fechasNormalizadas = fechasProgramadas
      .map((value) => this.normalizeDateOnly(value))
      .filter(Boolean);

    if (cantidadCuotas <= 1) {
      return { tipo: 'ninguna', dia: null };
    }

    if (fechasNormalizadas.length === 0) {
      return { tipo: 'dia_mes', dia: this.getDefaultDiaProgramado() };
    }

    const quincenales = this.buildFechasQuincenales(fechaBaseIso, cantidadCuotas);
    if (this.areProgramadasEqual(fechasNormalizadas, quincenales)) {
      return { tipo: 'quincenal', dia: null };
    }

    const finMes = this.buildFechasFinMes(fechaBaseIso, cantidadCuotas);
    if (this.areProgramadasEqual(fechasNormalizadas, finMes)) {
      return { tipo: 'fin_mes', dia: null };
    }

    for (const dia of this.diasProgramacion) {
      const fechasDiaMes = this.buildFechasDiaMes(fechaBaseIso, cantidadCuotas, dia);

      if (this.areProgramadasEqual(fechasNormalizadas, fechasDiaMes)) {
        return { tipo: 'dia_mes', dia };
      }
    }

    // No calzan con las calculadas desde la fecha de la transaccion (otra fecha de inicio o
    // una cuota partida por un pago parcial): se deduce del ritmo entre las propias fechas.
    const patron = this.inferPatronDesdeFechas([...new Set(fechasNormalizadas)].sort());

    return patron.tipo === 'intervalo'
      ? { tipo: 'ninguna', dia: null }
      : { tipo: patron.tipo, dia: patron.dia };
  }

  private areProgramadasEqual(left: string[], right: string[]): boolean {
    return left.length === right.length && left.every((value, index) => value === right[index]);
  }

  private async applyPagosToCurrentTransaction(
    payload: ApplyPagosPayload,
    successMessage: string,
    fallbackErrorMessage: string,
    cuotasActualizadas?: Array<{ id_detalle: number; monto: number }>,
  ): Promise<void> {
    if (!this.isEditing || this.editingTransaccionId === null) {
      return;
    }

    if (cuotasActualizadas && cuotasActualizadas.length > 0) {
      payload.cuotas_actualizadas = cuotasActualizadas;
    } else {
      delete payload.cuotas_actualizadas;
    }

    const actualizada = await firstValueFrom(
      this.http
        .patch<TransaccionListado>(`${this.apiUrl}/${this.editingTransaccionId}/aplicar-pagos`, payload, {
          params: { id_usuario: this.currentUserIdValue },
        })
        .pipe(timeout(10000)),
    );

    this.successMessage = successMessage;

    if (this.canRenovarCuotas(actualizada)) {
      await this.ofrecerRenovacion(actualizada, this.successMessage);
    } else {
      await this.alerts.success('Pago aplicado', this.successMessage);
    }

    try {
      await this.loadTransacciones();

      if (this.isDetalleViewMode) {
        const shouldReturnToDashboard = this.cameFromDashboardReminder;
        this.closePaymentModal();
        this.clearSelection(false);

        if (shouldReturnToDashboard) {
          await this.router.navigate(['/dashboard']);
        }
      }
    } catch (error) {
      this.errorMessage = this.getErrorMessage(error, fallbackErrorMessage);
      throw error;
    }
  }

  private refreshParticipantesMontos(): void {
    if (this.isEditingIncomeMode) {
      const titularGroup = this.titularDetalleGroup;

      if (titularGroup) {
        this.syncCuotasWithMonto(titularGroup);
      }

      return;
    }

    if (this.isCuotasFijasActive) {
      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    if (this.isEditingSharedExpenseMode) {
      const participantesAdicionales = this.getAdditionalParticipants();

      participantesAdicionales.forEach((group) => {
        if (
          this.isGroupAmountManual(group) ||
          group.controls.porcentaje.value === null ||
          group.controls.porcentaje.value === undefined
        ) {
          return;
        }

        this.updateMontoFromPorcentaje(group, false);
      });

      if (participantesAdicionales.length > 0) {
        this.syncSharedExpenseTitularResidual();
      } else if (this.titularDetalleGroup) {
        this.syncCuotasWithMonto(this.titularDetalleGroup);
      }

      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    const participantesAdicionales = this.getAdditionalParticipants();

    participantesAdicionales.forEach((group) => {
      if (
        this.isGroupAmountManual(group) ||
        group.controls.porcentaje.value === null ||
        group.controls.porcentaje.value === undefined
      ) {
        return;
      }

      this.updateMontoFromPorcentaje(group, false);
    });

    if (participantesAdicionales.length > 0) {
      this.rebalanceTitularParticipation();
    }
  }

  private maxTwoDecimalsValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;

      if (value === null || value === undefined || value === '') {
        return null;
      }

      return /^\d+(\.\d{1,2})?$/.test(String(value)) ? null : { maxTwoDecimals: true };
    };
  }

  private maxSixDecimalsValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;

      if (value === null || value === undefined || value === '') {
        return null;
      }

      return /^\d+(\.\d{1,6})?$/.test(String(value)) ? null : { maxSixDecimals: true };
    };
  }

  private wholeNumberValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const value = control.value;

      if (value === null || value === undefined || value === '') {
        return null;
      }

      return Number.isInteger(Number(value)) ? null : { wholeNumber: true };
    };
  }

  private toCents(value: number): number {
    return Math.round(value * 100);
  }

  private centsToAmount(value: number): number {
    return Number((value / 100).toFixed(2));
  }

  private normalizeDecimalValue(value: number): number {
    return this.centsToAmount(Math.round(Math.max(0, value) * 100));
  }

  /**
   * Centavos que corresponden a un porcentaje del total. El epsilon evita que el
   * ruido de punto flotante (p. ej. 1998.9999999) haga perder un centavo con floor.
   */
  private getCentavosFromPorcentaje(totalMontoCentavos: number, porcentaje: number): number {
    if (totalMontoCentavos <= 0) {
      return 0;
    }

    return Math.floor((totalMontoCentavos * porcentaje) / 100 + 1e-6);
  }

  /**
   * Monto de un grupo a partir de su porcentaje. Si el monto actual ya produce ese
   * mismo porcentaje (el porcentaje se derivó de él), se conserva tal cual para no
   * perder centavos por el redondeo del porcentaje a 6 decimales.
   */
  private resolveMontoFromPorcentaje(
    group: ParticipanteDetalleForm,
    totalMonto: number,
    porcentaje: number,
  ): number {
    const totalMontoCentavos = this.toCents(totalMonto);

    if (totalMontoCentavos <= 0) {
      return 0;
    }

    const montoActual = this.getGroupMontoTarget(group);

    if (
      montoActual > 0 &&
      this.toCents(montoActual) <= totalMontoCentavos &&
      this.normalizePercentageValue((montoActual / totalMonto) * 100) === porcentaje
    ) {
      return montoActual;
    }

    return this.centsToAmount(this.getCentavosFromPorcentaje(totalMontoCentavos, porcentaje));
  }

  private roundMoneyValue(value: number): number {
    return this.centsToAmount(this.toCents(Math.max(0, value)));
  }

  private isIncomeTitularGroup(group: ParticipanteDetalleForm): boolean {
    return this.isEditingIncomeMode && group.controls.es_titular.value;
  }

  private updateIncomeTitularMonto(
    group: ParticipanteDetalleForm,
    cantidadCuotas = Math.max(1, Math.trunc(Number(group.controls.cantidad_cuotas.value ?? 1))),
  ): void {
    if (!this.isIncomeTitularGroup(group)) {
      return;
    }

    const montoBase = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const montoTotalProgramado = this.isFixedCuotasMode(group)
      ? this.normalizeDecimalValue(montoBase * cantidadCuotas)
      : montoBase;

    group.controls.monto.setValue(montoTotalProgramado, { emitEvent: false });
    group.controls.monto.updateValueAndValidity({ emitEvent: false });
  }

  private syncCuotasPage(group: ParticipanteDetalleForm): void {
    const totalPages = this.getCuotasTotalPages(group);
    const currentPage = this.cuotasPageByGroup.get(group) ?? 1;

    this.cuotasPageByGroup.set(group, Math.min(Math.max(1, currentPage), totalPages));
  }

  private getCuotaMontoForPayload(
    group: ParticipanteDetalleForm,
    cuotaGroup: CuotaMontoForm,
    cuotaIndex: number,
  ): number {
    if (!this.isCuotaBloqueadaEnEditor(group, cuotaIndex)) {
      return this.normalizeDecimalValue(Number(cuotaGroup.controls.monto.value ?? 0));
    }

    const detalle = this.getDetalleEditorPorCuota(group, cuotaIndex);

    if (!detalle) {
      return this.normalizeDecimalValue(Number(cuotaGroup.controls.monto.value ?? 0));
    }

    return this.normalizeDecimalValue(Number(detalle.monto ?? 0));
  }

  private getCuotasBloqueadasTotalCentavos(group: ParticipanteDetalleForm): number {
    return this.getCuotasArray(group).controls.reduce(
      (sum, cuotaGroup, index) =>
        sum +
        (this.isCuotaBloqueadaEnEditor(group, index)
          ? this.toCents(this.getCuotaMontoForPayload(group, cuotaGroup, index))
          : 0),
      0,
    );
  }

  private sanitizeMoneyInputValue(value: string): string {
    const sanitizedValue = value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    const [integerPart, ...decimalParts] = sanitizedValue.split('.');
    const decimalPart = decimalParts.join('').slice(0, 2);

    return decimalParts.length > 0
      ? `${integerPart || '0'}.${decimalPart}`
      : integerPart;
  }

  private sanitizePercentageInputValue(value: string): string {
    const sanitizedValue = value.replace(/,/g, '.').replace(/[^0-9.]/g, '');
    const [integerPart, ...decimalParts] = sanitizedValue.split('.');
    const decimalPart = decimalParts.join('').slice(0, 6);

    return decimalParts.length > 0
      ? `${integerPart || '0'}.${decimalPart}`
      : integerPart;
  }

  private isMoneyInputPendingDecimal(event?: Event): boolean {
    const input = event?.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    return rawValue.endsWith('.') || rawValue.endsWith(',');
  }

  private isPercentageInputPendingDecimal(event?: Event): boolean {
    const input = event?.target as HTMLInputElement | null;
    const rawValue = input?.value ?? '';

    return rawValue.endsWith('.') || rawValue.endsWith(',');
  }

  private sanitizePercentageInput(group: ParticipanteDetalleForm, event?: Event): void {
    const input = event?.target as HTMLInputElement | null;

    if (!input) {
      return;
    }

    const sanitizedValue = this.sanitizePercentageInputValue(input.value);

    if (input.value !== sanitizedValue) {
      input.value = sanitizedValue;
    }

    group.controls.porcentaje.setValue(
      (sanitizedValue === '' ? null : sanitizedValue) as unknown as number | null,
      { emitEvent: false },
    );
    group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
  }

  private formatMoneyInputValue(value: number): string {
    return value.toFixed(2).replace(/\.?0+$/, '');
  }

  formatMoneyFixedDisplay(value: number | null | undefined): string {
    return Number(value ?? 0).toFixed(2);
  }

  private getPagoFechaPagoValue(group: PagoDetalleForm): string | undefined {
    const normalizedValue = this.normalizeDateInputValue(group.controls.fecha_pago.value ?? '');

    return normalizedValue ?? undefined;
  }

  formatFechaPagoDisplay(value: string | null | undefined): string {
    return this.formatDateDisplayFromApi(value ?? '');
  }

  onPagoFechaPagoInput(event: Event, group: PagoDetalleForm): void {
    this.handleDateInput(group.controls.fecha_pago, event);
  }

  onPagoFechaPagoPaste(event: ClipboardEvent, group: PagoDetalleForm): void {
    this.handleDatePaste(group.controls.fecha_pago, event);
  }

  onPagoFechaPagoBlur(group: PagoDetalleForm): void {
    this.normalizeAndValidateDateControl(group.controls.fecha_pago);
  }

  onPagoFechaPagoCalendarChange(event: Event, group: PagoDetalleForm): void {
    this.handleDateCalendarChange(group.controls.fecha_pago, event);
  }

  getPagoFechaPagoCalendarioValue(group: PagoDetalleForm): string {
    return this.normalizeDateInputValue(group.controls.fecha_pago.value ?? '') ?? '';
  }

  private getMontoAplicarNumericValue(group: PagoDetalleForm): number {
    const rawValue = this.getMontoAplicarDisplay(group);

    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return 0;
    }

    return this.normalizeDecimalValue(Number(rawValue));
  }

  private setMontoAplicarValue(
    group: PagoDetalleForm,
    value: string | number | null,
  ): void {
    const detalleId = group.controls.id_detalle.value;
    const normalizedDraft =
      value === null || value === undefined
        ? ''
        : this.sanitizeMoneyInputValue(String(value));

    this.montoAplicarDrafts[detalleId] = normalizedDraft;
    group.controls.monto_aplicar.setValue(
      normalizedDraft === '' ? null : normalizedDraft,
      { emitEvent: false },
    );
    group.controls.monto_aplicar.updateValueAndValidity({ emitEvent: false });
  }

  private blockThirdDecimal(event: KeyboardEvent): void {
    this.blockDecimalInput(event, 2, (value) => this.sanitizeMoneyInputValue(value));
  }

  private blockDecimalInput(
    event: KeyboardEvent,
    maxDecimals: number,
    sanitizeValue: (value: string) => string,
  ): void {
    const input = event.target as HTMLInputElement | null;

    if (!input) {
      return;
    }

    const allowedKeys = new Set([
      'Backspace',
      'Delete',
      'Tab',
      'Enter',
      'Escape',
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
    ]);

    if (allowedKeys.has(event.key)) {
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      return;
    }

    if (this.isDecimalSeparatorKey(event.key)) {
      event.preventDefault();
      this.insertDecimalSeparator(input, sanitizeValue);
      return;
    }

    if (!/^\d$/.test(event.key)) {
      event.preventDefault();
      return;
    }

    const decimalIndex = input.value.indexOf('.');

    if (decimalIndex === -1) {
      return;
    }

    const selectionStart = input.selectionStart ?? input.value.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const decimalDigits = input.value.slice(decimalIndex + 1);
    const replacingDecimalDigits = Math.max(0, selectionEnd - Math.max(selectionStart, decimalIndex + 1));
    const currentDecimalLength =
      decimalDigits.length - replacingDecimalDigits;

    if (selectionStart > decimalIndex && currentDecimalLength >= maxDecimals) {
      event.preventDefault();
    }
  }

  private isDecimalSeparatorKey(key: string): boolean {
    return key === '.' || key === ',' || key === 'Decimal';
  }

  private insertDecimalSeparator(
    input: HTMLInputElement,
    sanitizeValue: (value: string) => string,
  ): void {
    const normalizedValue = input.value.replace(/,/g, '.');
    const selectionStart = input.selectionStart ?? normalizedValue.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const decimalIndex = normalizedValue.indexOf('.');
    const isReplacingCurrentDecimal =
      decimalIndex >= selectionStart && decimalIndex < selectionEnd;

    if (decimalIndex !== -1 && !isReplacingCurrentDecimal) {
      return;
    }

    const nextValue =
      normalizedValue.slice(0, selectionStart) +
      '.' +
      normalizedValue.slice(selectionEnd);
    const sanitizedValue = sanitizeValue(nextValue);

    input.value = sanitizedValue;
    const nextCursorPosition = Math.min(sanitizedValue.length, selectionStart + 1);
    input.setSelectionRange(nextCursorPosition, nextCursorPosition);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private sanitizeMoneyPaste(event: ClipboardEvent): void {
    this.sanitizeDecimalPaste(event, (value) => this.sanitizeMoneyInputValue(value));
  }

  private sanitizeDecimalPaste(
    event: ClipboardEvent,
    sanitizeValue: (value: string) => string,
  ): void {
    const input = event.target as HTMLInputElement | null;
    const pastedText = event.clipboardData?.getData('text') ?? '';

    if (!input || !pastedText) {
      return;
    }

    event.preventDefault();

    const selectionStart = input.selectionStart ?? input.value.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const nextValue =
      input.value.slice(0, selectionStart) +
      pastedText +
      input.value.slice(selectionEnd);
    const sanitizedValue = sanitizeValue(nextValue);

    input.value = sanitizedValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private normalizePercentageValue(value: number): number {
    const boundedValue = Math.min(100, Math.max(0, value));
    return Math.round(boundedValue * 1_000_000) / 1_000_000;
  }

  private normalizeText(value: string): string {
    return value.trim().toLowerCase();
  }

  private get isCashFormaPagoSelected(): boolean {
    return this.normalizeText(this.selectedFormaPago?.nombre_forma ?? '') === 'efectivo';
  }

  private shouldRebalanceCounterpart(group: ParticipanteDetalleForm): boolean {
    if (this.isCuotasMixtasActive) {
      return false;
    }

    if (this.usesIndependentSharedExpenseAmounts) {
      return false;
    }

    if (!this.titularManualOverride) {
      return true;
    }

    return group.controls.es_titular.value || this.getAdditionalParticipants().length === 1;
  }

  private resolveResidualGroup(
    preferredGroup?: ParticipanteDetalleForm,
  ): ParticipanteDetalleForm | null {
    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup) {
      return null;
    }

    const additionalParticipants = this.getAdditionalParticipants();

    if (this.titularSectionDismissed && additionalParticipants.length > 0) {
      if (preferredGroup && !preferredGroup.controls.es_titular.value) {
        return preferredGroup;
      }

      return additionalParticipants[additionalParticipants.length - 1] ?? titularGroup;
    }

    if (!this.titularManualOverride) {
      return titularGroup;
    }

    if (additionalParticipants.length === 0) {
      return titularGroup;
    }

    if (additionalParticipants.length === 1) {
      return preferredGroup?.controls.es_titular.value
        ? additionalParticipants[0]
        : titularGroup;
    }

    if (preferredGroup && !preferredGroup.controls.es_titular.value) {
      return preferredGroup;
    }

    return additionalParticipants[additionalParticipants.length - 1] ?? titularGroup;
  }

  private getAdditionalParticipants(): ParticipanteDetalleForm[] {
    return this.participantesDetalleArray.controls.filter(
      (group) => !group.controls.es_titular.value,
    );
  }

  private shouldDefaultToFullShare(group: ParticipanteDetalleForm): boolean {
    return Boolean(
      this.shouldKeepDismissedTitularFullShareDefault(group),
    );
  }

  private shouldKeepDismissedTitularFullShareDefault(
    group?: ParticipanteDetalleForm,
  ): boolean {
    const additionalParticipants = this.getAdditionalParticipants();

    if (
      !this.isEditingSharedExpenseMode ||
      !this.titularSectionDismissed ||
      additionalParticipants.length !== 1
    ) {
      return false;
    }

    if (!group) {
      return additionalParticipants.some((item) =>
        this.pendingDismissedTitularFullShareGroups.has(item),
      );
    }

    return (
      !group.controls.es_titular.value &&
      additionalParticipants[0] === group &&
      this.pendingDismissedTitularFullShareGroups.has(group)
    );
  }

  private shouldPreserveManualPercentageWithoutTitular(
    group: ParticipanteDetalleForm,
    totalMonto: number,
  ): boolean {
    return Boolean(
      this.isEditingSharedExpenseMode &&
      this.titularSectionDismissed &&
      !group.controls.es_titular.value &&
      this.getAdditionalParticipants().length === 1 &&
      this.toCents(totalMonto) <= 0,
    );
  }

  private assignFullShareToGroup(group: ParticipanteDetalleForm): void {
    this.pendingDismissedTitularFullShareGroups.add(group);
    group.controls.porcentaje.setValue(100, { emitEvent: false });
    group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    this.markGroupAmountAsAutomatic(group);
    this.updateMontoFromPorcentaje(group, this.shouldRebalanceCounterpart(group));
  }

  private clearDismissedTitularFullShareDefault(group: ParticipanteDetalleForm): void {
    this.pendingDismissedTitularFullShareGroups.delete(group);
  }

  private applyDismissedTitularDefaultShare(
    preferredGroup?: ParticipanteDetalleForm,
  ): void {
    const targetGroup =
      preferredGroup && this.shouldDefaultToFullShare(preferredGroup)
        ? preferredGroup
        : this.getAdditionalParticipants().find((group) => this.shouldDefaultToFullShare(group));

    if (!targetGroup) {
      return;
    }

    this.assignFullShareToGroup(targetGroup);
  }

  private rebalanceMontoDistribution(preferredGroup?: ParticipanteDetalleForm): void {
    const residualGroup = this.resolveResidualGroup(preferredGroup);

    if (!residualGroup) {
      return;
    }

    this.rebalanceMontoDistributionToGroup(residualGroup);
  }

  private rebalanceMontoDistributionToGroup(residualGroup: ParticipanteDetalleForm): void {
    if (!residualGroup) {
      return;
    }

    const totalMonto = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const totalMontoCentavos = this.toCents(totalMonto);
    const montoOtrosCentavos = this.participantesDetalleArray.controls
      .filter((group) => group !== residualGroup)
      .reduce(
        (sum, group) => sum + this.toCents(this.getGroupMontoTarget(group)),
        0,
      );
    const montoResidual = this.centsToAmount(
      Math.max(0, totalMontoCentavos - montoOtrosCentavos),
    );
    const porcentajeResidual =
      totalMonto > 0
        ? this.normalizePercentageValue((montoResidual / totalMonto) * 100)
        : (
            this.shouldKeepDismissedTitularFullShareDefault(residualGroup)
              ? 100
              : 0
          );

    residualGroup.controls.monto.setValue(
      this.getMontoInputValueForTarget(residualGroup, montoResidual),
      { emitEvent: false },
    );
    residualGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    residualGroup.controls.porcentaje.setValue(porcentajeResidual, { emitEvent: false });
    residualGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(residualGroup);
  }

  private getSharedExpenseCounterpartGroup(
    editedGroup: ParticipanteDetalleForm,
  ): ParticipanteDetalleForm | null {
    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup) {
      return null;
    }

    const additionalParticipants = this.getAdditionalParticipants();

    if (additionalParticipants.length === 0) {
      return null;
    }

    if (editedGroup.controls.es_titular.value) {
      return additionalParticipants[additionalParticipants.length - 1] ?? null;
    }

    if (!this.titularManualOverride || additionalParticipants.length === 1) {
      return titularGroup;
    }

    const residualParticipant = [...additionalParticipants]
      .reverse()
      .find((group) => group !== editedGroup);

    return residualParticipant ?? titularGroup;
  }

  private markGroupAmountAsManual(group: ParticipanteDetalleForm): void {
    if (!this.isEditingSharedExpenseMode) {
      return;
    }

    this.manualAmountGroups.add(group);
  }

  private markGroupAmountAsAutomatic(group: ParticipanteDetalleForm): void {
    if (!this.isEditingSharedExpenseMode) {
      return;
    }

    this.manualAmountGroups.delete(group);
  }

  private isGroupAmountManual(group: ParticipanteDetalleForm): boolean {
    return this.isEditingSharedExpenseMode && this.manualAmountGroups.has(group);
  }

  private get usesIndependentSharedExpenseAmounts(): boolean {
    return (
      this.isEditingSharedExpenseMode &&
      !Boolean(this.transaccionForm.controls.cuotas_sin_intereses.value)
    );
  }

  private syncSharedExpenseCounterpart(group: ParticipanteDetalleForm): void {
    if (!this.isEditingSharedExpenseMode || this.usesIndependentSharedExpenseAmounts) {
      return;
    }

    const counterpartGroup = this.getSharedExpenseCounterpartGroup(group);

    if (!counterpartGroup) {
      return;
    }

    this.rebalanceMontoDistributionToGroup(counterpartGroup);
  }

  private syncSharedExpenseMainMontoToTitular(): void {
    if (
      !this.isEditingSharedExpenseMode ||
      !this.isEditingSharedExpenseTotalEditable ||
      this.isCuotasMixtasActive
    ) {
      return;
    }

    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup || this.getAdditionalParticipants().length > 0) {
      return;
    }

    const montoTotal = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const porcentajeTitular = montoTotal > 0 ? 100 : 0;

    titularGroup.controls.monto.setValue(
      this.getMontoInputValueForTarget(titularGroup, montoTotal),
      { emitEvent: false },
    );
    titularGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    titularGroup.controls.porcentaje.setValue(porcentajeTitular, { emitEvent: false });
    titularGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(titularGroup);
  }

  private syncStandaloneMontoToTitular(): void {
    if (this.isEditingSharedExpenseMode || this.isEditingIncomeMode) {
      return;
    }

    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup) {
      return;
    }

    const montoTotal = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );

    titularGroup.controls.monto.setValue(
      this.getMontoInputValueForTarget(titularGroup, montoTotal),
      { emitEvent: false },
    );
    titularGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(titularGroup);
  }

  private syncSharedExpenseTitularResidual(): void {
    if (
      !this.isEditingSharedExpenseMode ||
      this.usesIndependentSharedExpenseAmounts ||
      this.isCuotasMixtasActive
    ) {
      return;
    }

    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup || this.isGroupAmountManual(titularGroup)) {
      return;
    }

    this.rebalanceTitularParticipation();
  }

  private syncSharedExpenseGroupFromCuotas(group: ParticipanteDetalleForm): void {
    if (!this.isCuotasMixtasActive) {
      const montoActual = this.getCuotasTotal(group);

      group.controls.monto.setValue(this.getMontoInputValueForTarget(group, montoActual), {
        emitEvent: false,
      });
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
    }

    if (this.shouldRebalanceCounterpart(group)) {
      this.syncSharedExpenseCounterpart(group);
    }

    this.syncCalculatedExpenseMontoForEdit();
  }

  /**
   * Fija el porcentaje del participante editado sin mover a los demas: solo un
   * participante residual absorbe la diferencia hasta 100% (el ultimo de la lista o,
   * si es el que se edita, el titular). Si lo fijado ya excede lo disponible, se
   * reduce en proporcion a los otros y el residual queda en 0.
   * Retorna el grupo residual.
   */
  private applySharedExpensePercentagesKeepingOthers(
    editedGroup: ParticipanteDetalleForm,
    editedPercentage: number,
  ): ParticipanteDetalleForm | null {
    const groups = this.participantesDetalleArray.controls;
    const otherGroups = groups.filter((group) => group !== editedGroup);

    if (otherGroups.length === 0) {
      return null;
    }

    const lastGroup = groups[groups.length - 1];
    const titularGroup = otherGroups.find((group) => group.controls.es_titular.value);
    const residualGroup =
      (lastGroup !== editedGroup ? lastGroup : titularGroup) ??
      otherGroups[otherGroups.length - 1];
    const fixedGroups = otherGroups.filter((group) => group !== residualGroup);
    const disponible = this.normalizePercentageValue(100 - editedPercentage);
    const getPorcentaje = (group: ParticipanteDetalleForm) =>
      this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0));
    const fixedTotal = this.normalizePercentageValue(
      fixedGroups.reduce((sum, group) => sum + getPorcentaje(group), 0),
    );
    let residualPercentage = this.normalizePercentageValue(disponible - fixedTotal);

    if (fixedTotal > disponible) {
      let asignado = 0;

      fixedGroups.forEach((group, index) => {
        const isLast = index === fixedGroups.length - 1;
        const nextPercentage = isLast
          ? this.normalizePercentageValue(Math.max(0, disponible - asignado))
          : this.normalizePercentageValue((disponible * getPorcentaje(group)) / fixedTotal);

        asignado = this.normalizePercentageValue(asignado + nextPercentage);
        group.controls.porcentaje.setValue(nextPercentage, { emitEvent: false });
        group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      });

      residualPercentage = 0;
    }

    residualGroup.controls.porcentaje.setValue(residualPercentage, { emitEvent: false });
    residualGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });

    return residualGroup;
  }

  private recalculateSharedExpensePercentageDistribution(
    editedGroup: ParticipanteDetalleForm,
  ): void {
    if (this.isCuotasFijasActive) {
      this.aplicarPorcentajeCuotaFija(editedGroup);
      return;
    }

    if (!this.isEditingSharedExpenseMode) {
      return;
    }

    const groups = this.participantesDetalleArray.controls;

    if (groups.length === 0) {
      return;
    }

    const otherGroups = groups.filter((group) => group !== editedGroup);
    const totalMonto = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const totalMontoCentavos = this.toCents(totalMonto);
    const editedPercentage =
      otherGroups.length === 0
        ? 100
        : this.normalizePercentageValue(Number(editedGroup.controls.porcentaje.value ?? 0));

    editedGroup.controls.porcentaje.setValue(editedPercentage, { emitEvent: false });
    editedGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });

    const residualGroup = this.applySharedExpensePercentagesKeepingOthers(
      editedGroup,
      editedPercentage,
    );

    groups.forEach((group) => this.markGroupAmountAsAutomatic(group));

    const residualAmountGroup = residualGroup ?? editedGroup;
    let assignedMontoCentavos = 0;

    groups.forEach((group) => {
      if (group === residualAmountGroup) {
        return;
      }

      const porcentaje = this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0));
      // Conserva el monto exacto de quien no cambio su porcentaje (no lo recalcula
      // desde el porcentaje redondeado, que puede perder un centavo).
      const montoCentavos = this.toCents(
        this.resolveMontoFromPorcentaje(group, totalMonto, porcentaje),
      );

      assignedMontoCentavos += montoCentavos;
      group.controls.monto.setValue(
        this.getMontoInputValueForTarget(group, this.centsToAmount(montoCentavos)),
        { emitEvent: false },
      );
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
      this.syncCuotasWithMonto(group);
    });

    const residualMontoCentavos = Math.max(0, totalMontoCentavos - assignedMontoCentavos);
    residualAmountGroup.controls.monto.setValue(
      this.getMontoInputValueForTarget(
        residualAmountGroup,
        this.centsToAmount(residualMontoCentavos),
      ),
      { emitEvent: false },
    );
    residualAmountGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(residualAmountGroup);
    this.refreshEstadoTransaccionForEdit();
  }

  private syncSharedExpensePercentagesToHundred(
    totalMonto: number,
    preferredResidualGroup?: ParticipanteDetalleForm,
    preservedPercentageGroup?: ParticipanteDetalleForm,
  ): void {
    const groups = this.participantesDetalleArray.controls;

    if (groups.length === 0) {
      return;
    }

    if (totalMonto <= 0) {
      groups.forEach((group) => {
        group.controls.porcentaje.setValue(0, { emitEvent: false });
        group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      });

      const fullShareGroup =
        preferredResidualGroup && this.shouldKeepDismissedTitularFullShareDefault(preferredResidualGroup)
          ? preferredResidualGroup
          : this.getAdditionalParticipants().find((group) =>
              this.shouldKeepDismissedTitularFullShareDefault(group),
            );

      if (fullShareGroup) {
        fullShareGroup.controls.porcentaje.setValue(100, { emitEvent: false });
        fullShareGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      }

      return;
    }

    const residualGroup =
      (preservedPercentageGroup
        ? this.getSharedExpenseCounterpartGroup(preservedPercentageGroup)
        : null) ??
      this.resolveResidualGroup(preferredResidualGroup ?? preservedPercentageGroup) ??
      groups[groups.length - 1] ??
      null;

    if (!residualGroup) {
      return;
    }

    let porcentajeAsignado = 0;

    groups.forEach((group) => {
      if (group === residualGroup) {
        return;
      }

      if (preservedPercentageGroup && group === preservedPercentageGroup) {
        porcentajeAsignado = this.normalizePercentageValue(
          porcentajeAsignado +
            this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0)),
        );
        return;
      }

      const montoGrupo = this.getCuotasTotal(group);
      const porcentaje = this.normalizePercentageValue((montoGrupo / totalMonto) * 100);

      porcentajeAsignado = this.normalizePercentageValue(porcentajeAsignado + porcentaje);
      group.controls.porcentaje.setValue(porcentaje, { emitEvent: false });
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    });

    const porcentajeResidual = this.normalizePercentageValue(100 - porcentajeAsignado);
    residualGroup.controls.porcentaje.setValue(porcentajeResidual, { emitEvent: false });
    residualGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
  }

  private getCatalogParticipanteForGroup(
    group: ParticipanteDetalleForm,
  ): CatalogoParticipante | null {
    if (group.controls.es_titular.value) {
      return this.currentUserParticipante;
    }

    const participanteId = group.controls.id_participante.value;

    if (participanteId === null || participanteId === undefined) {
      return null;
    }

    return this.participantes.find((item) => item.id_participante === participanteId) ?? null;
  }

  private isEstadoVisibleEnListado(nombreEstado: string | null | undefined): boolean {
    return ESTADOS_LISTADO_PERMITIDOS.has(this.getNormalizedEstadoListado(nombreEstado ?? ''));
  }

  private isEstadoDisponibleEnFiltro(nombreEstado: string | null | undefined): boolean {
    return ESTADOS_FILTRO_DISPONIBLES.has(this.getNormalizedEstadoListado(nombreEstado ?? ''));
  }

  getEstadoDisplayLabel(nombreEstado: string | null | undefined): string {
    const estadoOriginal = this.normalizeText(nombreEstado ?? '');

    if (estadoOriginal === 'pago parcial') {
      return 'PAGO PARCIAL';
    }

    const estado = this.getNormalizedEstadoListado(nombreEstado ?? '');

    switch (estado) {
      case 'anulado':
        return 'ANULADO';
      case 'pagado':
        return 'PAGADO';
      case 'pendiente':
        return 'PENDIENTE';
      default:
        return nombreEstado?.trim() || 'Sin estado';
    }
  }

  private getNormalizedEstadoListado(nombreEstado: string | null | undefined): string {
    const estado = this.normalizeText(nombreEstado ?? '');

    switch (estado) {
      case 'anulada':
      case 'anulado':
      case 'cancelada':
      case 'cancelado':
        return 'anulado';
      case 'pagado':
      case 'pagada':
      case 'completado':
      case 'completada':
        return 'pagado';
      case 'pendiente':
      case 'pago parcial':
        return 'pendiente';
      default:
        return estado;
    }
  }

  // A diferencia de getNormalizedEstadoListado, no agrupa "pago parcial" dentro de
  // "pendiente": el filtro por Estado debe poder aislar cada valor por separado.
  private getNormalizedEstadoFiltro(nombreEstado: string | null | undefined): string {
    const estado = this.normalizeText(nombreEstado ?? '');

    switch (estado) {
      case 'anulada':
      case 'cancelada':
      case 'cancelado':
        return 'anulado';
      case 'pagada':
      case 'completado':
      case 'completada':
        return 'pagado';
      default:
        return estado;
    }
  }

  private getEstadoCatalogoById(estadoId: number | null | undefined): CatalogoEstadoTransaccion | null {
    if (estadoId === null || estadoId === undefined) {
      return null;
    }

    return this.estadosTransaccion.find((estado) => estado.id_estado === estadoId) ?? null;
  }

  private getManagedEstadoNameById(estadoId: number | null | undefined): string | null {
    if (estadoId === ESTADO_TRANSACCION_ANULADA_ID) {
      return 'ANULADO';
    }

    const estado = this.getEstadoCatalogoById(estadoId);
    const normalizedEstado = this.getNormalizedEstadoListado(estado?.nombre_estado ?? '');

    switch (normalizedEstado) {
      case 'anulado':
        return 'ANULADO';
      case 'pagado':
        return 'PAGADO';
      case 'pendiente':
        return 'PENDIENTE';
      default:
        return null;
    }
  }

  private async confirmEstadoMasivoChangeIfNeeded(): Promise<boolean> {
    if (!this.isEditing || !this.selectedTransaccion) {
      return true;
    }

    const estadoActual = this.getManagedEstadoNameById(this.selectedTransaccion.id_estado);
    const estadoSiguiente = this.getManagedEstadoNameById(this.transaccionForm.controls.id_estado.value);

    if (!estadoSiguiente || estadoActual === estadoSiguiente) {
      return true;
    }

    if (estadoSiguiente === 'ANULADO') {
      return this.alerts.confirm(
        'Confirmar anulacion',
        'Esta accion anulara la transaccion completa, dejara todas las cuotas como ANULADO y limpiara todos los pagos aplicados. Deseas continuar?',
        'Si, anular todo',
        {
          icon: 'warning',
          confirmButtonColor: '#dc2626',
        },
      );
    }

    if (estadoSiguiente === 'PAGADO') {
      return this.alerts.confirm(
        'Confirmar pago total',
        'Esta accion marcara todas las cuotas como PAGADO y liquidara todos los saldos pendientes. Deseas continuar?',
        'Si, pagar todo',
        {
          icon: 'question',
          confirmButtonColor: '#1f7a46',
        },
      );
    }

    return this.alerts.confirm(
      'Confirmar cambio a pendiente',
      'Esta accion pondra toda la transaccion en PENDIENTE, reactivara todas las cuotas y limpiara los pagos aplicados. Deseas continuar?',
      'Si, dejar pendiente',
      {
        icon: 'warning',
        confirmButtonColor: '#d97706',
      },
    );
  }

  private isFixedCuotasMode(group: ParticipanteDetalleForm): boolean {
    if (this.isCuotasMixtasActive) {
      return false;
    }

    return group.controls.modo_cuotas.value === 'fijas';
  }

  private getGroupCuotasCount(group: ParticipanteDetalleForm): number {
    return this.normalizeCuotasCountValue(group, group.controls.cantidad_cuotas.value);
  }

  private normalizeCuotasCountValue(
    group: ParticipanteDetalleForm,
    value: number | string | null | undefined,
  ): number {
    const parsedValue = Math.trunc(Number(value));
    const minimumValue = this.canGroupUseZeroCuotas(group) ? 0 : 1;

    if (Number.isNaN(parsedValue)) {
      return minimumValue;
    }

    return Math.max(minimumValue, parsedValue);
  }

  private getGroupMontoTarget(group: ParticipanteDetalleForm): number {
    const montoBase = this.normalizeDecimalValue(Number(group.controls.monto.value ?? 0));
    const montoBloqueado = this.getLockedGroupMontoTarget(group);

    if (!this.isIncomeTitularGroup(group) && this.isFixedCuotasMode(group)) {
      return Math.max(
        montoBloqueado,
        this.normalizeDecimalValue(montoBase * this.getGroupCuotasCount(group)),
      );
    }

    return Math.max(montoBloqueado, montoBase);
  }

  private getLockedGroupMontoTarget(group: ParticipanteDetalleForm): number {
    if (!this.hasAppliedPagosInEditor) {
      return 0;
    }

    const participanteId = group.controls.id_participante.value;

    if (participanteId === null || participanteId === undefined) {
      return 0;
    }

    const detallesOriginales = this.editorDetallesOriginales.filter(
      (detalle) =>
        detalle.id_participante === participanteId && this.detalleTienePagosAplicados(detalle),
    );

    if (detallesOriginales.length === 0) {
      return 0;
    }

    return this.normalizeDecimalValue(
      detallesOriginales.reduce(
        (sum, detalle) => sum + this.normalizeDecimalValue(Number(detalle.monto ?? 0)),
        0,
      ),
    );
  }

  private getMontoInputValueForTarget(
    group: ParticipanteDetalleForm,
    montoObjetivo: number,
  ): number {
    const montoNormalizado = this.normalizeDecimalValue(montoObjetivo);

    if (!this.isIncomeTitularGroup(group) && this.isFixedCuotasMode(group)) {
      const cuotasCount = this.getGroupCuotasCount(group);
      return cuotasCount > 0 ? this.normalizeDecimalValue(montoNormalizado / cuotasCount) : 0;
    }

    return montoNormalizado;
  }

  private createCuotaGroup(monto: number, fechaProgramada: string | null = null): CuotaMontoForm {
    return this.fb.group({
      monto: this.fb.control<number | null>(monto, [
        Validators.required,
        Validators.min(0),
        this.maxTwoDecimalsValidator(),
      ]),
      fecha_programada: this.fb.control<string | null>(fechaProgramada),
    });
  }

  private registerParticipanteDetalleGroup(group: ParticipanteDetalleForm): ParticipanteDetalleForm {
    this.participanteSeleccionPrevia.set(group, group.controls.id_participante.value);

    group.controls.cantidad_cuotas.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((value) => {
        if (value === null || value === undefined) {
          return;
        }

        const normalizedValue = this.normalizeCuotasCountValue(group, value);

        if (Number.isNaN(normalizedValue)) {
          return;
        }

        if (group.controls.cantidad_cuotas.value !== normalizedValue) {
          group.controls.cantidad_cuotas.setValue(normalizedValue, { emitEvent: false });
          group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
        }

        if (this.getCuotasArray(group).length !== normalizedValue) {
          this.syncCuotasCount(group);
          this.cdr.detectChanges();
        }
      });

    return group;
  }

  private createCuotasArray(
    cuotas: CuotaPayload[] | undefined,
    montoTotal: number,
    cantidadCuotas: number,
  ): FormArray<CuotaMontoForm> {
    if ((!cuotas || cuotas.length === 0) && cantidadCuotas <= 0) {
      return this.fb.array<CuotaMontoForm>([]);
    }

    const cuotasNormalizadas =
      cuotas && cuotas.length > 0
        ? cuotas.map((cuota) => ({
            monto: this.normalizeDecimalValue(Number(cuota.monto)),
            fecha_programada: this.normalizeDateOnly(cuota.fecha_programada) || null,
          }))
        : this.distributeMontoEnCuotas(montoTotal, cantidadCuotas).map((monto) => ({
            monto,
            fecha_programada:
              cantidadCuotas === 1
                ? this.getSingleCuotaDefaultFechaProgramada()
                : null,
          }));

    return this.fb.array(
      cuotasNormalizadas.map((cuota) =>
        this.createCuotaGroup(cuota.monto, cuota.fecha_programada),
      ),
    );
  }

  private replaceCuotasArray(group: ParticipanteDetalleForm, cuotas: CuotaPayload[]): void {
    group.setControl(
      'cuotas',
      this.createCuotasArray(
        cuotas,
        group.controls.monto.value ?? 0,
        cuotas.length,
      ),
    );
    this.syncCuotasPage(group);
  }

  private appendEditableCuotaForAppliedPayments(
    group: ParticipanteDetalleForm,
    cantidad: number,
  ): void {
    const siguienteCantidad = this.getCuotasArray(group).length + cantidad;
    group.controls.cantidad_cuotas.setValue(siguienteCantidad, { emitEvent: false });
    group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasCount(group);
  }

  private getZeroBalancePeriodDateIso(periodIndex: number): string | null {
    for (const group of this.getZeroBalanceGroupsForPeriod(periodIndex)) {
      const cuotaGroup = this.getCuotasArray(group).at(periodIndex);
      const fechaProgramada =
        this.normalizeDateOnly(cuotaGroup?.controls.fecha_programada.value ?? null) || null;

      if (fechaProgramada) {
        return fechaProgramada;
      }
    }

    return null;
  }

  private getZeroBalanceGeneralMinimumCuotasCount(): number {
    let minimumCount = 0;

    this.getZeroBalanceParticipantGroups().forEach((group) => {
      this.getCuotasArray(group).controls.forEach((_cuotaGroup, index) => {
        if (this.isCuotaBloqueadaEnEditor(group, index)) {
          minimumCount = Math.max(minimumCount, index + 1);
        }
      });
    });

    return minimumCount;
  }

  private resolveZeroBalanceDefaultPercentage(group: ParticipanteDetalleForm): number {
    const currentValue = group.controls.porcentaje.value;

    if (currentValue !== null && currentValue !== undefined) {
      return this.normalizePercentageValue(Number(currentValue));
    }

    const suggestedValue = this.getParticipantePorcentajeSugerido(group);

    if (suggestedValue !== null && suggestedValue !== undefined) {
      return this.normalizePercentageValue(Number(suggestedValue));
    }

    return this.getZeroBalanceParticipantGroups().length <= 1 ? 100 : 0;
  }

  private ensureZeroBalancePeriodPercentages(group: ParticipanteDetalleForm): number[] {
    const desiredCount = this.getCuotasArray(group).length;
    const current = [...(this.zeroBalancePeriodPercentagesByGroup.get(group) ?? [])];
    const defaultValue = this.resolveZeroBalanceDefaultPercentage(group);

    while (current.length < desiredCount) {
      current.push(defaultValue);
    }

    if (current.length > desiredCount) {
      current.length = desiredCount;
    }

    const normalized = current.map((value) =>
      this.normalizePercentageValue(Number(value ?? defaultValue)),
    );
    this.zeroBalancePeriodPercentagesByGroup.set(group, normalized);
    return normalized;
  }

  private ensureZeroBalancePeriodPercentagesForAll(): void {
    this.getZeroBalanceParticipantGroups().forEach((group) => {
      this.ensureZeroBalancePeriodPercentages(group);
    });
  }

  private initializeZeroBalancePeriodPercentagesFromCurrentCuotas(): void {
    const groups = this.getZeroBalanceParticipantGroups();

    if (!groups.length) {
      return;
    }

    groups.forEach((group) => {
      this.zeroBalancePeriodPercentagesByGroup.delete(group);
      this.ensureZeroBalancePeriodPercentages(group);
    });

    this.getZeroBalancePeriodIndexes().forEach((periodIndex) => {
      this.syncZeroBalancePeriodPercentagesFromCurrentMontos(periodIndex);
    });
  }

  private initializeZeroBalanceBasePercentagesFromCurrentContext(): void {
    const groups = this.getZeroBalanceParticipantGroups();

    if (!groups.length) {
      return;
    }

    const desiredPercentages = groups.map((group) => {
      const currentPercentage = this.normalizePercentageValue(
        Number(group.controls.porcentaje.value ?? 0),
      );

      if (currentPercentage > 0) {
        return currentPercentage;
      }

      const suggestedPercentage = this.getParticipantePorcentajeSugerido(group);
      return suggestedPercentage !== null && suggestedPercentage !== undefined
        ? this.normalizePercentageValue(Number(suggestedPercentage))
        : null;
    });
    const assignedPercentage = desiredPercentages.reduce<number>(
      (sum, value) => sum + this.normalizePercentageValue(Number(value ?? 0)),
      0,
    );

    if (assignedPercentage > 100) {
      groups.forEach((group, index) => {
        const sourcePercentage = this.normalizePercentageValue(
          Number(desiredPercentages[index] ?? 0),
        );
        const normalizedPercentage = this.normalizePercentageValue(
          (sourcePercentage * 100) / assignedPercentage,
        );

        group.controls.porcentaje.setValue(normalizedPercentage, { emitEvent: false });
        group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      });
      return;
    }

    const pendingIndexes = desiredPercentages.reduce<number[]>((indexes, value, index) => {
      if (value === null || value === undefined) {
        indexes.push(index);
      }

      return indexes;
    }, []);
    const remainingPercentage = this.normalizePercentageValue(
      Math.max(0, 100 - assignedPercentage),
    );

    groups.forEach((group, index) => {
      let nextPercentage = desiredPercentages[index];

      if (nextPercentage === null || nextPercentage === undefined) {
        if (pendingIndexes.length === 0) {
          nextPercentage = 0;
        } else if (pendingIndexes.length === 1) {
          nextPercentage = remainingPercentage;
        } else {
          const pendingPosition = pendingIndexes.indexOf(index);
          const distributedPercentage = this.normalizePercentageValue(
            remainingPercentage / pendingIndexes.length,
          );
          const assignedPendingPercentage =
            pendingPosition <= 0 ? 0 : distributedPercentage * pendingPosition;

          nextPercentage =
            pendingPosition === pendingIndexes.length - 1
              ? this.normalizePercentageValue(
                  Math.max(0, remainingPercentage - assignedPendingPercentage),
                )
              : distributedPercentage;
        }
      }

      group.controls.porcentaje.setValue(
        this.normalizePercentageValue(Number(nextPercentage ?? 0)),
        { emitEvent: false },
      );
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    });
  }

  private initializeZeroBalanceGeneralProgramacionFromCurrentCuotas(): void {
    const groups = this.getZeroBalanceParticipantGroups();
    const programacion = this.resolveZeroBalanceGeneralProgramacionFromCurrentCuotas();

    if (!groups.length || !programacion) {
      return;
    }

    groups.forEach((group) => {
      group.controls.tipo_programacion.setValue(programacion.tipo, { emitEvent: false });
      group.controls.tipo_programacion.updateValueAndValidity({ emitEvent: false });
      group.controls.dia_programado.setValue(programacion.dia, { emitEvent: false });
      group.controls.dia_programado.updateValueAndValidity({ emitEvent: false });
    });
  }

  private resolveZeroBalanceGeneralProgramacionFromCurrentCuotas():
    | { tipo: ProgramacionCuotaTipo; dia: number | null }
    | null {
    const cantidadCuotas = this.getZeroBalanceGeneralCuotasCount();

    if (cantidadCuotas <= 1) {
      return null;
    }

    const guardada = desdePeriodicidad(
      this.editorDetallesOriginales.find((detalle) => desdePeriodicidad(detalle) !== null),
    );

    if (guardada) {
      return guardada;
    }

    const fechaBaseIso =
      this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
      this.formatDateInput(this.today);
    const candidateFechas: string[][] = [];
    const fechasGenerales = this.getZeroBalancePeriodIndexes()
      .map((periodIndex) => this.getZeroBalancePeriodDateIso(periodIndex))
      .filter((value): value is string => Boolean(value));

    if (fechasGenerales.length === cantidadCuotas) {
      candidateFechas.push(fechasGenerales);
    }

    this.getZeroBalanceParticipantGroups().forEach((group) => {
      const fechasGrupo = this.getCuotasArray(group).controls
        .map((cuotaGroup) => cuotaGroup.controls.fecha_programada.value)
        .filter((value): value is string => Boolean(value));

      if (fechasGrupo.length === cantidadCuotas) {
        candidateFechas.push(fechasGrupo);
      }
    });

    for (const fechasProgramadas of candidateFechas) {
      const programacion = this.inferProgramacionFromFechas(
        fechasProgramadas,
        fechaBaseIso,
        cantidadCuotas,
      );

      if (programacion.tipo !== 'ninguna') {
        return programacion;
      }
    }

    if (candidateFechas.length > 0) {
      return this.inferProgramacionFromFechas(
        candidateFechas[0],
        fechaBaseIso,
        cantidadCuotas,
      );
    }

    return null;
  }

  private syncZeroBalanceParticipantBasePercentages(): void {
    const groups = this.getZeroBalanceParticipantGroups();

    groups.forEach((group) => {
      const percentages = this.ensureZeroBalancePeriodPercentages(group);
      const average =
        percentages.length > 0
          ? percentages.reduce((sum, value) => sum + value, 0) / percentages.length
          : this.resolveZeroBalanceDefaultPercentage(group);
      const normalizedAverage = this.normalizePercentageValue(average);

      group.controls.porcentaje.setValue(normalizedAverage, { emitEvent: false });
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    });
  }

  private rebalanceZeroBalancePeriodPercentages(
    periodIndex: number,
    editedGroup?: ParticipanteDetalleForm,
  ): void {
    const groups = this.getZeroBalanceGroupsForPeriod(periodIndex);

    if (!groups.length) {
      return;
    }

    if (groups.length === 1) {
      const singlePercentages = this.ensureZeroBalancePeriodPercentages(groups[0]);
      singlePercentages[periodIndex] = 100;
      this.zeroBalancePeriodPercentagesByGroup.set(groups[0], singlePercentages);
      return;
    }

    const otherGroups = editedGroup ? groups.filter((group) => group !== editedGroup) : groups.slice(0, -1);
    const residualGroup = editedGroup
      ? groups.find((group) => group !== editedGroup && !otherGroups.slice(0, -1).includes(group)) ?? groups[groups.length - 1]
      : groups[groups.length - 1];

    if (!residualGroup) {
      return;
    }

    const editedPercentage = editedGroup
      ? this.getZeroBalancePeriodParticipantPercentage(editedGroup, periodIndex)
      : null;
    const sourceGroups = editedGroup ? otherGroups : groups.slice(0, -1);
    const totalSourcePercentages = sourceGroups.reduce(
      (sum, group) => sum + this.getZeroBalancePeriodParticipantPercentage(group, periodIndex),
      0,
    );
    let assigned = editedPercentage ?? 0;

    sourceGroups.forEach((group, index) => {
      if (editedGroup && group === residualGroup) {
        return;
      }

      if (!editedGroup && group === residualGroup) {
        return;
      }

      const percentages = this.ensureZeroBalancePeriodPercentages(group);
      const isLastAdjustable = index === sourceGroups.length - 1;
      let nextPercentage = this.getZeroBalancePeriodParticipantPercentage(group, periodIndex);

      if (editedGroup) {
        if (isLastAdjustable) {
          nextPercentage = this.normalizePercentageValue(Math.max(0, 100 - assigned));
        } else if (totalSourcePercentages > 0) {
          nextPercentage = this.normalizePercentageValue(
            ((100 - (editedPercentage ?? 0)) *
              this.getZeroBalancePeriodParticipantPercentage(group, periodIndex)) /
              totalSourcePercentages,
          );
          assigned = this.normalizePercentageValue(assigned + nextPercentage);
        } else {
          nextPercentage = this.normalizePercentageValue((100 - (editedPercentage ?? 0)) / sourceGroups.length);
          assigned = this.normalizePercentageValue(assigned + nextPercentage);
        }
      }

      percentages[periodIndex] = nextPercentage;
      this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
    });

    const residualPercentages = this.ensureZeroBalancePeriodPercentages(residualGroup);
    const residualValue = this.normalizePercentageValue(
      Math.max(
        0,
        100 -
          groups
            .filter((group) => group !== residualGroup)
            .reduce(
              (sum, group) => sum + this.getZeroBalancePeriodParticipantPercentage(group, periodIndex),
              0,
            ),
      ),
    );
    residualPercentages[periodIndex] = residualValue;
    this.zeroBalancePeriodPercentagesByGroup.set(residualGroup, residualPercentages);
  }

  private applyZeroBalancePeriodPercentage(
    group: ParticipanteDetalleForm,
    periodIndex: number,
    porcentaje: number,
  ): void {
    const percentages = this.ensureZeroBalancePeriodPercentages(group);
    percentages[periodIndex] = this.normalizePercentageValue(porcentaje);
    this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
    this.rebalanceZeroBalancePeriodPercentages(periodIndex, group);
    this.setZeroBalancePeriodTotal(periodIndex, this.getZeroBalancePeriodTotal(periodIndex), false);
    this.syncZeroBalanceSharedStateFromPeriods();
  }

  private applyZeroBalancePeriodParticipantMonto(
    group: ParticipanteDetalleForm,
    periodIndex: number,
    monto: number,
  ): void {
    const cuotaGroup = this.getCuotasArray(group).at(periodIndex);

    if (!cuotaGroup || !this.canEditZeroBalancePeriodParticipantMonto(group, periodIndex)) {
      return;
    }

    const periodTotal = this.getZeroBalancePeriodTotal(periodIndex);
    const normalizedMonto = this.normalizeDecimalValue(Number(monto ?? 0));
    const nextPercentage =
      periodTotal > 0
        ? this.normalizePercentageValue((normalizedMonto * 100) / periodTotal)
        : this.getZeroBalanceGroupsForPeriod(periodIndex).length <= 1
          ? 100
          : 0;

    const percentages = this.ensureZeroBalancePeriodPercentages(group);
    percentages[periodIndex] = nextPercentage;
    this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
    // Redistribuye el resto de participantes de este periodo (rebalanceZeroBalancePeriodPercentages)
    // para que el total del periodo se mantenga; sin esto, editar un solo participante dejaba a
    // los demas con montos desactualizados.
    this.rebalanceZeroBalancePeriodPercentages(periodIndex, group);
    this.setZeroBalancePeriodTotal(periodIndex, Math.max(periodTotal, normalizedMonto), false);
    this.syncZeroBalanceSharedStateFromPeriods();
  }

  private applyZeroBalanceGeneralCuotasCount(requestedCount: number): void {
    const groups = this.getZeroBalanceParticipantGroups();

    if (!groups.length) {
      return;
    }

    const normalizedCount = Math.max(
      this.getZeroBalanceGeneralMinimumCuotasCount(),
      Math.max(0, Math.trunc(Number(requestedCount) || 0)),
    );

    groups.forEach((group) => {
      const cuotasArray = this.getCuotasArray(group);

      while (cuotasArray.length < normalizedCount) {
        cuotasArray.push(this.createCuotaGroup(0, null));
      }

      while (cuotasArray.length > normalizedCount) {
        cuotasArray.removeAt(cuotasArray.length - 1);
      }

      group.controls.cantidad_cuotas.setValue(normalizedCount, { emitEvent: false });
      group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
      this.syncCuotasPage(group);
    });

    this.ensureZeroBalancePeriodPercentagesForAll();

    this.applyZeroBalanceGeneralProgramacionConfig(
      this.getZeroBalanceGeneralTipoProgramacion(),
      this.getZeroBalanceGeneralDiaProgramado(),
      false,
    );
    this.syncZeroBalanceSharedStateFromPeriods();
  }

  private applyZeroBalanceGeneralProgramacionConfig(
    tipoProgramacion: ProgramacionCuotaTipo,
    diaProgramado: number | null,
    syncState = true,
  ): void {
    const groups = this.getZeroBalanceParticipantGroups();
    const cuotasCount = this.getZeroBalanceGeneralCuotasCount();
    const resolvedTipo = cuotasCount <= 1 ? 'ninguna' : tipoProgramacion;
    const resolvedDia =
      resolvedTipo === 'dia_mes' && cuotasCount > 1
        ? this.normalizeDiaProgramado(Number(diaProgramado ?? this.getDefaultDiaProgramado()))
        : null;

    groups.forEach((group) => {
      group.controls.tipo_programacion.setValue(resolvedTipo, { emitEvent: false });
      group.controls.tipo_programacion.updateValueAndValidity({ emitEvent: false });
      group.controls.dia_programado.setValue(resolvedDia, { emitEvent: false });
      group.controls.dia_programado.updateValueAndValidity({ emitEvent: false });
      this.refreshProgramacionCuotas(group);
    });

    if (syncState) {
      this.syncZeroBalanceSharedStateFromPeriods();
    }
  }

  private getZeroBalanceDistributionWeights(
    groups: ParticipanteDetalleForm[],
    periodIndex?: number,
  ): number[] {
    if (!groups.length) {
      return [];
    }

    const percentages = groups.map((group) =>
      periodIndex === undefined
        ? this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0))
        : this.getZeroBalancePeriodParticipantPercentage(group, periodIndex),
    );
    const totalPercentage = percentages.reduce((sum, value) => sum + value, 0);

    if (totalPercentage > 0) {
      return percentages.map((value) => value / totalPercentage);
    }

    const fallbackWeight = 1 / groups.length;
    return groups.map(() => fallbackWeight);
  }

  private setZeroBalancePeriodTotal(
    periodIndex: number,
    montoTotal: number,
    syncState = true,
  ): void {
    const groups = this.getZeroBalanceGroupsForPeriod(periodIndex);

    if (!groups.length) {
      return;
    }

    const blockedTotalCentavos = groups.reduce((sum, group) => {
      if (!this.isCuotaBloqueadaEnEditor(group, periodIndex)) {
        return sum;
      }

      return sum + this.toCents(this.getZeroBalancePeriodParticipantMonto(group, periodIndex));
    }, 0);
    const targetTotalCentavos = Math.max(
      blockedTotalCentavos,
      this.toCents(this.normalizeDecimalValue(Number(montoTotal ?? 0))),
    );
    const editableGroups = groups.filter(
      (group) => !this.isCuotaBloqueadaEnEditor(group, periodIndex),
    );
    const editableTargetCentavos = Math.max(0, targetTotalCentavos - blockedTotalCentavos);
    const weights = this.getZeroBalanceDistributionWeights(editableGroups, periodIndex);
    const cuotaCentavosByIndex = this.distributeCentavosProporcionalmente(
      editableTargetCentavos,
      weights,
    );

    editableGroups.forEach((group, index) => {
      const cuotaGroup = this.getCuotasArray(group).at(periodIndex);

      if (!cuotaGroup) {
        return;
      }

      cuotaGroup.controls.monto.setValue(this.centsToAmount(cuotaCentavosByIndex[index] ?? 0), {
        emitEvent: false,
      });
      cuotaGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    });

    if (syncState) {
      this.syncZeroBalanceSharedStateFromPeriods();
    }
  }

  // Metodo del mayor residuo: prioriza dar al menos 1 centavo a los pesos positivos
  // que el truncamiento dejaria en 0, evitando cuotas invalidas para montos pequenos.
  private distributeCentavosProporcionalmente(totalCentavos: number, weights: number[]): number[] {
    if (weights.length === 0) {
      return [];
    }

    const rawCentavos = weights.map((weight) => Math.max(0, totalCentavos * weight));
    const flooredCentavos = rawCentavos.map((value) => Math.floor(value));
    const assignedCentavos = flooredCentavos.reduce((sum, value) => sum + value, 0);
    let remainingCentavos = Math.max(0, Math.round(totalCentavos) - assignedCentavos);

    const order = flooredCentavos
      .map((_value, index) => index)
      .sort((a, b) => {
        const aNeedsMinimum = flooredCentavos[a] === 0 && weights[a] > 0 ? 1 : 0;
        const bNeedsMinimum = flooredCentavos[b] === 0 && weights[b] > 0 ? 1 : 0;

        if (aNeedsMinimum !== bNeedsMinimum) {
          return bNeedsMinimum - aNeedsMinimum;
        }

        return (rawCentavos[b] - flooredCentavos[b]) - (rawCentavos[a] - flooredCentavos[a]);
      });

    const finalCentavos = [...flooredCentavos];

    for (let i = 0; i < order.length && remainingCentavos > 0; i += 1) {
      finalCentavos[order[i]] += 1;
      remainingCentavos -= 1;
    }

    return finalCentavos;
  }

  private syncZeroBalanceSharedStateFromPeriods(): void {
    const groups = this.getZeroBalanceParticipantGroups();

    if (!groups.length) {
      return;
    }

    this.ensureZeroBalancePeriodPercentagesForAll();
    this.syncZeroBalanceParticipantBasePercentages();

    groups.forEach((group) => {
      const montoTotal = this.getCuotasTotal(group);

      group.controls.monto.setValue(this.getMontoInputValueForTarget(group, montoTotal), {
        emitEvent: false,
      });
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
      group.controls.cantidad_cuotas.setValue(this.getCuotasArray(group).length, {
        emitEvent: false,
      });
      group.controls.cantidad_cuotas.updateValueAndValidity({ emitEvent: false });
    });

    const montoTransaccion = this.normalizeDecimalValue(
      groups.reduce((sum, group) => sum + this.getCuotasTotal(group), 0),
    );

    this.transaccionForm.controls.monto.setValue(montoTransaccion, { emitEvent: false });
    this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.refreshEstadoTransaccionForEdit();
  }

  private syncZeroBalancePeriodPercentagesFromCurrentMontos(periodIndex: number): void {
    const periodGroups = this.getZeroBalanceGroupsForPeriod(periodIndex);

    if (!periodGroups.length) {
      return;
    }

    const totalCentavos = periodGroups.reduce((sum, group) => {
      const cuotaGroup = this.getCuotasArray(group).at(periodIndex);
      return sum + this.toCents(Number(cuotaGroup?.controls.monto.value ?? 0));
    }, 0);

    if (totalCentavos <= 0) {
      const fallbackWeights = this.getZeroBalanceDistributionWeights(periodGroups);
      let assignedFallback = 0;

      periodGroups.forEach((group, index) => {
        const percentages = this.ensureZeroBalancePeriodPercentages(group);
        const nextPercentage =
          index === periodGroups.length - 1
            ? this.normalizePercentageValue(Math.max(0, 100 - assignedFallback))
            : this.normalizePercentageValue((fallbackWeights[index] ?? 0) * 100);

        assignedFallback = this.normalizePercentageValue(assignedFallback + nextPercentage);
        percentages[periodIndex] = nextPercentage;
        this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
      });

      return;
    }

    let assignedPercentage = 0;

    periodGroups.forEach((group, index) => {
      const cuotaGroup = this.getCuotasArray(group).at(periodIndex);
      const cuotaCentavos = this.toCents(Number(cuotaGroup?.controls.monto.value ?? 0));
      const percentages = this.ensureZeroBalancePeriodPercentages(group);
      const nextPercentage =
        index === periodGroups.length - 1
          ? this.normalizePercentageValue(Math.max(0, 100 - assignedPercentage))
          : this.normalizePercentageValue((cuotaCentavos * 100) / totalCentavos);

      assignedPercentage = this.normalizePercentageValue(assignedPercentage + nextPercentage);
      percentages[periodIndex] = nextPercentage;
      this.zeroBalancePeriodPercentagesByGroup.set(group, percentages);
    });
  }

  private redistributeZeroBalancePeriodsFromPercentages(): void {
    const periodTotals = this.getZeroBalancePeriodIndexes().map((periodIndex) =>
      this.getZeroBalancePeriodTotal(periodIndex),
    );

    periodTotals.forEach((montoTotal, periodIndex) =>
      this.setZeroBalancePeriodTotal(periodIndex, montoTotal, false),
    );

    this.syncZeroBalanceSharedStateFromPeriods();
  }

  private recalculateZeroBalanceSharedPercentageDistribution(
    editedGroup: ParticipanteDetalleForm,
  ): void {
    const groups = this.getZeroBalanceParticipantGroups();

    if (groups.length === 0) {
      return;
    }

    const otherGroups = groups.filter((group) => group !== editedGroup);
    const editedPercentage =
      otherGroups.length === 0
        ? 100
        : this.normalizePercentageValue(Number(editedGroup.controls.porcentaje.value ?? 0));

    editedGroup.controls.porcentaje.setValue(editedPercentage, { emitEvent: false });
    editedGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });

    const totalOtherPercentage = otherGroups.reduce(
      (sum, group) =>
        sum + this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0)),
      0,
    );
    let assignedPercentage = editedPercentage;

    otherGroups.forEach((group, index) => {
      const isLastGroup = index === otherGroups.length - 1;
      let nextPercentage = 0;

      if (isLastGroup) {
        nextPercentage = this.normalizePercentageValue(Math.max(0, 100 - assignedPercentage));
      } else if (totalOtherPercentage > 0) {
        nextPercentage = this.normalizePercentageValue(
          ((100 - editedPercentage) *
            this.normalizePercentageValue(Number(group.controls.porcentaje.value ?? 0))) /
            totalOtherPercentage,
        );
        assignedPercentage = this.normalizePercentageValue(assignedPercentage + nextPercentage);
      }

      group.controls.porcentaje.setValue(nextPercentage, { emitEvent: false });
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    });

    this.redistributeZeroBalancePeriodsFromPercentages();
  }

  private getCuotasPayload(group: ParticipanteDetalleForm): CuotaPayload[] {
    return this.getCuotasArray(group).controls.map((cuotaGroup, index) => ({
      monto: this.getCuotaMontoForPayload(group, cuotaGroup, index),
      fecha_programada: cuotaGroup.controls.fecha_programada.value,
    }));
  }

  getCuotasTotal(group: ParticipanteDetalleForm): number {
    return this.centsToAmount(
      this.getCuotasPayload(group).reduce(
        (sum, cuota) => sum + this.toCents(cuota.monto),
        0,
      ),
    );
  }

  getCuotasRemaining(group: ParticipanteDetalleForm): number {
    return this.centsToAmount(
      this.toCents(this.getGroupMontoTarget(group)) -
        this.toCents(this.getCuotasTotal(group)),
    );
  }

  isCuotasTotalValid(group: ParticipanteDetalleForm): boolean {
    return this.toCents(this.getCuotasTotal(group)) === this.toCents(this.getGroupMontoTarget(group));
  }

  private distributeMontoEnCuotas(montoTotal: number, cantidadCuotas: number): number[] {
    const cuotas = Math.max(0, Math.trunc(cantidadCuotas || 0));

    if (cuotas === 0) {
      return [];
    }

    const totalCentavos = this.toCents(this.normalizeDecimalValue(Number(montoTotal ?? 0)));
    const cuotaBase = Math.floor(totalCentavos / cuotas);
    const residuo = totalCentavos % cuotas;

    return Array.from({ length: cuotas }, (_, index) =>
      this.centsToAmount(cuotaBase + (index < residuo ? 1 : 0)),
    );
  }

  private buildCuotasForConfiguredCount(
    group: ParticipanteDetalleForm,
    requestedCuotasCount: number,
  ): CuotaPayload[] {
    const montoObjetivo = this.normalizeDecimalValue(Number(group.controls.monto.value ?? 0));
    const montoObjetivoTotal = this.getGroupMontoTarget(group);
    const cuotasCount = this.normalizeCuotasCountValue(group, requestedCuotasCount);

    if (cuotasCount <= 0) {
      return [];
    }

    if (this.isIncomeTitularGroup(group) && !this.hasAppliedPagosInEditor) {
      const montoBase = this.normalizeDecimalValue(
        Number(this.transaccionForm.controls.monto.value ?? 0),
      );
      const montos = this.isFixedCuotasMode(group)
        ? Array.from({ length: cuotasCount }, () => montoBase)
        : this.distributeMontoEnCuotas(montoBase, cuotasCount);

      return montos.map((monto) => ({
        monto,
        fecha_programada:
          cuotasCount === 1
            ? this.getSingleCuotaDefaultFechaProgramada()
            : null,
      }));
    }

    if (!this.hasAppliedPagosInEditor) {
      if (this.isFixedCuotasMode(group)) {
        return Array.from({ length: cuotasCount }, () => ({
          monto: montoObjetivo,
          fecha_programada:
            cuotasCount === 1
              ? this.getSingleCuotaDefaultFechaProgramada()
              : null,
        }));
      }

      if (this.isCuotasMixtasActive) {
        if (cuotasCount === 1) {
          return [
            {
              monto: montoObjetivo,
              fecha_programada: this.getSingleCuotaDefaultFechaProgramada(),
            },
          ];
        }

        return Array.from({ length: cuotasCount }, () => ({
          monto: 0,
          fecha_programada: null,
        }));
      }

      return this.distributeMontoEnCuotas(montoObjetivo, cuotasCount).map((monto) => ({
        monto,
        fecha_programada:
          cuotasCount === 1
            ? this.getSingleCuotaDefaultFechaProgramada()
            : null,
      }));
    }

    const cuotasActuales = this.getCuotasPayload(group);
    const cuotasBloqueadas = cuotasActuales.filter((_cuota, index) =>
      this.isCuotaBloqueadaEnEditor(group, index),
    );
    const totalBloqueadoCentavos = cuotasBloqueadas.reduce(
      (sum, cuota) => sum + this.toCents(cuota.monto),
      0,
    );
    const montoEditableCentavos = Math.max(
      0,
      this.toCents(montoObjetivoTotal) - totalBloqueadoCentavos,
    );
    const minCuotasPermitidas =
      cuotasBloqueadas.length + (montoEditableCentavos > 0 ? 1 : 0);
    const totalCuotas = Math.max(cuotasCount, minCuotasPermitidas);
    const cuotasEditablesDeseadas = Math.max(0, totalCuotas - cuotasBloqueadas.length);
    // En pago variable cada cuota mantiene el monto que ya tenia asignado (o 0.00
    // si aun no se le asigno ninguno): no tiene sentido repartir el total entre
    // todos los periodos, porque cada mes se define y se paga por separado.
    let montosEditables: number[];

    if (this.isVariablePaymentTransactionInEditor) {
      const cuotasEditablesActuales = cuotasActuales.filter(
        (_cuota, index) => !this.isCuotaBloqueadaEnEditor(group, index),
      );

      montosEditables = Array.from({ length: cuotasEditablesDeseadas }, (_valor, index) =>
        index < cuotasEditablesActuales.length
          ? this.normalizeDecimalValue(Number(cuotasEditablesActuales[index]?.monto ?? 0))
          : 0,
      );
    } else {
      montosEditables =
        cuotasEditablesDeseadas > 0
          ? this.distributeMontoEnCuotas(
              this.centsToAmount(montoEditableCentavos),
              cuotasEditablesDeseadas,
            )
          : [];
    }

    const cuotasReconstruidas: CuotaPayload[] = [];
    let editableIndex = 0;

    cuotasActuales.forEach((cuota, index) => {
      if (this.isCuotaBloqueadaEnEditor(group, index)) {
        cuotasReconstruidas.push(cuota);
        return;
      }

      if (editableIndex >= montosEditables.length) {
        return;
      }

      cuotasReconstruidas.push({
        monto: montosEditables[editableIndex],
        fecha_programada: cuota.fecha_programada,
      });
      editableIndex += 1;
    });

    while (editableIndex < montosEditables.length) {
      cuotasReconstruidas.push({
        monto: montosEditables[editableIndex],
        fecha_programada:
          montosEditables.length === 1 && cuotasReconstruidas.length === 0
            ? this.getSingleCuotaDefaultFechaProgramada()
            : null,
      });
      editableIndex += 1;
    }

    return cuotasReconstruidas;
  }

  private syncCuotasWithMonto(group: ParticipanteDetalleForm): void {
    const cantidadCuotas = this.normalizeCuotasCountValue(
      group,
      group.controls.cantidad_cuotas.value,
    );

    if (this.isCuotasMixtasActive && cantidadCuotas > 1) {
      return;
    }

    if (this.isIncomeTitularGroup(group)) {
      this.updateIncomeTitularMonto(group, cantidadCuotas);
    }

    const fechasPrevias = this.getFechasCuotas(group);

    this.replaceCuotasArray(
      group,
      this.buildCuotasForConfiguredCount(group, cantidadCuotas).map((cuota) => ({
        monto: cuota.monto,
        fecha_programada: cuota.fecha_programada,
      })),
    );
    this.syncStandaloneExpenseMonto(group);
    this.ensureProgramacionConfig(group);
    this.alignCuotasToGroupTarget(group);
    this.refreshProgramacionCuotas(group, false, fechasPrevias);
    this.refreshEstadoTransaccionForEdit();
  }

  private syncCuotasCount(group: ParticipanteDetalleForm): void {
    const cuotasCount = this.normalizeCuotasCountValue(
      group,
      group.controls.cantidad_cuotas.value,
    );
    group.controls.cantidad_cuotas.setValue(cuotasCount, { emitEvent: false });

    if (this.isIncomeTitularGroup(group)) {
      this.updateIncomeTitularMonto(group, cuotasCount);
    }

    const fechasPrevias = this.getFechasCuotas(group);

    this.replaceCuotasArray(
      group,
      this.buildCuotasForConfiguredCount(group, cuotasCount).map((cuota) => ({
        monto: cuota.monto,
        fecha_programada: cuota.fecha_programada,
      })),
    );
    this.syncStandaloneExpenseMonto(group);
    this.ensureProgramacionConfig(group);
    this.alignCuotasToGroupTarget(group);
    this.refreshProgramacionCuotas(group, false, fechasPrevias);
    this.sincronizarCantidadCuotasFijas(group);

    if (this.isEditingSharedExpenseMode) {
      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    this.refreshEstadoTransaccionForEdit();
  }

  private getMinimumCuotasAllowedForGroup(group: ParticipanteDetalleForm): number {
    const cuotasActuales = this.getCuotasPayload(group);
    const cuotasBloqueadas = cuotasActuales.filter((_cuota, index) =>
      this.isCuotaBloqueadaEnEditor(group, index),
    );
    const totalBloqueadoCentavos = cuotasBloqueadas.reduce(
      (sum, cuota) => sum + this.toCents(cuota.monto),
      0,
    );
    const montoObjetivoCentavos = this.toCents(this.getGroupMontoTarget(group));
    const montoEditableCentavos = Math.max(0, montoObjetivoCentavos - totalBloqueadoCentavos);

    return cuotasBloqueadas.length + (montoEditableCentavos > 0 ? 1 : 0);
  }

  private buildCuotasAfterRemovingIndex(
    group: ParticipanteDetalleForm,
    cuotaIndex: number,
  ): CuotaPayload[] {
    const cuotasRestantes = this.getCuotasPayload(group)
      .map((cuota, index) => ({
        cuota,
        bloqueada: this.isCuotaBloqueadaEnEditor(group, index),
      }))
      .filter((_item, index) => index !== cuotaIndex);
    const montoObjetivo = this.normalizeDecimalValue(Number(group.controls.monto.value ?? 0));
    const montoObjetivoTotal = this.getGroupMontoTarget(group);

    if (cuotasRestantes.length === 0) {
      return [];
    }

    if (this.isIncomeTitularGroup(group)) {
      this.updateIncomeTitularMonto(group, cuotasRestantes.length);
      return this.buildCuotasForConfiguredCount(group, cuotasRestantes.length);
    }

    if (!this.hasAppliedPagosInEditor) {
      if (this.isFixedCuotasMode(group)) {
        return cuotasRestantes.map((item) => ({
          monto: montoObjetivo,
          fecha_programada: item.cuota.fecha_programada,
        }));
      }

      const montosRedistribuidos = this.distributeMontoEnCuotas(
        montoObjetivo,
        cuotasRestantes.length,
      );

      return cuotasRestantes.map((item, index) => ({
        monto: montosRedistribuidos[index] ?? 0,
        fecha_programada: item.cuota.fecha_programada,
      }));
    }

    const totalBloqueadoCentavos = cuotasRestantes.reduce(
      (sum, item) => sum + (item.bloqueada ? this.toCents(item.cuota.monto) : 0),
      0,
    );
    const cuotasEditablesRestantes = cuotasRestantes.filter((item) => !item.bloqueada).length;
    const montoEditableCentavos = Math.max(
      0,
      this.toCents(montoObjetivoTotal) - totalBloqueadoCentavos,
    );
    const montosEditablesRedistribuidos =
      cuotasEditablesRestantes > 0
        ? this.distributeMontoEnCuotas(
            this.centsToAmount(montoEditableCentavos),
            cuotasEditablesRestantes,
          )
        : [];
    let editableIndex = 0;

    return cuotasRestantes.map((item) => {
      if (item.bloqueada) {
        return item.cuota;
      }

      const montoRedistribuido = montosEditablesRedistribuidos[editableIndex] ?? 0;
      editableIndex += 1;

      return {
        monto: montoRedistribuido,
        fecha_programada: item.cuota.fecha_programada,
      };
    });
  }

  private syncLastCuotaWithMonto(group: ParticipanteDetalleForm): void {
    if (this.isCuotaMontoReadonly(group)) {
      this.syncCuotasWithMonto(group);
      return;
    }

    const cuotasArray = this.getCuotasArray(group);

    if (cuotasArray.length === 0) {
      return;
    }

    const cuotasEditables = cuotasArray.controls.filter(
      (_cuotaGroup, index) => !this.isCuotaBloqueadaEnEditor(group, index),
    );
    const montoObjetivoCentavos = this.toCents(this.getGroupMontoTarget(group));
    const totalBloqueadoCentavos = cuotasArray.controls.reduce(
      (sum, cuotaGroup, index) =>
        sum +
        (this.isCuotaBloqueadaEnEditor(group, index)
          ? this.toCents(this.normalizeDecimalValue(Number(cuotaGroup.controls.monto.value ?? 0)))
          : 0),
      0,
    );
    const montoEditableObjetivoCentavos = Math.max(
      0,
      montoObjetivoCentavos - totalBloqueadoCentavos,
    );

    if (cuotasEditables.length === 0) {
      return;
    }

    if (cuotasEditables.length === 1) {
      cuotasEditables[0]?.controls.monto.setValue(
        this.centsToAmount(montoEditableObjetivoCentavos),
        { emitEvent: false },
      );
      cuotasEditables[0]?.controls.monto.updateValueAndValidity({ emitEvent: false });
      this.refreshProgramacionCuotas(group, false, this.getFechasCuotas(group));
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    const sumaSinUltimaCentavos = cuotasEditables.slice(0, -1).reduce(
      (sum, cuotaGroup) =>
        sum + this.toCents(this.normalizeDecimalValue(Number(cuotaGroup.controls.monto.value ?? 0))),
      0,
    );
    const ultimaCuota = cuotasEditables[cuotasEditables.length - 1];
    const montoUltimaCuota = this.centsToAmount(
      Math.max(0, montoEditableObjetivoCentavos - sumaSinUltimaCentavos),
    );

    ultimaCuota?.controls.monto.setValue(montoUltimaCuota, { emitEvent: false });
    ultimaCuota?.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.refreshProgramacionCuotas(group, false, this.getFechasCuotas(group));
    this.refreshEstadoTransaccionForEdit();
  }

  private alignCuotasToGroupTarget(group: ParticipanteDetalleForm): void {
    const cuotasArray = this.getCuotasArray(group);

    if (cuotasArray.length === 0) {
      return;
    }

    const diffCentavos =
      this.toCents(this.getGroupMontoTarget(group)) - this.toCents(this.getCuotasTotal(group));

    if (diffCentavos === 0) {
      return;
    }

    const editableCuotas = cuotasArray.controls
      .map((cuotaGroup, index) => ({ cuotaGroup, index }))
      .filter(({ index }) => !this.isCuotaBloqueadaEnEditor(group, index));

    const cuotaObjetivo = editableCuotas[editableCuotas.length - 1]?.cuotaGroup;

    if (!cuotaObjetivo) {
      return;
    }

    const montoActualCentavos = this.toCents(
      this.normalizeDecimalValue(Number(cuotaObjetivo.controls.monto.value ?? 0)),
    );
    const montoAjustado = this.centsToAmount(Math.max(0, montoActualCentavos + diffCentavos));

    cuotaObjetivo.controls.monto.setValue(montoAjustado, { emitEvent: false });
    cuotaObjetivo.controls.monto.updateValueAndValidity({ emitEvent: false });
  }

  private validateCuotasConfiguration(): boolean {
    return this.participantesDetalleArray.controls.every((group) => {
      const montoGrupo = this.getGroupMontoTarget(group);
      const totalCuotas = this.getCuotasTotal(group);

      return this.toCents(montoGrupo) === this.toCents(totalCuotas);
    });
  }

  private ensureProgramacionConfig(group: ParticipanteDetalleForm): void {
    const cuotasCount = this.normalizeCuotasCountValue(
      group,
      group.controls.cantidad_cuotas.value,
    );

    if (cuotasCount <= 1) {
      group.controls.tipo_programacion.setValue('ninguna', { emitEvent: false });
      group.controls.dia_programado.setValue(null, { emitEvent: false });
      return;
    }

    if (group.controls.tipo_programacion.value === 'ninguna') {
      group.controls.tipo_programacion.setValue('dia_mes', { emitEvent: false });
    }

    if (
      group.controls.tipo_programacion.value === 'dia_mes' &&
      (group.controls.dia_programado.value === null || group.controls.dia_programado.value === undefined)
    ) {
      group.controls.dia_programado.setValue(this.getDefaultDiaProgramado(), { emitEvent: false });
    }
  }

  private refreshProgramacionForAllGroups(
    forceSingleCuotaDefault = false,
    recalcularFechas = false,
  ): void {
    this.participantesDetalleArray.controls.forEach((group) =>
      this.refreshProgramacionCuotas(
        group,
        forceSingleCuotaDefault,
        recalcularFechas ? [] : this.getFechasCuotas(group),
      ),
    );
  }

  private getFechasCuotas(group: ParticipanteDetalleForm): Array<string | null> {
    return this.getCuotasArray(group).controls.map(
      (cuota) => this.normalizeDateOnly(cuota.controls.fecha_programada.value) || null,
    );
  }

  /** Conserva las fechas que ya tenian las cuotas; las nuevas siguen la programacion elegida. */
  private completarFechasProgramadas(
    group: ParticipanteDetalleForm,
    fechasPrevias: Array<string | null>,
    cantidadCuotas: number,
  ): Array<string | null> {
    const tipo = group.controls.tipo_programacion.value;
    const patron: VariableCuotasPatron = {
      tipo: tipo === 'ninguna' ? 'dia_mes' : tipo,
      dia: tipo === 'dia_mes' ? group.controls.dia_programado.value : null,
      intervaloDias: null,
    };
    const fechas: Array<string | null> = [];

    for (let index = 0; index < cantidadCuotas; index += 1) {
      fechas.push(
        fechasPrevias[index] ?? this.getNextFechaPorPatron(fechas[index - 1] ?? null, patron),
      );
    }

    return fechas;
  }

  /**
   * Con `fechasPrevias` de varias cuotas se conservan esas fechas. Sin ellas se recalculan
   * todas desde la fecha de la transaccion (al cambiar la programacion o esa fecha).
   */
  private refreshProgramacionCuotas(
    group: ParticipanteDetalleForm,
    forceSingleCuotaDefault = false,
    fechasPrevias: Array<string | null> = [],
  ): void {
    const cuotasArray = this.getCuotasArray(group);
    const cuotasCount = cuotasArray.length;

    if (cuotasCount <= 1) {
      const defaultFechaProgramada = this.getSingleCuotaDefaultFechaProgramada();

      cuotasArray.controls.forEach((cuota, index) => {
        if (this.isCuotaBloqueadaEnEditor(group, index)) {
          return;
        }

        cuota.controls.fecha_programada.setValue(
          forceSingleCuotaDefault
            ? defaultFechaProgramada
            : (cuota.controls.fecha_programada.value ?? defaultFechaProgramada),
          { emitEvent: false },
        );
      });
      return;
    }

    this.ensureProgramacionConfig(group);

    const fechasProgramadas =
      fechasPrevias.length > 1 && fechasPrevias.some(Boolean)
        ? this.completarFechasProgramadas(group, fechasPrevias, cuotasCount)
        : this.buildFechasProgramadas(
            cuotasCount,
            group.controls.tipo_programacion.value,
            group.controls.dia_programado.value,
          );

    cuotasArray.controls.forEach((cuota, index) => {
      if (this.isCuotaBloqueadaEnEditor(group, index)) {
        return;
      }

      cuota.controls.fecha_programada.setValue(fechasProgramadas[index] ?? null, {
        emitEvent: false,
      });
    });
  }

  private buildFechasProgramadas(
    cantidadCuotas: number,
    tipoProgramacion: ProgramacionCuotaTipo,
    diaProgramado: number | null,
  ): Array<string | null> {
    if (cantidadCuotas <= 1 || tipoProgramacion === 'ninguna') {
      return Array.from({ length: cantidadCuotas }, () => null);
    }

    const fechaBase =
      this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
      this.formatDateInput(this.today);

    switch (tipoProgramacion) {
      case 'dia_mes':
        return this.buildFechasDiaMes(fechaBase, cantidadCuotas, this.normalizeDiaProgramado(diaProgramado));
      case 'quincenal':
        return this.buildFechasQuincenales(fechaBase, cantidadCuotas);
      case 'fin_mes':
        return this.buildFechasFinMes(fechaBase, cantidadCuotas);
      default:
        return Array.from({ length: cantidadCuotas }, () => null);
    }
  }

  private getSingleCuotaDefaultFechaProgramada(): string | null {
    if (
      this.resolveTipoTransaccion({
        id_tipo_transaccion: Number(this.transaccionForm.controls.id_tipo_transaccion.value ?? 0),
        nombre_tipo_transaccion: null,
      }) !== 'debito'
    ) {
      return null;
    }

    const fechaBase =
      this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
      this.formatDateInput(this.today);

    return this.buildSingleCuotaFechaProgramada(fechaBase);
  }

  private buildSingleCuotaFechaProgramada(fechaBaseIso: string): string {
    const diasGracia = Number(this.getCurrentFormaPago()?.dias_gracia);
    const diasProgramados =
      Number.isFinite(diasGracia) && diasGracia > 0
        ? Math.max(0, Math.trunc(diasGracia) - 1)
        : 7;

    return this.formatDateInput(this.addDays(this.parseIsoDate(fechaBaseIso), diasProgramados));
  }

  private getCurrentFormaPago(): CatalogoFormaPago | null {
    const formaPagoId = Number(this.transaccionForm.controls.forma_pago.value ?? 0);

    return this.formasPago.find((item) => item.id_forma === formaPagoId) ?? this.selectedFormaPago;
  }

  private buildFechasDiaMes(
    fechaBaseIso: string,
    cantidadCuotas: number,
    diaProgramado: number,
  ): string[] {
    const fechas: string[] = [];
    let year = Number(fechaBaseIso.slice(0, 4));
    let month = Number(fechaBaseIso.slice(5, 7)) - 1;
    const fechaBase = this.parseIsoDate(fechaBaseIso);

    while (fechas.length < cantidadCuotas) {
      const candidate = this.createDateWithPreferredDay(year, month, diaProgramado);

      if (candidate.getTime() > fechaBase.getTime()) {
        fechas.push(this.formatDateInput(candidate));
      }

      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
    }

    return fechas;
  }

  private buildFechasFinMes(fechaBaseIso: string, cantidadCuotas: number): string[] {
    const fechas: string[] = [];
    let year = Number(fechaBaseIso.slice(0, 4));
    let month = Number(fechaBaseIso.slice(5, 7)) - 1;
    const fechaBase = this.parseIsoDate(fechaBaseIso);

    while (fechas.length < cantidadCuotas) {
      const candidate = this.getEndOfMonthDate(year, month);

      if (candidate.getTime() > fechaBase.getTime()) {
        fechas.push(this.formatDateInput(candidate));
      }

      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
    }

    return fechas;
  }

  private buildFechasQuincenales(fechaBaseIso: string, cantidadCuotas: number): string[] {
    const fechas: string[] = [];
    let cursor = this.parseIsoDate(fechaBaseIso);

    while (fechas.length < cantidadCuotas) {
      cursor = this.getNextQuincenalDate(cursor);
      fechas.push(this.formatDateInput(cursor));
    }

    return fechas;
  }

  private getNextQuincenalDate(referenceDate: Date): Date {
    const year = referenceDate.getFullYear();
    const month = referenceDate.getMonth();
    const quincenaActual = new Date(year, month, 15);
    const finMesActual = this.getEndOfMonthDate(year, month);

    if (referenceDate.getTime() < quincenaActual.getTime()) {
      return quincenaActual;
    }

    if (referenceDate.getTime() < finMesActual.getTime()) {
      return finMesActual;
    }

    return new Date(year, month + 1, 15);
  }

  private getEndOfMonthDate(year: number, month: number): Date {
    return new Date(year, month + 1, 0);
  }

  private createDateWithPreferredDay(year: number, month: number, day: number): Date {
    const lastDay = this.getEndOfMonthDate(year, month).getDate();
    return new Date(year, month, Math.min(day, lastDay));
  }

  private parseIsoDate(value: string): Date {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private getDefaultDiaProgramado(): number {
    const fechaBase =
      this.normalizeDateInputValue(this.transaccionForm.controls.fecha_transaccion.value ?? '') ??
      this.formatDateInput(this.today);

    return Math.min(30, Math.max(1, Number(fechaBase.slice(8, 10))));
  }

  private normalizeDiaProgramado(value: number | null | undefined): number {
    const normalizedValue = Number.isFinite(Number(value))
      ? Number(value)
      : this.getDefaultDiaProgramado();
    return Math.min(30, Math.max(1, Math.trunc(normalizedValue)));
  }

  private async confirmPartialSplitIfNeeded(
    pagos: Array<{ nombre: string; montoAplicar: number; saldoPendiente: number }>,
  ): Promise<boolean> {
    const pagosParciales = pagos.filter(
      (pago) =>
        this.toCents(pago.montoAplicar) > 0 &&
        this.toCents(pago.montoAplicar) < this.toCents(pago.saldoPendiente),
    );

    if (pagosParciales.length === 0) {
      return true;
    }

    const montoRestanteTotal = this.getMontoRestantePagoParcialTotal(pagosParciales);
    const texto =
      pagosParciales.length === 1
        ? `Se pagara solo una parte de la cuota de ${pagosParciales[0].nombre}. Se creara otra cuota con el saldo restante de $${this.normalizeDecimalValue(montoRestanteTotal).toFixed(2)}.`
        : `Se detectaron ${pagosParciales.length} pagos parciales. Se crearan nuevas cuotas con un saldo restante total de $${this.normalizeDecimalValue(montoRestanteTotal).toFixed(2)}.`;

    return this.alerts.confirm(
      'Pago parcial detectado',
      texto,
      'Aceptar',
      {
        icon: 'warning',
        confirmButtonColor: '#2563eb',
      },
    );
  }

  private buildPagoSuccessMessage(
    pagos: Array<{ nombre: string; montoAplicar: number; saldoPendiente: number }>,
  ): string {
    const montoAplicado = this.roundMoneyValue(
      pagos.reduce((sum, pago) => sum + Number(pago.montoAplicar ?? 0), 0),
    );
    const pagosParciales = pagos.filter(
      (pago) =>
        this.toCents(pago.montoAplicar) > 0 &&
        this.toCents(pago.montoAplicar) < this.toCents(pago.saldoPendiente),
    );

    if (pagosParciales.length === 0) {
      return `Pago aplicado correctamente. Se cancelaron $${montoAplicado.toFixed(2)} y el estado del detalle se actualizo.`;
    }

    const montoRestanteTotal = this.getMontoRestantePagoParcialTotal(pagosParciales);

    return `Pago aplicado correctamente. Se cancelaron $${montoAplicado.toFixed(2)}, el estado del detalle se actualizo y se genero ${pagosParciales.length === 1 ? 'una nueva cuota' : 'nuevas cuotas'} con saldo restante por $${this.normalizeDecimalValue(montoRestanteTotal).toFixed(2)}.`;
  }

  private getQuickPaySelectedMetodoPagoId(): number | null {
    return this.quickPayBulkSelectedMetodoPagoIdCache;
  }

  private hasQuickPayMetodoPagoValido(row: DetalleTransaccionListadoRow): boolean {
    return row.quickPayMetodoPagoId !== null;
  }

  private isQuickPayMetodoPagoCompatible(row: DetalleTransaccionListadoRow): boolean {
    if (this.selectedQuickPayDetalleIds.has(row.detalle.id)) {
      return true;
    }

    const rowMetodoPagoId = row.quickPayMetodoPagoId;

    if (rowMetodoPagoId === null) {
      return false;
    }

    const selectedMetodoPagoId = this.getQuickPaySelectedMetodoPagoId();
    return selectedMetodoPagoId === null || rowMetodoPagoId === selectedMetodoPagoId;
  }

  private hasMixedQuickPayBulkMethods(rows: DetalleTransaccionListadoRow[]): boolean {
    if (rows.length <= 1) {
      return false;
    }

    const firstMetodoPagoId = rows[0].quickPayMetodoPagoId;

    if (firstMetodoPagoId === null) {
      return true;
    }

    return rows.some((row) => row.quickPayMetodoPagoId !== firstMetodoPagoId);
  }

  private canSelectQuickPayDetalleForMethod(
    row: DetalleTransaccionListadoRow,
    selectedMetodoPagoId: number | null,
  ): boolean {
    return (
      row.quickPayCanSelectBase &&
      (this.selectedQuickPayDetalleIds.has(row.detalle.id) ||
        selectedMetodoPagoId === null ||
        row.quickPayMetodoPagoId === selectedMetodoPagoId)
    );
  }

  private getQuickPayMetodoPagoId(row: DetalleTransaccionListadoRow): number | null {
    return row.quickPayMetodoPagoId;
  }

  private resolveQuickPayMetodoPagoId(
    detalle: ParticipanteDetalleListado,
    transaccion: TransaccionListado,
  ): number | null {
    const methodId = Number(detalle.id_metodo_pago ?? transaccion.id_metodo_pago);

    if (!Number.isFinite(methodId) || methodId <= 0) {
      return null;
    }

    return methodId;
  }

  private getQuickPayMetodoPagoNombre(row: DetalleTransaccionListadoRow): string {
    return row.quickPayMetodoPagoNombre;
  }

  private resolveQuickPayMetodoPagoNombre(
    detalle: ParticipanteDetalleListado,
    transaccion: TransaccionListado,
    methodId: number | null,
  ): string {
    const methodName =
      detalle.nombre_forma_pago ||
      transaccion.nombre_forma_pago;

    if (methodName) {
      return methodName;
    }

    return methodId === null ? 'Sin metodo asignado' : `Metodo #${methodId}`;
  }

  private getMontoRestantePagoParcialTotal(
    pagos: Array<{ montoAplicar: number; saldoPendiente: number }>,
  ): number {
    const restanteCentavos = pagos.reduce((sum, pago) => {
      const saldoPendienteCentavos = this.toCents(pago.saldoPendiente);
      const montoAplicarCentavos = this.toCents(pago.montoAplicar);

      return sum + Math.max(0, saldoPendienteCentavos - montoAplicarCentavos);
    }, 0);

    return this.centsToAmount(restanteCentavos);
  }

  private getEditableCuotaMinimumCents(group: PagoDetalleForm): number {
    const montoMinimoTotal = this.getPagoDetalleMontoMinimoTotal(group);
    return Math.max(this.toCents(montoMinimoTotal), 1);
  }

  private distributeCentavosWithMinimums(
    totalCentavos: number,
    minimums: number[],
  ): number[] {
    if (minimums.length === 0) {
      return [];
    }

    const baseTotal = minimums.reduce((sum, minimum) => sum + minimum, 0);
    const extraCentavos = Math.max(0, totalCentavos - baseTotal);
    const cuotaBase = Math.floor(extraCentavos / minimums.length);
    const residuo = extraCentavos % minimums.length;

    return minimums.map((minimum, index) => minimum + cuotaBase + (index < residuo ? 1 : 0));
  }

  private updateMontoCuotaState(group: PagoDetalleForm, montoCuota: number): void {
    const montoNormalizado = this.normalizeDecimalValue(montoCuota);
    const montoPagadoConInteres = this.getPagoDetalleMontoPagadoConInteres(group);
    const saldoPendiente = this.normalizeDecimalValue(
      Math.max(0, montoNormalizado - montoPagadoConInteres),
    );

    group.controls.monto_cuota.setValue(montoNormalizado, { emitEvent: false });
    group.controls.monto_cuota.updateValueAndValidity({ emitEvent: false });
    group.controls.saldo_pendiente.setValue(saldoPendiente, { emitEvent: false });
    group.controls.saldo_pendiente.updateValueAndValidity({ emitEvent: false });

    if (this.getMontoAplicarNumericValue(group) > saldoPendiente) {
      this.setMontoAplicarValue(
        group,
        saldoPendiente > 0 ? this.formatMoneyInputValue(saldoPendiente) : null,
      );
    }
  }

  private getPagoDetalleMontoPagadoConInteres(group: PagoDetalleForm): number {
    return this.roundMoneyValue(
      Number(group.controls.monto_pagado.value ?? 0) +
        Number(group.controls.interes_pagado.value ?? 0),
    );
  }

  private getPagoDetalleMontoMinimoTotal(group: PagoDetalleForm): number {
    return this.roundMoneyValue(
      Number(group.controls.monto_pagado.value ?? 0) +
        this.getPagoDetalleInteresTotal(group),
    );
  }

  private buildTransaccionWithInteresEnCuotas(
    transaccion: TransaccionListado,
  ): TransaccionListado {
    const formaPago =
      this.formasPago.find((item) => item.id_forma === transaccion.id_metodo_pago) ?? null;
    const participantesDetalle = this.getParticipantesDetalleSafe(transaccion).map((detalle) =>
      this.getDetalleWithAdjustedInteres(detalle, formaPago),
    );

    const saldoPendiente = this.normalizeDecimalValue(
      participantesDetalle.reduce(
        (sum, detalle) => sum + Number(detalle.saldo_pendiente ?? 0),
        0,
      ),
    );

    return {
      ...transaccion,
      tasa_interes_anual:
        transaccion.tasa_interes_anual ??
        (formaPago?.calcula_interes === true ? (formaPago?.tasa_anual ?? null) : null),
      saldo_pendiente: saldoPendiente,
      participantes_detalle: participantesDetalle,
    };
  }

  private buildDetailModalTransaccion(
    transaccion: TransaccionListado,
  ): TransaccionListado {
    const transaccionConInteres = this.buildTransaccionWithInteresEnCuotas(transaccion);
    const formaPago =
      this.formasPago.find((item) => item.id_forma === transaccionConInteres.id_metodo_pago) ?? null;
    const participantesDetalle = this.getParticipantesDetalleSafe(transaccionConInteres).map(
      (detalle) => ({
        ...detalle,
        monto: this.roundMoneyValue(Number(detalle.monto ?? 0)),
        monto_pagado: this.roundMoneyValue(Number(detalle.monto_pagado ?? 0)),
        interes_pagado: this.roundMoneyValue(Number(detalle.interes_pagado ?? 0)),
        interes_pendiente: this.roundMoneyValue(Number(detalle.interes_pendiente ?? 0)),
        saldo_pendiente: this.roundMoneyValue(Number(detalle.saldo_pendiente ?? 0)),
      }),
    );

    return {
      ...transaccionConInteres,
      monto: this.roundMoneyValue(Number(transaccionConInteres.monto ?? 0)),
      intereses: this.roundMoneyValue(Number(transaccionConInteres.intereses ?? 0)),
      tasa_interes_anual:
        transaccionConInteres.tasa_interes_anual ??
        (formaPago?.calcula_interes === true ? (formaPago?.tasa_anual ?? null) : null),
      saldo_pendiente: this.roundMoneyValue(Number(transaccionConInteres.saldo_pendiente ?? 0)),
      participantes_detalle: participantesDetalle,
    };
  }

  private buildPaymentModalTransaccion(
    transaccion: TransaccionListado,
    detallesOverride?: ParticipanteDetalleListado[],
  ): TransaccionListado {
    const detalles = detallesOverride ?? this.getParticipantesDetalleForPayment(transaccion);
    const transaccionParaPago = this.buildTransaccionWithInteresEnCuotas({
      ...transaccion,
      participantes_detalle: detalles,
    });

    const detallesAjustados = this.getParticipantesDetalleSafe(transaccionParaPago);
    const monto = this.roundMoneyValue(
      detallesAjustados.reduce((sum, detalle) => sum + Number(detalle.monto ?? 0), 0),
    );
    const intereses = this.roundMoneyValue(
      detallesAjustados.reduce(
        (sum, detalle) =>
          sum +
          Number(detalle.interes_pagado ?? 0) +
          Number(detalle.interes_pendiente ?? 0),
        0,
      ),
    );
    const saldoPendiente = this.roundMoneyValue(
      detallesAjustados.reduce((sum, detalle) => sum + Number(detalle.saldo_pendiente ?? 0), 0),
    );
    const detallePendiente = detallesAjustados.find(
      (detalle) => this.toCents(Number(detalle.saldo_pendiente ?? 0)) > 0,
    );
    const detalleEstado =
      (detallePendiente ?? detallesAjustados[detallesAjustados.length - 1])?.nombre_estado ??
      transaccionParaPago.nombre_estado;
    const fechaUltimoPago =
      detallesAjustados
        .map((detalle) => detalle.fecha_pago)
        .filter((value): value is string => Boolean(value))
        .sort()
        .pop() ?? transaccionParaPago.fecha_ultimo_pago;

    return {
      ...transaccionParaPago,
      monto,
      intereses,
      saldo_pendiente: saldoPendiente,
      nombre_estado: detalleEstado,
      fecha_ultimo_pago: fechaUltimoPago,
    };
  }

  private shouldApplyInteresToCuota(
    detalle: Pick<ParticipanteDetalleListado, 'id_estado'>,
  ): boolean {
    return detalle.id_estado === 3 || detalle.id_estado === 4;
  }

  private getDetalleWithAdjustedInteres(
    detalle: ParticipanteDetalleListado,
    formaPago?: CatalogoFormaPago | null,
  ): ParticipanteDetalleListado {
    const resolvedFormaPago =
      formaPago ??
      this.formasPago.find((item) => item.id_forma === detalle.id_metodo_pago) ??
      null;

    if (resolvedFormaPago?.calcula_interes !== true || !this.shouldApplyInteresToCuota(detalle)) {
      return {
        ...detalle,
        monto: this.roundMoneyValue(Number(detalle.monto ?? 0)),
        monto_pagado: this.roundMoneyValue(Number(detalle.monto_pagado ?? 0)),
        interes_pagado: this.roundMoneyValue(Number(detalle.interes_pagado ?? 0)),
        interes_pendiente: this.roundMoneyValue(Number(detalle.interes_pendiente ?? 0)),
        saldo_pendiente: this.roundMoneyValue(Number(detalle.saldo_pendiente ?? 0)),
      };
    }

    const interesPagado = Math.max(0, Number(detalle.interes_pagado ?? 0));
    const interesPendiente = Math.max(0, Number(detalle.interes_pendiente ?? 0));
    const montoBase = Number(detalle.monto ?? 0);
    const montoPagadoBase = Number(detalle.monto_pagado ?? 0);

    return {
      ...detalle,
      monto: this.roundMoneyValue(montoBase + interesPagado + interesPendiente),
      monto_sin_interes: this.roundMoneyValue(montoBase),
      monto_pagado: this.roundMoneyValue(montoPagadoBase + interesPagado),
      interes_pagado: this.roundMoneyValue(interesPagado),
      interes_pendiente: this.roundMoneyValue(interesPendiente),
      saldo_pendiente: this.roundMoneyValue(
        Math.max(0, montoBase + interesPendiente - montoPagadoBase),
      ),
    };
  }

  getDetalleMontoPagadoTotal(
    detalle: Pick<ParticipanteDetalleListado, 'id_estado' | 'monto_pagado' | 'interes_pagado'>,
  ): number {
    const montoPagado = Number(detalle.monto_pagado ?? 0);

    if (this.shouldApplyInteresToCuota(detalle)) {
      return this.roundMoneyValue(montoPagado);
    }

    return this.roundMoneyValue(montoPagado + Number(detalle.interes_pagado ?? 0));
  }

  private getPagoDetalleInteresTotal(group: PagoDetalleForm): number {
    return this.roundMoneyValue(
      Number(group.controls.interes_pagado.value ?? 0) +
        Number(group.controls.interes_pendiente.value ?? 0),
    );
  }

  private getCentroamericaTodayIso(): string {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/El_Salvador',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }

  private formatDateInput(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private formatDateDisplay(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();

    return `${day}/${month}/${year}`;
  }

  private formatDateDisplayInputValue(value: string): string {
    const digitsOnly = value.replace(/\D/g, '').slice(0, 8);
    const day = digitsOnly.slice(0, 2);
    const month = digitsOnly.slice(2, 4);
    const year = digitsOnly.slice(4, 8);

    return [day, month, year].filter((part) => part.length > 0).join('/');
  }

  private formatDateDisplayFromApi(value: string): string {
    const normalizedValue = this.normalizeDateInputValue(value);

    if (!normalizedValue) {
      return value;
    }

    const [, year, month, day] =
      normalizedValue.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];

    if (!year || !month || !day) {
      return value;
    }

    return `${day}/${month}/${year}`;
  }

  private normalizeDateOnly(value: string | Date | null | undefined): string {
    if (!value) {
      return '';
    }

    if (value instanceof Date) {
      return this.formatDateInput(value);
    }

    return value.slice(0, 10);
  }

  private normalizeDateInputValue(value: string): string | null {
    const isoMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (isoMatch) {
      return this.isValidDateParts(
        Number(isoMatch[1]),
        Number(isoMatch[2]),
        Number(isoMatch[3]),
      )
        ? value
        : null;
    }

    const displayMatch = value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);

    if (!displayMatch) {
      return null;
    }

    const day = Number(displayMatch[1]);
    const month = Number(displayMatch[2]);
    const year = Number(displayMatch[3]);

    if (!this.isValidDateParts(year, month, day)) {
      return null;
    }

    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  private parseIsoDateOnly(value: string | null | undefined): Date | null {
    const normalizedValue = this.normalizeDateOnly(value);

    if (!normalizedValue) {
      return null;
    }

    const match = normalizedValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);

    if (!match) {
      return null;
    }

    const [, year, month, day] = match;

    return new Date(Number(year), Number(month) - 1, Number(day));
  }

  private getDateOnlyValue(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  private addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(result.getDate() + days);

    return result;
  }

  private normalizeFormForSubmit(): void {
    // No usar onFechaTransaccionBlur(): ademas de normalizar el campo, esa funcion
    // reprograma TODAS las fechas de cuotas (refreshProgramacionForAllGroups), lo que
    // sobrescribia fechas ya definidas en cada guardado aunque el usuario no tocara
    // la fecha de la transaccion.
    this.normalizeAndValidateDateControl(this.transaccionForm.controls.fecha_transaccion);
    this.normalizeMoneyInput('monto');
    const interesesControl = this.transaccionForm.controls.intereses;

    if (interesesControl.value !== null && interesesControl.value !== undefined) {
      const interesesNormalizados = this.normalizeDecimalValue(
        Number(interesesControl.value),
      );
      interesesControl.setValue(interesesNormalizados, { emitEvent: false });
      interesesControl.updateValueAndValidity({ emitEvent: false });
    }

    if (this.showZeroBalancePeriodGrouping) {
      this.participantesDetalleArray.controls.forEach((group) => {
        if (
          group.controls.cantidad_cuotas.value !== null &&
          group.controls.cantidad_cuotas.value !== undefined
        ) {
          const cuotasNormalizadas = Math.max(
            1,
            Math.trunc(Number(group.controls.cantidad_cuotas.value)),
          );
          group.controls.cantidad_cuotas.setValue(cuotasNormalizadas, {
            emitEvent: false,
          });
          group.controls.cantidad_cuotas.updateValueAndValidity({
            emitEvent: false,
          });
        }

        if (group.controls.monto.value !== null && group.controls.monto.value !== undefined) {
          const montoNormalizado = this.normalizeDecimalValue(
            Number(group.controls.monto.value),
          );
          group.controls.monto.setValue(montoNormalizado, { emitEvent: false });
          group.controls.monto.updateValueAndValidity({ emitEvent: false });
        }

        this.getCuotasArray(group).controls.forEach((cuotaGroup) => {
          const montoCuota = cuotaGroup.controls.monto.value;

          if (montoCuota === null || montoCuota === undefined) {
            return;
          }

          const montoNormalizado = this.normalizeDecimalValue(Number(montoCuota));
          cuotaGroup.controls.monto.setValue(montoNormalizado, { emitEvent: false });
          cuotaGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
        });
      });

      this.syncZeroBalanceSharedStateFromPeriods();
      return;
    }

    this.participantesDetalleArray.controls.forEach((group) => {
      if (
        !this.isEditingSharedExpenseMode &&
        group.controls.porcentaje.value !== null &&
        group.controls.porcentaje.value !== undefined
      ) {
        const porcentajeNormalizado = this.normalizePercentageValue(
          Number(group.controls.porcentaje.value),
        );
        group.controls.porcentaje.setValue(porcentajeNormalizado, { emitEvent: false });
        group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
      }

      if (group.controls.monto.value !== null && group.controls.monto.value !== undefined) {
        const montoNormalizado = this.normalizeDecimalValue(
          Number(group.controls.monto.value),
        );
        group.controls.monto.setValue(montoNormalizado, { emitEvent: false });
        group.controls.monto.updateValueAndValidity({ emitEvent: false });
      }

      if (
        group.controls.cantidad_cuotas.value !== null &&
        group.controls.cantidad_cuotas.value !== undefined
      ) {
        const cuotasNormalizadas = Math.max(
          1,
          Math.trunc(Number(group.controls.cantidad_cuotas.value)),
        );
        group.controls.cantidad_cuotas.setValue(cuotasNormalizadas, {
          emitEvent: false,
        });
        group.controls.cantidad_cuotas.updateValueAndValidity({
          emitEvent: false,
        });
      }

      this.syncCuotasWithMonto(group);
    });
  }

  private matchesDateRange(
    fecha: string,
    fechaDesde: string | null,
    fechaHasta: string | null,
  ): boolean {
    if (fechaDesde && fecha < fechaDesde) {
      return false;
    }

    if (fechaHasta && fecha > fechaHasta) {
      return false;
    }

    return true;
  }

  private resolveTipoTransaccion(
    transaccion: Pick<TransaccionListado, 'id_tipo_transaccion' | 'nombre_tipo_transaccion'>,
  ): 'credito' | 'debito' | null {
    if (transaccion.id_tipo_transaccion === 2) {
      return 'credito';
    }

    if (transaccion.id_tipo_transaccion === 1) {
      return 'debito';
    }

    const tipoNormalizado = this.normalizeText(transaccion.nombre_tipo_transaccion ?? '');

    if (tipoNormalizado === 'credito') {
      return 'credito';
    }

    if (tipoNormalizado === 'debito') {
      return 'debito';
    }

    return null;
  }

  private validateMontoCubiertoPorParticipantes(
    montoTotal: number,
    montoTitular: number,
    montoParticipantes: number,
    hasAdditionalParticipants: boolean,
  ): boolean {
    if (!this.usarParticipantesControl.value) {
      return this.toCents(montoTotal) > 0;
    }

    if (!hasAdditionalParticipants) {
      return this.toCents(montoTitular) === this.toCents(montoTotal);
    }

    if (this.toCents(montoTitular) < 0 || this.toCents(montoParticipantes) < 0) {
      return false;
    }

    return this.toCents(montoTitular + montoParticipantes) === this.toCents(montoTotal);
  }

  private updateMontoFromPorcentaje(
    group: ParticipanteDetalleForm,
    shouldRebalanceTitular = true,
  ): void {
    if (this.isCuotasFijasActive) {
      this.aplicarPorcentajeCuotaFija(group);
      return;
    }

    if (this.isEditingSharedExpenseMode) {
      const totalMonto = this.normalizeDecimalValue(
        Number(this.transaccionForm.controls.monto.value ?? 0),
      );
      const porcentaje = this.normalizePercentageValue(
        Number(group.controls.porcentaje.value ?? 0),
      );
      const monto = this.resolveMontoFromPorcentaje(group, totalMonto, porcentaje);

      group.controls.monto.setValue(this.getMontoInputValueForTarget(group, monto), {
        emitEvent: false,
      });
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
      this.syncCuotasWithMonto(group);

      if (this.shouldPreserveManualPercentageWithoutTitular(group, totalMonto)) {
        return;
      }

      if (shouldRebalanceTitular) {
        this.syncSharedExpenseCounterpart(group);
      }

      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    const totalMonto = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const porcentaje = this.normalizePercentageValue(
      Number(group.controls.porcentaje.value ?? 0),
    );
    const monto = this.resolveMontoFromPorcentaje(group, totalMonto, porcentaje);

    group.controls.monto.setValue(this.getMontoInputValueForTarget(group, monto), { emitEvent: false });
    group.controls.monto.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(group);

    if (shouldRebalanceTitular && !group.controls.es_titular.value) {
      this.rebalanceTitularParticipation();
    }
  }

  private updatePorcentajeFromMonto(
    group: ParticipanteDetalleForm,
    shouldRebalanceTitular = true,
  ): void {
    if (this.isCuotasFijasActive) {
      this.aplicarMontoCuotaFija(group);
      return;
    }

    if (this.isEditingSharedExpenseMode) {
      const esCuotaMixtaConDetalle =
        this.isCuotasMixtasActive && Number(group.controls.cantidad_cuotas.value ?? 1) > 1;

      if (!esCuotaMixtaConDetalle) {
        this.syncCuotasWithMonto(group);
      }

      const totalMonto = this.normalizeDecimalValue(
        Number(this.transaccionForm.controls.monto.value ?? 0),
      );
      const monto = this.getGroupMontoTarget(group);
      const porcentaje =
        totalMonto > 0 ? this.normalizePercentageValue((monto / totalMonto) * 100) : 0;

      group.controls.porcentaje.setValue(porcentaje, { emitEvent: false });
      group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });

      if (shouldRebalanceTitular) {
        this.syncSharedExpenseCounterpart(group);
      }

      this.syncCalculatedExpenseMontoForEdit();
      return;
    }

    const totalMonto = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const monto = this.getGroupMontoTarget(group);
    const porcentaje =
      totalMonto > 0 ? this.normalizePercentageValue((monto / totalMonto) * 100) : 0;

    group.controls.porcentaje.setValue(porcentaje, { emitEvent: false });
    group.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(group);

    if (shouldRebalanceTitular && !group.controls.es_titular.value) {
      this.rebalanceTitularParticipation();
    }
  }

  private rebalanceTitularParticipation(): void {
    const titularGroup = this.titularDetalleGroup;

    if (!titularGroup) {
      return;
    }

    const totalMonto = this.normalizeDecimalValue(
      Number(this.transaccionForm.controls.monto.value ?? 0),
    );
    const totalMontoCentavos = this.toCents(totalMonto);
    const additionalParticipants = this.getAdditionalParticipants();
    const montoParticipantesCentavos = additionalParticipants.reduce(
      (sum, group) =>
        sum + this.toCents(this.getGroupMontoTarget(group)),
      0,
    );
    const montoTitular = this.centsToAmount(
      Math.max(0, totalMontoCentavos - montoParticipantesCentavos),
    );
    const porcentajeTitular =
      totalMonto > 0 ? this.normalizePercentageValue((montoTitular / totalMonto) * 100) : 0;

    titularGroup.controls.monto.setValue(
      this.getMontoInputValueForTarget(titularGroup, montoTitular),
      { emitEvent: false },
    );
    titularGroup.controls.monto.updateValueAndValidity({ emitEvent: false });
    titularGroup.controls.porcentaje.setValue(porcentajeTitular, { emitEvent: false });
    titularGroup.controls.porcentaje.updateValueAndValidity({ emitEvent: false });
    this.syncCuotasWithMonto(titularGroup);
  }

  private syncStandaloneExpenseMonto(group: ParticipanteDetalleForm): void {
    if (
      this.isEditingIncomeMode ||
      !group.controls.es_titular.value ||
      this.getAdditionalParticipants().length > 0
    ) {
      return;
    }

    const montoTotal = this.getGroupMontoTarget(group);
    this.transaccionForm.controls.monto.setValue(montoTotal, { emitEvent: false });
    this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
  }

  private getResolvedSubmitMontoTotal(formMonto: number): number {
    if (this.isEditingIncomeMode) {
      return Number(this.titularDetalleGroup?.controls.monto.value ?? formMonto ?? 0);
    }

    if (this.isEditingSharedExpenseMode) {
      return this.isEditingSharedExpenseTotalEditable
        ? this.normalizeDecimalValue(Number(formMonto ?? 0))
        : this.getCalculatedExpenseSubmitMontoTotal(formMonto);
    }

    const titularGroup = this.titularDetalleGroup;

    if (titularGroup && this.getAdditionalParticipants().length === 0) {
      return this.getGroupMontoTarget(titularGroup);
    }

    return this.normalizeDecimalValue(Number(formMonto ?? 0));
  }

  private getCalculatedExpenseSubmitMontoTotal(formMonto: number): number {
    if (this.participantesDetalleArray.length === 0) {
      return this.normalizeDecimalValue(Number(formMonto ?? 0));
    }

    return this.normalizeDecimalValue(
      this.participantesDetalleArray.controls.reduce(
        (sum, group) => sum + this.getCuotasTotal(group),
        0,
      ),
    );
  }

  private updateEditingMontoValidators(): void {
    const control = this.transaccionForm.controls.monto;
    const validators = this.isEditingSharedExpenseMode
      ? [this.maxTwoDecimalsValidator()]
      : [Validators.required, Validators.min(0.01), this.maxTwoDecimalsValidator()];

    control.setValidators(validators);
    control.updateValueAndValidity({ emitEvent: false });
  }

  private syncCalculatedExpenseMontoForEdit(
    preservedPercentageGroup?: ParticipanteDetalleForm,
  ): void {
    if (!this.isEditingSharedExpenseMode || this.syncingSharedExpenseCalculatedMonto) {
      return;
    }

    if (this.showZeroBalancePeriodGrouping) {
      this.syncZeroBalanceSharedStateFromPeriods();
      return;
    }

    if (this.isCuotasFijasActive) {
      this.transaccionForm.controls.monto.setValue(this.getCalculatedExpenseSubmitMontoTotal(0), {
        emitEvent: false,
      });
      this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
      this.refreshEstadoTransaccionForEdit();
      return;
    }

    this.syncingSharedExpenseCalculatedMonto = true;

    try {
      if (this.getAdditionalParticipants().length > 0) {
        this.syncSharedExpenseTitularResidual();
      } else {
        this.syncSharedExpenseMainMontoToTitular();
      }

      const montoTotal = this.isEditingSharedExpenseTotalEditable
        ? this.normalizeDecimalValue(Number(this.transaccionForm.controls.monto.value ?? 0))
        : this.getCalculatedExpenseSubmitMontoTotal(
            Number(this.transaccionForm.controls.monto.value ?? 0),
          );

      if (!this.isEditingSharedExpenseTotalEditable) {
        this.transaccionForm.controls.monto.setValue(montoTotal, { emitEvent: false });
        this.transaccionForm.controls.monto.updateValueAndValidity({ emitEvent: false });
      }

      this.syncSharedExpensePercentagesToHundred(
        montoTotal,
        undefined,
        preservedPercentageGroup,
      );
    } finally {
      this.syncingSharedExpenseCalculatedMonto = false;
    }

    this.refreshEstadoTransaccionForEdit();
  }

  private applySharedExpenseCuotaDrivenModeForEdit(): void {
    if (!this.isEditingSharedExpenseCuotasDesdeFechaProgramadaMode) {
      return;
    }

    this.participantesDetalleArray.controls.forEach((group) => {
      const wasFixedCuotasMode = this.isFixedCuotasMode(group);

      group.controls.dividir_monto.setValue(true, { emitEvent: false });
      group.controls.dividir_monto.updateValueAndValidity({ emitEvent: false });
      group.controls.modo_cuotas.setValue('divididas', { emitEvent: false });
      group.controls.modo_cuotas.updateValueAndValidity({ emitEvent: false });

      if (wasFixedCuotasMode) {
        group.controls.monto.setValue(this.getCuotasTotal(group), { emitEvent: false });
        group.controls.monto.updateValueAndValidity({ emitEvent: false });
      }
    });
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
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

  private buildIncompleteFormMessage(): string {
    const missingFields: string[] = [];

    if (this.transaccionForm.controls.fecha_transaccion.invalid) {
      missingFields.push('Fecha');
    }

    if (this.transaccionForm.controls.id_tipo_transaccion.invalid) {
      missingFields.push('Tipo de transaccion');
    }

    if (this.transaccionForm.controls.forma_pago.invalid) {
      missingFields.push('Forma de pago');
    }

    if (this.transaccionForm.controls.id_categoria.invalid) {
      missingFields.push('Categoria');
    }

    if (this.transaccionForm.controls.id_estado.invalid) {
      missingFields.push('Estado');
    }

    if (this.transaccionForm.controls.intereses.invalid) {
      missingFields.push('Intereses');
    }

    if (!this.isEditingSharedExpenseMode && this.transaccionForm.controls.monto.invalid) {
      missingFields.push('Monto total');
    }

    this.participantesDetalleArray.controls.forEach((group, index) => {
      const label = group.controls.es_titular.value ? 'Titular' : `Participante ${index}`;

      if (!group.controls.es_titular.value && group.controls.id_participante.invalid) {
        missingFields.push(`${label}: nombre`);
      }

      if (group.controls.cantidad_cuotas.invalid) {
        missingFields.push(`${label}: cuotas`);
      }

      if (group.controls.monto.invalid) {
        missingFields.push(`${label}: monto`);
      }
    });

    if (missingFields.length === 0) {
      return 'Completa los campos obligatorios antes de guardar la transaccion.';
    }

    return `Completa estos campos: ${missingFields.join(', ')}.`;
  }

  private buildInteresesGruposPorParticipante(
    detalle: CalculoInteresesDetalleItem[],
  ): CalculoInteresesGrupoParticipante[] {
    const grupos = new Map<string, CalculoInteresesGrupoParticipante>();

    for (const item of detalle) {
      const participante = item.participante?.trim() || '-';
      let grupo = grupos.get(participante);

      if (!grupo) {
        grupo = {
          participante,
          es_titular: Boolean(item.es_titular),
          items: [],
          total_saldo_pendiente: 0,
          total_intereses_a_la_fecha: 0,
          total_interes_generado: 0,
        };
        grupos.set(participante, grupo);
      }

      grupo.items.push(item);
    }

    return [...grupos.values()]
      .map((grupo) => ({
        ...grupo,
        items: [...grupo.items].sort(
          (left, right) => left.id_transaccion - right.id_transaccion,
        ),
        total_saldo_pendiente: this.sumMontos(
          grupo.items.map((item) => item.saldo_pendiente),
        ),
        total_intereses_a_la_fecha: this.sumMontos(
          grupo.items.map((item) => item.intereses_a_la_fecha),
        ),
        total_interes_generado: this.sumMontos(
          grupo.items.map((item) => item.interes_generado),
        ),
      }))
      .sort((left, right) => {
        if (left.es_titular !== right.es_titular) {
          return left.es_titular ? -1 : 1;
        }

        return left.participante.localeCompare(right.participante, 'es');
      });
  }

  private sumMontos(values: number[]): number {
    const total = values.reduce((acc, value) => acc + (Number(value) || 0), 0);
    return Math.round(total * 100) / 100;
  }

  private buildCalculoInteresesSuccessMessage(
    result: CalculoInteresesResponse,
  ): string {
    if (result.registros_procesados <= 0) {
      return 'Intereses calculados correctamente. No hubo registros pendientes para procesar.';
    }

    return `Se procesaron ${result.registros_procesados} registros, total intereses: $${result.total_intereses_generados.toFixed(2)}.`;
  }

  private async loadPageForToday(): Promise<void> {
    if (this.pageEnterLoadPromise) {
      return this.pageEnterLoadPromise;
    }

    this.pageEnterLoadPromise = this.loadPageForTodayInternal();

    try {
      await this.pageEnterLoadPromise;
    } finally {
      this.pageEnterLoadPromise = null;
    }
  }

  private async loadPageForTodayInternal(): Promise<void> {
    this.resetDefaultFilters();
    await this.loadInitialData();
    await this.processAutoOpenPaymentRequest();
    await this.processAutoOpenDetailRequest();
  }

  private resetDefaultFilters(): void {
    const useTodayDefaults = false;
    const useAllListadoDefaults = this.viewMode !== 'detalle';
    const usePriorityDefaults = false;
    const useOverdueDefaults = this.viewMode === 'detalle';
    this.filtrosForm.reset({
      todos: useAllListadoDefaults,
      soloHoy: useTodayDefaults,
      mesActual: false,
      mesFiltro: null,
      anioFiltro: null,
      prioritarios: usePriorityDefaults,
      vencidos: useOverdueDefaults,
      todosDetalle: false,
      hastaHoy: false,
      fechaTipoFiltro: 'transaccion',
      diasPrioridad: this.viewMode === 'detalle'
        ? QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS
        : PRIORITY_WINDOW_DAYS,
      pendientePago: false,
      excluirPagados: this.viewMode !== 'detalle',
      enviadas: false,
      propios: false,
      compartidos: false,
      pendienteRegistro: false,
      fechaDesde: '',
      fechaHasta: '',
      estado: this.viewMode === 'detalle' ? 'PENDIENTE' : null,
      tipoTransaccion: null,
      idMetodoPago: null,
      idParticipante: this.getDefaultQuickPayParticipanteFilterId(),
      idCategoria: null,
      idSubcategoria: null,
      tipoParticipacion: null,
      busquedaDescripcion: '',
      busquedaId: '',
    });
    this.syncQuickPayPriorityControlState(this.filtrosForm.controls.prioritarios.value);
    this.listadoCurrentPage = 1;
    this.showAdvancedFilters = false;
    this.sharedParticipantFilterAutoReset = false;
    this.quickPaySortColumn = this.viewMode === 'detalle' ? 'fecha_transaccion' : null;
    this.quickPaySortDirection = 'asc';
    this.listadoSortColumn = 'id';
    this.listadoSortDirection = 'desc';
  }

  private getInitialQuickPayPriorityFilterValue(): boolean {
    if (!this.isDetalleViewMode) {
      return false;
    }

    return this.getStoredQuickPayPriorityFilterPreference() ?? true;
  }

  private getStoredQuickPayPriorityFilterPreference(): boolean | null {
    if (!this.isDetalleViewMode || typeof window === 'undefined') {
      return null;
    }

    try {
      const storedValue = window.sessionStorage.getItem(
        QUICK_PAY_PRIORITY_FILTER_STORAGE_KEY,
      );

      if (storedValue === 'true') {
        return true;
      }

      if (storedValue === 'false') {
        return false;
      }
    } catch {
      return null;
    }

    return null;
  }

  private persistQuickPayPriorityFilterPreference(isEnabled: boolean | null): void {
    if (!this.isDetalleViewMode || typeof window === 'undefined') {
      return;
    }

    try {
      window.sessionStorage.setItem(
        QUICK_PAY_PRIORITY_FILTER_STORAGE_KEY,
        String(!!isEnabled),
      );
    } catch {
      // Ignore storage access issues and keep the in-memory filter state.
    }
  }

  private syncQuickPayPriorityControlState(isEnabled: boolean | null): void {
    if (!this.isDetalleViewMode) {
      return;
    }

    const diasPrioridadControl = this.filtrosForm.controls.diasPrioridad;

    if (isEnabled) {
      if (diasPrioridadControl.disabled) {
        diasPrioridadControl.enable({ emitEvent: false });
      }

      if (
        diasPrioridadControl.value === null ||
        diasPrioridadControl.value === undefined
      ) {
        diasPrioridadControl.setValue(QUICK_PAY_DEFAULT_PRIORITY_WINDOW_DAYS, {
          emitEvent: false,
        });
      }

      return;
    }

    if (diasPrioridadControl.enabled) {
      diasPrioridadControl.disable({ emitEvent: false });
    }
  }

  private dateDisplayValidator(): ValidatorFn {
    return (control: AbstractControl): ValidationErrors | null => {
      const rawValue = String(control.value ?? '').trim();

      if (!rawValue) {
        return null;
      }

      return this.normalizeDateInputValue(rawValue) ? null : { invalidDate: true };
    };
  }

  private clearInvalidDateError(control: AbstractControl): void {
    if (!control.hasError('invalidDate')) {
      return;
    }

    const { invalidDate, ...remainingErrors } = control.errors ?? {};
    control.setErrors(Object.keys(remainingErrors).length > 0 ? remainingErrors : null);
  }

  private handleDateInput(control: FormControl<string | null>, event: Event): void {
    const input = event.target as HTMLInputElement | null;

    if (!input) {
      return;
    }

    const formattedValue = this.formatDateDisplayInputValue(input.value);

    if (formattedValue !== input.value) {
      input.value = formattedValue;
    }

    control.setValue(formattedValue, { emitEvent: false });
    this.clearInvalidDateError(control);
  }

  private handleDatePaste(control: FormControl<string | null>, event: ClipboardEvent): void {
    const input = event.target as HTMLInputElement | null;
    const pastedText = event.clipboardData?.getData('text') ?? '';

    if (!input || !pastedText) {
      return;
    }

    event.preventDefault();

    const selectionStart = input.selectionStart ?? input.value.length;
    const selectionEnd = input.selectionEnd ?? selectionStart;
    const nextValue =
      input.value.slice(0, selectionStart) +
      pastedText +
      input.value.slice(selectionEnd);
    const sanitizedValue = this.formatDateDisplayInputValue(nextValue);

    input.value = sanitizedValue;
    control.setValue(sanitizedValue, { emitEvent: false });
    this.clearInvalidDateError(control);
  }

  private normalizeAndValidateDateControl(control: FormControl<string | null>): boolean {
    const rawValue = String(control.value ?? '').trim();

    if (!rawValue) {
      return true;
    }

    const normalizedValue = this.normalizeDateInputValue(rawValue);

    if (!normalizedValue) {
      control.setErrors({ ...(control.errors ?? {}), invalidDate: true });
      return false;
    }

    this.clearInvalidDateError(control);
    control.setValue(this.formatDateDisplayFromApi(normalizedValue), { emitEvent: false });
    control.updateValueAndValidity({ emitEvent: false });
    return true;
  }

  private handleDateCalendarChange(
    control: FormControl<string | null>,
    event: Event,
  ): void {
    const input = event.target as HTMLInputElement | null;
    const isoValue = input?.value?.trim() ?? '';

    if (!isoValue) {
      return;
    }

    const normalizedValue = this.normalizeDateInputValue(isoValue);

    if (!normalizedValue) {
      return;
    }

    this.clearInvalidDateError(control);
    control.setValue(this.formatDateDisplayFromApi(normalizedValue), {
      emitEvent: false,
    });
    control.updateValueAndValidity({ emitEvent: false });
  }

  private getFiltroDateControl(controlName: FiltroDateControlName): FormControl<string | null> {
    return this.filtrosForm.controls[controlName] as FormControl<string | null>;
  }

  private getStartOfMonth(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  private getEndOfMonth(date: Date): Date {
    return new Date(date.getFullYear(), date.getMonth() + 1, 0);
  }

  private applyTodayQuickFilter(): void {
    this.filtrosForm.patchValue(
      {
        todos: false,
        soloHoy: true,
        mesActual: false,
        mesFiltro: null,
        anioFiltro: null,
        prioritarios: false,
        vencidos: false,
        hastaHoy: false,
        fechaDesde: this.formatDateDisplayFromApi(this.todayFilterValue),
        fechaHasta: this.formatDateDisplayFromApi(this.todayFilterValue),
      },
      { emitEvent: true },
    );
  }

  private applyCurrentMonthQuickFilter(): void {
    this.filtrosForm.patchValue(
      {
        todos: false,
        soloHoy: false,
        mesActual: true,
        mesFiltro: null,
        anioFiltro: null,
        prioritarios: false,
        vencidos: false,
        todosDetalle: false,
        hastaHoy: false,
        fechaTipoFiltro: 'programada',
        fechaDesde: this.formatDateDisplayFromApi(this.currentMonthStartValue),
        fechaHasta: this.formatDateDisplayFromApi(this.currentMonthEndValue),
      },
      { emitEvent: true },
    );
  }

  private clearDetalleDateQuickFilters(): void {
    this.filtrosForm.patchValue(
      {
        mesActual: false,
        hastaHoy: false,
        fechaDesde: '',
        fechaHasta: '',
      },
      { emitEvent: true },
    );
  }

  private syncQuickFilterFlagsWithRange(): void {
    const fechaDesde = this.normalizeDateInputValue(this.filtrosForm.controls.fechaDesde.value ?? '');
    const fechaHasta = this.normalizeDateInputValue(this.filtrosForm.controls.fechaHasta.value ?? '');
    const soloHoySeleccionado = !!this.filtrosForm.controls.soloHoy.value;
    const mesActualSeleccionado = !!this.filtrosForm.controls.mesActual.value;

    const isTodayRange =
      fechaDesde === this.todayFilterValue && fechaHasta === this.todayFilterValue;
    const isCurrentMonthRange =
      fechaDesde === this.currentMonthStartValue &&
      fechaHasta === this.currentMonthEndValue;
    const isHastaHoyRange = !fechaDesde && fechaHasta === this.todayFilterValue;

    this.filtrosForm.patchValue(
      {
        soloHoy: soloHoySeleccionado && isTodayRange,
        mesActual:
          !isTodayRange && mesActualSeleccionado && isCurrentMonthRange,
        hastaHoy: isHastaHoyRange,
      },
      { emitEvent: false },
    );
  }

  private applyAllListadoQuickFilter(): void {
    if (this.isDetalleViewMode) {
      return;
    }

    this.filtrosForm.patchValue(
      {
        todos: true,
        soloHoy: false,
        mesActual: false,
        mesFiltro: null,
        anioFiltro: null,
        prioritarios: false,
        vencidos: false,
        pendientePago: false,
        excluirPagados: true,
        enviadas: false,
        propios: false,
        compartidos: false,
        pendienteRegistro: false,
        fechaDesde: '',
        fechaHasta: '',
        estado: null,
        idMetodoPago: null,
        idParticipante: null,
        idCategoria: null,
        idSubcategoria: null,
        tipoParticipacion: null,
        busquedaDescripcion: '',
        busquedaId: '',
      },
      { emitEvent: true },
    );
    this.showAdvancedFilters = false;
    this.sharedParticipantFilterAutoReset = false;
  }

  private syncListadoTodosControlState(): void {
    if (this.isDetalleViewMode) {
      return;
    }

    const filtros = this.filtrosForm.getRawValue();
    const isShowingAll =
      !filtros.soloHoy &&
      !filtros.mesActual &&
      !filtros.prioritarios &&
      !filtros.vencidos &&
      !filtros.pendientePago &&
      !filtros.enviadas &&
      !filtros.propios &&
      !filtros.compartidos &&
      !filtros.pendienteRegistro &&
      filtros.mesFiltro === null &&
      filtros.anioFiltro === null &&
      !this.normalizeDateInputValue(filtros.fechaDesde ?? '') &&
      !this.normalizeDateInputValue(filtros.fechaHasta ?? '') &&
      !this.normalizeText(filtros.estado ?? '') &&
      !this.normalizeText(filtros.busquedaDescripcion ?? '') &&
      !(filtros.busquedaId ?? '').trim() &&
      filtros.idMetodoPago === null &&
      filtros.idParticipante === null &&
      filtros.idCategoria === null &&
      filtros.idSubcategoria === null &&
      filtros.tipoParticipacion === null;

    if (isShowingAll) {
      return;
    }

    if (this.filtrosForm.controls.todos.value) {
      this.filtrosForm.controls.todos.setValue(false, { emitEvent: false });
    }
  }

  private getDefaultQuickPayParticipanteFilterId(): number | null {
    if (!this.isDetalleViewMode) {
      return null;
    }

    return this.currentUserParticipante?.id_participante ?? null;
  }

  private syncQuickPayParticipantFilterDefault(): void {
    if (!this.isDetalleViewMode) {
      return;
    }

    if (
      this.filtrosForm.controls.enviadas.value ||
      this.filtrosForm.controls.compartidos.value
    ) {
      return;
    }

    const participanteDefaultId = this.getDefaultQuickPayParticipanteFilterId();

    if (
      participanteDefaultId !== null &&
      this.filtrosForm.controls.idParticipante.value === null
    ) {
      this.filtrosForm.controls.idParticipante.setValue(participanteDefaultId, {
        emitEvent: false,
      });
    }
  }

  onEnviadasToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    if (checked && this.isDetalleViewMode) {
      this.applyQuickPayRecibidosFilterDefaults();
      return;
    }

    this.filtrosForm.controls.enviadas.setValue(checked);
  }

  onPropiosToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.filtrosForm.controls.propios.setValue(checked);
  }

  onCompartidosToggle(event: Event): void {
    const checked = (event.target as HTMLInputElement).checked;
    this.setQuickPayCompartidosFilterState(checked);

    if (checked && this.filtrosForm.controls.enviadas.value) {
      this.filtrosForm.controls.enviadas.setValue(false);
    }
  }

  private setQuickPayCompartidosFilterState(checked: boolean): void {
    const currentUserParticipanteId = this.currentUserParticipante?.id_participante ?? null;
    const currentParticipanteId = this.filtrosForm.controls.idParticipante.value;

    this.filtrosForm.controls.compartidos.setValue(checked);

    if (!this.isDetalleViewMode || currentUserParticipanteId === null) {
      return;
    }

    if (checked && currentParticipanteId === currentUserParticipanteId) {
      this.sharedParticipantFilterAutoReset = true;
      this.filtrosForm.controls.idParticipante.setValue(null);
      return;
    }

    if (
      !checked &&
      this.sharedParticipantFilterAutoReset &&
      this.filtrosForm.controls.idParticipante.value === null
    ) {
      this.sharedParticipantFilterAutoReset = false;
      this.filtrosForm.controls.idParticipante.setValue(currentUserParticipanteId);
      return;
    }

    this.sharedParticipantFilterAutoReset = false;
  }

  private applyQuickPayRecibidosFilterDefaults(): void {
    this.sharedParticipantFilterAutoReset = false;
    this.showAdvancedFilters = false;

    this.filtrosForm.patchValue(
      {
        todos: false,
        soloHoy: false,
        mesActual: false,
        prioritarios: false,
        vencidos: false,
        pendientePago: false,
        enviadas: true,
        compartidos: false,
        pendienteRegistro: false,
        fechaDesde: '',
        fechaHasta: '',
        estado: 'PENDIENTE',
        tipoTransaccion: null,
        idMetodoPago: null,
        idParticipante: null,
        idCategoria: null,
        idSubcategoria: null,
        busquedaDescripcion: '',
      },
      { emitEvent: true },
    );
  }

  private setQuickPayScheduleFilterState(
    controlName: 'prioritarios' | 'vencidos',
    checked: boolean,
  ): void {
    if (checked) {
      this.filtrosForm.patchValue(
        {
          soloHoy: false,
          mesActual: false,
          hastaHoy: false,
          // En Pago Rapido, "Todos" ya incluye los vencidos: marcar Vencidos no lo desmarca.
          ...(this.isDetalleViewMode
            ? controlName === 'vencidos'
              ? {}
              : { todosDetalle: false }
            : { mesFiltro: null, anioFiltro: null }),
          fechaDesde: '',
          fechaHasta: '',
        },
        { emitEvent: false },
      );
    }

    this.filtrosForm.controls[controlName].setValue(checked);
  }

  private refreshFilteredSubcategoriasFiltro(): void {
    const categoriaId = this.filtrosForm.controls.idCategoria.value;

    this.filteredSubcategoriasFiltro = this.subcategorias
      .filter((item) => categoriaId === null || item.id_categoria === categoriaId)
      .sort((a, b) => a.nombre_subcategoria.localeCompare(b.nombre_subcategoria));
  }

  private syncFiltroSubcategoriaSelection(): void {
    const subcategoriaId = this.filtrosForm.controls.idSubcategoria.value;

    if (subcategoriaId === null) {
      return;
    }

    if (
      !this.filteredSubcategoriasFiltro.some(
        (item) => item.id_subcategoria === subcategoriaId,
      )
    ) {
      this.filtrosForm.controls.idSubcategoria.setValue(null, { emitEvent: false });
    }
  }

  private isIngresoDetalleRow(
    row: Pick<DetalleTransaccionListadoRow, 'transaccion' | 'categoria'>,
  ): boolean {
    if (this.isCreditoTransaccion(row.transaccion)) {
      return true;
    }

    return (
      this.normalizeText(row.categoria ?? row.transaccion.nombre_categoria ?? '') === 'ingresos'
    );
  }

  private isValidDateParts(year: number, month: number, day: number): boolean {
    if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
      return false;
    }

    if (month < 1 || month > 12 || day < 1) {
      return false;
    }

    const candidate = new Date(year, month - 1, day);

    return (
      candidate.getFullYear() === year &&
      candidate.getMonth() === month - 1 &&
      candidate.getDate() === day
    );
  }

  private isListadoTransaccionesRoute(url: string): boolean {
    return (
      url === '/transacciones/listado' ||
      url.startsWith('/transacciones/listado?') ||
      url === '/resumen/detalle-transacciones' ||
      url.startsWith('/resumen/detalle-transacciones?')
    );
  }

  private async processAutoOpenPaymentRequest(): Promise<void> {
    const openPaymentFlag = this.route.snapshot.queryParamMap.get('openPayment');
    const transactionIdParam = this.route.snapshot.queryParamMap.get('transactionId');

    if (openPaymentFlag !== '1' || !transactionIdParam) {
      this.autoOpenPaymentHandledKey = null;
      return;
    }

    const transactionId = Number(transactionIdParam);
    const requestKey = `${openPaymentFlag}:${transactionIdParam}`;

    if (!Number.isInteger(transactionId) || transactionId < 1) {
      await this.clearAutoOpenPaymentRequestFromUrl();
      this.autoOpenPaymentHandledKey = null;
      return;
    }

    if (this.autoOpenPaymentHandledKey === requestKey) {
      return;
    }

    const transaccion = this.transacciones.find((item) => item.id_transaccion === transactionId);

    if (!transaccion) {
      await this.clearAutoOpenPaymentRequestFromUrl();
      this.autoOpenPaymentHandledKey = null;
      return;
    }

    this.autoOpenPaymentHandledKey = requestKey;
    this.cameFromDashboardReminder = true;
    const detallesPropiosEnPeriodo = this.getParticipantesDetalleForPayment(transaccion).filter(
      (detalle) =>
        this.isDetalleDelUsuarioLogueado(detalle, transaccion.es_propietario) &&
        this.isDetallePendienteEnPeriodoActual(detalle),
    );
    await this.openPaymentModal(
      transaccion,
      undefined,
      detallesPropiosEnPeriodo.length > 0 ? detallesPropiosEnPeriodo : undefined,
    );
    await this.clearAutoOpenPaymentRequestFromUrl();
  }

  private async clearAutoOpenPaymentRequestFromUrl(): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        openPayment: null,
        transactionId: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private async processAutoOpenDetailRequest(): Promise<void> {
    const openDetailFlag = this.route.snapshot.queryParamMap.get('openDetail');
    const transactionIdParam = this.route.snapshot.queryParamMap.get('transactionId');

    if (openDetailFlag !== '1' || !transactionIdParam) {
      this.autoOpenDetailHandledKey = null;
      return;
    }

    const transactionId = Number(transactionIdParam);
    const requestKey = `${openDetailFlag}:${transactionIdParam}`;

    if (!Number.isInteger(transactionId) || transactionId < 1) {
      await this.clearAutoOpenDetailRequestFromUrl();
      this.autoOpenDetailHandledKey = null;
      return;
    }

    if (this.autoOpenDetailHandledKey === requestKey) {
      return;
    }

    this.autoOpenDetailHandledKey = requestKey;
    const ofrecerCuotas = this.route.snapshot.queryParamMap.get('renovar') === '1';
    let porRenovar: TransaccionListado | null = null;

    try {
      const transaccion = await firstValueFrom(
        this.http.get<TransaccionListado>(`${this.apiUrl}/${transactionId}`).pipe(timeout(10000)),
      );
      this.openDetailModal(transaccion);
      porRenovar = ofrecerCuotas && this.canRenovarCuotas(transaccion) ? transaccion : null;
    } catch (error) {
      console.error('Error abriendo el detalle de la transaccion desde la notificacion', error);
    }

    await this.clearAutoOpenDetailRequestFromUrl();

    if (
      porRenovar &&
      (await this.ofrecerRenovacion(
        porRenovar,
        `Un participante pago su parte de ${this.getTransaccionModalTitle(porRenovar)}.`,
        'Ultima cuota pagada',
      ))
    ) {
      this.closeDetailModal();
      await this.loadTransacciones();
    }
  }

  private async clearAutoOpenDetailRequestFromUrl(): Promise<void> {
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        openDetail: null,
        transactionId: null,
        renovar: null,
      },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  onCuotasFijasChange(event: Event): void {
    if (this.hasAppliedPagosInEditor) {
      return;
    }

    if ((event.target as HTMLInputElement).checked) {
      this.activarCuotasFijas();
    } else {
      this.desactivarCuotasFijas();
    }

    this.refreshEstadoTransaccionForEdit();
  }

  /** Cuotas fijas excluye a los demas modos: sin intereses, dividir y mixtas. */
  private activarCuotasFijas(): void {
    const controls = this.transaccionForm.controls;
    const groups = this.participantesDetalleArray.controls;
    const totales = groups.map((group) => this.toCents(this.getCuotasTotal(group)));
    const sumaTotales = totales.reduce((sum, total) => sum + total, 0);
    const montoTotal =
      this.toCents(this.normalizeDecimalValue(Number(controls.monto.value ?? 0))) || sumaTotales;
    const cantidad = this.getCantidadCuotasFijas();
    const cuota = Math.round(montoTotal / cantidad);

    controls.cuotas_sin_intereses.setValue(false, { emitEvent: false });
    controls.cuotas_fijas.setValue(true, { emitEvent: false });
    controls.monto_cuota.setValue(cuota > 0 ? this.centsToAmount(cuota) : null, {
      emitEvent: false,
    });
    this.cuotaFijaDefinida = cuota > 0;

    groups.forEach((group, index) => {
      group.controls.dividir_monto.setValue(false, { emitEvent: false });
      group.controls.cuotas_mixtas.setValue(false, { emitEvent: false });
      group.controls.primera_cuota_pagada.setValue(false, { emitEvent: false });
      group.controls.modo_cuotas.setValue('fijas', { emitEvent: false });

      if (this.shouldShowTitularSection(group)) {
        group.controls.cantidad_cuotas.setValue(cantidad, { emitEvent: false });
      }

      if (sumaTotales > 0) {
        group.controls.porcentaje.setValue(
          this.normalizePercentageValue((totales[index] / montoTotal) * 100),
          { emitEvent: false },
        );
      }
    });

    this.repartirCuotaFija();
  }

  /** Todos pagan la misma cantidad de cuotas y cada quien paga siempre lo mismo. */
  private tieneCuotasIguales(detalles: ParticipanteDetalleListado[]): boolean {
    const participantes = [...new Set(detalles.map((detalle) => detalle.id_participante))];
    const cuotas = participantes.map((id) => this.getCuotasForParticipante(detalles, id));

    return cuotas.every(
      (items) =>
        items.length === cuotas[0].length &&
        items.every((item) => this.toCents(item.monto) === this.toCents(items[0].monto)),
    );
  }

  /** Al abrir el editor, la cuota es la suma de lo que paga cada persona por mes. */
  private cargarCuotaFijaDesdePartes(): void {
    const partes = this.leerPartesCuotaFija();
    const cuota = partes.reduce((sum, parte) => sum + parte.monto, 0);

    this.transaccionForm.controls.monto_cuota.setValue(this.centsToAmount(cuota), {
      emitEvent: false,
    });
    this.cuotaFijaDefinida = cuota > 0;
    this.escribirCuotaFija(
      repartirCuota(
        cuota,
        partes.map((parte) => ({
          ...parte,
          porcentaje: cuota > 0 ? (parte.monto / cuota) * 100 : 0,
        })),
      ),
    );
  }

  onMontoCuotaFijaInput(event?: Event): void {
    if (this.isMoneyInputPendingDecimal(event)) {
      return;
    }

    this.cuotaFijaDefinida = this.getMontoCuotaFijaCentavos() > 0;
    this.repartirCuotaFija();
    this.refreshEstadoTransaccionForEdit();
  }

  normalizeMontoCuotaFija(): void {
    const control = this.transaccionForm.controls.monto_cuota;

    if (control.value === null || String(control.value).trim() === '') {
      return;
    }

    control.setValue(this.centsToAmount(this.getMontoCuotaFijaCentavos()), { emitEvent: false });
  }

  /** Vuelve al modo dividido conservando el monto total y las cuotas ya calculadas. */
  private desactivarCuotasFijas(): void {
    if (!this.transaccionForm.controls.cuotas_fijas.value) {
      return;
    }

    this.transaccionForm.controls.cuotas_fijas.setValue(false, { emitEvent: false });
    this.transaccionForm.controls.monto_cuota.setValue(null, { emitEvent: false });
    this.cuotaFijaDefinida = false;

    this.participantesDetalleArray.controls.forEach((group) => {
      group.controls.dividir_monto.setValue(true, { emitEvent: false });
      group.controls.modo_cuotas.setValue('divididas', { emitEvent: false });
      group.controls.monto.setValue(this.getCuotasTotal(group), { emitEvent: false });
      group.controls.monto.updateValueAndValidity({ emitEvent: false });
    });

    this.syncCalculatedExpenseMontoForEdit();
  }

  private getMontoCuotaFijaCentavos(): number {
    const monto = Number(this.transaccionForm.controls.monto_cuota.value ?? 0);

    return Number.isNaN(monto) ? 0 : this.toCents(this.normalizeDecimalValue(monto));
  }

  private getCantidadCuotasFijas(): number {
    return this.participantesDetalleArray.controls
      .filter((group) => this.shouldShowTitularSection(group))
      .reduce(
        (max, group) => Math.max(max, Math.trunc(Number(group.controls.cantidad_cuotas.value ?? 1))),
        1,
      );
  }

  /** La cuota mensual es una sola: todos comparten la misma cantidad de cuotas. */
  private sincronizarCantidadCuotasFijas(origen: ParticipanteDetalleForm): void {
    if (
      !this.isCuotasFijasActive ||
      this.syncingCantidadCuotasFijas ||
      !this.shouldShowTitularSection(origen)
    ) {
      return;
    }

    this.syncingCantidadCuotasFijas = true;

    try {
      const cantidad = Math.max(1, Number(origen.controls.cantidad_cuotas.value ?? 1));

      this.participantesDetalleArray.controls
        .filter(
          (group) =>
            this.shouldShowTitularSection(group) &&
            group.controls.cantidad_cuotas.value !== cantidad,
        )
        .forEach((group) => {
          group.controls.cantidad_cuotas.setValue(cantidad, { emitEvent: false });
          this.syncCuotasCount(group);
        });
    } finally {
      this.syncingCantidadCuotasFijas = false;
    }
  }

  private leerPartesCuotaFija(): ParteCuotaFija[] {
    return this.participantesDetalleArray.controls.map((group) => ({
      monto: this.toCents(this.normalizeDecimalValue(Number(group.controls.monto.value ?? 0) || 0)),
      porcentaje: Number(group.controls.porcentaje.value ?? 0) || 0,
      esTitular: group.controls.es_titular.value,
      activa: this.shouldShowTitularSection(group),
    }));
  }

  private repartirCuotaFija(): void {
    this.escribirCuotaFija(
      repartirCuota(this.getMontoCuotaFijaCentavos(), this.leerPartesCuotaFija()),
    );
  }

  private aplicarPorcentajeCuotaFija(group: ParticipanteDetalleForm): void {
    this.escribirCuotaFija(
      cambiarPorcentaje(
        this.getMontoCuotaFijaCentavos(),
        this.leerPartesCuotaFija(),
        this.participantesDetalleArray.controls.indexOf(group),
      ),
    );
  }

  private aplicarMontoCuotaFija(group: ParticipanteDetalleForm): void {
    this.escribirCuotaFija(
      cambiarMonto(
        this.getMontoCuotaFijaCentavos(),
        this.leerPartesCuotaFija(),
        this.participantesDetalleArray.controls.indexOf(group),
        this.cuotaFijaDefinida,
      ),
    );
  }

  /** Al salir del campo: si las partes superan la cuota, la cuota sube a esa suma. */
  private ajustarCuotaFijaALasPartes(): void {
    if (!this.isCuotasFijasActive) {
      return;
    }

    const partes = this.leerPartesCuotaFija();
    const suma = partes.reduce((sum, parte) => sum + parte.monto, 0);

    if (suma > this.getMontoCuotaFijaCentavos()) {
      this.escribirCuotaFija({ cuota: suma, partes });
    }
  }

  /** Solo escribe lo que cambio, para no reformatear el campo que se esta digitando. */
  private escribirCuotaFija({ cuota, partes }: RepartoCuotaFija): void {
    if (cuota !== this.getMontoCuotaFijaCentavos()) {
      this.transaccionForm.controls.monto_cuota.setValue(this.centsToAmount(cuota), {
        emitEvent: false,
      });
    }

    this.participantesDetalleArray.controls.forEach((group, index) => {
      const parte = partes[index];
      const { monto, porcentaje, cantidad_cuotas } = group.controls;

      if (this.toCents(Number(monto.value ?? 0) || 0) !== parte.monto) {
        monto.setValue(this.centsToAmount(parte.monto), { emitEvent: false });
      }

      if ((Number(porcentaje.value ?? 0) || 0) !== parte.porcentaje) {
        porcentaje.setValue(parte.porcentaje, { emitEvent: false });
      }

      monto.updateValueAndValidity({ emitEvent: false });
      porcentaje.updateValueAndValidity({ emitEvent: false });

      const cuotas = this.getCuotasPayload(group);

      if (
        cuotas.length !== Number(cantidad_cuotas.value ?? 0) ||
        cuotas.some((item) => this.toCents(item.monto) !== parte.monto)
      ) {
        this.syncCuotasWithMonto(group);
      }
    });

    this.syncCalculatedExpenseMontoForEdit();
  }
}
