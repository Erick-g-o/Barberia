import { Component, computed, input } from '@angular/core';
import type { AppointmentStatus, TimeBlockType } from '../core/models/api.models';

const STATUS_MAP: Record<AppointmentStatus, { label: string; cls: string }> = {
  CONFIRMED: {
    label: 'Confirmada',
    cls: 'bg-copper-500/15 text-copper-300 border-copper-500/35',
  },
  COMPLETED: {
    label: 'Atendida',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  CANCELLED: {
    label: 'Cancelada',
    cls: 'bg-zinc-500/15 text-zinc-400 border-zinc-600/40',
  },
  NO_SHOW: {
    label: 'No asistió',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  },
};

export const BLOCK_TYPE_LABELS: Record<TimeBlockType, string> = {
  BREAK: 'Descanso',
  PERSONAL: 'Pausa personal',
  DAY_OFF: 'Día no disponible',
  VACATION: 'Vacaciones',
  ABSENCE: 'Ausencia',
};

@Component({
  selector: 'app-status-badge',
  template: `
    <span
      class="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium tracking-wide"
      [class]="badge().cls"
    >
      {{ badge().label }}
    </span>
  `,
})
export class StatusBadgeComponent {
  readonly status = input.required<AppointmentStatus>();
  protected readonly badge = computed(() => STATUS_MAP[this.status()] ?? STATUS_MAP.CONFIRMED);
}
