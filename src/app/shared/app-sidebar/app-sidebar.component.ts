import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  EventEmitter,
  HostBinding,
  HostListener,
  Input,
  Output,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter } from 'rxjs';

import { isAdminUser } from '../user-profile';

const MOBILE_BREAKPOINT_QUERY = '(max-width: 980px)';

const RESUMEN_ROUTES = [
  '/dashboard',
  '/transacciones/listado',
  '/resumen/detalle-transacciones',
  '/reportes/pagos-realizados',
  '/resumen/estado-cuenta',
];

const MAINTENANCE_ROUTES = [
  '/categorias',
  '/formas-pago',
  '/participantes',
  '/subcategorias',
  '/entidades-financieras',
  '/tipo-entidad',
  '/tipo-producto',
  '/cierre-anual',
  '/notificaciones-leidas',
  '/usuarios',
];

const OTHER_MAINTENANCE_ROUTES = [
  '/subcategorias',
  '/entidades-financieras',
  '/tipo-entidad',
  '/tipo-producto',
  '/cierre-anual',
  '/notificaciones-leidas',
];

const REPORTES_ROUTES = [
  '/reportes/analisis-financiero',
  '/reportes/gastos-por-comercio',
  '/reportes/plan-deudas',
  '/reportes/resumen-anual',
];

type SidebarGroup = 'resumen' | 'maintenance' | 'reportes';

/**
 * Menu lateral compartido. Se usa como atributo sobre el <aside> de cada pagina:
 *
 *   <aside class="sidebar" appSidebar [(collapsed)]="sidebarCollapsed">
 *     <section class="sidebar-card">...</section>   <!-- opcional, se proyecta al final -->
 *   </aside>
 *
 * En escritorio el boton colapsa el menu; en pantallas <= 980px el menu se
 * convierte en una barra superior con boton hamburguesa.
 */
@Component({
  selector: 'aside[appSidebar]',
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './app-sidebar.component.html',
})
export class AppSidebarComponent {
  private readonly router = inject(Router);

  @Input() collapsed = false;
  @Output() readonly collapsedChange = new EventEmitter<boolean>();

  @HostBinding('class.mobile-open') mobileOpen = false;

  openGroup: SidebarGroup | null = this.resolveGroupFromRoute();

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => {
        this.mobileOpen = false;
        this.openGroup = this.resolveGroupFromRoute() ?? this.openGroup;
      });
  }

  get isAdminSession(): boolean {
    return isAdminUser();
  }

  get isResumenRoute(): boolean {
    return this.isCurrentRouteIn(RESUMEN_ROUTES);
  }

  get isMaintenanceRoute(): boolean {
    return this.isCurrentRouteIn(MAINTENANCE_ROUTES);
  }

  get isOtherMaintenanceRoute(): boolean {
    return this.isCurrentRouteIn(OTHER_MAINTENANCE_ROUTES);
  }

  get isReportesRoute(): boolean {
    return this.isCurrentRouteIn(REPORTES_ROUTES);
  }

  onToggleClick(): void {
    if (this.isMobileViewport()) {
      this.mobileOpen = !this.mobileOpen;
      return;
    }

    this.collapsed = !this.collapsed;
    this.collapsedChange.emit(this.collapsed);
  }

  toggleGroup(group: SidebarGroup): void {
    this.openGroup = this.openGroup === group ? null : group;
  }

  onReportesToggle(open: boolean): void {
    if (open) {
      this.openGroup = 'reportes';
    } else if (this.openGroup === 'reportes') {
      this.openGroup = null;
    }
  }

  @HostListener('document:keydown.escape')
  closeMobileMenu(): void {
    this.mobileOpen = false;
  }

  private resolveGroupFromRoute(): SidebarGroup | null {
    if (this.isCurrentRouteIn(RESUMEN_ROUTES)) {
      return 'resumen';
    }

    if (this.isCurrentRouteIn(MAINTENANCE_ROUTES)) {
      return 'maintenance';
    }

    if (this.isCurrentRouteIn(REPORTES_ROUTES)) {
      return 'reportes';
    }

    return null;
  }

  private isCurrentRouteIn(routes: string[]): boolean {
    const currentUrl = this.router.url.split('?')[0].split('#')[0];
    return routes.some((route) => currentUrl === route || currentUrl.startsWith(`${route}/`));
  }

  private isMobileViewport(): boolean {
    return typeof window !== 'undefined' && window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches;
  }
}
