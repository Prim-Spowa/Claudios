import { Component, signal } from '@angular/core';

/** Composant racine de Claudios (écran minimal du socle, ST0). */
@Component({
  imports: [],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App {
  protected readonly title = signal('Claudios');
}
