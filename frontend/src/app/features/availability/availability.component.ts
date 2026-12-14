import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import type {
  BarberAdminItem,
  TimeBlockItem,
  TimeBlockType,
  WorkingScheduleDay,
} from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import {
  WEEKDAY_NAMES,
  bogotaLocalToIso,
  extractApiError,
  formatDateTime,
  todayBogota,
} from '../../core/utils/date.util';
import { BLOCK_TYPE_LABELS } from '../../shared/status-badge.component';

interface ConflictItem {
  id?: string;
  appointmentId?: string;
  startsAt: string;
  endsAt: string;
  client?: { firstName: string; lastName: string };
}

@Component({
  selector: 'app-availability',
  imports: [FormsModule, ReactiveFormsModule, RouterLink],
  template: `
    <div class="space-y-8 animate-enter">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
            Horario general del local: 08:00 – 19:00
          </span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
            {{ auth.isAdmin() ? 'Disponibilidad por barbero' : 'Mi disponibilidad y descansos' }}
          </h1>
          <p class="text-xs text-ivory-400 mt-1">
            Administra la jornada semanal, descansos fijos, pausas personales, días libres y vacaciones sin ampliar el horario general.
          </p>
        </div>

        @if (auth.isAdmin()) {
          <div>
            <label for="av-barber" class="block text-xs text-ivory-400 mb-1">Barbero seleccionado</label>
            <select
              id="av-barber"
              [ngModel]="selectedBarberId()"
              (ngModelChange)="onSelectBarber($event)"
              class="min-h-11 rounded-xl border border-carbon-700 bg-carbon-900 px-4 py-2 text-sm text-ivory-100"
            >
              @for (b of barbers(); track b.id) {
                <option [value]="b.id">{{ b.displayName }} {{ b.isActive ? '' : '(Inactivo)' }}</option>
              }
            </select>
          </div>
        }
      </div>

      <!-- Alerta de conflictos con citas activas -->
      @if (conflicts().length > 0) {
        <section role="alert" class="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h2 class="font-semibold text-amber-200 text-sm">
              No se aplicó el cambio porque afecta {{ conflicts().length }} cita(s) confirmada(s)
            </h2>
            <a
              routerLink="/panel/citas"
              class="rounded-lg bg-copper-500 text-carbon-950 font-semibold px-3.5 py-1.5 text-xs"
            >
              Ir a Citas para reprogramar o cancelar →
            </a>
          </div>
          <ul class="text-xs text-amber-100 space-y-1 list-disc pl-5">
            @for (c of conflicts(); track $index) {
              <li>
                {{ formatDateTime(c.startsAt) }}
                @if (c.client) {
                  — {{ c.client.firstName }} {{ c.client.lastName }}
                }
              </li>
            }
          </ul>
        </section>
      }

      <!-- SECCIÓN 1: Jornada semanal y descansos diarios -->
      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
        <div>
          <h2 class="font-display text-lg text-ivory-100">Jornada semanal y descanso diario</h2>
          <p class="text-xs text-ivory-400 mt-0.5">
            Define qué días trabajas, tu hora de entrada/salida (entre 08:00 y 19:00) y tu descanso fijo (ej. almuerzo 12:00 a 13:00).
          </p>
        </div>

        @if (loading()) {
          <p class="text-sm text-ivory-400 py-4">Cargando jornada…</p>
        } @else {
          <div class="space-y-2.5">
            @for (d of days(); track d.weekday) {
              <div class="grid grid-cols-1 md:grid-cols-6 gap-3 items-center rounded-xl border border-carbon-800 bg-carbon-950/70 p-3.5 text-xs">
                <div class="flex items-center gap-2.5">
                  <input
                    [id]="'wd-' + d.weekday"
                    type="checkbox"
                    [(ngModel)]="d.isWorking"
                    class="h-4 w-4 accent-copper-500"
                  />
                  <label [for]="'wd-' + d.weekday" class="font-semibold text-sm text-ivory-100 cursor-pointer">
                    {{ weekdayNames[d.weekday] }}
                  </label>
                </div>

                <div>
                  <label [for]="'st-' + d.weekday" class="block text-[11px] text-ivory-400 mb-0.5">Entrada</label>
                  <input
                    [id]="'st-' + d.weekday"
                    type="time"
                    [(ngModel)]="d.startTime"
                    [disabled]="!d.isWorking"
                    class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-900 px-2.5 py-1 disabled:opacity-40"
                  />
                </div>

                <div>
                  <label [for]="'et-' + d.weekday" class="block text-[11px] text-ivory-400 mb-0.5">Salida</label>
                  <input
                    [id]="'et-' + d.weekday"
                    type="time"
                    [(ngModel)]="d.endTime"
                    [disabled]="!d.isWorking"
                    class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-900 px-2.5 py-1 disabled:opacity-40"
                  />
                </div>

                <div>
                  <label [for]="'bs-' + d.weekday" class="block text-[11px] text-ivory-400 mb-0.5">Inicio descanso</label>
                  <input
                    [id]="'bs-' + d.weekday"
                    type="time"
                    [ngModel]="d.breakStart ?? ''"
                    (ngModelChange)="d.breakStart = $event || null"
                    [disabled]="!d.isWorking"
                    class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-900 px-2.5 py-1 disabled:opacity-40"
                  />
                </div>

                <div>
                  <label [for]="'be-' + d.weekday" class="block text-[11px] text-ivory-400 mb-0.5">Fin descanso</label>
                  <input
                    [id]="'be-' + d.weekday"
                    type="time"
                    [ngModel]="d.breakEnd ?? ''"
                    (ngModelChange)="d.breakEnd = $event || null"
                    [disabled]="!d.isWorking"
                    class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-900 px-2.5 py-1 disabled:opacity-40"
                  />
                </div>

                <div class="text-right">
                  @if (d.breakStart || d.breakEnd) {
                    <button
                      type="button"
                      (click)="d.breakStart = null; d.breakEnd = null"
                      class="text-xs text-ivory-400 hover:text-rose-300 underline"
                    >
                      Quitar descanso
                    </button>
                  } @else if (!d.isWorking) {
                    <span class="text-ivory-400">Día libre</span>
                  }
                </div>
              </div>
            }
          </div>

          <div class="flex flex-wrap items-end justify-between gap-3 pt-2">
            <div class="flex-1 min-w-56 max-w-md">
              <label for="sch-reason" class="block text-xs text-ivory-400 mb-1">Motivo de ajuste (opcional)</label>
              <input
                id="sch-reason"
                type="text"
                [(ngModel)]="scheduleReason"
                class="w-full min-h-10 rounded-xl border border-carbon-700 bg-carbon-950 px-3.5 py-2 text-xs text-ivory-100"
              />
            </div>
            <button
              type="button"
              [disabled]="savingSchedule()"
              (click)="saveSchedule()"
              class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-6 py-2.5 text-sm disabled:opacity-60"
            >
              {{ savingSchedule() ? 'Guardando…' : 'Guardar jornada semanal' }}
            </button>
          </div>
        }
      </section>

      <!-- SECCIÓN 2: Bloqueos, pausas personales, días no disponibles y vacaciones -->
      <section class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
          <h2 class="font-display text-lg text-ivory-100">Registrar bloqueo o ausencia</h2>
          <form [formGroup]="blockForm" (ngSubmit)="createBlock()" class="space-y-3.5 text-sm" novalidate>
            <div>
              <label for="blk-type" class="block text-xs text-ivory-200 mb-1">Tipo de bloqueo *</label>
              <select id="blk-type" formControlName="type" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                <option value="BREAK">Descanso puntual</option>
                <option value="PERSONAL">Pausa personal</option>
                <option value="DAY_OFF">Día no disponible</option>
                <option value="VACATION">Vacaciones</option>
                <option value="ABSENCE">Ausencia</option>
              </select>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div>
                <label for="blk-sd" class="block text-xs text-ivory-200 mb-1">Fecha inicio *</label>
                <input id="blk-sd" type="date" formControlName="startDate" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="blk-st" class="block text-xs text-ivory-200 mb-1">Hora inicio *</label>
                <input id="blk-st" type="time" formControlName="startTime" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="blk-ed" class="block text-xs text-ivory-200 mb-1">Fecha fin *</label>
                <input id="blk-ed" type="date" formControlName="endDate" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
              <div>
                <label for="blk-et" class="block text-xs text-ivory-200 mb-1">Hora fin *</label>
                <input id="blk-et" type="time" formControlName="endTime" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
              </div>
            </div>

            <div>
              <label for="blk-rsn" class="block text-xs text-ivory-200 mb-1">Motivo obligatorio *</label>
              <input id="blk-rsn" type="text" formControlName="reason" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3.5 py-2" />
            </div>

            <button
              type="submit"
              [disabled]="savingBlock()"
              class="w-full min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold py-2.5 text-sm disabled:opacity-60"
            >
              {{ savingBlock() ? 'Registrando…' : 'Bloquear horario' }}
            </button>
          </form>
        </div>

        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-4">
          <h2 class="font-display text-lg text-ivory-100">Bloqueos vigentes y futuros</h2>
          @if (blocks().length === 0) {
            <p class="text-sm text-ivory-400 py-6">No hay bloqueos activos registrados.</p>
          } @else {
            <ul class="space-y-3">
              @for (b of blocks(); track b.id) {
                <li class="rounded-xl border border-carbon-800 bg-carbon-950 p-4 flex items-start justify-between gap-3 text-xs">
                  <div class="space-y-1">
                    <span class="inline-block rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-200 px-2 py-0.5 font-semibold">
                      {{ blockLabels[b.type] }}
                    </span>
                    <p class="text-ivory-100 font-medium">
                      {{ formatDateTime(b.startsAt) }} → {{ formatDateTime(b.endsAt) }}
                    </p>
                    @if (b.reason) {
                      <p class="text-ivory-400">{{ b.reason }}</p>
                    }
                  </div>
                  <button
                    type="button"
                    (click)="removeBlock(b.id)"
                    class="rounded-lg border border-rose-500/40 px-2.5 py-1.5 text-rose-200 hover:bg-rose-950/50"
                  >
                    Eliminar
                  </button>
                </li>
              }
            </ul>
          }
        </div>
      </section>
    </div>
  `,
})
export class AvailabilityComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  protected readonly weekdayNames = WEEKDAY_NAMES;
  protected readonly blockLabels = BLOCK_TYPE_LABELS;
  protected readonly formatDateTime = formatDateTime;

  protected readonly barbers = signal<BarberAdminItem[]>([]);
  protected readonly selectedBarberId = signal<string>('');
  protected readonly loading = signal(true);
  protected readonly savingSchedule = signal(false);
  protected readonly savingBlock = signal(false);

  protected readonly days = signal<WorkingScheduleDay[]>([]);
  protected readonly blocks = signal<TimeBlockItem[]>([]);
  protected readonly conflicts = signal<ConflictItem[]>([]);
  protected scheduleReason = '';

  protected readonly blockForm = this.fb.nonNullable.group({
    type: ['PERSONAL' as TimeBlockType, [Validators.required]],
    startDate: [todayBogota(), [Validators.required]],
    startTime: ['12:00', [Validators.required]],
    endDate: [todayBogota(), [Validators.required]],
    endTime: ['13:00', [Validators.required]],
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit(): void {
    if (this.auth.isAdmin()) {
      this.api.listBarbers().subscribe({
        next: (list) => {
          this.barbers.set(list);
          if (list[0]) {
            this.selectedBarberId.set(list[0].id);
            this.loadForCurrentTarget();
          } else {
            this.loading.set(false);
          }
        },
      });
    } else {
      this.loadForCurrentTarget();
    }
  }

  protected onSelectBarber(id: string): void {
    this.selectedBarberId.set(id);
    this.conflicts.set([]);
    this.loadForCurrentTarget();
  }

  private normalizeDays(rows: WorkingScheduleDay[]): WorkingScheduleDay[] {
    const byDay = new Map(rows.map((r) => [r.weekday, r]));
    return Array.from({ length: 7 }, (_, weekday) => {
      const existing = byDay.get(weekday);
      return existing
        ? { ...existing }
        : {
            weekday,
            isWorking: weekday !== 0,
            startTime: '08:00',
            endTime: '19:00',
            breakStart: null,
            breakEnd: null,
          };
    });
  }

  private loadForCurrentTarget(): void {
    this.loading.set(true);
    if (this.auth.isAdmin()) {
      const id = this.selectedBarberId();
      if (!id) return;
      this.api.getBarberSchedule(id).subscribe({
        next: (rows) => {
          this.days.set(this.normalizeDays(rows));
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
      this.api.getBarberBlocks(id).subscribe({ next: (b) => this.blocks.set(b) });
    } else {
      this.api.getMySchedule().subscribe({
        next: (rows) => {
          this.days.set(this.normalizeDays(rows));
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
      this.api.getMyBlocks().subscribe({ next: (b) => this.blocks.set(b) });
    }
  }

  protected saveSchedule(): void {
    this.savingSchedule.set(true);
    this.conflicts.set([]);
    const payload = this.days().map((d) => ({
      weekday: d.weekday,
      isWorking: d.isWorking,
      startTime: d.startTime.slice(0, 5),
      endTime: d.endTime.slice(0, 5),
      breakStart: d.breakStart ? d.breakStart.slice(0, 5) : null,
      breakEnd: d.breakEnd ? d.breakEnd.slice(0, 5) : null,
    }));
    const rsn = this.scheduleReason.trim() || undefined;
    const req$ = this.auth.isAdmin()
      ? this.api.updateBarberSchedule(this.selectedBarberId(), payload, rsn)
      : this.api.updateMySchedule(payload, rsn);

    req$.subscribe({
      next: (updated) => {
        this.savingSchedule.set(false);
        this.days.set(this.normalizeDays(updated));
        this.scheduleReason = '';
        this.toast.success('Jornada semanal actualizada.');
      },
      error: (err) => {
        this.savingSchedule.set(false);
        const parsed = extractApiError(err, 'No se pudo guardar la jornada.');
        this.toast.error(parsed.message);
        if (parsed.code === 'SCHEDULE_CONFLICT' && Array.isArray(parsed.details)) {
          this.conflicts.set(parsed.details as ConflictItem[]);
        }
      },
    });
  }

  protected createBlock(): void {
    if (this.blockForm.invalid) {
      this.blockForm.markAllAsTouched();
      this.toast.error('Completa las fechas, horas y el motivo del bloqueo.');
      return;
    }
    const raw = this.blockForm.getRawValue();
    this.savingBlock.set(true);
    this.conflicts.set([]);
    const payload = {
      type: raw.type,
      startsAt: bogotaLocalToIso(raw.startDate, raw.startTime.slice(0, 5)),
      endsAt: bogotaLocalToIso(raw.endDate, raw.endTime.slice(0, 5)),
      reason: raw.reason.trim(),
    };
    const req$ = this.auth.isAdmin()
      ? this.api.createBarberBlock(this.selectedBarberId(), payload)
      : this.api.createMyBlock(payload);

    req$.subscribe({
      next: () => {
        this.savingBlock.set(false);
        this.blockForm.patchValue({ reason: '' });
        this.toast.success('Bloqueo registrado.');
        this.loadForCurrentTarget();
      },
      error: (err) => {
        this.savingBlock.set(false);
        const parsed = extractApiError(err, 'No se pudo crear el bloqueo.');
        this.toast.error(parsed.message);
        if (parsed.code === 'BLOCK_CONFLICT' && Array.isArray(parsed.details)) {
          this.conflicts.set(parsed.details as ConflictItem[]);
        }
      },
    });
  }

  protected removeBlock(blockId: string): void {
    const req$ = this.auth.isAdmin()
      ? this.api.deleteBarberBlock(this.selectedBarberId(), blockId)
      : this.api.deleteMyBlock(blockId);
    req$.subscribe({
      next: () => {
        this.toast.success('Bloqueo eliminado.');
        this.loadForCurrentTarget();
      },
      error: (err) => this.toast.error(extractApiError(err, 'No se pudo eliminar el bloqueo.').message),
    });
  }
}
