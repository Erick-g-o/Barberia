import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { isExclusionViolation, prismaCode } from './db-errors.js';

/**
 * Formato de error uniforme: { statusCode, code, message, details? }.
 * Nunca expone trazas ni mensajes internos en errores 500.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Excepciones');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Error interno del servidor';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = String(HttpStatus[status] ?? 'ERROR');
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else {
        const o = body as Record<string, unknown>;
        if (typeof o.code === 'string') code = o.code;
        if (Array.isArray(o.message)) {
          message = 'Datos inválidos';
          details = o.message;
        } else if (typeof o.message === 'string') {
          message = o.message;
        }
        if (o.details !== undefined) details = o.details;
      }
    } else if (isExclusionViolation(exception)) {
      status = HttpStatus.CONFLICT;
      code = 'SLOT_TAKEN';
      message = 'El horario ya no está disponible';
    } else if (prismaCode(exception) === 'P2002') {
      status = HttpStatus.CONFLICT;
      code = 'DUPLICATE';
      message = 'Ya existe un registro con esos datos';
    } else if (prismaCode(exception) === 'P2025') {
      status = HttpStatus.NOT_FOUND;
      code = 'NOT_FOUND';
      message = 'Registro no encontrado';
    } else {
      this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    }

    res.status(status).json({ statusCode: status, code, message, ...(details ? { details } : {}) });
  }
}
