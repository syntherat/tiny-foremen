// Each row has its own zoom. Use the scale sheet to compare sizes across rows.
import { additions } from '../../shared/city/designs.ts';
import { gallery } from './gallery.ts';
import type { Piece } from './scene.ts';

export async function styleSheets(image: (pieces: Piece[], zoom: number) => Promise<string>) {
  const pages: { id: string; html: string }[] = [];
  for (const [id, title, rows] of gallery) {
    let html = `<main id="${id}"><header>Tiny Foremen &nbsp; / &nbsp; ${id === 'compact' || id === 'parking-sites' ? '08.6D' : additions.some(([key]) => key === id) ? '08.6C' : '08.5'} <strong>Building styles &nbsp; / &nbsp; ${String(pages.length + 1).padStart(2, '0')}</strong></header><h1>${title}</h1>`;
    for (const { kind, zoom, options } of rows) {
      html += `<section>${kind}<span>Plots in road cells &nbsp; · &nbsp; ${zoom}×</span></section><div class="row">`;
      for (const { name, plot, pieces } of options) {
        html += `<figure>${await image(pieces, zoom)}<figcaption>${name}<small>${plot}</small></figcaption></figure>`;
      }
      html += '</div>';
    }
    pages.push({ id, html: html + '</main>' });
  }
  return pages;
}
