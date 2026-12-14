import { Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import type {
  AgendaResponse,
  AppointmentItem,
  AppointmentStatus,
  BarberAdminItem,
  PublicServiceItem,
} from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDaysYmd,
  bogotaLocalToIso,
  extractApiError,
  formatLongDate,
  formatShortDate,
  formatTime,
  isoToBogotaDate,
  isoToBogotaHm24,
  todayBogota,
} from '../../core/utils/date.util';
import { BLOCK_TYPE_LABELS, StatusBadgeComponent } from '../../shared/status-badge.component';

@Component({
  selector: 'app-appointments',
  imports: [ReactiveFormsModule, StatusBadgeComponent],
  template: `
    <div class="space-y-6 animate-enter">
      <!-- Encabezado y acciones -->
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
            {{ auth.isAdmin() ? 'Control global de las 5 agendas' : 'Mi agenda personal' }}
          </span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">
            Citas y Calendario
          </h1>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          <div class="inline-flex rounded-xl border border-carbon-800 bg-carbon-900 p-1 text-xs">
            <button
              type="button"
              (click)="switchMode('calendar')"
              class="rounded-lg px-3 py-1.5 font-medium transition-colors"
              [class]="viewMode() === 'calendar' ? 'bg-copper-500 text-carbon-950 font-semibold' : 'text-ivory-200'"
            >
              Calendario de agendas
            </button>
            <button
              type="button"
              (click)="switchMode('table')"
              class="rounded-lg px-3 py-1.5 font-medium transition-colors"
              [class]="viewMode() === 'table' ? 'bg-copper-500 text-carbon-950 font-semibold' : 'text-ivory-200'"
            >
              Listado filtrable
            </button>
          </div>

          <button
            type="button"
            (click)="openCreateDialog()"
            class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2.5 text-sm"
          >
            + Nueva cita manual
          </button>
        </div>
      </div>

      <!-- VISTA 1: Calendario de Agendas (Multi-columna en Admin para ver las 5 agendas; semanal/diaria en Barbero) -->
      @if (viewMode() === 'calendar') {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5 sm:p-6 space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex items-center gap-2">
              <button
                type="button"
                (click)="shiftCalendarDay(-1)"
                class="rounded-lg border border-carbon-700 px-3 py-2 text-xs text-ivory-200 hover:border-copper-500/50"
              >
                ← Día anterior
              </button>
              <input
                type="date"
                aria-label="Fecha del calendario"
                [value]="calendarDate()"
                (change)="onCalendarDateChange($event)"
                class="min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100"
              />
              <button
                type="button"
                (click)="shiftCalendarDay(1)"
                class="rounded-lg border border-carbon-700 px-3 py-2 text-xs text-ivory-200 hover:border-copper-500/50"
              >
                Día siguiente →
              </button>
              <button
                type="button"
                (click)="goToday()"
                class="rounded-lg border border-copper-500/40 px-3 py-2 text-xs text-copper-300"
              >
                Hoy
              </button>
            </div>
            <p class="text-sm font-medium text-ivory-200 capitalize">
              {{ formatLongDate(calendarDate()) }}
            </p>
          </div>

          @if (loadingCalendar()) {
            <p class="text-sm text-ivory-400 py-8 text-center">Cargando agendas…</p>
          } @else if (auth.isAdmin()) {
            <!-- Vista de las 5 agendas simultáneas para el Administrador -->
            <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4">
              @for (col of adminColumns(); track col.barber.id) {
                <div class="rounded-xl border border-carbon-800 bg-carbon-950/80 p-3.5 flex flex-col gap-3">
                  <div class="border-b border-carbon-800 pb-2.5 flex items-center justify-between">
                    <h3 class="font-semibold text-sm text-ivory-100 truncate">{{ col.barber.displayName }}</h3>
                    <span class="text-[11px] text-copper-300">{{ col.agenda.appointments.length }} cita(s)</span>
                  </div>

                  @for (blk of col.agenda.blocks; track blk.id) {
                    <div class="rounded-lg border border-amber-500/30 bg-amber-950/25 p-2.5 text-xs">
                      <p class="font-semibold text-amber-200">{{ blockLabels[blk.type] }}</p>
                      <p class="text-amber-300/90">{{ formatTime(blk.startsAt) }} – {{ formatTime(blk.endsAt) }}</p>
                      @if (blk.reason) {
                        <p class="text-[11px] text-ivory-400 mt-0.5">{{ blk.reason }}</p>
                      }
                    </div>
                  }

                  @for (appt of col.agenda.appointments; track appt.id) {
                    <div class="rounded-lg border border-carbon-700 bg-carbon-900 p-3 text-xs space-y-1.5">
                      <div class="flex items-center justify-between gap-1">
                        <span class="font-semibold text-copper-300">
                          {{ formatTime(appt.startsAt) }} – {{ formatTime(appt.endsAt) }}
                        </span>
                        <app-status-badge [status]="appt.status" />
                      </div>
                      <p class="font-medium text-ivory-100">
                        {{ appt.client.firstName }} {{ appt.client.lastName }}
                      </p>
                      <p class="text-ivory-400">{{ appt.service.name }} · {{ appt.client.phone }}</p>
                      @if (appt.status === 'CONFIRMED') {
                        <div class="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            (click)="openRescheduleDialog(appt)"
                            class="rounded border border-carbon-700 hover:border-copper-400 px-2 py-1 text-[11px] text-ivory-200"
                          >
                            Mover
                          </button>
                          <button
                            type="button"
                            (click)="openCancelDialog(appt)"
                            class="rounded border border-rose-500/40 px-2 py-1 text-[11px] text-rose-200"
                          >
                            Cancelar
                          </button>
                          @if (hasStarted(appt)) {
                            <button
                              type="button"
                              (click)="markStatus(appt, 'COMPLETED')"
                              class="rounded border border-emerald-500/40 px-2 py-1 text-[11px] text-emerald-200"
                            >
                              Atendida
                            </button>
                          }
                        </div>
                      }
                    </div>
                  }

                  @if (col.agenda.appointments.length === 0 && col.agenda.blocks.length === 0) {
                    <p class="text-xs text-ivory-400 py-6 text-center">Agenda libre este día</p>
                  }
                </div>
              }
            </div>
          } @else if (barberAgenda(); as ag) {
            <!-- Agenda del barbero autenticado -->
            <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div class="lg:col-span-2 space-y-3">
                <h3 class="text-xs uppercase tracking-wider text-copper-400 font-semibold">
                  Mis citas del día ({{ ag.appointments.length }})
                </h3>
                @if (ag.appointments.length === 0) {
                  <p class="rounded-xl border border-carbon-800 bg-carbon-950/60 p-6 text-sm text-ivory-400">
                    No tienes citas registradas para este día.
                  </p>
                } @else {
                  @for (appt of ag.appointments; track appt.id) {
                    <div class="rounded-xl border border-carbon-800 bg-carbon-950 p-4 flex flex-wrap items-center justify-between gap-4">
                      <div class="space-y-1">
                        <div class="flex items-center gap-2.5">
                          <span class="font-semibold text-copper-300 text-sm">
                            {{ formatTime(appt.startsAt) }} – {{ formatTime(appt.endsAt) }}
                          </span>
                          <app-status-badge [status]="appt.status" />
                        </div>
                        <p class="font-semibold text-ivory-100">
                          {{ appt.client.firstName }} {{ appt.client.lastName }}
                          <span class="text-xs font-normal text-ivory-400">· {{ appt.client.phone }}</span>
                        </p>
                        <p class="text-xs text-ivory-400">{{ appt.service.name }} ({{ appt.durationSnapshot }} min)</p>
                      </div>

                      @if (appt.status === 'CONFIRMED') {
                        <div class="flex flex-wrap gap-2">
                          <button
                            type="button"
                            (click)="openRescheduleDialog(appt)"
                            class="rounded-lg border border-carbon-700 hover:border-copper-400 px-3 py-1.5 text-xs text-ivory-200"
                          >
                            Reprogramar
                          </button>
                          <button
                            type="button"
                            (click)="openCancelDialog(appt)"
                            class="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs text-rose-200"
                          >
                            Cancelar
                          </button>
                          @if (hasStarted(appt)) {
                            <button
                              type="button"
                              (click)="markStatus(appt, 'COMPLETED')"
                              class="rounded-lg border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-200"
                            >
                              Atendida
                            </button>
                            <button
                              type="button"
                              (click)="markStatus(appt, 'NO_SHOW')"
                              class="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs text-amber-200"
                            >
                              No asistió
                            </button>
                          }
                        </div>
                      }
                    </div>
                  }
                }
              </div>

              <div class="space-y-3">
                <h3 class="text-xs uppercase tracking-wider text-copper-400 font-semibold">
                  Bloqueos y descansos del día
                </h3>
                @if (ag.blocks.length === 0) {
                  <p class="rounded-xl border border-carbon-800 bg-carbon-950/60 p-4 text-xs text-ivory-400">
                    Sin bloqueos extraordinarios este día.
                  </p>
                } @else {
                  @for (blk of ag.blocks; track blk.id) {
                    <div class="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3.5 text-xs space-y-1">
                      <p class="font-semibold text-amber-200">{{ blockLabels[blk.type] }}</p>
                      <p class="text-amber-300">{{ formatTime(blk.startsAt) }} – {{ formatTime(blk.endsAt) }}</p>
                      @if (blk.reason) {
                        <p class="text-ivory-400">{{ blk.reason }}</p>
                      }
                    </div>
                  }
                }
              </div>
            </div>
          }
        </section>
      }

      <!-- VISTA 2: Tabla filtrable de citas -->
      @if (viewMode() === 'table') {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5 sm:p-6 space-y-5">
          <search>
            <form [formGroup]="filterForm" (ngSubmit)="loadTable()" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label for="flt-from" class="block text-xs text-ivory-400 mb-1">Desde</label>
                <input id="flt-from" type="date" formControlName="from" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100" />
              </div>
              <div>
                <label for="flt-to" class="block text-xs text-ivory-400 mb-1">Hasta</label>
                <input id="flt-to" type="date" formControlName="to" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100" />
              </div>
              @if (auth.isAdmin()) {
                <div>
                  <label for="flt-barber" class="block text-xs text-ivory-400 mb-1">Barbero</label>
                  <select id="flt-barber" formControlName="barberId" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                    <option value="">Todos</option>
                    @for (b of barbers(); track b.id) {
                      <option [value]="b.id">{{ b.displayName }}</option>
                    }
                  </select>
                </div>
              }
              <div>
                <label for="flt-status" class="block text-xs text-ivory-400 mb-1">Estado</label>
                <select id="flt-status" formControlName="status" class="w-full min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100">
                  <option value="">Todos</option>
                  <option value="CONFIRMED">Confirmadas</option>
                  <option value="COMPLETED">Atendidas</option>
                  <option value="CANCELLED">Canceladas</option>
                  <option value="NO_SHOW">No asistió</option>
                </select>
              </div>
              <button type="submit" class="min-h-10 rounded-lg bg-copper-500 text-carbon-950 font-semibold px-4 py-2 text-xs">
                Filtrar citas
              </button>
            </form>
          </search>

          @if (loadingTable()) {
            <p class="text-sm text-ivory-400 py-6">Consultando citas…</p>
          } @else if (tableItems().length === 0) {
            <p class="text-sm text-ivory-400 py-6">No se encontraron citas con esos filtros.</p>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left text-sm">
                <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
                  <tr>
                    <th class="py-3 pr-4">Fecha y horario</th>
                    <th class="py-3 pr-4">Cliente</th>
                    <th class="py-3 pr-4">Servicio</th>
                    @if (auth.isAdmin()) {
                      <th class="py-3 pr-4">Barbero</th>
                    }
                    <th class="py-3 pr-4">Estado</th>
                    <th class="py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-carbon-800/70">
                  @for (a of tableItems(); track a.id) {
                    <tr>
                      <td class="py-3 pr-4 whitespace-nowrap">
                        <span class="font-medium text-ivory-100">{{ formatShortDate(a.startsAt) }}</span>
                        <span class="block text-xs text-copper-300">{{ formatTime(a.startsAt) }} – {{ formatTime(a.endsAt) }}</span>
                      </td>
                      <td class="py-3 pr-4">
                        <span class="font-medium text-ivory-100">{{ a.client.firstName }} {{ a.client.lastName }}</span>
                        <span class="block text-xs text-ivory-400">{{ a.client.phone }}</span>
                      </td>
                      <td class="py-3 pr-4 text-ivory-200">{{ a.service.name }} ({{ a.durationSnapshot }} min)</td>
                      @if (auth.isAdmin()) {
                        <td class="py-3 pr-4 text-ivory-200">{{ a.barber?.displayName }}</td>
                      }
                      <td class="py-3 pr-4">
                        <app-status-badge [status]="a.status" />
                      </td>
                      <td class="py-3 text-right whitespace-nowrap space-x-1.5">
                        @if (a.status === 'CONFIRMED') {
                          <button type="button" (click)="openRescheduleDialog(a)" class="rounded-lg border border-carbon-700 hover:border-copper-400 px-2.5 py-1 text-xs text-ivory-200">
                            Reprogramar
                          </button>
                          <button type="button" (click)="openCancelDialog(a)" class="rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-200">
                            Cancelar
                          </button>
                          @if (hasStarted(a)) {
                            <button type="button" (click)="markStatus(a, 'COMPLETED')" class="rounded-lg border border-emerald-500/40 px-2.5 py-1 text-xs text-emerald-200">
                              Atendida
                            </button>
                            <button type="button" (click)="markStatus(a, 'NO_SHOW')" class="rounded-lg border border-amber-500/40 px-2.5 py-1 text-xs text-amber-200">
                              No asistió
                            </button>
                          }
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>
      }

      <!-- DIALOG 1: Crear cita manual -->
      <dialog
        #createDialog
        aria-labelledby="dlg-create-title"
        class="m-auto w-full max-w-lg rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl"
      >
        <h1 id="dlg-create-title" class="font-display text-xl">Registrar cita manual</h1>
        <form [formGroup]="createForm" (ngSubmit)="submitCreate()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="mc-fn" class="block text-xs text-ivory-200 mb-1">Nombre *</label>
              <input id="mc-fn" type="text" formControlName="firstName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="mc-ln" class="block text-xs text-ivory-200 mb-1">Apellido *</label>
              <input id="mc-ln" type="text" formControlName="lastName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="mc-ph" class="block text-xs text-ivory-200 mb-1">Celular (10 dígitos) *</label>
              <input id="mc-ph" type="tel" inputmode="numeric" formControlName="phone" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="mc-em" class="block text-xs text-ivory-200 mb-1">Correo *</label>
              <input id="mc-em" type="email" formControlName="email" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label for="mc-srv" class="block text-xs text-ivory-200 mb-1">Servicio *</label>
              <select id="mc-srv" formControlName="serviceId" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                @for (s of services(); track s.id) {
                  <option [value]="s.id">{{ s.name }} ({{ s.durationMinutes }}m)</option>
                }
              </select>
            </div>
            @if (auth.isAdmin()) {
              <div>
                <label for="mc-brb" class="block text-xs text-ivory-200 mb-1">Barbero *</label>
                <select id="mc-brb" formControlName="barberId" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                  @for (b of activeBarbers(); track b.id) {
                    <option [value]="b.id">{{ b.displayName }}</option>
                  }
                </select>
              </div>
            }
            <div>
              <label for="mc-dt" class="block text-xs text-ivory-200 mb-1">Fecha *</label>
              <input id="mc-dt" type="date" formControlName="date" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="mc-tm" class="block text-xs text-ivory-200 mb-1">Hora (rejilla 30 min) *</label>
              <select id="mc-tm" formControlName="time" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                @for (hm of timeGrid; track hm) {
                  <option [value]="hm">{{ hm }}</option>
                }
              </select>
            </div>
          </div>

          <div class="flex items-start gap-2.5 pt-1">
            <input id="mc-pol" type="checkbox" formControlName="acceptDataPolicy" class="mt-1 h-4 w-4 accent-copper-500" />
            <label for="mc-pol" class="text-xs text-ivory-400">
              Confirmo que el titular autorizó el tratamiento de sus datos personales (Ley 1581 de 2012).
            </label>
          </div>

          <div class="flex justify-end gap-2.5 pt-3">
            <button type="button" (click)="createDialog.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">
              Cerrar
            </button>
            <button type="submit" [disabled]="busyAction()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">
              {{ busyAction() ? 'Guardando…' : 'Agendar cita' }}
            </button>
          </div>
        </form>
      </dialog>

      <!-- DIALOG 2: Reprogramar cita -->
      <dialog
        #rescheduleDialog
        aria-labelledby="dlg-resched-title"
        class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl"
      >
        <h1 id="dlg-resched-title" class="font-display text-xl">Reprogramar cita</h1>
        @if (activeTarget(); as t) {
          <p class="text-xs text-ivory-400 mt-1">
            {{ t.client.firstName }} {{ t.client.lastName }} · {{ t.service.name }}
          </p>
        }
        <form [formGroup]="rescheduleForm" (ngSubmit)="submitReschedule()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="rs-dt" class="block text-xs text-ivory-200 mb-1">Nueva fecha *</label>
              <input id="rs-dt" type="date" formControlName="date" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="rs-tm" class="block text-xs text-ivory-200 mb-1">Nueva hora *</label>
              <select id="rs-tm" formControlName="time" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                @for (hm of timeGrid; track hm) {
                  <option [value]="hm">{{ hm }}</option>
                }
              </select>
            </div>
          </div>

          @if (auth.isAdmin()) {
            <div>
              <label for="rs-brb" class="block text-xs text-ivory-200 mb-1">Barbero asignado</label>
              <select id="rs-brb" formControlName="barberId" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2">
                @for (b of activeBarbers(); track b.id) {
                  <option [value]="b.id">{{ b.displayName }}</option>
                }
              </select>
            </div>
          }

          <div>
            <label for="rs-rsn" class="block text-xs text-ivory-200 mb-1">Motivo del cambio (auditoría obligatoria) *</label>
            <textarea id="rs-rsn" rows="2" formControlName="reason" required class="w-full rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2"></textarea>
          </div>

          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="rescheduleDialog.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">
              Cancelar
            </button>
            <button type="submit" [disabled]="busyAction()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">
              Guardar cambio
            </button>
          </div>
        </form>
      </dialog>

      <!-- DIALOG 3: Cancelar cita con motivo obligatorio -->
      <dialog
        #cancelDialog
        aria-labelledby="dlg-cancel-title"
        class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl"
      >
        <h1 id="dlg-cancel-title" class="font-display text-xl">Cancelar cita</h1>
        @if (activeTarget(); as t) {
          <p class="text-xs text-ivory-400 mt-1">
            Cliente: {{ t.client.firstName }} {{ t.client.lastName }} · {{ formatShortDate(t.startsAt) }} {{ formatTime(t.startsAt) }}
          </p>
        }
        <form [formGroup]="cancelForm" (ngSubmit)="submitCancel()" class="mt-4 space-y-4 text-sm" novalidate>
          <div>
            <label for="cn-rsn" class="block text-xs text-ivory-200 mb-1">
              Motivo obligatorio de cancelación (queda en auditoría) *
            </label>
            <textarea id="cn-rsn" rows="3" formControlName="reason" required class="w-full rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2"></textarea>
          </div>
          <div class="flex justify-end gap-2.5">
            <button type="button" autofocus (click)="cancelDialog.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">
              Volver
            </button>
            <button type="submit" [disabled]="busyAction()" class="min-h-10 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold px-5 py-2 text-xs">
              Confirmar cancelación
            </button>
          </div>
        </form>
      </dialog>
    </div>
  `,
})
export class AppointmentsComponent implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  @ViewChild('createDialog') private createDialogRef?: ElementRef<HTMLDialogElement>;
  @ViewChild('rescheduleDialog') private rescheduleDialogRef?: ElementRef<HTMLDialogElement>;
  @ViewChild('cancelDialog') private cancelDialogRef?: ElementRef<HTMLDialogElement>;

  protected readonly formatLongDate = formatLongDate;
  protected readonly formatShortDate = formatShortDate;
  protected readonly formatTime = formatTime;
  protected readonly blockLabels = BLOCK_TYPE_LABELS;

  protected readonly timeGrid = Array.from({ length: 22 }, (_, i) => {
    const mins = 8 * 60 + i * 30;
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  });

  protected readonly viewMode = signal<'calendar' | 'table'>('calendar');
  protected readonly calendarDate = signal(todayBogota());
  protected readonly loadingCalendar = signal(true);
  protected readonly loadingTable = signal(false);
  protected readonly busyAction = signal(false);

  protected readonly barbers = signal<BarberAdminItem[]>([]);
  protected readonly activeBarbers = computed(() => this.barbers().filter((b) => b.isActive));
  protected readonly services = signal<PublicServiceItem[]>([]);

  protected readonly adminColumns = signal<{ barber: BarberAdminItem; agenda: AgendaResponse }[]>([]);
  protected readonly barberAgenda = signal<AgendaResponse | null>(null);
  protected readonly tableItems = signal<AppointmentItem[]>([]);
  protected readonly activeTarget = signal<AppointmentItem | null>(null);

  protected readonly filterForm = this.fb.nonNullable.group({
    from: [todayBogota()],
    to: [addDaysYmd(todayBogota(), 14)],
    barberId: [''],
    status: [''],
  });

  protected readonly createForm = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.minLength(2)]],
    lastName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    serviceId: ['', [Validators.required]],
    barberId: [''],
    date: [todayBogota(), [Validators.required]],
    time: ['09:00', [Validators.required]],
    acceptDataPolicy: [true, [Validators.requiredTrue]],
  });

  protected readonly rescheduleForm = this.fb.nonNullable.group({
    date: [todayBogota(), [Validators.required]],
    time: ['09:00', [Validators.required]],
    barberId: [''],
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  protected readonly cancelForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit(): void {
    this.api.getPublicServices().subscribe({
      next: (s) => {
        this.services.set(s);
        if (s[0]) this.createForm.controls.serviceId.setValue(s[0].id);
      },
    });

    if (this.auth.isAdmin()) {
      this.api.listBarbers().subscribe({
        next: (list) => {
          this.barbers.set(list);
          const firstActive = list.find((b) => b.isActive);
          if (firstActive) this.createForm.controls.barberId.setValue(firstActive.id);
          this.loadCalendar();
        },
        error: () => this.loadingCalendar.set(false),
      });
    } else {
      this.loadCalendar();
    }
  }

  protected hasStarted(a: AppointmentItem): boolean {
    return new Date(a.startsAt).getTime() <= Date.now();
  }

  protected switchMode(mode: 'calendar' | 'table'): void {
    this.viewMode.set(mode);
    if (mode === 'calendar') this.loadCalendar();
    else this.loadTable();
  }

  protected shiftCalendarDay(delta: number): void {
    this.calendarDate.set(addDaysYmd(this.calendarDate(), delta));
    this.loadCalendar();
  }

  protected goToday(): void {
    this.calendarDate.set(todayBogota());
    this.loadCalendar();
  }

  protected onCalendarDateChange(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.calendarDate.set(val);
      this.loadCalendar();
    }
  }

  protected loadCalendar(): void {
    const d = this.calendarDate();
    this.loadingCalendar.set(true);
    if (this.auth.isAdmin()) {
      const active = this.activeBarbers();
      if (active.length === 0) {
        this.adminColumns.set([]);
        this.loadingCalendar.set(false);
        return;
      }
      forkJoin(active.map((b) => this.api.getBarberAgenda(b.id, d, d))).subscribe({
        next: (agendas) => {
          this.adminColumns.set(active.map((barber, idx) => ({ barber, agenda: agendas[idx] })));
          this.loadingCalendar.set(false);
        },
        error: (err) => {
          this.loadingCalendar.set(false);
          this.toast.error(extractApiError(err, 'No se pudieron cargar las agendas.').message);
        },
      });
    } else {
      this.api.getMyAgenda(d, d).subscribe({
        next: (ag) => {
          this.barberAgenda.set(ag);
          this.loadingCalendar.set(false);
        },
        error: (err) => {
          this.loadingCalendar.set(false);
          this.toast.error(extractApiError(err, 'No se pudo cargar tu agenda.').message);
        },
      });
    }
  }

  protected loadTable(): void {
    this.loadingTable.set(true);
    const f = this.filterForm.getRawValue();
    this.api
      .listAppointments({
        from: f.from || undefined,
        to: f.to || undefined,
        barberId: f.barberId || undefined,
        status: (f.status as AppointmentStatus) || undefined,
        pageSize: 100,
      })
      .subscribe({
        next: (res) => {
          this.tableItems.set(res.items);
          this.loadingTable.set(false);
        },
        error: (err) => {
          this.loadingTable.set(false);
          this.toast.error(extractApiError(err, 'No se pudo cargar el listado de citas.').message);
        },
      });
  }

  private refreshCurrentView(): void {
    if (this.viewMode() === 'calendar') this.loadCalendar();
    else this.loadTable();
  }

  protected openCreateDialog(): void {
    this.createForm.patchValue({ date: this.calendarDate() });
    this.createDialogRef?.nativeElement.showModal();
  }

  protected submitCreate(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.toast.error('Completa todos los datos obligatorios de la cita.');
      return;
    }
    const raw = this.createForm.getRawValue();
    this.busyAction.set(true);
    this.api
      .createStaffAppointment({
        client: {
          firstName: raw.firstName.trim(),
          lastName: raw.lastName.trim(),
          phone: raw.phone.trim(),
          email: raw.email.trim(),
        },
        acceptDataPolicy: true,
        serviceId: raw.serviceId,
        ...(this.auth.isAdmin() ? { barberId: raw.barberId } : {}),
        startsAt: bogotaLocalToIso(raw.date, raw.time),
      })
      .subscribe({
        next: () => {
          this.busyAction.set(false);
          this.createDialogRef?.nativeElement.close();
          this.toast.success('Cita agendada correctamente.');
          this.refreshCurrentView();
        },
        error: (err) => {
          this.busyAction.set(false);
          this.toast.error(extractApiError(err, 'No se pudo crear la cita.').message);
        },
      });
  }

  protected openRescheduleDialog(appt: AppointmentItem): void {
    this.activeTarget.set(appt);
    this.rescheduleForm.reset({
      date: isoToBogotaDate(appt.startsAt),
      time: isoToBogotaHm24(appt.startsAt),
      barberId: appt.barberId,
      reason: '',
    });
    this.rescheduleDialogRef?.nativeElement.showModal();
  }

  protected submitReschedule(): void {
    const target = this.activeTarget();
    if (!target || this.rescheduleForm.invalid) {
      this.rescheduleForm.markAllAsTouched();
      this.toast.error('Indica la nueva fecha, hora y el motivo obligatorio.');
      return;
    }
    const raw = this.rescheduleForm.getRawValue();
    this.busyAction.set(true);
    this.api
      .rescheduleAppointment(target.id, {
        startsAt: bogotaLocalToIso(raw.date, raw.time),
        ...(this.auth.isAdmin() && raw.barberId ? { barberId: raw.barberId } : {}),
        reason: raw.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.busyAction.set(false);
          this.rescheduleDialogRef?.nativeElement.close();
          this.toast.success('Cita reprogramada.');
          this.refreshCurrentView();
        },
        error: (err) => {
          this.busyAction.set(false);
          this.toast.error(extractApiError(err, 'No se pudo reprogramar la cita.').message);
        },
      });
  }

  protected openCancelDialog(appt: AppointmentItem): void {
    this.activeTarget.set(appt);
    this.cancelForm.reset({ reason: '' });
    this.cancelDialogRef?.nativeElement.showModal();
  }

  protected submitCancel(): void {
    const target = this.activeTarget();
    if (!target || this.cancelForm.invalid) {
      this.cancelForm.markAllAsTouched();
      this.toast.error('Debes escribir un motivo de al menos 3 caracteres.');
      return;
    }
    this.busyAction.set(true);
    this.api.cancelAppointment(target.id, this.cancelForm.controls.reason.value.trim()).subscribe({
      next: () => {
        this.busyAction.set(false);
        this.cancelDialogRef?.nativeElement.close();
        this.toast.success('Cita cancelada y registrada en auditoría.');
        this.refreshCurrentView();
      },
      error: (err) => {
        this.busyAction.set(false);
        this.toast.error(extractApiError(err, 'No se pudo cancelar la cita.').message);
      },
    });
  }

  protected markStatus(appt: AppointmentItem, status: 'COMPLETED' | 'NO_SHOW'): void {
    this.api.changeAppointmentStatus(appt.id, status).subscribe({
      next: () => {
        this.toast.success(status === 'COMPLETED' ? 'Cita marcada como atendida.' : 'Marcada como inasistencia.');
        this.refreshCurrentView();
      },
      error: (err) => {
        this.toast.error(extractApiError(err, 'No se pudo cambiar el estado.').message);
      },
    });
  }
}
