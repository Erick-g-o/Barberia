import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PublicBookingComponent } from './public-booking.component';

describe('PublicBookingComponent (flujo de reserva pública sin cuenta)', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PublicBookingComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('exige datos válidos y consentimiento Ley 1581 antes de pasar al paso 2, y nunca asigna barbero automáticamente en el paso 3', () => {
    const fixture = TestBed.createComponent(PublicBookingComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/v1/public/settings').flush({
      openTime: '08:00',
      closeTime: '19:00',
      slotStepMinutes: 30,
      maxAdvanceDays: 60,
      timezone: 'America/Bogota',
    });
    httpMock.expectOne('/api/v1/public/services').flush([
      { id: 'srv-1', name: 'Corte de cabello', durationMinutes: 60, price: 35000 },
      { id: 'srv-2', name: 'Corte + barba + cejas', durationMinutes: 90, price: 50000 },
    ]);
    fixture.detectChanges();

    const comp = fixture.componentInstance as unknown as {
      step: () => number;
      clientForm: { setValue: (v: Record<string, unknown>) => void };
      nextFromStep1: () => void;
      goToStep3: () => void;
      selectedBarberId: () => string | null;
      barbersAvailability: () => { barberId: string }[];
    };

    // Sin consentimiento Ley 1581: no avanza del paso 1
    comp.clientForm.setValue({
      firstName: 'Andrés',
      lastName: 'López',
      phone: '3001234567',
      email: 'andres@correo.com',
      acceptDataPolicy: false,
    });
    comp.nextFromStep1();
    expect(comp.step()).toBe(1);

    // Con consentimiento y celular colombiano válido: pasa al paso 2
    comp.clientForm.setValue({
      firstName: 'Andrés',
      lastName: 'López',
      phone: '3001234567',
      email: 'andres@correo.com',
      acceptDataPolicy: true,
    });
    comp.nextFromStep1();
    expect(comp.step()).toBe(2);

    // Pasa al paso 3: consulta los 5 barberos y NO selecciona ninguno automáticamente
    comp.goToStep3();
    expect(comp.step()).toBe(3);
    const avReq = httpMock.expectOne((r) => r.url === '/api/v1/public/availability');
    avReq.flush({
      date: '2030-06-10',
      service: { id: 'srv-1', name: 'Corte de cabello', durationMinutes: 60 },
      barbers: [
        { barberId: 'b1', displayName: 'Mateo Ríos', photoUrl: null, slots: [{ startsAt: '2030-06-10T13:00:00.000Z', label: '08:00' }], nextAvailableDate: null },
        { barberId: 'b2', displayName: 'Santiago Morales', photoUrl: null, slots: [], nextAvailableDate: '2030-06-11' },
      ],
    });

    expect(comp.barbersAvailability().length).toBe(2);
    expect(comp.selectedBarberId()).toBeNull();
  });
});
