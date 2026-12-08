import { NgClass, NgFor, NgIf } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { catchError, firstValueFrom, of, timeout } from 'rxjs';

import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import { apiUrl } from '../../shared/config/api.config';
import { EstadoCuenta, EstadoCuentaService } from '../../shared/services/estado-cuenta.service';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';
import { getCurrentUserId, loadUserProfile } from '../../shared/user-profile';
import {
  CountryDebtProfile,
  ESTANDARES_FINANCIEROS,
  resolveCountryProfile,
} from './plan-deudas.data';

interface FormaPagoApi {
  id_forma: number;
  id_usuario?: number | null;
  nombre_forma: string;
  tasa_anual: number | string | null;
  calcula_interes: boolean | null;
  dia_corte: number | null;
  dia_ultimo_pago: number | null;
  dias_gracia: number | null;
  estado: boolean;
  entidad_financiera?: { nombre_entidad: string } | null;
  tipo_producto?: { nombre_tipo: string } | null;
}

type RiskLevel = 'bajo' | 'moderado' | 'alto' | 'critico';
type TasaFuente = 'registrada' | 'estimada' | 'sin-dato';

interface Simulacion {
  meses: number | null;
  intereses: number;
}

export interface TarjetaAnalisis {
  id: number;
  nombre: string;
  entidad: string;
  tasaAnual: number | null;
  tasaFuente: TasaFuente;
  diaCorte: number | null;
  diaLimite: number | null;
  tieneEstado: boolean;
  saldoContado: number;
  saldoPlazos: number;
  saldoTotal: number;
  pagoMinimo: number;
  interesCobrado: number;
  interesBonificable: number;
  cargos: number;
  pagosRealizados: number;
  interesMensualEstimado: number;
  costoDiario: number;
  porcentajePagoAIntereses: number | null;
  soloMinimo: Simulacion;
  cuota12: number | null;
  cuota24: number | null;
  cuota36: number | null;
  riesgoPuntos: number;
  riesgo: RiskLevel;
  riesgos: string[];
  soluciones: string[];
}

interface DeudaSim {
  id: number;
  saldo: number;
  tasaMensual: number;
  minPct: number;
  minPiso: number;
}

interface PlanResultado {
  meses: number | null;
  intereses: number;
  orden: TarjetaAnalisis[];
  asignacion: Map<number, number>;
}

const MAX_MESES = 600;

const MESES_CORTOS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export interface FlujoMes {
  clave: number;
  etiqueta: string;
  etiquetaLarga: string;
  compras: number;
  intereses: number;
  cargos: number;
  pagos: number;
  saldo: number;
}

interface FlujoBarra {
  x: number;
  ancho: number;
  yCompras: number;
  hCompras: number;
  yIntereses: number;
  hIntereses: number;
  yPagos: number;
  hPagos: number;
  xPagos: number;
  centro: number;
}

export interface FlujoChart {
  ancho: number;
  alto: number;
  izquierda: number;
  derecha: number;
  arriba: number;
  abajo: number;
  grupo: number;
  ticks: { y: number; label: string }[];
  barras: FlujoBarra[];
  lineaSaldo: string;
  puntosSaldo: { x: number; y: number }[];
}

@Component({
  selector: 'app-plan-deudas-page',
  imports: [NgIf, NgFor, NgClass, FormsModule, SessionStripComponent, AppSidebarComponent],
  templateUrl: './plan-deudas.page.html',
  styleUrl: './plan-deudas.page.css',
})
export class PlanDeudasPage implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly estadoCuentaService = inject(EstadoCuentaService);
  private readonly currentUserId = getCurrentUserId();
  private readonly presupuestoKey = `flujo-gastos.plan-deudas.presupuesto.${this.currentUserId}`;

  readonly estandares = ESTANDARES_FINANCIEROS;
  readonly userProfile = loadUserProfile();
  readonly pais: CountryDebtProfile = resolveCountryProfile(this.userProfile.country);

  sidebarCollapsed = false;
  loading = false;
  errorMessage = '';

  tarjetas: TarjetaAnalisis[] = [];
  presupuestoMensual: number | null = null;

  avalancha: PlanResultado | null = null;
  bolaNieve: PlanResultado | null = null;
  soloMinimos: PlanResultado | null = null;

  // Grafico de cargos vs pagos por tarjeta
  private estadosTarjetas: EstadoCuenta[] = [];
  chartTarjeta: number | 'todas' = 'todas';
  chartMeses = 12;
  readonly opcionesMeses = [6, 12, 24];
  flujo: FlujoMes[] = [];
  flujoChart: FlujoChart | null = null;
  hoverIndex: number | null = null;

  ngOnInit(): void {
    void this.loadData();
  }

  get tarjetasConSaldo(): TarjetaAnalisis[] {
    return this.tarjetas.filter((t) => t.saldoTotal > 0);
  }

  get deudaTotal(): number {
    return this.sum(this.tarjetas.map((t) => t.saldoTotal));
  }

  get minimoTotal(): number {
    return this.sum(this.tarjetasConSaldo.map((t) => Math.min(t.pagoMinimo, t.saldoTotal)));
  }

  get contadoTotal(): number {
    return this.sum(this.tarjetas.map((t) => t.saldoContado));
  }

  get interesesYCargosUltimoMes(): number {
    return this.sum(this.tarjetas.map((t) => t.interesCobrado + t.cargos));
  }

  get costoDiarioTotal(): number {
    return this.sum(this.tarjetas.map((t) => t.costoDiario));
  }

  get tasaPromedioPonderada(): number | null {
    const conTasa = this.tarjetasConSaldo.filter((t) => t.tasaAnual !== null);
    const saldo = this.sum(conTasa.map((t) => t.saldoTotal));
    if (saldo <= 0) {
      return null;
    }
    return this.sum(conTasa.map((t) => t.saldoTotal * (t.tasaAnual ?? 0))) / saldo;
  }

  get riesgoGeneral(): RiskLevel {
    if (this.tarjetasConSaldo.length === 0) {
      return 'bajo';
    }
    const peor = Math.max(...this.tarjetasConSaldo.map((t) => t.riesgoPuntos));
    return this.levelFromPoints(peor);
  }

  get presupuestoInsuficiente(): boolean {
    return (this.presupuestoMensual ?? 0) < this.minimoTotal - 0.005;
  }

  get ahorroAvalancha(): number | null {
    if (!this.avalancha || !this.soloMinimos || this.avalancha.meses === null) {
      return null;
    }
    return Math.max(0, this.soloMinimos.intereses - this.avalancha.intereses);
  }

  get planRecomendado(): 'avalancha' | 'bola' {
    if (!this.avalancha || !this.bolaNieve) {
      return 'avalancha';
    }
    // Si la diferencia en intereses es pequena, la bola de nieve da victorias rapidas.
    const diferencia = this.bolaNieve.intereses - this.avalancha.intereses;
    return diferencia <= Math.max(25, this.avalancha.intereses * 0.03) ? 'bola' : 'avalancha';
  }

  get resumenEjecutivo(): string {
    if (this.tarjetas.length === 0) {
      return 'No encontramos tarjetas de credito activas a tu nombre. Registralas en Mantenimiento > Formas de pago.';
    }
    if (this.tarjetasConSaldo.length === 0) {
      return 'Tus tarjetas no muestran saldo pendiente en el ultimo estado de cuenta registrado. Sigue pagando el total de contado cada mes.';
    }

    const partes = [
      `Tienes ${this.tarjetasConSaldo.length} tarjeta(s) con saldo por ${this.money(this.deudaTotal)}.`,
      `Mantener esa deuda te cuesta aproximadamente ${this.money(this.costoDiarioTotal)} por dia en intereses.`,
    ];

    if (this.soloMinimos?.meses === null) {
      partes.push('Pagando solo el minimo la deuda no se termina de pagar: los intereses son iguales o mayores al pago.');
    } else if (this.soloMinimos) {
      partes.push(
        `Pagando solo el minimo tardarias ${this.formatMeses(this.soloMinimos.meses)} y pagarias ${this.money(this.soloMinimos.intereses)} en intereses.`,
      );
    }

    if (this.avalancha?.meses && this.ahorroAvalancha !== null) {
      partes.push(
        `Con ${this.money(this.presupuestoMensual ?? 0)} al mes y el metodo avalancha saldrias en ${this.formatMeses(this.avalancha.meses)} y ahorrarias ${this.money(this.ahorroAvalancha)}.`,
      );
    }

    return partes.join(' ');
  }

  async loadData(): Promise<void> {
    this.loading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();

    try {
      const [formas, estados] = await Promise.all([
        firstValueFrom(
          this.http
            .get<FormaPagoApi[]>(apiUrl('formas-pago'), { params: { id_usuario: this.currentUserId } })
            .pipe(
              timeout(10000),
              catchError(() => of(null)),
            ),
        ),
        this.estadoCuentaService.loadEstadosCuenta().catch(() => null),
      ]);

      if (formas === null) {
        this.errorMessage = 'No se pudieron cargar las formas de pago.';
      } else if (estados === null) {
        this.errorMessage = 'No se pudieron cargar los estados de cuenta; el analisis usa solo los datos de cada tarjeta.';
      }

      const ultimoEstado = this.latestByCard(estados ?? []);
      this.tarjetas = (formas ?? [])
        .filter((forma) => this.isOwnCreditCard(forma))
        .map((forma) => this.analyzeCard(forma, ultimoEstado.get(forma.id_forma) ?? null))
        .sort((a, b) => b.riesgoPuntos - a.riesgoPuntos || b.saldoTotal - a.saldoTotal);

      const idsTarjetas = new Set(this.tarjetas.map((t) => t.id));
      this.estadosTarjetas = (estados ?? []).filter((e) => idsTarjetas.has(e.id_metodo_pago));
      if (this.chartTarjeta !== 'todas' && !idsTarjetas.has(this.chartTarjeta)) {
        this.chartTarjeta = 'todas';
      }

      this.initPresupuesto();
      this.recalcularPlanes();
      this.buildFlujo();
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  onPresupuestoChange(value: number | null): void {
    this.presupuestoMensual = value !== null && Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : null;
    if (typeof localStorage !== 'undefined' && this.presupuestoMensual !== null) {
      localStorage.setItem(this.presupuestoKey, String(this.presupuestoMensual));
    }
    this.recalcularPlanes();
  }

  usarPresupuestoSugerido(factor: number): void {
    this.onPresupuestoChange(Math.ceil(this.minimoTotal * factor));
  }

  onChartTarjetaChange(value: number | 'todas'): void {
    this.chartTarjeta = value === 'todas' ? 'todas' : Number(value);
    this.buildFlujo();
  }

  setChartMeses(meses: number): void {
    this.chartMeses = meses;
    this.buildFlujo();
  }

  get flujoHover(): FlujoMes | null {
    return this.hoverIndex === null ? null : (this.flujo[this.hoverIndex] ?? null);
  }

  get flujoTotales(): { gastos: number; pagos: number; cobertura: number | null; variacionSaldo: number | null } {
    const gastos = this.sum(this.flujo.map((m) => m.compras + m.intereses + m.cargos));
    const pagos = this.sum(this.flujo.map((m) => m.pagos));
    const primero = this.flujo[0];
    const ultimo = this.flujo[this.flujo.length - 1];
    return {
      gastos,
      pagos,
      cobertura: gastos > 0 ? (pagos / gastos) * 100 : null,
      variacionSaldo: primero && ultimo && this.flujo.length > 1 ? ultimo.saldo - primero.saldo : null,
    };
  }

  tooltipLeft(): number {
    if (!this.flujoChart || this.hoverIndex === null) return 0;
    const barra = this.flujoChart.barras[this.hoverIndex];
    return (barra.centro / this.flujoChart.ancho) * 100;
  }

  moneyCompact(value: number): string {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    if (abs >= 1_000_000) return `${sign}${this.pais.moneda}${(abs / 1_000_000).toFixed(1)}M`;
    if (abs >= 1_000) return `${sign}${this.pais.moneda}${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`;
    return `${sign}${this.pais.moneda}${abs.toFixed(0)}`;
  }

  money(value: number | null | undefined): string {
    const amount = Number(value ?? 0);
    return `${this.pais.moneda}${amount.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  percent(value: number | null | undefined, decimals = 1): string {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return 'Sin dato';
    }
    return `${value.toFixed(decimals)}%`;
  }

  formatMeses(meses: number | null): string {
    if (meses === null) {
      return 'nunca (no se paga)';
    }
    if (meses < 12) {
      return `${meses} ${meses === 1 ? 'mes' : 'meses'}`;
    }
    const anios = Math.floor(meses / 12);
    const resto = meses % 12;
    const aniosLabel = `${anios} ${anios === 1 ? 'año' : 'años'}`;
    return resto ? `${aniosLabel} y ${resto} ${resto === 1 ? 'mes' : 'meses'}` : aniosLabel;
  }

  riskLabel(level: RiskLevel): string {
    return { bajo: 'Riesgo bajo', moderado: 'Riesgo moderado', alto: 'Riesgo alto', critico: 'Riesgo critico' }[level];
  }

  asignacionDe(plan: PlanResultado | null, id: number): number {
    return plan?.asignacion.get(id) ?? 0;
  }

  // ---------------------------------------------------------------------------
  // Analisis por tarjeta
  // ---------------------------------------------------------------------------

  private analyzeCard(forma: FormaPagoApi, estado: EstadoCuenta | null): TarjetaAnalisis {
    const n = (v: unknown) => {
      const parsed = Number(v);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const saldoContado = Math.max(0, n(estado?.saldo_contado));
    const saldoPlazos = Math.max(0, n(estado?.saldo_a_plazos));
    const saldoSuma = saldoContado + saldoPlazos;
    const saldoTotal = saldoSuma > 0 ? saldoSuma : Math.max(0, n(estado?.total_deuda));
    const pagoMinimo = Math.max(0, n(estado?.pago_minimo));
    const interesCobrado = Math.max(0, n(estado?.interes_corriente));
    const interesBonificable = Math.max(0, n(estado?.interes_corriente_bonificable));
    const cargos = Math.max(0, n(estado?.recargos_comisiones));
    const pagosRealizados = Math.max(0, n(estado?.pagos_acreditaciones));
    const saldoAnterior =
      n(estado?.saldo_anterior_capital) +
      n(estado?.saldo_anterior_intereses) +
      n(estado?.saldo_anterior_recargos) +
      n(estado?.saldo_anterior_comisiones);

    // Tasa: la registrada en la forma de pago; si no existe, se estima con el interes del ultimo estado.
    let tasaAnual: number | null = null;
    let tasaFuente: TasaFuente = 'sin-dato';
    const tasaRegistrada = Number(forma.tasa_anual);
    if (forma.tasa_anual !== null && Number.isFinite(tasaRegistrada) && tasaRegistrada > 0) {
      tasaAnual = tasaRegistrada;
      tasaFuente = 'registrada';
    } else if (interesCobrado > 0 && n(estado?.saldo_anterior_capital) > 0) {
      tasaAnual = Math.min(200, (interesCobrado / n(estado?.saldo_anterior_capital)) * 12 * 100);
      tasaFuente = 'estimada';
    }

    const tasaMensual = (tasaAnual ?? 0) / 100 / 12;
    const interesMensualEstimado = saldoTotal * tasaMensual;
    const costoDiario = (saldoTotal * (tasaAnual ?? 0)) / 100 / 365;
    const porcentajePagoAIntereses =
      pagosRealizados > 0 ? Math.min(100, ((interesCobrado + cargos) / pagosRealizados) * 100) : null;

    const minPct = saldoTotal > 0 && pagoMinimo > 0 ? Math.min(1, Math.max(0.01, pagoMinimo / saldoTotal)) : 0.03;
    const minPiso = pagoMinimo > 0 ? Math.min(pagoMinimo, Math.max(pagoMinimo * 0.25, 1)) : 1;
    const soloMinimo =
      saldoTotal > 0
        ? this.simulateMinimumOnly({ id: forma.id_forma, saldo: saldoTotal, tasaMensual, minPct, minPiso })
        : { meses: 0, intereses: 0 };

    const base = {
      id: forma.id_forma,
      nombre: forma.nombre_forma,
      entidad: forma.entidad_financiera?.nombre_entidad ?? 'Sin entidad',
      tasaAnual,
      tasaFuente,
      diaCorte: forma.dia_corte,
      diaLimite: forma.dia_ultimo_pago,
      tieneEstado: estado !== null,
      saldoContado,
      saldoPlazos,
      saldoTotal,
      pagoMinimo,
      interesCobrado,
      interesBonificable,
      cargos,
      pagosRealizados,
      interesMensualEstimado,
      costoDiario,
      porcentajePagoAIntereses,
      soloMinimo,
      cuota12: saldoTotal > 0 ? this.cuotaFija(saldoTotal, tasaMensual, 12) : null,
      cuota24: saldoTotal > 0 ? this.cuotaFija(saldoTotal, tasaMensual, 24) : null,
      cuota36: saldoTotal > 0 ? this.cuotaFija(saldoTotal, tasaMensual, 36) : null,
    };

    const { puntos, riesgos, soluciones } = this.evaluateRisk(base, saldoAnterior, forma.dias_gracia);

    return {
      ...base,
      riesgoPuntos: puntos,
      riesgo: this.levelFromPoints(puntos),
      riesgos,
      soluciones,
    };
  }

  private evaluateRisk(
    t: Omit<TarjetaAnalisis, 'riesgoPuntos' | 'riesgo' | 'riesgos' | 'soluciones'>,
    saldoAnterior: number,
    diasGracia: number | null,
  ): { puntos: number; riesgos: string[]; soluciones: string[] } {
    const riesgos: string[] = [];
    const soluciones: string[] = [];
    let puntos = 0;

    if (!t.tieneEstado) {
      riesgos.push('No hay estado de cuenta registrado: no se puede medir el saldo real ni el costo de la deuda.');
      soluciones.push('Registra el ultimo estado de cuenta en Resumen > Estado de cuenta para obtener el analisis completo.');
    }

    if (t.tasaAnual === null) {
      riesgos.push('La tarjeta no tiene tasa anual registrada.');
      soluciones.push(`Registra la tasa anual en Formas de pago y comparala con la referencia oficial: ${this.pais.referenciaTasa}`);
    } else if (t.tasaAnual >= 35) {
      puntos += 3;
      riesgos.push(`Tasa muy alta (${this.percent(t.tasaAnual)} anual): cada ${this.money(100)} de saldo cuesta ${this.money(t.tasaAnual)} al año.`);
      soluciones.push('Prioriza esta tarjeta para abonos extra (metodo avalancha) y evalua trasladar el saldo a un credito con menor tasa.');
    } else if (t.tasaAnual >= 25) {
      puntos += 2;
      riesgos.push(`Tasa alta (${this.percent(t.tasaAnual)} anual), por encima del promedio internacional de tarjetas (aprox. 20%-24%).`);
      soluciones.push('Llama al banco y solicita una reduccion de tasa; si eres buen pagador es comun que la concedan.');
    } else if (t.tasaAnual >= 15) {
      puntos += 1;
    }

    if (t.tasaFuente === 'estimada') {
      riesgos.push('La tasa se estimo a partir del interes cobrado en el ultimo estado de cuenta; verificala con el banco.');
    }

    if (t.saldoTotal <= 0) {
      if (t.tieneEstado) {
        soluciones.push('Sin saldo pendiente: sigue pagando el total de contado antes del dia limite para no generar intereses.');
      }
      return { puntos, riesgos, soluciones };
    }

    if (t.cargos > 0) {
      puntos += 2;
      riesgos.push(`Se cobraron ${this.money(t.cargos)} en recargos o comisiones: puede indicar pago tardio o cargos por servicio.`);
      soluciones.push('Pide al banco la reversion de recargos y comisiones (especialmente si es la primera vez) y programa el pago automatico del minimo.');
    }

    if (saldoAnterior > 0 && t.pagosRealizados <= 0) {
      puntos += 3;
      riesgos.push('No se registraron pagos en el ultimo periodo: riesgo de mora y de reporte negativo en el buro de credito.');
      soluciones.push('Paga al menos el minimo antes del dia limite; si no puedes, contacta al banco antes de caer en mora para pedir un arreglo.');
    } else if (t.pagosRealizados > 0 && t.pagoMinimo > 0 && t.pagosRealizados <= t.pagoMinimo * 1.05 && t.saldoTotal > t.pagoMinimo) {
      puntos += 2;
      riesgos.push('Estas pagando solo el minimo: la mayor parte del pago se va a intereses y el capital baja muy poco.');
    }

    if (t.porcentajePagoAIntereses !== null && t.porcentajePagoAIntereses >= 40) {
      puntos += 1;
      riesgos.push(`El ${this.percent(t.porcentajePagoAIntereses, 0)} de lo que pagaste se fue a intereses y cargos, no a capital.`);
    }

    if (t.soloMinimo.meses === null) {
      puntos += 3;
      riesgos.push('Con el pago minimo actual la deuda nunca se termina de pagar.');
    } else if (t.soloMinimo.meses > 60) {
      puntos += 2;
      riesgos.push(
        `Pagando solo el minimo tardarias ${this.formatMeses(t.soloMinimo.meses)} y pagarias ${this.money(t.soloMinimo.intereses)} en intereses.`,
      );
    } else if (t.soloMinimo.meses > 24) {
      puntos += 1;
    }

    if (t.saldoPlazos > 0) {
      puntos += 1;
      riesgos.push(`Tienes ${this.money(t.saldoPlazos)} en financiamientos a plazos que comprometen pagos futuros.`);
      soluciones.push('No agregues nuevos extra o intrafinanciamientos hasta liquidar los actuales; prepagar cuotas reduce intereses si el contrato lo permite.');
    }

    if (t.interesBonificable > 0) {
      soluciones.push(
        `Hay ${this.money(t.interesBonificable)} de interes bonificable: si pagas el total de contado a tiempo, el banco lo condona.`,
      );
    }

    if (t.saldoContado > 0) {
      const limite = t.diaLimite ? ` antes del dia ${t.diaLimite}` : ' antes de la fecha limite';
      soluciones.unshift(
        `Pago para no generar intereses: ${this.money(t.saldoContado)}${limite}. Si no alcanzas, paga lo mas cercano posible; todo lo que pases del minimo va a capital.`,
      );
    }

    if (t.cuota24 !== null) {
      soluciones.push(
        `Para liquidarla en 12 meses paga ${this.money(t.cuota12)} al mes; en 24 meses, ${this.money(t.cuota24)}; en 36 meses, ${this.money(t.cuota36)}. Deja de usar la tarjeta mientras tanto.`,
      );
    }

    if (diasGracia && diasGracia > 0 && t.diaLimite) {
      soluciones.push(`Programa el pago ${diasGracia} dia(s) antes del dia ${t.diaLimite} para que se acredite a tiempo.`);
    }

    if (t.diaCorte) {
      soluciones.push(
        `Haz tus compras grandes justo despues del dia de corte (${t.diaCorte}): tendras el maximo tiempo para pagarlas sin intereses.`,
      );
    }

    return { puntos, riesgos, soluciones };
  }

  private levelFromPoints(puntos: number): RiskLevel {
    if (puntos >= 8) return 'critico';
    if (puntos >= 5) return 'alto';
    if (puntos >= 2) return 'moderado';
    return 'bajo';
  }

  // ---------------------------------------------------------------------------
  // Simulaciones
  // ---------------------------------------------------------------------------

  private recalcularPlanes(): void {
    const deudas = this.tarjetasConSaldo;
    if (deudas.length === 0) {
      this.avalancha = this.bolaNieve = this.soloMinimos = null;
      return;
    }

    const presupuesto = this.presupuestoMensual ?? 0;

    const porTasa = [...deudas].sort((a, b) => (b.tasaAnual ?? 0) - (a.tasaAnual ?? 0) || a.saldoTotal - b.saldoTotal);
    const porSaldo = [...deudas].sort((a, b) => a.saldoTotal - b.saldoTotal || (b.tasaAnual ?? 0) - (a.tasaAnual ?? 0));

    this.avalancha = this.simulatePlan(porTasa, presupuesto);
    this.bolaNieve = this.simulatePlan(porSaldo, presupuesto);
    this.soloMinimos = this.simulatePlan(porTasa, null);
  }

  /**
   * Simula el pago mes a mes. Cada tarjeta recibe su minimo; el sobrante del presupuesto va a la
   * primera tarjeta con saldo segun el orden dado. Con presupuesto null solo se pagan minimos.
   */
  private simulatePlan(orden: TarjetaAnalisis[], presupuesto: number | null): PlanResultado {
    const deudas = orden.map((t) => this.toSim(t));
    let intereses = 0;
    const asignacion = new Map<number, number>();

    for (let mes = 1; mes <= MAX_MESES; mes++) {
      let interesMes = 0;
      for (const d of deudas) {
        if (d.saldo > 0) {
          const interes = d.saldo * d.tasaMensual;
          d.saldo += interes;
          interesMes += interes;
        }
      }
      intereses += interesMes;

      let disponible = presupuesto ?? Number.POSITIVE_INFINITY;
      let pagadoMes = 0;

      for (const d of deudas) {
        if (d.saldo <= 0) continue;
        const minimo = Math.min(d.saldo, Math.max(d.saldo * d.minPct, d.minPiso));
        const pago = Math.min(minimo, disponible);
        d.saldo -= pago;
        disponible -= pago;
        pagadoMes += pago;
        if (mes === 1) asignacion.set(d.id, pago);
      }

      if (presupuesto !== null) {
        for (const d of deudas) {
          if (disponible <= 0) break;
          if (d.saldo <= 0) continue;
          const extra = Math.min(d.saldo, disponible);
          d.saldo -= extra;
          disponible -= extra;
          pagadoMes += extra;
          if (mes === 1) asignacion.set(d.id, (asignacion.get(d.id) ?? 0) + extra);
        }
      }

      if (deudas.every((d) => d.saldo <= 0.01)) {
        return { meses: mes, intereses, orden, asignacion };
      }

      if (pagadoMes <= interesMes + 0.0001) {
        return { meses: null, intereses, orden, asignacion };
      }
    }

    return { meses: null, intereses, orden, asignacion };
  }

  private simulateMinimumOnly(deuda: DeudaSim): Simulacion {
    let saldo = deuda.saldo;
    let intereses = 0;

    for (let mes = 1; mes <= MAX_MESES; mes++) {
      const interes = saldo * deuda.tasaMensual;
      saldo += interes;
      intereses += interes;
      const pago = Math.min(saldo, Math.max(saldo * deuda.minPct, deuda.minPiso));
      if (pago <= interes + 0.0001 && saldo > pago) {
        return { meses: null, intereses };
      }
      saldo -= pago;
      if (saldo <= 0.01) {
        return { meses: mes, intereses };
      }
    }

    return { meses: null, intereses };
  }

  private toSim(t: TarjetaAnalisis): DeudaSim {
    const minPct = t.pagoMinimo > 0 ? Math.min(1, Math.max(0.01, t.pagoMinimo / t.saldoTotal)) : 0.03;
    const minPiso = t.pagoMinimo > 0 ? Math.min(t.pagoMinimo, Math.max(t.pagoMinimo * 0.25, 1)) : 1;
    return { id: t.id, saldo: t.saldoTotal, tasaMensual: (t.tasaAnual ?? 0) / 100 / 12, minPct, minPiso };
  }

  private cuotaFija(saldo: number, tasaMensual: number, meses: number): number {
    if (tasaMensual <= 0) {
      return saldo / meses;
    }
    return (saldo * tasaMensual) / (1 - Math.pow(1 + tasaMensual, -meses));
  }

  // ---------------------------------------------------------------------------
  // Grafico de flujo: cargos (gastos) vs pagos (ingresos a la tarjeta) y saldo
  // ---------------------------------------------------------------------------

  private buildFlujo(): void {
    this.hoverIndex = null;
    const n = (v: unknown) => {
      const parsed = Number(v);
      return Number.isFinite(parsed) ? parsed : 0;
    };

    const estados = this.estadosTarjetas.filter(
      (e) => this.chartTarjeta === 'todas' || e.id_metodo_pago === this.chartTarjeta,
    );

    const porMes = new Map<number, FlujoMes>();
    for (const e of estados) {
      const clave = e.anio * 100 + e.mes;
      const mes =
        porMes.get(clave) ??
        ({
          clave,
          etiqueta: `${MESES_CORTOS[e.mes - 1] ?? e.mes} ${String(e.anio).slice(-2)}`,
          etiquetaLarga: `${MESES_CORTOS[e.mes - 1] ?? e.mes} ${e.anio}`,
          compras: 0,
          intereses: 0,
          cargos: 0,
          pagos: 0,
          saldo: 0,
        } as FlujoMes);
      mes.compras += Math.max(
        0,
        n(e.compras_retiros) + n(e.debitos) + n(e.cuota_extrafinanciamiento) + n(e.cuota_infrafinanciamiento),
      );
      mes.intereses += Math.max(0, n(e.interes_corriente));
      mes.cargos += Math.max(0, n(e.recargos_comisiones));
      mes.pagos += Math.max(0, n(e.pagos_acreditaciones) + n(e.devoluciones));
      const saldoSuma = Math.max(0, n(e.saldo_contado)) + Math.max(0, n(e.saldo_a_plazos));
      mes.saldo += saldoSuma > 0 ? saldoSuma : Math.max(0, n(e.total_deuda));
      porMes.set(clave, mes);
    }

    this.flujo = [...porMes.values()].sort((a, b) => a.clave - b.clave).slice(-this.chartMeses);
    this.flujoChart = this.flujo.length > 0 ? this.buildFlujoChart(this.flujo) : null;
  }

  private buildFlujoChart(meses: FlujoMes[]): FlujoChart {
    const ancho = 760;
    const alto = 300;
    const izquierda = 64;
    const derecha = 16;
    const arriba = 16;
    const abajo = 36;
    const plotW = ancho - izquierda - derecha;
    const plotH = alto - arriba - abajo;

    const maxValor = Math.max(
      1,
      ...meses.map((m) => Math.max(m.compras + m.intereses + m.cargos, m.pagos, m.saldo)),
    );
    const paso = this.niceStep(maxValor / 4);
    const tope = Math.ceil(maxValor / paso) * paso;
    const y = (v: number) => arriba + plotH - (v / tope) * plotH;

    const ticks: { y: number; label: string }[] = [];
    for (let v = 0; v <= tope + 0.0001; v += paso) {
      ticks.push({ y: y(v), label: this.moneyCompact(v) });
    }

    const grupo = plotW / meses.length;
    const ancho1 = Math.min(26, grupo * 0.32);
    const barras: FlujoBarra[] = meses.map((m, i) => {
      const centro = izquierda + grupo * i + grupo / 2;
      const x = centro - ancho1 - 2;
      const hCompras = plotH * (m.compras / tope);
      const hIntereses = plotH * ((m.intereses + m.cargos) / tope);
      const hPagos = plotH * (m.pagos / tope);
      return {
        x,
        ancho: ancho1,
        yCompras: arriba + plotH - hCompras,
        hCompras,
        yIntereses: arriba + plotH - hCompras - hIntereses,
        hIntereses,
        xPagos: centro + 2,
        yPagos: arriba + plotH - hPagos,
        hPagos,
        centro,
      };
    });

    const puntosSaldo = meses.map((m, i) => ({ x: barras[i].centro, y: y(m.saldo) }));

    return {
      ancho,
      alto,
      izquierda,
      derecha,
      arriba,
      abajo,
      grupo,
      ticks,
      barras,
      lineaSaldo: puntosSaldo.map((p) => `${p.x},${p.y}`).join(' '),
      puntosSaldo,
    };
  }

  private niceStep(raw: number): number {
    const exp = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
    const f = raw / exp;
    const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return nice * exp;
  }

  // ---------------------------------------------------------------------------
  // Utilidades
  // ---------------------------------------------------------------------------

  private initPresupuesto(): void {
    const guardado = typeof localStorage !== 'undefined' ? Number(localStorage.getItem(this.presupuestoKey)) : NaN;
    if (Number.isFinite(guardado) && guardado > 0) {
      this.presupuestoMensual = guardado;
      return;
    }
    this.presupuestoMensual = this.minimoTotal > 0 ? Math.ceil(this.minimoTotal * 1.5) : null;
  }

  private isOwnCreditCard(forma: FormaPagoApi): boolean {
    if (!forma.estado) {
      return false;
    }
    if (forma.id_usuario !== null && forma.id_usuario !== undefined && forma.id_usuario !== this.currentUserId) {
      return false;
    }
    const tipo = (forma.tipo_producto?.nombre_tipo ?? '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase();
    return tipo.includes('CREDITO') || tipo.includes('CREDIT');
  }

  private latestByCard(estados: EstadoCuenta[]): Map<number, EstadoCuenta> {
    const mapa = new Map<number, EstadoCuenta>();
    for (const estado of estados) {
      const actual = mapa.get(estado.id_metodo_pago);
      if (!actual || estado.anio * 100 + estado.mes > actual.anio * 100 + actual.mes) {
        mapa.set(estado.id_metodo_pago, estado);
      }
    }
    return mapa;
  }

  private sum(values: number[]): number {
    return values.reduce((total, value) => total + value, 0);
  }
}
