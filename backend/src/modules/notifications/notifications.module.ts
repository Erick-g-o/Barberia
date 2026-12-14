import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { WhatsAppProvider } from './whatsapp.provider.js';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [WhatsAppProvider, NotificationsService],
  exports: [NotificationsService, WhatsAppProvider],
})
export class NotificationsModule {}
