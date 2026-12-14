import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, RouterLink],
  template: `
    <div class="min-h-screen flex flex-col bg-carbon-950 text-ivory-100">
      <header class="border-b border-carbon-800/90 bg-carbon-950/90 backdrop-blur-md sticky top-0 z-30">
        <div class="mx-auto max-w-5xl px-4 sm:px-6 h-16 flex items-center justify-between">
          <a routerLink="/reservar" class="flex items-center gap-3 group">
            <span
              class="h-9 w-9 rounded-lg bg-gradient-to-br from-copper-400 to-copper-600 text-carbon-950 font-display font-bold text-lg flex items-center justify-center shadow-md"
              aria-hidden="true"
            >
              A
            </span>
            <div>
              <span class="font-display text-lg tracking-wide text-ivory-100 block leading-none">
                ATELIER BARBERÍA
              </span>
              <span class="text-[11px] uppercase tracking-[0.2em] text-copper-400">
                Reservas en línea
              </span>
            </div>
          </a>

          <a
            routerLink="/login"
            class="text-xs font-medium text-ivory-400 hover:text-copper-300 border border-carbon-800 hover:border-copper-500/40 rounded-lg px-3 py-2 transition-colors"
          >
            Acceso personal
          </a>
        </div>
      </header>

      <main class="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-8 sm:py-10">
        <router-outlet />
      </main>

      <footer class="border-t border-carbon-800/80 py-6 text-center text-xs text-ivory-400 px-4">
        <p>Horario general de atención: 8:00 a. m. – 7:00 p. m. · Protección de datos conforme a la Ley 1581 de 2012.</p>
      </footer>
    </div>
  `,
})
export class PublicLayoutComponent {}
