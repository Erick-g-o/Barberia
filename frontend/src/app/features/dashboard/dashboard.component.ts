import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AppointmentItem, BarberAdminItem, StatsSummaryResponse } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDaysYmd,
  extractApiError,
  formatLongDate,
  formatShortDate,
  formatTime,
  isoToBogotaDate,
  todayBogota,
} from '../../core/utils/date.util';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, StatusBadgeComponent],
  template: `
    <div class="space-y-8 animate-enter">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
            {{ auth.isAdmin() ? 'Panorama general de la barbería' : 'Tu jornada personal' }}
          </span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
            Hola, {{ auth.user()?.displayName || auth.user()?.email }}
          </h1>
          <p class="text-xs text-ivory-400 capitalize mt-0.5">{{ formatLongDate(today) }}</p>
        </div>

        <div class="flex flex-wrap gap-2.5">
          <a
            routerLink="/panel/citas"
            class="min-h-11 inline-flex items-center rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2.5 text-sm transition-colors"
          >
            Gestionar citas y agendas →
          </a>
          <a
            routerLink="/panel/disponibilidad"
            class="min-h-11 inline-flex items-center rounded-xl border border-carbon-700 hover:border-copper-500/50 px-4 py-2.5 text-sm text-ivory-200"
          >
            Disponibilidad y bloqueos
          </a>
        </div>
      </div>

      <!-- Tarjetas KPI -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-4" aria-label="Indicadores del día">
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5">
          <p class="text-xs text-ivory-400">Citas hoy (confirmadas)</p>
          <p class="mt-2 font-display text-3xl text-copper-300">{{ todayConfirmedCount() }}</p>
        </div>
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5">
          <p class="text-xs text-ivory-400">Atendidas hoy</p>
          <p class="mt-2 font-display text-3xl text-emerald-300">{{ todayCompletedCount() }}</p>
        </div>
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5">
          <p class="text-xs text-ivory-400">Próximos 7 días</p>
          <p class="mt-2 font-display text-3xl text-ivory-100">{{ weekConfirmedCount() }}</p>
        </div>
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5">
          <p class="text-xs text-ivory-400">{{ auth.isAdmin() ? 'Barberos activos' : 'Canceladas (7 días)' }}</p>
          <p class="mt-2 font-display text-3xl text-ivory-100">
            {{ auth.isAdmin() ? activeBarbersCount() : weekCancelledCount() }}
          </p>
        </div>
      </section>

      @if (auth.isAdmin() && barbers().length > 0) {
        <!-- Resumen de ocupación de hoy por cada barbero -->
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
          <div class="flex items-center justify-between">
            <h2 class="font-display text-lg text-ivory-100">Carga de hoy por barbero</h2>
            <a routerLink="/panel/citas" class="text-xs text-copper-300 hover:underline">
              Ver las 5 agendas completas →
            </a>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            @for (b of barbers(); track b.id) {
              <div class="rounded-xl border border-carbon-800 bg-carbon-950/70 p-4">
                <div class="flex items-center justify-between">
                  <p class="font-semibold text-sm text-ivory-100 truncate">{{ b.displayName }}</p>
                  <span
                    class="h-2 w-2 rounded-full"
                    [class]="b.isActive ? 'bg-emerald-400' : 'bg-zinc-600'"
                    [title]="b.isActive ? 'Activo' : 'Inactivo'"
                  ></span>
                </div>
                <p class="text-xs text-ivory-400 mt-2">
                  {{ countTodayForBarber(b.id) }} cita(s) hoy
                </p>
              </div>
            }
          </div>
        </section>
      }

      @if (auth.isAdmin() && stats(); as st) {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-display text-lg text-ivory-100">Estadísticas consolidadas ({{ st.from }} a {{ st.to }})</h2>
            <span class="text-xs text-ivory-400">{{ st.totalClients }} cliente(s) activos · {{ (st.totals.bookedMinutes / 60).toFixed(1) }} h reservadas</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div class="rounded-xl border border-carbon-800 bg-carbon-950/70 p-4 space-y-2">
              <p class="uppercase tracking-wider text-copper-400 font-semibold">Desempeño por barbero</p>
              @for (b of st.byBarber; track b.barberId) {
                <div class="flex items-center justify-between border-b border-carbon-800/70 pb-1.5 last:border-0">
                  <span class="text-ivory-100 font-medium">{{ b.displayName }}</span>
                  <span class="text-ivory-400">
                    {{ b.confirmed }} pend. · {{ b.completed }} atend. · {{ (b.bookedMinutes / 60).toFixed(1) }} h
                  </span>
                </div>
              }
            </div>
            <div class="rounded-xl border border-carbon-800 bg-carbon-950/70 p-4 space-y-2">
              <p class="uppercase tracking-wider text-copper-400 font-semibold">Servicios más solicitados</p>
              @if (st.byService.length === 0) {
                <p class="text-ivory-400">Aún no hay servicios contabilizados en el periodo.</p>
              } @else {
                @for (sv of st.byService; track sv.serviceId) {
                  <div class="flex items-center justify-between border-b border-carbon-800/70 pb-1.5 last:border-0">
                    <span class="text-ivory-100 font-medium">{{ sv.name }}</span>
                    <span class="text-copper-300 font-semibold">{{ sv.count }} cita(s)</span>
                  </div>
                }
              }
            </div>
          </div>
        </section>
      }

      <!-- Próximas citas -->
      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-lg text-ivory-100">Próximas citas programadas</h2>
          <button
            type="button"
            (click)="reload()"
            class="text-xs text-ivory-400 hover:text-copper-300 border border-carbon-700 rounded-lg px-3 py-1.5"
          >
            Actualizar
          </button>
        </div>

        @if (loading()) {
          <p class="text-sm text-ivory-400 py-6">Cargando agenda…</p>
        } @else if (upcoming().length === 0) {
          <p class="text-sm text-ivory-400 py-6">
            No hay citas pendientes registradas para los próximos 7 días.
          </p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
                <tr>
                  <th class="py-3 pr-4">Fecha y hora</th>
                  <th class="py-3 pr-4">Cliente</th>
                  <th class="py-3 pr-4">Servicio</th>
                  @if (auth.isAdmin()) {
                    <th class="py-3 pr-4">Barbero</th>
                  }
                  <th class="py-3">Estado</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-carbon-800/70">
                @for (a of upcoming(); track a.id) {
                  <tr class="hover:bg-carbon-850/60">
                    <td class="py-3 pr-4 whitespace-nowrap">
                      <span class="font-medium text-ivory-100">{{ formatShortDate(a.startsAt) }}</span>
                      <span class="block text-xs text-copper-300">
                        {{ formatTime(a.startsAt) }} – {{ formatTime(a.endsAt) }}
                      </span>
                    </td>
                    <td class="py-3 pr-4">
                      <span class="font-medium text-ivory-100">{{ a.client.firstName }} {{ a.client.lastName }}</span>
                      <span class="block text-xs text-ivory-400">{{ a.client.phone }}</span>
                    </td>
                    <td class="py-3 pr-4 text-ivory-200">
                      {{ a.service.name }}
                      <span class="block text-xs text-ivory-400">{{ a.durationSnapshot }} min</span>
                    </td>
                    @if (auth.isAdmin()) {
                      <td class="py-3 pr-4 text-ivory-200">{{ a.barber?.displayName }}</td>
                    }
                    <td class="py-3">
                      <app-status-badge [status]="a.status" />
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>
    </div>
  `,
})
export class DashboardComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  protected readonly formatLongDate = formatLongDate;
  protected readonly formatShortDate = formatShortDate;
  protected readonly formatTime = formatTime;
  protected readonly today = todayBogota();

  protected readonly loading = signal(true);
  protected readonly appointments = signal<AppointmentItem[]>([]);
  protected readonly barbers = signal<BarberAdminItem[]>([]);
  protected readonly stats = signal<StatsSummaryResponse | null>(null);

  protected readonly todayAppointments = computed(() =>
    this.appointments().filter((a) => isoToBogotaDate(a.startsAt) === this.today),
  );
  protected readonly todayConfirmedCount = computed(
    () => this.todayAppointments().filter((a) => a.status === 'CONFIRMED').length,
  );
  protected readonly todayCompletedCount = computed(
    () => this.todayAppointments().filter((a) => a.status === 'COMPLETED').length,
  );
  protected readonly weekConfirmedCount = computed(
    () => this.appointments().filter((a) => a.status === 'CONFIRMED').length,
  );
  protected readonly weekCancelledCount = computed(
    () => this.appointments().filter((a) => a.status === 'CANCELLED').length,
  );
  protected readonly activeBarbersCount = computed(
    () => this.barbers().filter((b) => b.isActive).length,
  );
  protected readonly upcoming = computed(() =>
    this.appointments()
      .filter((a) => a.status === 'CONFIRMED')
      .slice(0, 12),
  );

  ngOnInit(): void {
    this.reload();
  }

  protected countTodayForBarber(barberId: string): number {
    return this.todayAppointments().filter((a) => a.barberId === barberId && a.status !== 'CANCELLED').length;
  }

  protected reload(): void {
    this.loading.set(true);
    const to = addDaysYmd(this.today, 7);
    this.api.listAppointments({ from: this.today, to, pageSize: 100 }).subscribe({
      next: (res) => {
        this.appointments.set(res.items);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(extractApiError(err, 'No se pudo cargar el resumen de citas.').message);
      },
    });

    if (this.auth.isAdmin()) {
      this.api.listBarbers().subscribe({
        next: (list) => this.barbers.set(list),
      });
      this.api.getStats().subscribe({
        next: (st) => this.stats.set(st),
      });
    }
  }
}
