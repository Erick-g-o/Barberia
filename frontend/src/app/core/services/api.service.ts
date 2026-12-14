import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import type {
  AgendaResponse,
  AppointmentItem,
  AppointmentStatus,
  AuditLogItem,
  BarberAdminItem,
  ClientAdminItem,
  ClientBarberView,
  ClientPayload,
  CreatePublicAppointmentPayload,
  NotificationAdminItem,
  NotificationStatus,
  NotificationStatusSummary,
  NotificationType,
  PaginatedResponse,
  PublicAppointmentDetail,
  PublicAvailabilityResponse,
  PublicBarberItem,
  PublicBookingCreatedResponse,
  PublicServiceItem,
  PublicSettings,
  ServiceAdminItem,
  ShopSettings,
  StatsSummaryResponse,
  TimeBlockItem,
  TimeBlockType,
  UserAdminItem,
  WorkingScheduleDay,
} from '../models/api.models';

function buildParams(obj: Record<string, string | number | undefined | null>): HttpParams {
  let params = new HttpParams();
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null && v !== '') params = params.set(k, String(v));
  }
  return params;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);

  // --- 1. Público ---
  getPublicSettings(): Observable<PublicSettings> {
    return this.http.get<PublicSettings>('/api/v1/public/settings');
  }

  getPublicServices(): Observable<PublicServiceItem[]> {
    return this.http.get<PublicServiceItem[]>('/api/v1/public/services');
  }

  getPublicBarbers(): Observable<PublicBarberItem[]> {
    return this.http.get<PublicBarberItem[]>('/api/v1/public/barbers');
  }

  getPublicAvailability(serviceId: string, date: string): Observable<PublicAvailabilityResponse> {
    return this.http.get<PublicAvailabilityResponse>('/api/v1/public/availability', {
      params: buildParams({ serviceId, date }),
    });
  }

  createPublicAppointment(payload: CreatePublicAppointmentPayload): Observable<PublicBookingCreatedResponse> {
    return this.http.post<PublicBookingCreatedResponse>('/api/v1/public/appointments', payload);
  }

  getPublicAppointment(token: string): Observable<PublicAppointmentDetail> {
    return this.http.get<PublicAppointmentDetail>(`/api/v1/public/appointments/${encodeURIComponent(token)}`);
  }

  cancelPublicAppointment(token: string): Observable<PublicAppointmentDetail> {
    return this.http.post<PublicAppointmentDetail>(`/api/v1/public/appointments/${encodeURIComponent(token)}/cancel`, {});
  }

  // --- 2. Citas internas ---
  listAppointments(query: {
    from?: string;
    to?: string;
    barberId?: string;
    clientId?: string;
    status?: AppointmentStatus;
    page?: number;
    pageSize?: number;
  }): Observable<PaginatedResponse<AppointmentItem>> {
    return this.http.get<PaginatedResponse<AppointmentItem>>('/api/v1/appointments', {
      params: buildParams(query),
    });
  }

  createStaffAppointment(payload: {
    client: ClientPayload;
    acceptDataPolicy: boolean;
    serviceId: string;
    barberId?: string;
    startsAt: string;
  }): Observable<AppointmentItem> {
    return this.http.post<AppointmentItem>('/api/v1/appointments', payload);
  }

  rescheduleAppointment(
    id: string,
    payload: { startsAt: string; barberId?: string; reason: string },
  ): Observable<AppointmentItem> {
    return this.http.patch<AppointmentItem>(`/api/v1/appointments/${id}`, payload);
  }

  cancelAppointment(id: string, reason: string): Observable<AppointmentItem> {
    return this.http.post<AppointmentItem>(`/api/v1/appointments/${id}/cancel`, { reason });
  }

  changeAppointmentStatus(
    id: string,
    status: 'COMPLETED' | 'NO_SHOW',
    reason?: string,
  ): Observable<AppointmentItem> {
    return this.http.post<AppointmentItem>(`/api/v1/appointments/${id}/status`, {
      status,
      ...(reason ? { reason } : {}),
    });
  }

  // --- 3. Disponibilidad y Agenda (Barbero /me y Admin /barbers/:id) ---
  getMySchedule(): Observable<WorkingScheduleDay[]> {
    return this.http.get<WorkingScheduleDay[]>('/api/v1/me/schedule');
  }

  updateMySchedule(days: WorkingScheduleDay[], reason?: string): Observable<WorkingScheduleDay[]> {
    return this.http.put<WorkingScheduleDay[]>('/api/v1/me/schedule', {
      days,
      ...(reason ? { reason } : {}),
    });
  }

  getMyBlocks(): Observable<TimeBlockItem[]> {
    return this.http.get<TimeBlockItem[]>('/api/v1/me/time-blocks');
  }

  createMyBlock(payload: {
    type: TimeBlockType;
    startsAt: string;
    endsAt: string;
    reason: string;
  }): Observable<TimeBlockItem> {
    return this.http.post<TimeBlockItem>('/api/v1/me/time-blocks', payload);
  }

  deleteMyBlock(id: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/me/time-blocks/${id}`);
  }

  getMyAgenda(from: string, to: string): Observable<AgendaResponse> {
    return this.http.get<AgendaResponse>('/api/v1/me/agenda', { params: buildParams({ from, to }) });
  }

  getBarberSchedule(barberId: string): Observable<WorkingScheduleDay[]> {
    return this.http.get<WorkingScheduleDay[]>(`/api/v1/barbers/${barberId}/schedule`);
  }

  updateBarberSchedule(barberId: string, days: WorkingScheduleDay[], reason?: string): Observable<WorkingScheduleDay[]> {
    return this.http.put<WorkingScheduleDay[]>(`/api/v1/barbers/${barberId}/schedule`, {
      days,
      ...(reason ? { reason } : {}),
    });
  }

  getBarberBlocks(barberId: string): Observable<TimeBlockItem[]> {
    return this.http.get<TimeBlockItem[]>(`/api/v1/barbers/${barberId}/time-blocks`);
  }

  createBarberBlock(
    barberId: string,
    payload: { type: TimeBlockType; startsAt: string; endsAt: string; reason: string },
  ): Observable<TimeBlockItem> {
    return this.http.post<TimeBlockItem>(`/api/v1/barbers/${barberId}/time-blocks`, payload);
  }

  deleteBarberBlock(barberId: string, blockId: string): Observable<void> {
    return this.http.delete<void>(`/api/v1/barbers/${barberId}/time-blocks/${blockId}`);
  }

  getBarberAgenda(barberId: string, from: string, to: string): Observable<AgendaResponse> {
    return this.http.get<AgendaResponse>(`/api/v1/barbers/${barberId}/agenda`, {
      params: buildParams({ from, to }),
    });
  }

  // --- 4. Barberos (Admin) ---
  listBarbers(): Observable<BarberAdminItem[]> {
    return this.http.get<BarberAdminItem[]>('/api/v1/barbers');
  }

  createBarber(payload: {
    email: string;
    password: string;
    displayName: string;
    phone?: string;
    photoUrl?: string;
  }): Observable<BarberAdminItem> {
    return this.http.post<BarberAdminItem>('/api/v1/barbers', payload);
  }

  updateBarber(
    id: string,
    payload: { displayName?: string; phone?: string; photoUrl?: string; isActive?: boolean; reason?: string },
  ): Observable<BarberAdminItem> {
    return this.http.patch<BarberAdminItem>(`/api/v1/barbers/${id}`, payload);
  }

  // --- 5. Servicios (Admin) ---
  listServices(): Observable<ServiceAdminItem[]> {
    return this.http.get<ServiceAdminItem[]>('/api/v1/services');
  }

  createService(payload: {
    name: string;
    category?: string;
    durationMinutes: number;
    price?: number;
  }): Observable<ServiceAdminItem> {
    return this.http.post<ServiceAdminItem>('/api/v1/services', payload);
  }

  updateService(
    id: string,
    payload: {
      name?: string;
      category?: string;
      durationMinutes?: number;
      price?: number;
      isActive?: boolean;
      reason?: string;
    },
  ): Observable<ServiceAdminItem> {
    return this.http.patch<ServiceAdminItem>(`/api/v1/services/${id}`, payload);
  }

  // --- 6. Clientes ---
  listClients(query: { search?: string; page?: number; pageSize?: number }): Observable<PaginatedResponse<ClientAdminItem>> {
    return this.http.get<PaginatedResponse<ClientAdminItem>>('/api/v1/clients', {
      params: buildParams(query),
    });
  }

  updateClient(
    id: string,
    payload: { firstName?: string; lastName?: string; email?: string; phone?: string; reason: string },
  ): Observable<ClientAdminItem> {
    return this.http.patch<ClientAdminItem>(`/api/v1/clients/${id}`, payload);
  }

  anonymizeClient(id: string, reason: string): Observable<{ id: string; anonymizedAt: string }> {
    return this.http.post<{ id: string; anonymizedAt: string }>(`/api/v1/clients/${id}/anonymize`, { reason });
  }

  getMyClient(id: string): Observable<ClientBarberView> {
    return this.http.get<ClientBarberView>(`/api/v1/me/clients/${id}`);
  }

  // --- 7. Usuarios, Configuración y Auditoría (Admin) ---
  listUsers(): Observable<UserAdminItem[]> {
    return this.http.get<UserAdminItem[]>('/api/v1/users');
  }

  createAdminUser(payload: { email: string; password: string }): Observable<UserAdminItem> {
    return this.http.post<UserAdminItem>('/api/v1/users', payload);
  }

  setUserActive(id: string, isActive: boolean, reason: string): Observable<UserAdminItem> {
    return this.http.patch<UserAdminItem>(`/api/v1/users/${id}/active`, { isActive, reason });
  }

  resetUserPassword(id: string, newPassword: string, reason: string): Observable<void> {
    return this.http.post<void>(`/api/v1/users/${id}/reset-password`, { newPassword, reason });
  }

  getSettings(): Observable<ShopSettings> {
    return this.http.get<ShopSettings>('/api/v1/settings');
  }

  updateSettings(payload: {
    openTime?: string;
    closeTime?: string;
    slotStepMinutes?: number;
    minAdvanceMinutes?: number;
    maxAdvanceDays?: number;
    clientCancelHours?: number;
    reason: string;
  }): Observable<ShopSettings> {
    return this.http.patch<ShopSettings>('/api/v1/settings', payload);
  }

  listAudit(query: {
    barberId?: string;
    clientId?: string;
    action?: string;
    entityType?: string;
    from?: string;
    to?: string;
    page?: number;
    pageSize?: number;
  }): Observable<PaginatedResponse<AuditLogItem>> {
    return this.http.get<PaginatedResponse<AuditLogItem>>('/api/v1/audit', {
      params: buildParams(query),
    });
  }

  // --- 8. Notificaciones WhatsApp y Estadísticas (Admin) ---
  getNotificationsStatus(): Observable<NotificationStatusSummary> {
    return this.http.get<NotificationStatusSummary>('/api/v1/notifications/status');
  }

  listNotifications(query: {
    status?: NotificationStatus;
    type?: NotificationType;
    page?: number;
    pageSize?: number;
  }): Observable<PaginatedResponse<NotificationAdminItem>> {
    return this.http.get<PaginatedResponse<NotificationAdminItem>>('/api/v1/notifications', {
      params: buildParams(query),
    });
  }

  retryNotification(id: string): Observable<NotificationAdminItem> {
    return this.http.post<NotificationAdminItem>(`/api/v1/notifications/${id}/retry`, {});
  }

  getStats(query?: { from?: string; to?: string }): Observable<StatsSummaryResponse> {
    return this.http.get<StatsSummaryResponse>('/api/v1/stats', {
      params: buildParams(query ?? {}),
    });
  }
}
