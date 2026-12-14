import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/services/auth.service';

interface NavItem {
  label: string;
  route: string;
  icon: string;
  roles: ('ADMIN' | 'BARBER')[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Resumen', route: '/panel/resumen', icon: '◈', roles: ['ADMIN', 'BARBER'] },
  { label: 'Citas y Agendas', route: '/panel/citas', icon: '◷', roles: ['ADMIN', 'BARBER'] },
  { label: 'Disponibilidad', route: '/panel/disponibilidad', icon: '⊞', roles: ['ADMIN', 'BARBER'] },
  { label: 'Barberos', route: '/panel/barberos', icon: '✂', roles: ['ADMIN'] },
  { label: 'Servicios', route: '/panel/servicios', icon: '✦', roles: ['ADMIN'] },
  { label: 'Clientes', route: '/panel/clientes', icon: '♟', roles: ['ADMIN'] },
  { label: 'Notificaciones', route: '/panel/notificaciones', icon: '✉', roles: ['ADMIN'] },
  { label: 'Auditoría', route: '/panel/auditoria', icon: '⛨', roles: ['ADMIN'] },
  { label: 'Configuración y QR', route: '/panel/configuracion', icon: '⚙', roles: ['ADMIN'] },
  { label: 'Mi cuenta', route: '/panel/cuenta', icon: '◉', roles: ['ADMIN', 'BARBER'] },
];

@Component({
  selector: 'app-panel-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="min-h-screen bg-carbon-950 text-ivory-100 flex flex-col lg:flex-row">
      <!-- Barra superior móvil -->
      <header class="lg:hidden flex items-center justify-between border-b border-carbon-800 bg-carbon-900 px-4 h-16 sticky top-0 z-30">
        <div class="flex items-center gap-2.5">
          <span class="h-8 w-8 rounded-lg bg-copper-500 text-carbon-950 font-display font-bold flex items-center justify-center">A</span>
          <span class="font-display text-base tracking-wide">ATELIER PANEL</span>
        </div>
        <button
          type="button"
          (click)="mobileOpen.set(!mobileOpen())"
          [attr.aria-expanded]="mobileOpen()"
          aria-controls="panel-sidebar"
          class="rounded-lg border border-carbon-700 px-3 py-2 text-sm text-ivory-200 hover:border-copper-500/50"
        >
          {{ mobileOpen() ? 'Cerrar' : 'Menú' }}
        </button>
      </header>

      <!-- Navegación lateral -->
      <aside
        id="panel-sidebar"
        [class.hidden]="!mobileOpen()"
        class="lg:flex flex-col w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-carbon-800 bg-carbon-900/95 lg:min-h-screen"
      >
        <div class="hidden lg:flex items-center gap-3 px-6 h-20 border-b border-carbon-800">
          <span class="h-9 w-9 rounded-lg bg-gradient-to-br from-copper-400 to-copper-600 text-carbon-950 font-display font-bold text-lg flex items-center justify-center">
            A
          </span>
          <div>
            <span class="font-display text-base tracking-wide block leading-tight">ATELIER</span>
            <span class="text-[11px] uppercase tracking-[0.18em] text-copper-400">
              {{ auth.isAdmin() ? 'Administración' : 'Panel Barbero' }}
            </span>
          </div>
        </div>

        <nav class="flex-1 px-3 py-4 space-y-1" aria-label="Navegación del panel">
          @for (item of visibleItems(); track item.route) {
            <a
              [routerLink]="item.route"
              routerLinkActive="bg-copper-500/15 text-copper-300 border-copper-500/40"
              (click)="mobileOpen.set(false)"
              class="flex items-center gap-3 rounded-xl border border-transparent px-3.5 py-2.5 text-sm font-medium text-ivory-200 hover:bg-carbon-800/80 hover:text-ivory-100 transition-colors"
            >
              <span class="text-base text-copper-400 w-5 text-center" aria-hidden="true">{{ item.icon }}</span>
              <span>{{ item.label }}</span>
            </a>
          }
        </nav>

        <div class="border-t border-carbon-800 p-4 space-y-3">
          <div class="rounded-xl bg-carbon-850 border border-carbon-800 px-3.5 py-2.5">
            <p class="text-xs font-semibold text-ivory-100 truncate">
              {{ auth.user()?.displayName || auth.user()?.email }}
            </p>
            <p class="text-[11px] text-ivory-400 truncate">{{ auth.user()?.email }}</p>
            <span class="mt-1 inline-block text-[10px] uppercase tracking-wider text-copper-400 font-semibold">
              {{ auth.isAdmin() ? 'Administrador' : 'Barbero' }}
            </span>
          </div>
          <div class="flex gap-2">
            <a
              routerLink="/reservar"
              class="flex-1 text-center rounded-lg border border-carbon-700 px-2.5 py-2 text-xs text-ivory-200 hover:border-copper-500/50 transition-colors"
            >
              Vista pública
            </a>
            <button
              type="button"
              (click)="auth.logout()"
              class="flex-1 rounded-lg bg-carbon-800 hover:bg-rose-950/70 border border-carbon-700 hover:border-rose-500/40 px-2.5 py-2 text-xs text-ivory-200 hover:text-rose-200 transition-colors"
            >
              Salir
            </button>
          </div>
        </div>
      </aside>

      <!-- Contenido principal -->
      <main class="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        <router-outlet />
      </main>
    </div>
  `,
})
export class PanelShellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly mobileOpen = signal(false);

  protected readonly visibleItems = computed(() => {
    const role = this.auth.user()?.role;
    if (!role) return [];
    return NAV_ITEMS.filter((i) => i.roles.includes(role));
  });
}
