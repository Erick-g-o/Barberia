import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError } from '../../core/utils/date.util';

@Component({
  selector: 'app-account',
  imports: [ReactiveFormsModule],
  template: `
    <div class="max-w-xl space-y-6 animate-enter">
      <div>
        <h1 class="font-display text-2xl text-ivory-100">Mi cuenta</h1>
        <p class="text-sm text-ivory-400 mt-1">
          Sesión activa como <strong class="text-ivory-200">{{ auth.user()?.email }}</strong>
          ({{ auth.isAdmin() ? 'Administrador' : 'Barbero' }}).
        </p>
      </div>

      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
        <div>
          <h2 class="font-semibold text-ivory-100">Cambiar contraseña</h2>
          <p class="text-xs text-ivory-400 mt-0.5">
            Por seguridad, al cambiar tu contraseña se cerrarán todas tus sesiones activas.
          </p>
        </div>

        <form [formGroup]="form" (ngSubmit)="submit()" class="space-y-4" novalidate>
          <div>
            <label for="acc-current" class="block text-sm font-medium text-ivory-200 mb-1.5">
              Contraseña actual
            </label>
            <input
              id="acc-current"
              name="currentPassword"
              type="password"
              formControlName="currentPassword"
              autocomplete="current-password"
              required
              class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
            />
          </div>

          <div>
            <label for="acc-new" class="block text-sm font-medium text-ivory-200 mb-1.5">
              Nueva contraseña (mínimo 10 caracteres)
            </label>
            <input
              id="acc-new"
              name="newPassword"
              type="password"
              formControlName="newPassword"
              autocomplete="new-password"
              minlength="10"
              required
              class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            [disabled]="saving()"
            class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-5 py-2.5 text-sm disabled:opacity-60"
          >
            {{ saving() ? 'Actualizando…' : 'Actualizar contraseña' }}
          </button>
        </form>
      </section>
    </div>
  `,
})
export class AccountComponent {
  protected readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly saving = signal(false);
  protected readonly form = this.fb.nonNullable.group({
    currentPassword: ['', [Validators.required]],
    newPassword: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(128)]],
  });

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('La nueva contraseña debe tener al menos 10 caracteres.');
      return;
    }
    this.saving.set(true);
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.auth.changePassword(currentPassword, newPassword).subscribe({
      next: () => {
        this.saving.set(false);
        this.toast.success('Contraseña actualizada. Inicia sesión nuevamente.');
        void this.router.navigate(['/login']);
      },
      error: (err) => {
        this.saving.set(false);
        this.toast.error(extractApiError(err, 'No se pudo actualizar la contraseña.').message);
      },
    });
  }
}
