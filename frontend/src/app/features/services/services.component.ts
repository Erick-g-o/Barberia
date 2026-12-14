import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ServiceAdminItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatCop } from '../../core/utils/date.util';

@Component({
  selector: 'app-services',
  imports: [ReactiveFormsModule],
  template: `
    <div class="space-y-6 animate-enter">
      <div class="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">Catálogo configurable</span>
          <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">Servicios y Duraciones</h1>
          <p class="text-xs text-ivory-400 mt-1">
            Modifica nombres, duraciones en minutos y tarifas. Las citas ya reservadas conservan su duración original.
          </p>
        </div>
        <button
          type="button"
          (click)="openCreate()"
          class="min-h-11 rounded-xl bg-copper-500 hover:bg-copper-400 text-carbon-950 font-semibold px-4 py-2.5 text-sm"
        >
          + Nuevo servicio
        </button>
      </div>

      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6">
        @if (loading()) {
          <p class="text-sm text-ivory-400 py-6">Cargando servicios…</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
                <tr>
                  <th class="py-3 pr-4">Servicio</th>
                  <th class="py-3 pr-4">Categoría</th>
                  <th class="py-3 pr-4">Duración</th>
                  <th class="py-3 pr-4">Precio</th>
                  <th class="py-3 pr-4">Estado</th>
                  <th class="py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-carbon-800/70">
                @for (s of items(); track s.id) {
                  <tr>
                    <td class="py-3.5 pr-4 font-semibold text-ivory-100">{{ s.name }}</td>
                    <td class="py-3.5 pr-4 text-xs text-ivory-400">{{ s.category }}</td>
                    <td class="py-3.5 pr-4 text-copper-300 font-medium">{{ s.durationMinutes }} minutos</td>
                    <td class="py-3.5 pr-4 text-ivory-200">{{ formatCop(s.price) }}</td>
                    <td class="py-3.5 pr-4">
                      <span
                        class="rounded-full border px-2.5 py-0.5 text-xs"
                        [class]="
                          s.isActive
                            ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                            : 'border-zinc-600 bg-zinc-800/40 text-zinc-400'
                        "
                      >
                        {{ s.isActive ? 'Activo' : 'Oculto' }}
                      </span>
                    </td>
                    <td class="py-3.5 text-right">
                      <button
                        type="button"
                        (click)="openEdit(s)"
                        class="rounded-lg border border-carbon-700 hover:border-copper-400 px-3 py-1.5 text-xs text-ivory-200"
                      >
                        Configurar
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <dialog #dlg aria-labelledby="srv-dlg-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="srv-dlg-title" class="font-display text-xl">
          {{ editing() ? 'Editar servicio' : 'Crear servicio' }}
        </h1>
        <form [formGroup]="form" (ngSubmit)="submit()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div>
            <label for="sv-name" class="block text-xs text-ivory-200 mb-1">Nombre del servicio *</label>
            <input id="sv-name" type="text" formControlName="name" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="sv-dur" class="block text-xs text-ivory-200 mb-1">Duración (minutos) *</label>
              <input id="sv-dur" type="number" min="15" max="480" step="15" formControlName="durationMinutes" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="sv-price" class="block text-xs text-ivory-200 mb-1">Precio COP (opcional)</label>
              <input id="sv-price" type="number" min="0" formControlName="price" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
          </div>
          @if (editing()) {
            <div class="flex items-center gap-2.5">
              <input id="sv-act" type="checkbox" formControlName="isActive" class="h-4 w-4 accent-copper-500" />
              <label for="sv-act" class="text-xs text-ivory-200">Disponible para reservas públicas</label>
            </div>
            <div>
              <label for="sv-rsn" class="block text-xs text-ivory-200 mb-1">Motivo del cambio (auditoría)</label>
              <input id="sv-rsn" type="text" formControlName="reason" class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
          }
          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="dlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">Guardar</button>
          </div>
        </form>
      </dialog>
    </div>
  `,
})
export class ServicesComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  @ViewChild('dlg') private dlg?: ElementRef<HTMLDialogElement>;

  protected readonly formatCop = formatCop;
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly items = signal<ServiceAdminItem[]>([]);
  protected readonly editing = signal<ServiceAdminItem | null>(null);

  protected readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2)]],
    durationMinutes: [60, [Validators.required, Validators.min(15), Validators.max(480)]],
    price: [''],
    isActive: [true],
    reason: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.loading.set(true);
    this.api.listServices().subscribe({
      next: (list) => {
        this.items.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.form.reset({ name: '', durationMinutes: 60, price: '', isActive: true, reason: '' });
    this.dlg?.nativeElement.showModal();
  }

  protected openEdit(s: ServiceAdminItem): void {
    this.editing.set(s);
    this.form.reset({
      name: s.name,
      durationMinutes: s.durationMinutes,
      price: s.price !== null ? String(s.price) : '',
      isActive: s.isActive,
      reason: '',
    });
    this.dlg?.nativeElement.showModal();
  }

  protected submit(): void {
    if (this.form.invalid) {
      this.toast.error('Revisa el nombre y la duración del servicio (15 a 480 minutos).');
      return;
    }
    const raw = this.form.getRawValue();
    const priceNum = raw.price !== '' ? Number(raw.price) : undefined;
    this.busy.set(true);
    const current = this.editing();

    const obs$ = current
      ? this.api.updateService(current.id, {
          name: raw.name.trim(),
          durationMinutes: Number(raw.durationMinutes),
          ...(priceNum !== undefined ? { price: priceNum } : {}),
          isActive: raw.isActive,
          ...(raw.reason.trim() ? { reason: raw.reason.trim() } : {}),
        })
      : this.api.createService({
          name: raw.name.trim(),
          durationMinutes: Number(raw.durationMinutes),
          ...(priceNum !== undefined ? { price: priceNum } : {}),
        });

    obs$.subscribe({
      next: () => {
        this.busy.set(false);
        this.dlg?.nativeElement.close();
        this.toast.success('Servicio guardado.');
        this.load();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(extractApiError(err, 'No se pudo guardar el servicio.').message);
      },
    });
  }
}
