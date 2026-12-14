import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError } from '../../core/utils/date.util';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="min-h-screen bg-carbon-950 flex flex-col justify-center items-center px-4 py-12">
      <div class="w-full max-w-md space-y-6 animate-enter">
        <div class="text-center">
          <a routerLink="/reservar" class="inline-flex items-center gap-3">
            <span class="h-10 w-10 rounded-xl bg-gradient-to-br from-copper-400 to-copper-600 text-carbon-950 font-display font-bold text-xl flex items-center justify-center shadow-lg">
              A
            </span>
            <span class="font-display text-2xl tracking-wide text-ivory-100">ATELIER BARBERÍA</span>
          </a>
          <p class="mt-2 text-xs uppercase tracking-[0.2em] text-copper-400">
            Acceso exclusivo para barberos y administración
          </p>
        </div>

        <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 sm:p-8 shadow-2xl">
          <h1 class="font-display text-xl text-ivory-100">Iniciar sesión</h1>
          <form [formGroup]="form" (ngSubmit)="submit()" class="mt-5 space-y-4" novalidate>
            <div>
              <label for="lg-email" class="block text-sm font-medium text-ivory-200 mb-1.5">
                Correo electrónico
              </label>
              <input
                id="lg-email"
                name="email"
                type="email"
                formControlName="email"
                autocomplete="username"
                autocapitalize="none"
                autocorrect="off"
                spellcheck="false"
                required
                class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
              />
            </div>

            <div>
              <div class="flex items-center justify-between mb-1.5">
                <label for="lg-password" class="block text-sm font-medium text-ivory-200">
                  Contraseña
                </label>
                <button
                  type="button"
                  (click)="showPassword.set(!showPassword())"
                  [attr.aria-pressed]="showPassword()"
                  class="text-xs text-copper-300 hover:text-copper-400"
                >
                  {{ showPassword() ? 'Ocultar' : 'Mostrar' }}
                </button>
              </div>
              <input
                id="lg-password"
                name="password"
                [type]="showPassword() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="current-password"
                required
                class="w-full min-h-12 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2.5 text-ivory-100 focus:border-copper-400 focus:outline-none"
              />
            </div>

            @if (errorMsg()) {
              <p role="alert" class="rounded-xl border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200">
                {{ errorMsg() }}
              </p>
            }

            <button
              type="submit"
              [disabled]="loading()"
              class="w-full min-h-12 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold py-3 text-sm transition-colors disabled:opacity-60"
            >
              {{ loading() ? 'Verificando credenciales…' : 'Ingresar al panel' }}
            </button>
          </form>
        </section>

        <p class="text-center text-xs text-ivory-400">
          ¿Eres cliente?
          <a routerLink="/reservar" class="text-copper-300 hover:underline font-medium">
            Ir a la página pública de reservas →
          </a>
        </p>
      </div>
    </div>
  `,
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  protected readonly showPassword = signal(false);
  protected readonly loading = signal(false);
  protected readonly errorMsg = signal<string | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  async ngOnInit(): Promise<void> {
    if (await this.auth.ensureInitialized()) {
      void this.router.navigateByUrl('/panel/resumen');
    }
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg.set('Ingresa tu correo y contraseña.');
      return;
    }
    this.loading.set(true);
    this.errorMsg.set(null);
    const { email, password } = this.form.getRawValue();
    this.auth.login(email, password).subscribe({
      next: (user) => {
        this.loading.set(false);
        this.toast.success(`Bienvenido, ${user.displayName ?? user.email}`);
        const redirect = this.route.snapshot.queryParamMap.get('redirect');
        const safeRedirect = redirect && redirect.startsWith('/panel') ? redirect : '/panel/resumen';
        void this.router.navigateByUrl(safeRedirect);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMsg.set(extractApiError(err, 'No se pudo iniciar sesión.').message);
      },
    });
  }
}
