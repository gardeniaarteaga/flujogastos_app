import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';

import { AppSidebarComponent } from '../../shared/app-sidebar/app-sidebar.component';
import { apiUrl } from '../../shared/config/api.config';
import { SweetAlertService } from '../../shared/services/sweet-alert.service';
import { SessionStripComponent } from '../../shared/session-strip/session-strip.component';

/** Mantenimiento del administrador: borra las notificaciones leidas de todos los usuarios. */
@Component({
  selector: 'app-notificaciones-leidas-page',
  imports: [SessionStripComponent, AppSidebarComponent],
  templateUrl: './notificaciones-leidas.page.html',
  styleUrl: './notificaciones-leidas.page.css',
})
export class NotificacionesLeidasPage {
  private readonly http = inject(HttpClient);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly alerts = inject(SweetAlertService);
  private readonly apiUrl = apiUrl('notificaciones/leidas');

  sidebarCollapsed = false;
  loading = false;
  deleting = false;
  total: number | null = null;

  constructor() {
    void this.loadTotal();
  }

  async loadTotal(): Promise<void> {
    this.loading = true;

    try {
      const response = await firstValueFrom(
        this.http.get<{ total: number }>(`${this.apiUrl}/total`).pipe(timeout(10000)),
      );
      this.total = response.total;
    } catch (error) {
      console.error(error);
      this.total = null;
      void this.alerts.error('Error al cargar', 'No se pudo consultar el total de notificaciones.');
    } finally {
      this.loading = false;
      this.cdr.detectChanges();
    }
  }

  async borrarLeidas(): Promise<void> {
    const confirmed = await this.alerts.confirm(
      'Borrar notificaciones leidas',
      'Se borraran todas las notificaciones leidas de todos los usuarios. No se puede deshacer.',
      'Si, borrar',
      { icon: 'warning', confirmButtonColor: '#dc2626' },
    );

    if (!confirmed) {
      return;
    }

    this.deleting = true;
    this.cdr.detectChanges();

    try {
      const { eliminadas } = await firstValueFrom(
        this.http.delete<{ eliminadas: number }>(this.apiUrl).pipe(timeout(30000)),
      );
      await this.alerts.success(
        'Notificaciones borradas',
        `Se borraron ${eliminadas} notificaciones leidas.`,
      );
    } catch (error) {
      console.error(error);
      await this.alerts.error('No se pudo borrar', 'No se borraron las notificaciones leidas.');
    } finally {
      this.deleting = false;
    }

    await this.loadTotal();
  }
}
