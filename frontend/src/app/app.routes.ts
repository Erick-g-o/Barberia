import { Routes } from '@angular/router';
import { authGuard, roleGuard } from './core/guards/auth.guard';
import { PanelShellComponent } from './layouts/panel-shell.component';
import { PublicLayoutComponent } from './layouts/public-layout.component';

export const routes: Routes = [
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'reservar' },
      {
        path: 'reservar',
        title: 'Reservar cita — Atelier Barbería',
        loadComponent: () =>
          import('./features/public-booking/public-booking.component').then(
            (m) => m.PublicBookingComponent,
          ),
      },
      {
        path: 'cita/:token',
        title: 'Detalle de tu cita — Atelier Barbería',
        loadComponent: () =>
          import('./features/public-booking/public-confirmation.component').then(
            (m) => m.PublicConfirmationComponent,
          ),
      },
    ],
  },
  {
    path: 'login',
    title: 'Iniciar sesión — Atelier Barbería',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'panel',
    component: PanelShellComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'resumen' },
      {
        path: 'resumen',
        title: 'Resumen — Atelier Panel',
        loadComponent: () =>
          import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
      },
      {
        path: 'citas',
        title: 'Citas y Agendas — Atelier Panel',
        loadComponent: () =>
          import('./features/appointments/appointments.component').then(
            (m) => m.AppointmentsComponent,
          ),
      },
      {
        path: 'disponibilidad',
        title: 'Disponibilidad — Atelier Panel',
        loadComponent: () =>
          import('./features/availability/availability.component').then(
            (m) => m.AvailabilityComponent,
          ),
      },
      {
        path: 'barberos',
        title: 'Barberos — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/barbers/barbers.component').then((m) => m.BarbersComponent),
      },
      {
        path: 'servicios',
        title: 'Servicios — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/services/services.component').then((m) => m.ServicesComponent),
      },
      {
        path: 'clientes',
        title: 'Clientes — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/clients/clients.component').then((m) => m.ClientsComponent),
      },
      {
        path: 'notificaciones',
        title: 'Notificaciones WhatsApp — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/notifications/notifications.component').then(
            (m) => m.NotificationsComponent,
          ),
      },
      {
        path: 'auditoria',
        title: 'Auditoría — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/audit/audit.component').then((m) => m.AuditComponent),
      },
      {
        path: 'configuracion',
        title: 'Configuración y QR — Atelier Panel',
        canActivate: [roleGuard('ADMIN')],
        loadComponent: () =>
          import('./features/settings/settings.component').then((m) => m.SettingsComponent),
      },
      {
        path: 'cuenta',
        title: 'Mi cuenta — Atelier Panel',
        loadComponent: () =>
          import('./features/auth/account.component').then((m) => m.AccountComponent),
      },
    ],
  },
  { path: '**', redirectTo: 'reservar' },
];
