import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from '../services/auth.service';

describe('AuthService + authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('guarda el accessToken solo en memoria (no en localStorage) y lo inyecta solo en rutas privadas', async () => {
    const loginPromise = firstValueFrom(auth.login('admin@barberia.local', 'Clave123456'));
    const loginReq = httpMock.expectOne('/api/v1/auth/login');
    expect(loginReq.request.withCredentials).toBe(true);
    loginReq.flush({
      accessToken: 'jwt-memoria-1',
      user: { id: 'u1', email: 'admin@barberia.local', role: 'ADMIN', barberId: null, displayName: null },
    });
    await loginPromise;

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.isAdmin()).toBe(true);
    expect(localStorage.length).toBe(0);

    // Ruta pública: NO debe enviar Authorization
    const pubPromise = firstValueFrom(http.get('/api/v1/public/services'));
    const pubReq = httpMock.expectOne('/api/v1/public/services');
    expect(pubReq.request.headers.has('Authorization')).toBe(false);
    pubReq.flush([]);
    await pubPromise;

    // Ruta privada: SÍ envía Authorization: Bearer
    const privPromise = firstValueFrom(http.get('/api/v1/appointments'));
    const privReq = httpMock.expectOne('/api/v1/appointments');
    expect(privReq.request.headers.get('Authorization')).toBe('Bearer jwt-memoria-1');
    privReq.flush({ items: [], total: 0, page: 1, pageSize: 50 });
    await privPromise;
  });

  it('rota automáticamente el token vía /api/v1/auth/refresh ante un 401 y reintenta la petición', async () => {
    const loginPromise = firstValueFrom(auth.login('mateo@barberia.local', 'Clave123456'));
    httpMock.expectOne('/api/v1/auth/login').flush({
      accessToken: 'jwt-vencido',
      user: { id: 'u2', email: 'mateo@barberia.local', role: 'BARBER', barberId: 'b1', displayName: 'Mateo' },
    });
    await loginPromise;

    const callPromise = firstValueFrom(http.get<{ ok: boolean }>('/api/v1/me/schedule'));

    // 1) Primer intento falla con 401
    const firstAttempt = httpMock.expectOne('/api/v1/me/schedule');
    expect(firstAttempt.request.headers.get('Authorization')).toBe('Bearer jwt-vencido');
    firstAttempt.flush({ statusCode: 401, message: 'Expirado' }, { status: 401, statusText: 'Unauthorized' });

    // 2) El interceptor pide refresh automáticamente
    const refreshReq = httpMock.expectOne('/api/v1/auth/refresh');
    refreshReq.flush({
      accessToken: 'jwt-renovado',
      user: { id: 'u2', email: 'mateo@barberia.local', role: 'BARBER', barberId: 'b1', displayName: 'Mateo' },
    });

    // 3) Reintenta la petición original con el nuevo token
    const retryAttempt = httpMock.expectOne('/api/v1/me/schedule');
    expect(retryAttempt.request.headers.get('Authorization')).toBe('Bearer jwt-renovado');
    retryAttempt.flush({ ok: true });

    const res = await callPromise;
    expect(res).toEqual({ ok: true });
    expect(auth.accessToken()).toBe('jwt-renovado');
  });
});
