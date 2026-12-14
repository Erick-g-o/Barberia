import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Role } from '@prisma/client';

export const IS_PUBLIC_KEY = 'isPublic';
/** Marca una ruta como pública (sin JWT). Por defecto TODAS las rutas exigen autenticación. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
/** Restringe una ruta a ciertos roles. Sin este decorador basta con estar autenticado. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Usuario autenticado, reconstruido desde la base de datos en cada petición. */
export interface AuthUser {
  userId: string;
  email: string;
  role: Role;
  barberId: string | null;
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<{ user: AuthUser }>().user;
});
