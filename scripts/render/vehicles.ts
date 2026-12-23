// The review page of the vehicles (scripts/render-vehicles.ts): each kind in its colours, by where it
// drives. ?night: in the dark. ?turning: one of each class in all 16 headings, and its signals.
import * as Phaser from 'phaser';
import { loadVehicles, Vehicle, type Signals } from '../../client/city/vehicle.ts';
import { tileAt } from '../../client/iso.ts';
import { lightAt } from '../../shared/daylight.ts';
import { HEADINGS, VEHICLES, type Area, type Paint } from '../../shared/vehicles.ts';

const night = location.search.includes('night'), turning = location.search.includes('turning');
const GROUPS: [string, (Area | 'later')][] = [['Farms', 'farm'], ['Villages', 'village'], ['Homes and suburbs', 'homes'], ['Downtown', 'city'], ['Industry', 'industry'], ['Later: buses in step 11, emergencies in step 13', 'later']];
const ZOOM = turning ? 2 : 2.6, W = turning ? 1500 : 1950, light = lightAt(new Date(), night ? 'night' : 'day');

class Sheet extends Phaser.Scene {
  constructor() { super('sheet'); }
  preload(): void { loadVehicles(this, '/client/public/art/'); }
  create(): void {
    this.cameras.main.setOrigin(0, 0).setZoom(ZOOM).setBackgroundColor(night ? 0x20244a : 0x6b7080);
    const text = (x: number, y: number, s: string, size = 9, color = '#ffffff') => this.add.text(x, y, s, { fontFamily: 'system-ui', fontSize: size + 'px', color }).setResolution(4);
    const show = (x: number, y: number, kind: string, paint: Paint, heading: number, signals: Signals = {}) => { const v = new Vehicle(this, kind, paint); v.place(tileAt(x, y), heading, light.glow, 0, signals, -1e4); v.tint(light.tint); };
    let y = 8;
    if (turning) {
      for (const [kind, paint] of [['sedan', 'blue'], ['van', 'white'], ['delivery', 'green'], ['rubbish', 'green'], ['tractor', 'green'], ['bus', 'blue']] as [string, Paint][]) {
        for (let k = 0; k < HEADINGS; k++) show(26 + k * 46, y + 26, kind, paint, k * Math.PI * 2 / HEADINGS);
        y += 52;
      }
      ([['Driving away', {}], ['Braking', { brake: true }], ['Turning left', { turn: -1 }], ['Turning right', { turn: 1 }], ['Braking, turning right', { brake: true, turn: 1 }]] as [string, Signals][]).forEach(([name, s], i) => { text(12 + i * 148, y, name); show(50 + i * 148, y + 40, 'sedan', 'white', Math.PI, s); show(100 + i * 148, y + 40, 'sedan', 'white', 0, s); });
      y += 66;
    } else for (const [title, area] of GROUPS) {
      text(10, y, title, 12);
      let x = 14; y += 17;
      for (const kind of VEHICLES.filter(k => area === 'later' ? k.later : !k.later && k.areas.includes(area))) {
        const step = kind.id.startsWith('bus') ? 54 : 41, wide = Math.max(62, kind.name.length * 4.6 + 8, kind.paints.length * step + 10);
        if (x + wide > W / ZOOM) { x = 14; y += 62; }
        text(x, y, kind.name, 8, '#dfe6f5');
        kind.paints.forEach((paint, i) => show(x + 22 + i * step, y + 36, kind.id, paint, i % 2 ? Math.PI / 2 * 3 : 0));
        x += wide;
      }
      y += 66;
    }
    this.scale.resize(W, y * ZOOM);
    this.time.delayedCall(300, () => { (window as unknown as { ready: boolean }).ready = true; });
  }
}
new Phaser.Game({ type: Phaser.AUTO, parent: 'game', width: W, height: 1000, scene: Sheet, render: { preserveDrawingBuffer: true } as Phaser.Types.Core.RenderConfig });
