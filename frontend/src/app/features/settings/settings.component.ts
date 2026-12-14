import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import * as QRCode from 'qrcode';
import type { UserAdminItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatDateTime } from '../../core/utils/date.util';

@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-8 animate-enter">
      <div>
        <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">Parámetros globales</span>
        <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
          Configuración General y Código QR
        </h1>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <!-- Horario general y reglas -->
        <section class="lg:col-span-2 rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
          <div>
            <h2 class="font-display text-lg text-ivory-100">Horario general de la barbería</h2>
            <p class="text-xs text-ivory-400 mt-0.5">
              Fija los límites máximos dentro de los cuales los 5 barberos pueden configurar su disponibilidad.
            </p>
          </div>

          <form [formGroup]="settingsForm" (ngSubmit)="saveSettings()" class="space-y-4 text-sm" novalidate>
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label for="st-open" class="block text-xs text-ivory-200 mb-1">Apertura (HH:mm)</label>
                <input id="st-open" type="time" formControlName="openTime" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="st-close" class="block text-xs text-ivory-200 mb-1">Cierre (HH:mm)</label>
                <input id="st-close" type="time" formControlName="closeTime" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="st-step" class="block text-xs text-ivory-200 mb-1">Paso de rejilla</label>
                <select id="st-step" formControlName="slotStepMinutes" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                  <option [ngValue]="15">15 minutos</option>
                  <option [ngValue]="20">20 minutos</option>
                  <option [ngValue]="30">30 minutos</option>
                  <option [ngValue]="60">60 minutos</option>
                </select>
              </div>
              <div>
                <label for="st-minadv" class="block text-xs text-ivory-200 mb-1">Antelación mínima (min)</label>
                <input id="st-minadv" type="number" min="0" max="1440" formControlName="minAdvanceMinutes" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="st-maxdays" class="block text-xs text-ivory-200 mb-1">Máx. días a futuro</label>
                <input id="st-maxdays" type="number" min="1" max="365" formControlName="maxAdvanceDays" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="st-cancelh" class="block text-xs text-ivory-200 mb-1">Ventana cancelación cliente (h)</label>
                <input id="st-cancelh" type="number" min="0" max="168" formControlName="clientCancelHours" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
            </div>

            <div>
              <label for="st-rsn" class="block text-xs text-ivory-200 mb-1">Motivo del cambio (auditoría obligatoria) *</label>
              <input id="st-rsn" type="text" formControlName="reason" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3.5 py-2" />
            </div>

            <button
              type="submit"
              [disabled]="saving()"
              class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-6 py-2.5 text-sm disabled:opacity-60"
            >
              {{ saving() ? 'Guardando…' : 'Guardar configuración' }}
            </button>
          </form>
        </section>

        <!-- Código QR oficial para reservas públicas -->
        <section class="rounded-2xl border border-copper-500/35 bg-carbon-900 p-6 flex flex-col items-center text-center space-y-4">
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">Mostrador / Recepción</span>
          <h2 class="font-display text-xl text-ivory-100">Código QR de Reservas</h2>
          <p class="text-xs text-ivory-400">
            Imprime este código para que los clientes accedan directo al formulario sin crear cuenta.
          </p>

          @if (qrDataUrl()) {
            <div class="rounded-2xl bg-white p-4 shadow-xl">
              <img [src]="qrDataUrl()" alt="Código QR hacia la página pública de reservas" width="200" height="200" />
            </div>
            <p class="text-[11px] font-mono text-ivory-400 break-all">{{ bookingUrl }}</p>
            <a
              [href]="qrDataUrl()"
              download="qr-reservas-barberia.png"
              class="min-h-10 inline-flex items-center rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2 text-xs"
            >
              Descargar PNG para imprimir
            </a>
          }
        </section>
      </div>

      <!-- Cuentas del sistema -->
      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
        <h2 class="font-display text-lg text-ivory-100">Usuarios registrados en el sistema</h2>
        <div class="overflow-x-auto">
          <table class="w-full text-left text-sm">
            <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
              <tr>
                <th class="py-2.5 pr-4">Correo</th>
                <th class="py-2.5 pr-4">Rol</th>
                <th class="py-2.5 pr-4">Estado</th>
                <th class="py-2.5">Último acceso</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-carbon-800/70">
              @for (u of users(); track u.id) {
                <tr>
                  <td class="py-2.5 pr-4 text-ivory-100">{{ u.email }}</td>
                  <td class="py-2.5 pr-4 text-xs text-copper-300">{{ u.role }}</td>
                  <td class="py-2.5 pr-4 text-xs">{{ u.isActive ? 'Activo' : 'Inactivo' }}</td>
                  <td class="py-2.5 text-xs text-ivory-400">
                    {{ u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Nunca' }}
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `,
})
export class SettingsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly formatDateTime = formatDateTime;
  protected readonly bookingUrl = `${window.location.origin}/reservar`;
  protected readonly qrDataUrl = signal<string>('');
  protected readonly saving = signal(false);
  protected readonly users = signal<UserAdminItem[]>([]);

  protected readonly settingsForm = this.fb.nonNullable.group({
    openTime: ['08:00', [Validators.required]],
    closeTime: ['19:00', [Validators.required]],
    slotStepMinutes: [30, [Validators.required]],
    minAdvanceMinutes: [60, [Validators.required, Validators.min(0)]],
    maxAdvanceDays: [60, [Validators.required, Validators.min(1)]],
    clientCancelHours: [2, [Validators.required, Validators.min(0)]],
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit(): void {
    void QRCode.toDataURL(this.bookingUrl, { width: 400, margin: 2 }).then((url) =>
      this.qrDataUrl.set(url),
    );

    this.api.getSettings().subscribe({
      next: (s) => {
        this.settingsForm.patchValue({
          openTime: s.openTime,
          closeTime: s.closeTime,
          slotStepMinutes: s.slotStepMinutes,
          minAdvanceMinutes: s.minAdvanceMinutes,
          maxAdvanceDays: s.maxAdvanceDays,
          clientCancelHours: s.clientCancelHours,
        });
      },
    });

    this.api.listUsers().subscribe({ next: (u) => this.users.set(u) });
  }

  protected saveSettings(): void {
    if (this.settingsForm.invalid) {
      this.toast.error('Revisa los horarios e incluye el motivo del cambio.');
      return;
    }
    this.saving.set(true);
    const raw = this.settingsForm.getRawValue();
    this.api
      .updateSettings({
        openTime: raw.openTime.slice(0, 5),
        closeTime: raw.closeTime.slice(0, 5),
        slotStepMinutes: Number(raw.slotStepMinutes),
        minAdvanceMinutes: Number(raw.minAdvanceMinutes),
        maxAdvanceDays: Number(raw.maxAdvanceDays),
        clientCancelHours: Number(raw.clientCancelHours),
        reason: raw.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.settingsForm.patchValue({ reason: '' });
          this.toast.success('Configuración general actualizada.');
        },
        error: (err) => {
          this.saving.set(false);
          this.toast.error(extractApiError(err, 'No se pudo actualizar la configuración.').message);
        },
      });
  }
}
