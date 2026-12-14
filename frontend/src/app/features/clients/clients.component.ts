import { Component, ElementRef, OnInit, ViewChild, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import type { ClientAdminItem } from '../../core/models/api.models';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { extractApiError, formatDateTime } from '../../core/utils/date.util';

@Component({
  selector: 'app-clients',
  imports: [FormsModule, ReactiveFormsModule],
  template: `
    <div class="space-y-6 animate-enter">
      <div>
        <span class="text-xs uppercase tracking-[0.2em] text-copper-400 font-semibold">
          Protección de datos · Ley 1581 de 2012
        </span>
        <h1 class="font-display text-2xl sm:text-3xl text-ivory-100 mt-1">Directorio de Clientes</h1>
        <p class="text-xs text-ivory-400 mt-1">
          Consulta, actualiza con motivo auditado o anonimiza titulares que ejerzan su derecho de supresión.
        </p>
      </div>

      <section class="rounded-2xl border border-carbon-800 bg-carbon-900 p-6 space-y-5">
        <search>
          <form (ngSubmit)="searchClients()" class="flex flex-wrap gap-2.5">
            <label for="cl-q" class="sr-only">Buscar cliente</label>
            <input
              id="cl-q"
              name="q"
              type="search"
              [(ngModel)]="searchTerm"
              placeholder="Buscar por nombre, apellido, teléfono o correo…"
              class="flex-1 min-w-60 min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-4 py-2 text-sm text-ivory-100"
            />
            <button type="submit" class="min-h-11 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-sm">
              Buscar
            </button>
          </form>
        </search>

        @if (loading()) {
          <p class="text-sm text-ivory-400 py-6">Consultando clientes…</p>
        } @else if (items().length === 0) {
          <p class="text-sm text-ivory-400 py-6">No se encontraron clientes registrados.</p>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left text-sm">
              <thead class="text-xs uppercase text-ivory-400 border-b border-carbon-800">
                <tr>
                  <th class="py-3 pr-4">Cliente</th>
                  <th class="py-3 pr-4">Teléfono</th>
                  <th class="py-3 pr-4">Correo</th>
                  <th class="py-3 pr-4">Consentimiento Ley 1581</th>
                  <th class="py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-carbon-800/70">
                @for (c of items(); track c.id) {
                  <tr>
                    <td class="py-3 pr-4 font-medium text-ivory-100">
                      {{ c.firstName }} {{ c.lastName }}
                      @if (c.anonymizedAt) {
                        <span class="ml-2 rounded bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">Anonimizado</span>
                      }
                    </td>
                    <td class="py-3 pr-4 text-ivory-200">{{ c.phone }}</td>
                    <td class="py-3 pr-4 text-ivory-400">{{ c.email }}</td>
                    <td class="py-3 pr-4 text-xs text-ivory-400">
                      {{ formatDateTime(c.dataConsentAt) }} ({{ c.dataConsentVersion }})
                    </td>
                    <td class="py-3 text-right whitespace-nowrap space-x-2">
                      @if (!c.anonymizedAt) {
                        <button
                          type="button"
                          (click)="openEdit(c)"
                          class="rounded-lg border border-carbon-700 hover:border-copper-400 px-2.5 py-1 text-xs text-ivory-200"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          (click)="openAnonymize(c)"
                          class="rounded-lg border border-rose-500/40 px-2.5 py-1 text-xs text-rose-200"
                        >
                          Anonimizar
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <p class="text-xs text-ivory-400">Total de registros: {{ total() }}</p>
        }
      </section>

      <!-- Modal Editar Cliente -->
      <dialog #editDlg aria-labelledby="cl-edit-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="cl-edit-title" class="font-display text-xl">Actualizar datos del cliente</h1>
        <form [formGroup]="editForm" (ngSubmit)="submitEdit()" class="mt-4 space-y-3 text-sm" novalidate>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="ce-fn" class="block text-xs text-ivory-200 mb-1">Nombre *</label>
              <input id="ce-fn" type="text" formControlName="firstName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
            <div>
              <label for="ce-ln" class="block text-xs text-ivory-200 mb-1">Apellido *</label>
              <input id="ce-ln" type="text" formControlName="lastName" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
            </div>
          </div>
          <div>
            <label for="ce-ph" class="block text-xs text-ivory-200 mb-1">Celular *</label>
            <input id="ce-ph" type="tel" formControlName="phone" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="ce-em" class="block text-xs text-ivory-200 mb-1">Correo *</label>
            <input id="ce-em" type="email" formControlName="email" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div>
            <label for="ce-rs" class="block text-xs text-ivory-200 mb-1">Motivo obligatorio (auditoría) *</label>
            <input id="ce-rs" type="text" formControlName="reason" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex justify-end gap-2.5 pt-2">
            <button type="button" (click)="editDlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-copper-500 text-carbon-950 font-semibold px-5 py-2 text-xs">Guardar</button>
          </div>
        </form>
      </dialog>

      <!-- Modal Anonimizar -->
      <dialog #anonDlg aria-labelledby="cl-anon-title" class="m-auto w-full max-w-md rounded-2xl border border-carbon-700 bg-carbon-900 text-ivory-100 p-6 shadow-2xl">
        <h1 id="cl-anon-title" class="font-display text-xl">Anonimizar datos personales</h1>
        <p class="mt-2 text-xs text-ivory-400">
          Se eliminarán de forma irreversible nombre, teléfono y correo de
          <strong class="text-ivory-200">{{ target()?.firstName }} {{ target()?.lastName }}</strong>,
          conservando únicamente la trazabilidad estadística de citas pasadas (Ley 1581).
        </p>
        <form [formGroup]="anonForm" (ngSubmit)="submitAnonymize()" class="mt-4 space-y-3.5 text-sm" novalidate>
          <div>
            <label for="ca-rs" class="block text-xs text-ivory-200 mb-1">Motivo / radicado de solicitud del titular *</label>
            <input id="ca-rs" type="text" formControlName="reason" required class="w-full min-h-11 rounded-xl border border-carbon-700 bg-carbon-950 px-3 py-2" />
          </div>
          <div class="flex justify-end gap-2.5">
            <button type="button" autofocus (click)="anonDlg.close()" class="min-h-10 rounded-xl border border-carbon-700 px-4 py-2 text-xs">Cancelar</button>
            <button type="submit" [disabled]="busy()" class="min-h-10 rounded-xl bg-rose-600 text-white font-semibold px-5 py-2 text-xs">Anonimizar cliente</button>
          </div>
        </form>
      </dialog>
    </div>
  `,
})
export class ClientsComponent implements OnInit {
  private readonly api = inject(ApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  @ViewChild('editDlg') private editDlg?: ElementRef<HTMLDialogElement>;
  @ViewChild('anonDlg') private anonDlg?: ElementRef<HTMLDialogElement>;

  protected readonly formatDateTime = formatDateTime;
  protected searchTerm = '';
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly items = signal<ClientAdminItem[]>([]);
  protected readonly total = signal(0);
  protected readonly target = signal<ClientAdminItem | null>(null);

  protected readonly editForm = this.fb.nonNullable.group({
    firstName: ['', [Validators.required, Validators.minLength(2)]],
    lastName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required]],
    email: ['', [Validators.required, Validators.email]],
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  protected readonly anonForm = this.fb.nonNullable.group({
    reason: ['', [Validators.required, Validators.minLength(3)]],
  });

  ngOnInit(): void {
    this.searchClients();
  }

  protected searchClients(): void {
    this.loading.set(true);
    this.api.listClients({ search: this.searchTerm.trim() || undefined, pageSize: 50 }).subscribe({
      next: (res) => {
        this.items.set(res.items);
        this.total.set(res.total);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected openEdit(c: ClientAdminItem): void {
    this.target.set(c);
    this.editForm.reset({
      firstName: c.firstName,
      lastName: c.lastName,
      phone: c.phone,
      email: c.email,
      reason: '',
    });
    this.editDlg?.nativeElement.showModal();
  }

  protected submitEdit(): void {
    const t = this.target();
    if (!t || this.editForm.invalid) {
      this.toast.error('Completa todos los campos y el motivo.');
      return;
    }
    const raw = this.editForm.getRawValue();
    this.busy.set(true);
    this.api
      .updateClient(t.id, {
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        phone: raw.phone.trim(),
        email: raw.email.trim(),
        reason: raw.reason.trim(),
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.editDlg?.nativeElement.close();
          this.toast.success('Cliente actualizado.');
          this.searchClients();
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.error(extractApiError(err, 'No se pudo actualizar el cliente.').message);
        },
      });
  }

  protected openAnonymize(c: ClientAdminItem): void {
    this.target.set(c);
    this.anonForm.reset({ reason: '' });
    this.anonDlg?.nativeElement.showModal();
  }

  protected submitAnonymize(): void {
    const t = this.target();
    if (!t || this.anonForm.invalid) {
      this.toast.error('Escribe el motivo de anonimización.');
      return;
    }
    this.busy.set(true);
    this.api.anonymizeClient(t.id, this.anonForm.controls.reason.value.trim()).subscribe({
      next: () => {
        this.busy.set(false);
        this.anonDlg?.nativeElement.close();
        this.toast.success('Datos del cliente anonimizados.');
        this.searchClients();
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(extractApiError(err, 'No se pudo anonimizar el cliente.').message);
      },
    });
  }
}
