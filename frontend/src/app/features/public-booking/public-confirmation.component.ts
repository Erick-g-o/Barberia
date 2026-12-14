import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { PublicAppointmentDetail } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatDateTime, formatLongDate, formatTime } from '../../core/utils/date.util';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-public-confirmation',
  imports: [RouterLink, StatusBadgeComponent],
  template: `
    <div class="max-w-2xl mx-auto animate-enter">
      @if (loading()) {
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-8 text-center text-sm text-ivory-400">
          Consultando el estado de tu cita…
        </div>
      } @else if (errorMsg()) {
        <div class="rounded-2xl border border-rose-500/40 bg-rose-950/20 p-8 text-center space-y-4">
          <h1 class="font-display text-2xl text-ivory-100">Cita no encontrada</h1>
          <p class="text-sm text-rose-200">{{ errorMsg() }}</p>
          <a
            routerLink="/reservar"
            class="inline-block rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2.5 text-sm"
          >
            Hacer una nueva reserva
          </a>
        </div>
      } @else if (detail(); as d) {
        <section class="rounded-2xl border border-copper-500/35 bg-carbon-900 p-6 sm:p-8 shadow-2xl space-y-6">
          <div class="flex flex-wrap items-start justify-between gap-4 border-b border-carbon-800 pb-5">
            <div>
              <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
                Comprobante de cita
              </span>
              <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
                Hola, {{ d.clientFirstName }}
              </h1>
            </div>
            <app-status-badge [status]="d.status" />
          </div>

          <dl class="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
            <div>
              <dt class="text-xs text-ivory-400">Servicio</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5">
                {{ d.service.name }} ({{ d.service.durationMinutes }} min)
              </dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Barbero</dt>
              <dd class="font-semibold text-copper-300 mt-0.5">{{ d.barber.displayName }}</dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Fecha</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5 capitalize">{{ formatLongDate(d.startsAt) }}</dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Horario reservado</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5">
                {{ formatTime(d.startsAt) }} – {{ formatTime(d.endsAt) }}
              </dd>
            </div>
          </dl>

          <div class="rounded-xl border border-carbon-800 bg-carbon-950/80 p-4 text-xs text-ivory-400 space-y-1.5">
            <p class="text-ivory-200 font-medium">Guarda el enlace de esta página</p>
            <p>Desde aquí puedes verificar el estado de tu reserva o cancelarla si surge algún imprevisto.</p>
            @if (d.status === 'CONFIRMED') {
              <p>Límite para cancelación en línea: {{ formatDateTime(d.cancelDeadline) }}.</p>
            }
          </div>

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <a
              routerLink="/reservar"
              class="min-h-11 inline-flex items-center rounded-xl border border-carbon-700 hover:border-copper-500/50 px-5 py-2.5 text-sm text-ivory-200"
            >
              Agendar otra cita
            </a>

            @if (d.canCancel) {
              <button
                type="button"
                (click)="openCancelModal()"
                class="min-h-11 rounded-xl border border-rose-500/40 bg-rose-950/40 hover:bg-rose-900/50 text-rose-200 px-5 py-2.5 text-sm font-medium transition-colors"
              >
                Cancelar mi cita
              </button>
            }
          </div>
        </section>
      }

      <!-- Modal nativo accesible de confirmación -->
      <dialog
        #cancelDialog
        aria-labelledby="cancel-dialog-title"
        class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl"
      >
        <h1 id="cancel-dialog-title" class="font-display text-xl text-ivory-100">
          ¿Deseas cancelar tu cita?
        </h1>
        <p class="mt-2 text-sm text-ivory-400">
          El horario quedará libre inmediatamente para otros clientes. Esta acción no se puede deshacer.
        </p>
        <div class="mt-6 flex justify-end gap-3">
          <button
            type="button"
            autofocus
            (click)="closeCancelModal()"
            class="min-h-11 rounded-xl border border-carbon-700 px-4 py-2 text-sm text-ivory-200"
          >
            Conservar cita
          </button>
          <button
            type="button"
            [disabled]="cancelling()"
            (click)="confirmCancel()"
            class="min-h-11 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold px-5 py-2 text-sm disabled:opacity-60"
          >
            {{ cancelling() ? 'Cancelando…' : 'Sí, cancelar cita' }}
          </button>
        </div>
      </dialog>
    </div>
  `,
})
export class PublicConfirmationComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);

  @ViewChild('cancelDialog') private cancelDialog?: ElementRef<HTMLDialogElement>;

  protected readonly formatLongDate = formatLongDate;
  protected readonly formatTime = formatTime;
  protected readonly formatDateTime = formatDateTime;

  private token = '';
  protected readonly loading = signal(true);
  protected readonly errorMsg = signal<string | null>(null);
  protected readonly detail = signal<PublicAppointmentDetail | null>(null);
  protected readonly cancelling = signal(false);

  ngOnInit(): void {
    this.token = this.route.snapshot.paramMap.get('token') ?? '';
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.getPublicAppointment(this.token).subscribe({
      next: (res) => {
        this.detail.set(res);
        this.loading.set(false);
      },
      error: (err) => {
        this.errorMsg.set(extractApiError(err, 'El enlace de la cita no es válido.').message);
        this.loading.set(false);
      },
    });
  }

  protected openCancelModal(): void {
    this.cancelDialog?.nativeElement.showModal();
  }

  protected closeCancelModal(): void {
    this.cancelDialog?.nativeElement.close();
  }

  protected confirmCancel(): void {
    this.cancelling.set(true);
    this.api.cancelPublicAppointment(this.token).subscribe({
      next: (updated) => {
        this.cancelling.set(false);
        this.detail.set(updated);
        this.closeCancelModal();
        this.toast.success('Tu cita ha sido cancelada.');
      },
      error: (err) => {
        this.cancelling.set(false);
        this.closeCancelModal();
        this.toast.error(extractApiError(err, 'No se pudo cancelar la cita.').message);
      },
    });
  }
}
