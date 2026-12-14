import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import type {
  AvailabilitySlot,
  BarberAvailabilityItem,
  PublicServiceItem,
  PublicSettings,
} from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import {
  addDaysYmd,
  extractApiError,
  formatCop,
  formatLongDate,
  formatShortDate,
  todayBogota,
} from '../../core/utils/date.util';

@Component({
  selector: 'app-public-booking',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-8 animate-enter">
      <!-- Encabezado editorial -->
      <section class="rounded-2xl border border-carbon-800 bg-gradient-to-br from-carbon-900 via-carbon-900 to-carbon-850 p-6 sm:p-8 shadow-xl">
        <span class="text-xs uppercase tracking-[0.22em] text-copper-400 font-semibold">
          Reserva sin crear cuenta
        </span>
        <h1 class="mt-2 font-display text-2xl sm:text-4xl text-ivory-100">
          Agenda tu cita con tu barbero de confianza
        </h1>
        <p class="mt-2 text-sm text-ivory-400 max-w-2xl">
          Completa tus datos, elige el servicio, la fecha y escoge libremente al barbero y el horario que prefieras.
        </p>

        <!-- Indicador accesible de progreso -->
        <nav aria-label="Progreso de la reserva" class="mt-6">
          <ol class="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <li
              class="rounded-xl border px-3 py-2.5 font-medium"
              [class]="
                step() === 1
                  ? 'border-copper-500 bg-copper-500/15 text-copper-300'
                  : clientStepValid()
                    ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                    : 'border-carbon-800 bg-carbon-950/50 text-ivory-400'
              "
              [attr.aria-current]="step() === 1 ? 'step' : null"
            >
              1. Tus datos
            </li>
            <li
              class="rounded-xl border px-3 py-2.5 font-medium"
              [class]="
                step() === 2
                  ? 'border-copper-500 bg-copper-500/15 text-copper-300'
                  : selectedServiceId()
                    ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                    : 'border-carbon-800 bg-carbon-950/50 text-ivory-400'
              "
              [attr.aria-current]="step() === 2 ? 'step' : null"
            >
              2. Servicio y fecha
            </li>
            <li
              class="rounded-xl border px-3 py-2.5 font-medium"
              [class]="
                step() === 3
                  ? 'border-copper-500 bg-copper-500/15 text-copper-300'
                  : selectedSlot()
                    ? 'border-emerald-500/35 bg-emerald-950/30 text-emerald-200'
                    : 'border-carbon-800 bg-carbon-950/50 text-ivory-400'
              "
              [attr.aria-current]="step() === 3 ? 'step' : null"
            >
              3. Barbero y horario
            </li>
            <li
              class="rounded-xl border px-3 py-2.5 font-medium"
              [class]="
                step() === 4
                  ? 'border-copper-500 bg-copper-500/15 text-copper-300'
                  : 'border-carbon-800 bg-carbon-950/50 text-ivory-400'
              "
              [attr.aria-current]="step() === 4 ? 'step' : null"
            >
              4. Confirmación
            </li>
          </ol>
        </nav>
      </section>

      <!-- PASO 1: Datos del cliente -->
      @if (step() === 1) {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 sm:p-8 animate-enter">
          <h2 class="font-display text-xl text-ivory-100">1. Registra tus datos de contacto</h2>
          <p class="mt-1 text-xs text-ivory-400">
            Usaremos estos datos únicamente para gestionar tu reserva y enviarte recordatorios de tu cita.
          </p>

          <form [formGroup]="clientForm" (ngSubmit)="nextFromStep1()" class="mt-6 space-y-5" novalidate>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div>
                <label for="bk-firstName" class="block text-sm font-medium text-ivory-200 mb-1.5">
                  Nombre <span class="text-copper-400" aria-hidden="true">*</span>
                </label>
                <input
                  id="bk-firstName"
                  name="firstName"
                  type="text"
                  formControlName="firstName"
                  autocomplete="given-name"
                  enterkeyhint="next"
                  required
                  [attr.aria-invalid]="isInvalid('firstName')"
                  class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
                />
                @if (isInvalid('firstName')) {
                  <p class="mt-1 text-xs text-rose-300">Ingresa tu nombre (mínimo 2 letras).</p>
                }
              </div>

              <div>
                <label for="bk-lastName" class="block text-sm font-medium text-ivory-200 mb-1.5">
                  Apellido <span class="text-copper-400" aria-hidden="true">*</span>
                </label>
                <input
                  id="bk-lastName"
                  name="lastName"
                  type="text"
                  formControlName="lastName"
                  autocomplete="family-name"
                  enterkeyhint="next"
                  required
                  [attr.aria-invalid]="isInvalid('lastName')"
                  class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
                />
                @if (isInvalid('lastName')) {
                  <p class="mt-1 text-xs text-rose-300">Ingresa tu apellido (mínimo 2 letras).</p>
                }
              </div>

              <div>
                <label for="bk-phone" class="block text-sm font-medium text-ivory-200 mb-1.5">
                  Teléfono celular (WhatsApp) <span class="text-copper-400" aria-hidden="true">*</span>
                </label>
                <input
                  id="bk-phone"
                  name="phone"
                  type="tel"
                  inputmode="numeric"
                  formControlName="phone"
                  autocomplete="tel-national"
                  enterkeyhint="next"
                  required
                  aria-describedby="bk-phone-hint"
                  [attr.aria-invalid]="isInvalid('phone')"
                  class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
                />
                <span id="bk-phone-hint" class="mt-1 block text-xs text-ivory-400">
                  Celular colombiano de 10 dígitos (ej. 3001234567).
                </span>
                @if (isInvalid('phone')) {
                  <p class="mt-1 text-xs text-rose-300">Ingresa un número celular colombiano válido que inicie en 3.</p>
                }
              </div>

              <div>
                <label for="bk-email" class="block text-sm font-medium text-ivory-200 mb-1.5">
                  Correo electrónico <span class="text-copper-400" aria-hidden="true">*</span>
                </label>
                <input
                  id="bk-email"
                  name="email"
                  type="email"
                  formControlName="email"
                  autocomplete="email"
                  autocapitalize="none"
                  autocorrect="off"
                  spellcheck="false"
                  enterkeyhint="done"
                  required
                  [attr.aria-invalid]="isInvalid('email')"
                  class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
                />
                @if (isInvalid('email')) {
                  <p class="mt-1 text-xs text-rose-300">Ingresa un correo electrónico válido.</p>
                }
              </div>
            </div>

            <div class="rounded-xl border border-carbon-800 bg-carbon-950/70 p-4">
              <div class="flex items-start gap-3">
                <input
                  id="bk-consent"
                  name="acceptDataPolicy"
                  type="checkbox"
                  formControlName="acceptDataPolicy"
                  required
                  class="mt-1 h-5 w-5 rounded accent-copper-500"
                />
                <label for="bk-consent" class="text-xs text-ivory-200 leading-relaxed cursor-pointer">
                  Autorizo de manera previa, expresa e informada el tratamiento de mis datos personales para agendar mi cita
                  y enviarme confirmaciones o recordatorios, conforme a la <strong>Ley 1581 de 2012</strong> (Colombia).
                </label>
              </div>
              @if (isInvalid('acceptDataPolicy')) {
                <p class="mt-2 text-xs text-rose-300">Debes autorizar el tratamiento de datos personales para continuar.</p>
              }
            </div>

            <div class="flex justify-end">
              <button
                type="submit"
                class="min-h-12 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-6 py-3 text-sm transition-colors"
              >
                Continuar a servicio y fecha →
              </button>
            </div>
          </form>
        </section>
      }

      <!-- PASO 2: Servicio y fecha -->
      @if (step() === 2) {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 sm:p-8 space-y-6 animate-enter">
          <div>
            <h2 class="font-display text-xl text-ivory-100">2. Selecciona el servicio y la fecha</h2>
            <p class="mt-1 text-xs text-ivory-400">
              Horario de atención del local: {{ settings()?.openTime ?? '08:00' }} a {{ settings()?.closeTime ?? '19:00' }}.
            </p>
          </div>

          @if (loadingCatalog()) {
            <p class="text-sm text-ivory-400 py-6">Cargando servicios disponibles…</p>
          } @else {
            <fieldset class="space-y-3">
              <legend class="text-sm font-medium text-ivory-200 mb-2">Servicio deseado</legend>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                @for (srv of services(); track srv.id) {
                  <label
                    [for]="'srv-' + srv.id"
                    class="cursor-pointer rounded-xl border p-4 transition-all flex items-start gap-3.5"
                    [class]="
                      selectedServiceId() === srv.id
                        ? 'border-copper-400 bg-copper-500/12 shadow-lg'
                        : 'border-carbon-800 bg-carbon-950/60 hover:border-carbon-700'
                    "
                  >
                    <input
                      [id]="'srv-' + srv.id"
                      type="radio"
                      name="serviceId"
                      [value]="srv.id"
                      [checked]="selectedServiceId() === srv.id"
                      (change)="selectService(srv.id)"
                      class="mt-1 h-4 w-4 accent-copper-500"
                    />
                    <div class="flex-1">
                      <span class="font-semibold text-ivory-100 block">{{ srv.name }}</span>
                      <span class="text-xs text-copper-300 mt-1 inline-block">
                        Duración: {{ srv.durationMinutes }} minutos
                      </span>
                      @if (srv.price !== null) {
                        <span class="block text-sm font-medium text-ivory-200 mt-1">
                          {{ formatCop(srv.price) }}
                        </span>
                      }
                    </div>
                  </label>
                }
              </div>
            </fieldset>

            <div class="max-w-xs">
              <label for="bk-date" class="block text-sm font-medium text-ivory-200 mb-1.5">
                Fecha de la cita
              </label>
              <input
                id="bk-date"
                name="bookingDate"
                type="date"
                [min]="minDate"
                [max]="maxDate()"
                [value]="selectedDate()"
                (change)="onDateInput($event)"
                class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
              />
              <p class="mt-1 text-xs text-ivory-400 capitalize">{{ formatLongDate(selectedDate()) }}</p>
            </div>
          }

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              (click)="step.set(1)"
              class="min-h-12 rounded-xl border border-carbon-700 hover:border-copper-500/50 px-5 py-2.5 text-sm text-ivory-200"
            >
              ← Volver a mis datos
            </button>
            <button
              type="button"
              (click)="goToStep3()"
              class="min-h-12 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-6 py-3 text-sm transition-colors"
            >
              Ver los barberos y horarios →
            </button>
          </div>
        </section>
      }

      <!-- PASO 3: Visualizar los barberos, escoger barbero y consultar/seleccionar horario -->
      @if (step() === 3) {
        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 sm:p-8 space-y-6 animate-enter">
          <div class="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 class="font-display text-xl text-ivory-100">3. Escoge tu barbero y horario</h2>
              <p class="mt-1 text-xs text-ivory-400">
                {{ selectedService()?.name }} ({{ selectedService()?.durationMinutes }} min) ·
                <span class="capitalize text-ivory-200">{{ formatLongDate(selectedDate()) }}</span>
              </p>
            </div>

            <div class="flex items-center gap-2">
              <label for="bk-date-inline" class="text-xs text-ivory-400">Cambiar día:</label>
              <input
                id="bk-date-inline"
                name="inlineDate"
                type="date"
                [min]="minDate"
                [max]="maxDate()"
                [value]="selectedDate()"
                (change)="onDateInputAndReload($event)"
                class="min-h-10 rounded-lg border border-carbon-700 bg-carbon-950 px-3 py-1.5 text-xs text-ivory-100"
              />
            </div>
          </div>

          @if (loadingAvailability()) {
            <div class="py-10 text-center text-sm text-ivory-400">
              Consultando disponibilidad real de los barberos…
            </div>
          } @else if (barbersAvailability().length === 0) {
            <div class="rounded-xl border border-amber-500/30 bg-amber-950/20 p-5 text-sm text-amber-200">
              No hay barberos activos configurados en este momento. Comunícate con la barbería.
            </div>
          } @else {
            <!-- Tarjetas de los barberos (siempre visibles todos para libre elección) -->
            <div>
              <p class="text-xs uppercase tracking-wider text-copper-400 font-semibold mb-3">
                Selecciona tu barbero ({{ barbersAvailability().length }} disponibles en el equipo)
              </p>
              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                @for (b of barbersAvailability(); track b.barberId) {
                  <button
                    type="button"
                    (click)="chooseBarber(b.barberId)"
                    [attr.aria-pressed]="selectedBarberId() === b.barberId"
                    class="text-left rounded-xl border p-4 transition-all flex items-center gap-3.5"
                    [class]="
                      selectedBarberId() === b.barberId
                        ? 'border-copper-400 bg-copper-500/15 shadow-lg'
                        : 'border-carbon-800 bg-carbon-950/70 hover:border-carbon-700'
                    "
                  >
                    <div
                      class="h-12 w-12 shrink-0 rounded-full bg-carbon-800 border border-copper-500/40 flex items-center justify-center font-display text-lg text-copper-300"
                      aria-hidden="true"
                    >
                      {{ b.displayName.slice(0, 1).toUpperCase() }}
                    </div>
                    <div class="min-w-0 flex-1">
                      <p class="font-semibold text-ivory-100 truncate">{{ b.displayName }}</p>
                      @if (b.slots.length > 0) {
                        <p class="text-xs text-emerald-300 mt-0.5">
                          {{ b.slots.length }} horario(s) libre(s)
                        </p>
                      } @else {
                        <p class="text-xs text-amber-300 mt-0.5">Sin cupos este día</p>
                        @if (b.nextAvailableDate) {
                          <p class="text-[11px] text-ivory-400">
                            Próximo cupo: {{ formatShortDate(b.nextAvailableDate) }}
                          </p>
                        }
                      }
                    </div>
                  </button>
                }
              </div>
            </div>

            <!-- Horarios del barbero elegido -->
            @if (chosenBarber(); as barber) {
              <div class="rounded-xl border border-carbon-800 bg-carbon-950/80 p-5 space-y-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <h3 class="font-semibold text-ivory-100">
                    Horarios disponibles con <span class="text-copper-300">{{ barber.displayName }}</span>
                  </h3>
                  <span class="text-xs text-ivory-400">Hora local Colombia</span>
                </div>

                @if (barber.slots.length > 0) {
                  <div class="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2.5">
                    @for (slot of barber.slots; track slot.startsAt) {
                      <button
                        type="button"
                        (click)="selectedSlot.set(slot)"
                        [attr.aria-pressed]="selectedSlot()?.startsAt === slot.startsAt"
                        class="min-h-11 rounded-xl border px-3 py-2.5 text-sm font-medium transition-all"
                        [class]="
                          selectedSlot()?.startsAt === slot.startsAt
                            ? 'border-copper-400 bg-copper-500 text-carbon-950 font-semibold shadow-md'
                            : 'border-carbon-700 bg-carbon-900 text-ivory-100 hover:border-copper-500/60'
                        "
                      >
                        {{ slot.label }}
                      </button>
                    }
                  </div>
                } @else {
                  <!-- Alternativas cuando no hay disponibilidad (sin asignación automática) -->
                  <div class="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-3">
                    <p class="text-sm text-amber-200 font-medium">
                      {{ barber.displayName }} no tiene horarios disponibles para el {{ formatShortDate(selectedDate()) }}.
                    </p>
                    <div class="flex flex-wrap gap-2.5">
                      @if (barber.nextAvailableDate) {
                        <button
                          type="button"
                          (click)="jumpToDate(barber.nextAvailableDate!)"
                          class="rounded-lg bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2 text-xs"
                        >
                          Ver horarios de {{ barber.displayName }} el {{ formatShortDate(barber.nextAvailableDate) }}
                        </button>
                      }
                      @for (alt of otherBarbersWithSlots(); track alt.barberId) {
                        <button
                          type="button"
                          (click)="chooseBarber(alt.barberId)"
                          class="rounded-lg border border-carbon-700 hover:border-copper-400 bg-carbon-900 px-3.5 py-2 text-xs text-ivory-100"
                        >
                          Elegir a {{ alt.displayName }} ({{ alt.slots.length }} cupos hoy)
                        </button>
                      }
                    </div>
                  </div>
                }
              </div>
            } @else {
              <p class="text-sm text-ivory-400 text-center py-4">
                Haz clic en el barbero de tu preferencia para consultar sus horarios disponibles.
              </p>
            }
          }

          <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              (click)="step.set(2)"
              class="min-h-12 rounded-xl border border-carbon-700 hover:border-copper-500/50 px-5 py-2.5 text-sm text-ivory-200"
            >
              ← Cambiar servicio
            </button>
            <button
              type="button"
              (click)="goToStep4()"
              class="min-h-12 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-6 py-3 text-sm transition-colors"
            >
              Revisar y confirmar →
            </button>
          </div>
        </section>
      }

      <!-- PASO 4: Resumen final y confirmación -->
      @if (step() === 4) {
        <section class="rounded-2xl border border-copper-500/40 bg-carbon-900 p-6 sm:p-8 space-y-6 animate-enter">
          <div>
            <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">Paso final</span>
            <h2 class="font-display text-2xl text-ivory-100 mt-1">4. Confirma tu reserva</h2>
            <p class="text-xs text-ivory-400 mt-1">
              Verifica que todos los detalles sean correctos. Al confirmar se bloqueará tu horario de forma exclusiva.
            </p>
          </div>

          <dl class="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl border border-carbon-800 bg-carbon-950 p-5 text-sm">
            <div>
              <dt class="text-xs text-ivory-400">Cliente</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5">
                {{ clientForm.controls.firstName.value }} {{ clientForm.controls.lastName.value }}
              </dd>
              <dd class="text-xs text-ivory-400">{{ clientForm.controls.phone.value }} · {{ clientForm.controls.email.value }}</dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Barbero elegido</dt>
              <dd class="font-semibold text-copper-300 mt-0.5">{{ chosenBarber()?.displayName }}</dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Servicio</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5">
                {{ selectedService()?.name }} ({{ selectedService()?.durationMinutes }} minutos)
              </dd>
            </div>
            <div>
              <dt class="text-xs text-ivory-400">Fecha y hora</dt>
              <dd class="font-semibold text-ivory-100 mt-0.5 capitalize">
                {{ formatLongDate(selectedDate()) }} · {{ selectedSlot()?.label }}
              </dd>
            </div>
          </dl>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              [disabled]="submitting()"
              (click)="step.set(3)"
              class="min-h-12 rounded-xl border border-carbon-700 hover:border-copper-500/50 px-5 py-2.5 text-sm text-ivory-200 disabled:opacity-50"
            >
              ← Cambiar horario o barbero
            </button>
            <button
              type="button"
              [disabled]="submitting()"
              (click)="confirmBooking()"
              class="min-h-12 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-7 py-3 text-sm shadow-lg transition-colors disabled:opacity-60"
            >
              {{ submitting() ? 'Confirmando reserva…' : 'Confirmar cita ahora' }}
            </button>
          </div>
        </section>
      }
    </div>
  `,
})
export class PublicBookingComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly api = inject(ApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly formatCop = formatCop;
  protected readonly formatLongDate = formatLongDate;
  protected readonly formatShortDate = formatShortDate;

  protected readonly minDate = todayBogota();
  protected readonly step = signal<1 | 2 | 3 | 4>(1);
  protected readonly settings = signal<PublicSettings | null>(null);
  protected readonly services = signal<PublicServiceItem[]>([]);
  protected readonly loadingCatalog = signal(true);

  protected readonly selectedServiceId = signal<string>('');
  protected readonly selectedDate = signal<string>(todayBogota());

  protected readonly loadingAvailability = signal(false);
  protected readonly barbersAvailability = signal<BarberAvailabilityItem[]>([]);
  protected readonly selectedBarberId = signal<string | null>(null);
  protected readonly selectedSlot = signal<AvailabilitySlot | null>(null);
  protected readonly submitting = signal(false);

  protected readonly maxDate = computed(() =>
    addDaysYmd(this.minDate, this.settings()?.maxAdvanceDays ?? 60),
  );

  protected readonly selectedService = computed(() =>
    this.services().find((s) => s.id === this.selectedServiceId()) ?? null,
  );

  protected readonly chosenBarber = computed(() =>
    this.barbersAvailability().find((b) => b.barberId === this.selectedBarberId()) ?? null,
  );

  protected readonly otherBarbersWithSlots = computed(() =>
    this.barbersAvailability().filter(
      (b) => b.barberId !== this.selectedBarberId() && b.slots.length > 0,
    ),
  );

  protected readonly clientForm = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    lastName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    phone: ['', [Validators.required, Validators.pattern(/^(\+?57)?3\d{9}$/)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
    acceptDataPolicy: [false, [Validators.requiredTrue]],
  });

  protected clientStepValid(): boolean {
    return this.clientForm.valid;
  }

  ngOnInit(): void {
    this.api.getPublicSettings().subscribe({
      next: (s) => this.settings.set(s),
    });
    this.api.getPublicServices().subscribe({
      next: (list) => {
        this.services.set(list);
        if (list.length > 0) this.selectedServiceId.set(list[0].id);
        this.loadingCatalog.set(false);
      },
      error: () => {
        this.loadingCatalog.set(false);
        this.toast.error('No se pudieron cargar los servicios disponibles.');
      },
    });
  }

  protected isInvalid(controlName: keyof typeof this.clientForm.controls): boolean {
    const c = this.clientForm.controls[controlName];
    return c.invalid && c.touched;
  }

  protected nextFromStep1(): void {
    if (this.clientForm.invalid) {
      this.clientForm.markAllAsTouched();
      return;
    }
    this.step.set(2);
  }

  protected selectService(id: string): void {
    this.selectedServiceId.set(id);
    this.selectedSlot.set(null);
  }

  protected onDateInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.selectedDate.set(val);
      this.selectedSlot.set(null);
    }
  }

  protected onDateInputAndReload(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    if (val) {
      this.selectedDate.set(val);
      this.selectedSlot.set(null);
      this.loadAvailability();
    }
  }

  protected jumpToDate(date: string): void {
    this.selectedDate.set(date);
    this.selectedSlot.set(null);
    this.loadAvailability();
  }

  protected goToStep3(): void {
    if (!this.selectedServiceId()) {
      this.toast.error('Selecciona un servicio para continuar.');
      return;
    }
    if (!this.selectedDate() || this.selectedDate() < this.minDate) {
      this.toast.error('Selecciona una fecha válida.');
      return;
    }
    this.step.set(3);
    this.loadAvailability();
  }

  protected loadAvailability(): void {
    this.loadingAvailability.set(true);
    this.selectedSlot.set(null);
    this.api.getPublicAvailability(this.selectedServiceId(), this.selectedDate()).subscribe({
      next: (res) => {
        this.barbersAvailability.set(res.barbers);
        if (
          this.selectedBarberId() &&
          !res.barbers.some((b) => b.barberId === this.selectedBarberId())
        ) {
          this.selectedBarberId.set(null);
        }
        this.loadingAvailability.set(false);
      },
      error: (err) => {
        this.loadingAvailability.set(false);
        this.toast.error(extractApiError(err, 'No se pudo consultar la disponibilidad.').message);
      },
    });
  }

  protected chooseBarber(barberId: string): void {
    this.selectedBarberId.set(barberId);
    this.selectedSlot.set(null);
  }

  protected goToStep4(): void {
    if (!this.selectedBarberId()) {
      this.toast.error('Escoge el barbero con quien deseas atenderte.');
      return;
    }
    if (!this.selectedSlot()) {
      this.toast.error('Selecciona un horario disponible.');
      return;
    }
    this.step.set(4);
  }

  protected confirmBooking(): void {
    const barberId = this.selectedBarberId();
    const slot = this.selectedSlot();
    if (!barberId || !slot || this.clientForm.invalid) return;

    this.submitting.set(true);
    const raw = this.clientForm.getRawValue();
    this.api
      .createPublicAppointment({
        client: {
          firstName: raw.firstName.trim(),
          lastName: raw.lastName.trim(),
          phone: raw.phone.trim(),
          email: raw.email.trim(),
        },
        acceptDataPolicy: true,
        serviceId: this.selectedServiceId(),
        barberId,
        startsAt: slot.startsAt,
      })
      .subscribe({
        next: (created) => {
          this.submitting.set(false);
          this.toast.success('¡Cita confirmada con éxito!');
          void this.router.navigate(['/cita', created.token]);
        },
        error: (err) => {
          this.submitting.set(false);
          const parsed = extractApiError(err, 'No fue posible confirmar la cita.');
          this.toast.error(parsed.message);
          if (parsed.code === 'SLOT_TAKEN' || parsed.code === 'BLOCKED') {
            this.step.set(3);
            this.loadAvailability();
          }
        },
      });
  }
}
