/** Modelos y contratos exactos según API_DOCUMENTATION.md (`/api/v1`). */

export type UserRole = 'ADMIN' | 'BARBER';
export type AppointmentStatus = 'CONFIRMED' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW';
export type TimeBlockType = 'BREAK' | 'PERSONAL' | 'DAY_OFF' | 'VACATION' | 'ABSENCE';

export interface ApiErrorBody {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  barberId: string | null;
  displayName: string | null;
}

export interface AuthResponse {
  accessToken: string;
  user: SessionUser;
}

// --- Público ---
export interface PublicSettings {
  openTime: string;
  closeTime: string;
  slotStepMinutes: number;
  maxAdvanceDays: number;
  timezone: string;
}

export interface PublicServiceItem {
  id: string;
  name: string;
  durationMinutes: number;
  price: string | number | null;
}

export interface PublicBarberItem {
  id: string;
  displayName: string;
  photoUrl: string | null;
}

export interface AvailabilitySlot {
  startsAt: string;
  label: string;
}

export interface BarberAvailabilityItem {
  barberId: string;
  displayName: string;
  photoUrl: string | null;
  slots: AvailabilitySlot[];
  nextAvailableDate: string | null;
}

export interface PublicAvailabilityResponse {
  date: string;
  service: { id: string; name: string; durationMinutes: number };
  barbers: BarberAvailabilityItem[];
}

export interface ClientPayload {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
}

export interface CreatePublicAppointmentPayload {
  client: ClientPayload;
  acceptDataPolicy: boolean;
  serviceId: string;
  barberId: string;
  startsAt: string;
}

export interface PublicBookingCreatedResponse {
  token: string;
  confirmationUrl: string;
  appointment: {
    status: AppointmentStatus;
    startsAt: string;
    endsAt: string;
    service: string;
    barber: string;
  };
}

export interface PublicAppointmentDetail {
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  service: { name: string; durationMinutes: number };
  barber: { displayName: string };
  clientFirstName: string;
  canCancel: boolean;
  cancelDeadline: string;
}

// --- Panel interno ---
export interface ShopSettings extends PublicSettings {
  id: number;
  minAdvanceMinutes: number;
  clientCancelHours: number;
  updatedAt: string;
}

export interface BarberAdminItem {
  id: string;
  displayName: string;
  phone: string | null;
  photoUrl: string | null;
  isActive: boolean;
  createdAt: string;
  user: { id: string; email: string };
}

export interface ServiceAdminItem {
  id: string;
  name: string;
  category: string;
  durationMinutes: number;
  price: string | number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ClientAdminItem {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  dataConsentAt: string;
  dataConsentVersion: string;
  anonymizedAt: string | null;
  createdAt: string;
}

export interface ClientBarberView {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
}

export interface AppointmentItem {
  id: string;
  clientId: string;
  barberId: string;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  status: AppointmentStatus;
  durationSnapshot: number;
  priceSnapshot: string | number | null;
  source: 'PUBLIC' | 'STAFF';
  cancelReason: string | null;
  createdAt: string;
  client: { id: string; firstName: string; lastName: string; phone: string };
  service: { id?: string; name: string };
  barber?: { id: string; displayName: string };
}

export interface WorkingScheduleDay {
  id?: string;
  barberId?: string;
  weekday: number;
  isWorking: boolean;
  startTime: string;
  endTime: string;
  breakStart: string | null;
  breakEnd: string | null;
}

export interface TimeBlockItem {
  id: string;
  barberId: string;
  type: TimeBlockType;
  startsAt: string;
  endsAt: string;
  reason: string | null;
  createdAt: string;
}

export interface AgendaResponse {
  from: string;
  to: string;
  today: string;
  schedule: WorkingScheduleDay[];
  appointments: AppointmentItem[];
  blocks: TimeBlockItem[];
}

export interface UserAdminItem {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  clientId: string | null;
  barberId: string | null;
  reason: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
  actor: { email: string; role: UserRole } | null;
}

export type NotificationType =
  | 'CONFIRMATION'
  | 'REMINDER_24H'
  | 'REMINDER_1H'
  | 'MODIFICATION'
  | 'CANCELLATION';

export type NotificationStatus = 'PENDING' | 'SENT' | 'FAILED' | 'CANCELLED';

export interface NotificationStatusSummary {
  channel: {
    enabled: boolean;
    configured: boolean;
    apiVersion: string;
    missingEnvVars: string[];
  };
  counts: Record<NotificationStatus, number>;
}

export interface NotificationAdminItem {
  id: string;
  appointmentId: string;
  type: NotificationType;
  channel: string;
  scheduledFor: string;
  status: NotificationStatus;
  attempts: number;
  lastError: string | null;
  providerMessageId: string | null;
  nextRetryAt: string | null;
  sentAt: string | null;
  createdAt: string;
  appointment: {
    id: string;
    startsAt: string;
    status: AppointmentStatus;
    client: { firstName: string; lastName: string; phone: string };
    barber: { displayName: string };
    service: { name: string };
  };
}

export interface StatsSummaryResponse {
  from: string;
  to: string;
  totalClients: number;
  totals: {
    total: number;
    confirmed: number;
    completed: number;
    cancelled: number;
    noShow: number;
    bookedMinutes: number;
  };
  byBarber: {
    barberId: string;
    displayName: string;
    isActive: boolean;
    confirmed: number;
    completed: number;
    cancelled: number;
    bookedMinutes: number;
  }[];
  byService: {
    serviceId: string;
    name: string;
    count: number;
  }[];
}

