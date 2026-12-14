import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators.js';
import { AuditQueryDto } from './audit.dto.js';
import { AuditService } from './audit.service.js';

/** Solo lectura y solo administrador. No existen rutas para modificar o borrar registros. */
@Controller('audit')
@Roles('ADMIN')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(@Query() query: AuditQueryDto) {
    return this.audit.list(query);
  }
}
