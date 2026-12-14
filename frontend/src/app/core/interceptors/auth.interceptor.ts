import { HttpErrorResponse, type HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { AuthService } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);

  const auth = inject(AuthService);
  const isPublicEndpoint = req.url.startsWith('/api/v1/public/') || req.url === '/api/v1/health';
  const isAuthBootstrap =
    req.url.startsWith('/api/v1/auth/login') ||
    req.url.startsWith('/api/v1/auth/refresh') ||
    req.url.startsWith('/api/v1/auth/logout');

  const token = auth.accessToken();
  const outgoing = req.clone({
    withCredentials: true,
    ...(!isPublicEndpoint && token ? { setHeaders: { Authorization: `Bearer ${token}` } } : {}),
  });

  return next(outgoing).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !isPublicEndpoint &&
        !isAuthBootstrap
      ) {
        return auth.refreshAccessToken().pipe(
          switchMap((newToken) => {
            if (!newToken) return throwError(() => error);
            return next(
              req.clone({
                withCredentials: true,
                setHeaders: { Authorization: `Bearer ${newToken}` },
              }),
            );
          }),
        );
      }
      return throwError(() => error);
    }),
  );
};
