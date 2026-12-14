import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import type { UserRole } from '../models/api.models';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const ok = await auth.ensureInitialized();
  if (ok) return true;
  return router.createUrlTree(['/login'], { queryParams: { redirect: state.url } });
};

export function roleGuard(...allowed: UserRole[]): CanActivateFn {
  return async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    const ok = await auth.ensureInitialized();
    if (!ok) return router.createUrlTree(['/login']);
    const role = auth.user()?.role;
    if (role && allowed.includes(role)) return true;
    return router.createUrlTree(['/panel/resumen']);
  };
}
