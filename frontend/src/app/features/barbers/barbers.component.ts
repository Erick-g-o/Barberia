import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { BarberAdminItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatShortDate } from '../../core/utils/date.util';

@Component({
  selector: 'app-barbers',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6 animate-enter">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">Equipo profesional</span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">Gestión de Barberos</h1>
          <p class="text-xs text-ivory-400 mt-1">
            Administra los perfiles, credenciales de acceso y estado activo de los barberos.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreate()"
          class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2.5 text-sm"
        >
          + Registrar barbero
        </button>
      </div>

      @if (loading()) {
        <p class="text-sm text-ivory-400 py-8">Cargando barberos…</p>
      } @else if (barbers().length === 0) {
        <div class="rounded-2xl border border-carbon-800 bg-carbon-900 p-8 text-center space-y-3">
          <p class="text-sm text-ivory-200">Aún no hay barberos registrados.</p>
          <p class="text-xs text-ivory-400">Registra los 5 barberos del equipo para habilitar la página pública de reservas.</p>
        </div>
      } @else {
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          @for (b of barbers(); track b.id) {
            <article class="rounded-2xl border border-carbon-800 bg-carbon-900 p-5 flex flex-col justify-between gap-4">
              <div class="flex items-start gap-3.5">
                <div class="h-12 w-12 shrink-0 rounded-full bg-carbon-800 border border-copper-500/40 flex items-center justify-center font-display text-lg text-copper-300">
                  {{ b.displayName.slice(0, 1).toUpperCase() }}
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex items-center justify-between gap-2">
                    <h2 class="font-semibold text-ivory-100 truncate">{{ b.displayName }}</h2>
                    <span
                      class="rounded-full border px-2 py-0.5 text-[11px] font-medium"
                      [class]="
                        b.isActive
                          ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-600 bg-zinc-800/40 text-zinc-400'
                      "
                    >
                      {{ b.isActive ? 'Activo' : 'Inactivo' }}
                    </span>
                  </div>
                  <p class="text-xs text-ivory-400 truncate mt-0.5">{{ b.user.email }}</p>
                  @if (b.phone) {
                    <p class="text-xs text-ivory-400">{{ b.phone }}</p>
                  }
                  <p class="text-[11px] text-ivory-400 mt-1">Alta: {{ formatShortDate(b.createdAt) }}</p>
                </div>
              </div>

              <div class="flex flex-wrap gap-2 border-t border-carbon-800 pt-3">
                <button
                  type="button"
                  (click)="openEdit(b)"
                  class="rounded-lg border border-carbon-700 hover:border-copper-400 px-3 py-1.5 text-xs text-ivory-200"
                >
                  Editar
                </button>
                <button
                  type="button"
                  (click)="openResetPwd(b)"
                  class="rounded-lg border border-carbon-700 hover:border-copper-400 px-3 py-1.5 text-xs text-ivory-200"
                >
                  Restablecer clave
                </button>
              </div>
            </article>
          }
        </div>
      }

      <!-- Modal Crear Barbero -->
      <dialog #createDlg aria-labelledby="brb-create-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="brb-create-title" class="font-display text-xl">Nuevo barbero</h1>
        <form [formGroup]="createForm" (ngSubmit)="submitCreate()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div>
            <label for="nb-name" class="block text-xs text-ivory-200 mb-1">Nombre artístico / público *</label>
            <input id="nb-name" type="text" formControlName="displayName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="nb-email" class="block text-xs text-ivory-200 mb-1">Correo de acceso *</label>
            <input id="nb-email" type="email" formControlName="email" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="nb-pwd" class="block text-xs text-ivory-200 mb-1">Contraseña inicial (mín. 10 caracteres) *</label>
            <input id="nb-pwd" type="password" formControlName="password" minlength="10" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="nb-phone" class="block text-xs text-ivory-200 mb-1">Teléfono (opcional)</label>
            <input id="nb-phone" type="tel" formControlName="phone" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="createDlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">Crear barbero</button>
          </div>
        </form>
      </dialog>

      <!-- Modal Editar / Activar-Desactivar -->
      <dialog #editDlg aria-labelledby="brb-edit-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="brb-edit-title" class="font-display text-xl">Editar barbero</h1>
        <form [formGroup]="editForm" (ngSubmit)="submitEdit()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div>
            <label for="eb-name" class="block text-xs text-ivory-200 mb-1">Nombre público *</label>
            <input id="eb-name" type="text" formControlName="displayName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="eb-phone" class="block text-xs text-ivory-200 mb-1">Teléfono</label>
            <input id="eb-phone" type="tel" formControlName="phone" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex items-center gap-2.5">
            <input id="eb-active" type="checkbox" formControlName="isActive" class="h-4 w-4 accent-copper-500" />
            <label for="eb-active" class="text-xs text-ivory-200">Barbero activo para recibir reservas</label>
          </div>
          <div>
            <label for="eb-reason" class="block text-xs text-ivory-200 mb-1">Motivo (obligatorio al desactivar)</label>
            <input id="eb-reason" type="text" formControlName="reason" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="editDlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">Guardar</button>
          </div>
        </form>
      </dialog>

      <!-- Modal Restablecer contraseña -->
      <dialog #pwdDlg aria-labelledby="brb-pwd-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="brb-pwd-title" class="font-display text-xl">Restablecer contraseña</h1>
        <p class="text-xs text-ivory-400 mt-1">{{ target()?.displayName }} ({{ target()?.user?.email }})</p>
        <form [formGroup]="pwdForm" (ngSubmit)="submitResetPwd()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div>
            <label for="rp-pwd" class="block text-xs text-ivory-200 mb-1">Nueva contraseña (mín. 10 caracteres) *</label>
            <input id="rp-pwd" type="password" formControlName="newPassword" minlength="10" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="rp-rsn" class="block text-xs text-ivory-200 mb-1">Motivo obligatorio *</label>
            <input id="rp-rsn" type="text" formControlName="reason" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="pwdDlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">Restablecer</button>
          </div>
        </form>
      </dialog>
    </div>
  `,
})
export class BarbersComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  @ViewChild('createDlg') private createDlg?: ElementRef<HTMLDialogElement>;
  @ViewChild('editDlg') private editDlg?: ElementRef<HTMLDialogElement>;
  @ViewChild('pwdDlg') private pwdDlg?: ElementRef<HTMLDialogElement>;

  protected readonly formatShortDate = formatShortDate;
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly barbers = signal<BarberAdminItem[]>([]);
  protected readonly target = signal<BarberAdminItem | null>(null);

  protected readonly createForm = this.fb.nonNullable.group({
    displayName: ['', [Validators.required, Validators.minLength(2)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(10)]],
    phone: [''],
  });

  protected readonly editForm = this.fb.nonNullable.group({
    displayName: ['', [Validators.required, Validators.minLength(2)]],
    phone: [''],
    isActive: [true],
    reason: [''],
  });

  protected readonly pwdForm = this.fb.nonNullable.group({
    newPassword: ['', [Validators.required, Validators.minLength(10)]],
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.listBarbers().subscribe({
      next: (list) => {
        this.barbers.set(list);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.toast.error(extractApiError(err, 'No se pudieron cargar los barberos.').message);
      },
    });
  }

  protected openCreate(): void {
    this.createForm.reset({ displayName: '', email: '', password: '', phone: '' });
    this.createDlg?.nativeElement.showModal();
  }

  protected submitCreate(): void {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      this.toast.error('Verifica el nombre, correo y contraseña (mínimo 10 caracteres).');
      return;
    }
    const raw = this.createForm.getRawValue();
    this.busy.set(true);
    this.api
      .createBarber({
        displayName: raw.displayName.trim(),
        email: raw.email.trim(),
        password: raw.password,
        ...(raw.phone.trim() ? { phone: raw.phone.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.createDlg?.nativeElement.close();
          this.toast.success('Barbero creado con su jornada inicial.');
          this.load();
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.error(extractApiError(err, 'No se pudo crear el barbero.').message);
        },
      });
  }

  protected openEdit(b: BarberAdminItem): void {
    this.target.set(b);
    this.editForm.reset({
      displayName: b.displayName,
      phone: b.phone ?? '',
      isActive: b.isActive,
      reason: '',
    });
    this.editDlg?.nativeElement.showModal();
  }

  protected submitEdit(): void {
    const t = this.target();
    if (!t || this.editForm.invalid) return;
    const raw = this.editForm.getRawValue();
    this.busy.set(true);
    this.api
      .updateBarber(t.id, {
        displayName: raw.displayName.trim(),
        ...(raw.phone.trim() ? { phone: raw.phone.trim() } : {}),
        isActive: raw.isActive,
        ...(raw.reason.trim() ? { reason: raw.reason.trim() } : {}),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.editDlg?.nativeElement.close();
          this.toast.success('Datos del barbero actualizados.');
          this.load();
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.error(extractApiError(err, 'No se pudo actualizar el barbero.').message);
        },
      });
  }

  protected openResetPwd(b: BarberAdminItem): void {
    this.target.set(b);
    this.pwdForm.reset({ newPassword: '', reason: '' });
    this.pwdDlg?.nativeElement.showModal();
  }

  protected submitResetPwd(): void {
    const t = this.target();
    if (!t || this.pwdForm.invalid) {
      this.toast.error('Ingresa una clave de al menos 10 caracteres y el motivo.');
      return;
    }
    const raw = this.pwdForm.getRawValue();
    this.busy.set(true);
    this.api.resetUserPassword(t.user.id, raw.newPassword, raw.reason.trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.pwdDlg?.nativeElement.close();
        this.toast.success('Contraseña restablecida.');
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(extractApiError(err, 'No se pudo restablecer la contraseña.').message);
      },
    });
  }
}
