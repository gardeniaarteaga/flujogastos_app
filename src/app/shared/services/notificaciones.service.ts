import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';

import { apiUrl } from '../config/api.config';
import { CatalogosTransaccionService } from './catalogos-transaccion.service';

export interface NotificacionItem {
  id_notificacion: number;
  id_usuario_destino: number;
  id_usuario_origen: number | null;
  id_transaccion: number | null;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  fecha_leida: string | null;
  fecha_creacion: string;
}

export interface NotificacionesResumen {
  pendientes: number;
  items: NotificacionItem[];
}

export interface AccionPendiente {
  id_notificacion: number;
  id_transaccion: number;
}

export interface MarcarTodasLeidasResponse {
  updated: number;
  ids_notificacion: number[];
  fecha_leida: string | null;
}

interface RecordatorioCuotaApiItem {
  id_transaccion?: number | string | null;
  descripcion?: string | null;
  fecha_programada?: string | null;
  proxima_fecha_programada?: string | null;
  cuotas_vencidas?: number | string | null;
}

export interface RecordatorioCuota {
  id_transaccion: number;
  descripcion: string | null;
  fecha_programada: string | null;
  /** Primera cuota pendiente que aun no vence. */
  proxima_fecha_programada: string | null;
  cuotas_vencidas: number;
}

@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly http = inject(HttpClient);
  private readonly catalogosTransaccionService = inject(CatalogosTransaccionService);
  private readonly timeoutMs = 10000;
  private readonly baseUrl = apiUrl('notificaciones');
  private readonly transaccionesUrl = apiUrl('transacciones');

  async loadResumen(limite = 8): Promise<NotificacionesResumen> {
    const idUsuario = await this.catalogosTransaccionService.syncCurrentUserId();

    return firstValueFrom(
      this.http
        .get<NotificacionesResumen>(this.baseUrl, {
          params: {
            id_usuario: idUsuario,
            limite,
          },
        })
        .pipe(timeout(this.timeoutMs)),
    );
  }

  /** Avisos sin leer de ultima cuota pagada: falta finalizar o crear mas cuotas. */
  async loadAccionesPendientes(): Promise<AccionPendiente[]> {
    const idUsuario = await this.catalogosTransaccionService.syncCurrentUserId();

    return firstValueFrom(
      this.http
        .get<AccionPendiente[]>(`${this.baseUrl}/acciones-pendientes`, {
          params: { id_usuario: idUsuario },
        })
        .pipe(timeout(this.timeoutMs)),
    );
  }

  async markAllAsRead(): Promise<MarcarTodasLeidasResponse> {
    const idUsuario = await this.catalogosTransaccionService.syncCurrentUserId();

    return firstValueFrom(
      this.http
        .patch<MarcarTodasLeidasResponse>(
          `${this.baseUrl}/marcar-todas`,
          {},
          {
            params: { id_usuario: idUsuario },
          },
        )
        .pipe(timeout(this.timeoutMs)),
    );
  }

  async markAsRead(idNotificacion: number): Promise<NotificacionItem> {
    const idUsuario = await this.catalogosTransaccionService.syncCurrentUserId();

    return firstValueFrom(
      this.http
        .patch<NotificacionItem>(
          `${this.baseUrl}/${idNotificacion}/marcar-leida`,
          {},
          {
            params: { id_usuario: idUsuario },
          },
        )
        .pipe(timeout(this.timeoutMs)),
    );
  }

  async loadRecordatoriosCuotas(): Promise<RecordatorioCuota[]> {
    const idUsuario = await this.catalogosTransaccionService.syncCurrentUserId();

    const response = await firstValueFrom(
      this.http
        .get<RecordatorioCuotaApiItem[]>(`${this.transaccionesUrl}/recordatorios`, {
          params: { id_usuario: idUsuario },
        })
        .pipe(timeout(this.timeoutMs)),
    );

    return Array.isArray(response)
      ? response
          .map((item) => this.normalizeRecordatorioCuota(item))
          .filter((item): item is RecordatorioCuota => item !== null)
      : [];
  }

  private normalizeRecordatorioCuota(item: RecordatorioCuotaApiItem): RecordatorioCuota | null {
    const idTransaccion = Number(item.id_transaccion);

    if (!Number.isInteger(idTransaccion) || idTransaccion < 1) {
      return null;
    }

    const cuotasVencidas = Number(item.cuotas_vencidas);

    return {
      id_transaccion: idTransaccion,
      descripcion: item.descripcion?.trim() || null,
      fecha_programada: item.fecha_programada?.trim().slice(0, 10) || null,
      proxima_fecha_programada: item.proxima_fecha_programada?.trim().slice(0, 10) || null,
      cuotas_vencidas: Number.isFinite(cuotasVencidas) && cuotasVencidas > 0 ? cuotasVencidas : 0,
    };
  }
}
