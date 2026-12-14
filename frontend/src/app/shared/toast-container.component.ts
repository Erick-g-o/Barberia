import { Component, inject } from '@angular/core';
import { ToastService } from '../core/services/toast.service';

@Component({
  selector: 'app-toast-container',
  template: `
    <div
      class="fixed top-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      role="status"
      aria-live="polite"
    >
      @for (msg of toast.messages(); track msg.id) {
        <div
          class="pointer-events-auto animate-enter flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-md"
          [class]="
            msg.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
              : msg.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                : 'bg-carbon-900/95 border-copper-500/40 text-ivory-100'
          "
        >
          <span class="leading-snug">{{ msg.text }}</span>
          <button
            type="button"
            (click)="toast.dismiss(msg.id)"
            class="shrink-0 text-ivory-400 hover:text-ivory-100 px-1"
            aria-label="Cerrar notificación"
          >
            ✕
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  protected readonly toast = inject(ToastService);
}
