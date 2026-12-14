import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, catchError, finalize, firstValueFrom, map, of, shareReplay, tap } from 'rxjs';
import type { AuthResponse, SessionUser } from '../models/api.models';

/**
 * Gestión de sesión del personal (Administrador y Barberos).
 * El accessToken solo vive en memoria (nunca en localStorage) para mitigar robo por XSS;
 * la persistencia al recargar la página se apoya en la cookie httpOnly `refresh_token`.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly tokenSignal = signal<string | null>(null);
  private readonly userSignal = signal<SessionUser | null>(null);
  private initialized = false;
  private refreshInFlight$: Observable<string | null> | null = null;

  readonly user = this.userSignal.asReadonly();
  readonly accessToken = this.tokenSignal.asReadonly();
  readonly isAuthenticated = computed(() => this.userSignal() !== null && this.tokenSignal() !== null);
  readonly isAdmin = computed(() => this.userSignal()?.role === 'ADMIN');
  readonly isBarber = computed(() => this.userSignal()?.role === 'BARBER');

  private applySession(res: AuthResponse): void {
    this.tokenSignal.set(res.accessToken);
    this.userSignal.set(res.user);
    this.initialized = true;
  }

  clearSession(): void {
    this.tokenSignal.set(null);
    this.userSignal.set(null);
  }

  /** Restaura la sesión usando la cookie httpOnly una sola vez al entrar a rutas protegidas. */
  async ensureInitialized(): Promise<boolean> {
    if (this.initialized) return this.isAuthenticated();
    this.initialized = true;
    const token = await firstValueFrom(this.refreshAccessToken());
    return token !== null;
  }

  login(email: string, password: string): Observable<SessionUser> {
    return this.http
      .post<AuthResponse>('/api/v1/auth/login', { email, password }, { withCredentials: true })
      .pipe(
        tap((res) => this.applySession(res)),
        map((res) => res.user),
      );
  }

  refreshAccessToken(): Observable<string | null> {
    if (this.refreshInFlight$) return this.refreshInFlight$;
    this.refreshInFlight$ = this.http
      .post<AuthResponse>('/api/v1/auth/refresh', {}, { withCredentials: true })
      .pipe(
        tap((res) => this.applySession(res)),
        map((res) => res.accessToken),
        catchError(() => {
          this.clearSession();
          return of(null);
        }),
        finalize(() => {
          this.refreshInFlight$ = null;
        }),
        shareReplay(1),
      );
    return this.refreshInFlight$;
  }

  logout(): void {
    this.http
      .post('/api/v1/auth/logout', {}, { withCredentials: true })
      .pipe(catchError(() => of(null)))
      .subscribe(() => {
        this.clearSession();
        void this.router.navigate(['/login']);
      });
  }

  changePassword(currentPassword: string, newPassword: string): Observable<void> {
    return this.http
      .patch<void>('/api/v1/auth/password', { currentPassword, newPassword }, { withCredentials: true })
      .pipe(tap(() => this.clearSession()));
  }
}
