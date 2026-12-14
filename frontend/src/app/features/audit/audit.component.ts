import { JsonPipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import type { AuditLogItem, BarberAdminItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { formatDateTime } from '../../core/utils/date.util';

@Component({
  selector: 'app-audit',
  imports: [ReactiveFormsModule, JsonPipe],
  template: `
    <div class="space-y-6 animate-enter">
      <div>
        <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
          Trazabilidad inmutable en PostgreSQL
        </span>
        <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">Historial de Auditoría</h1>
        <p class="text-xs text-ivory-400 mt-1">
          Registro permanente de usuario responsable, acción, fecha/hora, motivo obligatorio y valores anteriores/nuevos.
        </p>
      </div>

      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
        <search>
          <form [formGroup]="filterForm" (ngSubmit)="load(1)" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label for="au-act" class="block text-xs text-ivory-400 mb-1">Acción</label>
              <select id="au-act" formControlName="action" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                <option value="">Todas las acciones</option>
                <option value="LOGIN">LOGIN</option>
                <option value="APPOINTMENT_CREATE">APPOINTMENT_CREATE</option>
                <option value="APPOINTMENT_RESCHEDULE">APPOINTMENT_RESCHEDULE</option>
                <option value="APPOINTMENT_CANCEL">APPOINTMENT_CANCEL</option>
                <option value="APPOINTMENT_COMPLETE">APPOINTMENT_COMPLETE</option>
                <option value="APPOINTMENT_NO_SHOW">APPOINTMENT_NO_SHOW</option>
                <option value="TIMEBLOCK_CREATE">TIMEBLOCK_CREATE</option>
                <option value="TIMEBLOCK_DELETE">TIMEBLOCK_DELETE</option>
                <option value="SCHEDULE_UPDATE">SCHEDULE_UPDATE</option>
                <option value="BARBER_CREATE">BARBER_CREATE</option>
                <option value="BARBER_UPDATE">BARBER_UPDATE</option>
                <option value="SERVICE_UPDATE">SERVICE_UPDATE</option>
                <option value="CLIENT_ANONYMIZE">CLIENT_ANONYMIZE</option>
                <option value="SETTINGS_UPDATE">SETTINGS_UPDATE</option>
              </select>
            </div>
            <div>
              <label for="au-brb" class="block text-xs text-ivory-400 mb-1">Barbero relacionado</label>
              <select id="au-brb" formControlName="barberId" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                <option value="">Todos</option>
                @for (b of barbers(); track b.id) {
                  <option [value]="b.id">{{ b.displayName }}</option>
                }
              </select>
            </div>
            <div>
              <label for="au-ent" class="block text-xs text-ivory-400 mb-1">Entidad</label>
              <select id="au-ent" formControlName="entityType" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                <option value="">Todas</option>
                <option value="Appointment">Appointment</option>
                <option value="TimeBlock">TimeBlock</option>
                <option value="WorkingSchedule">WorkingSchedule</option>
                <option value="Barber">Barber</option>
                <option value="Client">Client</option>
                <option value="Service">Service</option>
                <option value="ShopSettings">ShopSettings</option>
                <option value="User">User</option>
              </select>
            </div>
            <button type="submit" class="min-h-10 rounded-lg bg-copper-500 text-carbon-950 font-semibold px-4 py-2 text-xs">
              Consultar historial
            </button>
          </form>
        </search>

        @if (loading()) {
          <p class="text-sm text-ivory-400 py-6">Cargando eventos de auditoría…</p>
        } @else if (items().length === 0) {
          <p class="text-sm text-ivory-400 py-6">Sin registros para los filtros seleccionados.</p>
        } @else {
          <div class="space-y-3">
            @for (row of items(); track row.id) {
              <details class="rounded-xl border border-carbon-800 bg-carbon-950/80 p-4 text-xs group">
                <summary class="cursor-pointer list-none flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2.5">
                    <span class="rounded-md bg-copper-500/15 border border-copper-500/35 text-copper-300 px-2 py-0.5 font-mono font-semibold">
                      {{ row.action }}
                    </span>
                    <span class="text-ivory-100 font-medium">{{ row.reason }}</span>
                  </div>
                  <div class="text-ivory-400">
                    <span>{{ row.actor?.email ?? 'Público / Cliente' }}</span>
                    <span class="mx-1.5">·</span>
                    <span>{{ formatDateTime(row.createdAt) }}</span>
                  </div>
                </summary>

                <div class="mt-3 pt-3 border-t border-carbon-800 grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <p class="text-[11px] uppercase tracking-wider text-ivory-400 mb-1">Información anterior</p>
                    <pre class="rounded-lg bg-carbon-900 p-2.5 overflow-x-auto text-[11px] text-ivory-200">{{ row.before ? (row.before | json) : '—' }}</pre>
                  </div>
                  <div>
                    <p class="text-[11px] uppercase tracking-wider text-ivory-400 mb-1">Información nueva</p>
                    <pre class="rounded-lg bg-carbon-900 p-2.5 overflow-x-auto text-[11px] text-ivory-200">{{ row.after ? (row.after | json) : '—' }}</pre>
                  </div>
                </div>
              </details>
            }
          </div>

          <div class="flex items-center justify-between pt-2 text-xs text-ivory-400">
            <span>Total: {{ total() }} evento(s) · Página {{ page() }}</span>
            <div class="space-x-2">
              <button
                type="button"
                [disabled]="page() <= 1"
                (click)="load(page() - 1)"
                class="rounded-lg border border-carbon-700 px-3 py-1.5 disabled:opacity-40"
              >
                Anterior
              </button>
              <button
                type="button"
                [disabled]="page() * 30 >= total()"
                (click)="load(page() + 1)"
                class="rounded-lg border border-carbon-700 px-3 py-1.5 disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          </div>
        }
      </section>
    </div>
  `,
})
export class AuditComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);

  protected readonly formatDateTime = formatDateTime;
  protected readonly loading = signal(true);
  protected readonly items = signal<AuditLogItem[]>([]);
  protected readonly barbers = signal<BarberAdminItem[]>([]);
  protected readonly total = signal(0);
  protected readonly page = signal(1);

  protected readonly filterForm = this.fb.nonNullable.group({
    action: [''],
    barberId: [''],
    entityType: [''],
  });

  ngOnInit(): void {
    this.api.listBarbers().subscribe({ next: (b) => this.barbers.set(b) });
    this.load(1);
  }

  protected load(p: number): void {
    this.page.set(p);
    this.loading.set(true);
    const f = this.filterForm.getRawValue();
    this.api
      .listAudit({
        action: f.action || undefined,
        barberId: f.barberId || undefined,
        entityType: f.entityType || undefined,
        page: p,
        pageSize: 30,
      })
      .subscribe({
        next: (res) => {
          this.items.set(res.items);
          this.total.set(res.total);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
  }
}
