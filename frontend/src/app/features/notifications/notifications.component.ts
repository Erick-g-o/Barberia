import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import type {
  NotificationAdminItem,
  NotificationStatus,
  NotificationStatusSummary,
  NotificationType,
} from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatDateTime } from '../../core/utils/date.util';

const TYPE_LABELS: Record<NotificationType, string> = {
  CONFIRMATION: 'Confirmación de cita',
  REMINDER_24H: 'Recordatorio 24 h antes',
  REMINDER_1H: 'Recordatorio 1 h antes',
  MODIFICATION: 'Modificación de cita',
  CANCELLATION: 'Cancelación de cita',
};

@Component({
  selector: 'app-notifications',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6 animate-enter">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
            WhatsApp Business Cloud API · Meta
          </span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
            Cola de Notificaciones y Recordatorios
          </h1>
          <p class="text-xs text-ivory-400 mt-1">
            Supervisa envíos programados (confirmación, 24 h antes, 1 h antes, modificación y cancelación) y reintentos.
          </p>
        </div>

        <button
          type="button"
          (click)="refreshAll()"
          class="min-h-10 rounded-xl border border-carbon-700 hover:border-copper-400 px-4 py-2 text-xs text-ivory-200"
        >
          Actualizar estado
        </button>
      </div>

      <!-- Estado de conexión con Meta Cloud API -->
      @if (summary(); as s) {
        <section
          class="rounded-2xl border p-5 space-y-2"
          [class]="
            s.channel.enabled && s.channel.configured
              ? 'border-emerald-500/35 bg-emerald-950/20'
              : 'border-amber-500/35 bg-amber-950/20'
          "
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold text-sm text-ivory-100">
              Estado del canal Meta WhatsApp ({{ s.channel.apiVersion }}):
              <span [class]="s.channel.enabled && s.channel.configured ? 'text-emerald-300' : 'text-amber-300'">
                {{
                  s.channel.enabled && s.channel.configured
                    ? 'Activo y despachando cada minuto'
                    : 'En espera de credenciales de Meta (.env)'
                }}
              </span>
            </h2>
          </div>

          @if (!s.channel.enabled || !s.channel.configured) {
            <p class="text-xs text-ivory-200">
              Las citas siguen programando sus avisos en la base de datos normalmente. Para activar el envío real a WhatsApp,
              configura en <code class="text-copper-300">backend/.env</code>:
              <code class="text-copper-300">WHATSAPP_ENABLED=true</code>
              @if (s.channel.missingEnvVars.length > 0) {
                <span> y {{ s.channel.missingEnvVars.join(', ') }}</span>
              }.
            </p>
          }
        </section>

        <section class="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-4">
            <p class="text-xs text-ivory-400">En cola / Programadas</p>
            <p class="mt-1 font-display text-2xl text-copper-300">{{ s.counts.PENDING }}</p>
          </div>
          <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-4">
            <p class="text-xs text-ivory-400">Enviadas</p>
            <p class="mt-1 font-display text-2xl text-emerald-300">{{ s.counts.SENT }}</p>
          </div>
          <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-4">
            <p class="text-xs text-ivory-400">Fallidas (5 intentos)</p>
            <p class="mt-1 font-display text-2xl text-rose-300">{{ s.counts.FAILED }}</p>
          </div>
          <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-4">
            <p class="text-xs text-ivory-400">Anuladas por cambio</p>
            <p class="mt-1 font-display text-2xl text-zinc-400">{{ s.counts.CANCELLED }}</p>
          </div>
        </section>
      }

      <!-- Listado filtrable -->
      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
        <search>
          <form [formGroup]="filterForm" (ngSubmit)="loadList(1)" class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label for="nf-st" class="block text-xs text-ivory-400 mb-1">Estado</label>
              <select id="nf-st" formControlName="status" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                <option value="">Todos</option>
                <option value="PENDING">En cola (PENDING)</option>
                <option value="SENT">Enviadas (SENT)</option>
                <option value="FAILED">Fallidas (FAILED)</option>
                <option value="CANCELLED">Anuladas (CANCELLED)</option>
              </select>
            </div>
            <div>
              <label for="nf-tp" class="block text-xs text-ivory-400 mb-1">Tipo de aviso</label>
              <select id="nf-tp" formControlName="type" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                <option value="">Todos</option>
                <option value="CONFIRMATION">Confirmación</option>
                <option value="REMINDER_24H">Recordatorio 24 h</option>
                <option value="REMINDER_1H">Recordatorio 1 h</option>
                <option value="MODIFICATION">Modificación</option>
                <option value="CANCELLATION">Cancelación</option>
              </select>
            </div>
            <button type="submit" class="min-h-10 rounded-lg bg-copper-500 text-carbon-950 font-semibold px-4 py-2 text-xs">
              Filtrar notificaciones
            </button>
          </form>
        </search>

        @if (loading()) {
          <p class="text-sm text-ivory-400 py-6">Cargando notificaciones…</p>
        } @else if (items().length === 0) {
          <p class="text-sm text-ivory-400 py-6">No hay notificaciones registradas con esos filtros.</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
                <tr>
                  <th class="py-3 pr-4">Tipo</th>
                  <th class="py-3 pr-4">Destinatario</th>
                  <th class="py-3 pr-4">Cita</th>
                  <th class="py-3 pr-4">Programada para</th>
                  <th class="py-3 pr-4">Estado / Intentos</th>
                  <th class="py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-carbon-800/70">
                @for (n of items(); track n.id) {
                  <tr>
                    <td class="py-3 pr-4 font-medium text-ivory-100">{{ typeLabels[n.type] }}</td>
                    <td class="py-3 pr-4">
                      <span class="text-ivory-100">{{ n.appointment.client.firstName }} {{ n.appointment.client.lastName }}</span>
                      <span class="block text-xs text-ivory-400">+{{ n.appointment.client.phone }}</span>
                    </td>
                    <td class="py-3 pr-4 text-xs text-ivory-200">
                      {{ n.appointment.service.name }} · {{ n.appointment.barber.displayName }}
                      <span class="block text-ivory-400">{{ formatDateTime(n.appointment.startsAt) }}</span>
                    </td>
                    <td class="py-3 pr-4 text-xs text-ivory-200">{{ formatDateTime(n.scheduledFor) }}</td>
                    <td class="py-3 pr-4 text-xs">
                      <span
                        class="rounded-full border px-2 py-0.5 font-medium"
                        [class]="
                          n.status === 'SENT'
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : n.status === 'FAILED'
                              ? 'border-rose-500/35 bg-rose-500/15 text-rose-300'
                              : n.status === 'PENDING'
                                ? 'border-copper-500/35 bg-copper-500/15 text-copper-300'
                                : 'border-zinc-600 text-zinc-400'
                        "
                      >
                        {{ n.status }} ({{ n.attempts }}/5)
                      </span>
                      @if (n.lastError) {
                        <span class="block text-[11px] text-rose-300 mt-1 max-w-xs truncate" [title]="n.lastError">
                          {{ n.lastError }}
                        </span>
                      }
                    </td>
                    <td class="py-3 text-right">
                      @if (n.status === 'FAILED' || n.status === 'PENDING') {
                        <button
                          type="button"
                          (click)="retry(n.id)"
                          class="rounded-lg border border-carbon-700 hover:border-copper-400 px-2.5 py-1 text-xs text-ivory-200"
                        >
                          Enviar / Reintentar
                        </button>
                      }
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
export class NotificationsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly formatDateTime = formatDateTime;
  protected readonly typeLabels = TYPE_LABELS;

  protected readonly summary = signal<NotificationStatusSummary | null>(null);
  protected readonly items = signal<NotificationAdminItem[]>([]);
  protected readonly loading = signal(true);

  protected readonly filterForm = this.fb.nonNullable.group({
    status: [''],
    type: [''],
  });

  ngOnInit(): void {
    this.refreshAll();
  }

  protected refreshAll(): void {
    this.api.getNotificationsStatus().subscribe({ next: (s) => this.summary.set(s) });
    this.loadList(1);
  }

  protected loadList(page: number): void {
    this.loading.set(true);
    const f = this.filterForm.getRawValue();
    this.api
      .listNotifications({
        status: (f.status as NotificationStatus) || undefined,
        type: (f.type as NotificationType) || undefined,
        page,
        pageSize: 30,
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }

  protected retry(id: string): void {
    this.api.retryNotification(id).subscribe({
      next: () => {
        this.toast.success('Envío procesado.');
        this.refreshAll();
      },
      error: (err) => {
        this.toast.error(extractApiError(err, 'No se pudo despachar la notificación.').message);
      },
    });
  }
}
