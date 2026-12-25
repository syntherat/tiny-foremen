// A project's city in the app: its picture (scene.ts), what the user holds on to (ui/desk.ts),
// and what the server says is going on. 
import { ART_AT } from '../artAt.ts';
import * as Phaser from 'phaser';
import type { Bell } from '../bell.ts';
import { askLabel } from '../agentLooks.ts';
import type { Blueprint } from '../blueprint.ts';
import { DENSE, PHONE } from '../device.ts';
import { originOf } from '../modernBuildings.ts';
import { api, callCity, fetchChart, setProject, setState } from '../projects.ts';
import { eventsOn } from '../../shared/city/events.ts';
import { viewAt, withFair } from '../../shared/city/fair.ts';
import { TROUBLES } from '../../shared/city/emergencies.ts';
import { sampleSky } from '../../shared/city/sky.ts';
import { flightAt } from '../../shared/city/season.ts';
import { cityName, type CityView } from '../../shared/city/view.ts';
import type { WorldEvent } from '../../shared/events.ts';
import type { PulledNews } from '../../shared/pulled.ts';
import { Terrain, terrainOf } from '../../shared/terrain.ts';
import type { Health } from '../../shared/version.ts';
import { cityLabel, projectLabel, type ProjectInfo } from '../../shared/town.ts';
import { wishes } from './fireworks.ts';
import type { Picture } from './pictures.ts';
import { CityScene } from './scene.ts';
import { Desk } from './ui/desk.ts';
import { Work } from './ui/work.ts';
import { Chats } from './ui/chats.ts';
import { Sides } from './ui/sides.ts';
import { button } from './ui/parts.ts';
import { fetchCity, type City } from './view.ts';
import './city.css';
import './phone.css';

const PAINTERS = PHONE ? 1 : Math.max(2, Math.min(3, (navigator.hardwareConcurrency || 4) >> 1)); // they paint the land

// The city's clock: the real one. To try another: ?date=2026-12-24 (or 2026-12-24T23:59:50), ?hour=8.5, &weekend=1, and &pace=60 for a minute a second;
// ?event=match: the next day with one, 40 minutes before it starts, or &after=-10 minutes from its end (docs/events.md).
function clockOf(search: string, plain: CityView, land: Terrain): () => Date {
  const q = new URLSearchParams(search), hour = q.get('hour'), pace = Number(q.get('pace')) || 1, began = Date.now(), date = q.get('date'), from = date ? new Date(date.length > 10 ? date : `${date}T12:00`) : new Date();
  const kind = q.get('event'), biome = kind ? land.biome : undefined, view = kind ? withFair(plain, land) : plain;
  for (let k = 0; biome && k < 366; k++) {
    const e = eventsOn(view, biome, new Date(from.getFullYear(), from.getMonth(), from.getDate() + k)).find(e => e.kind === kind && !e.off && (hour === null || new Date(e.starts).getHours() === Math.floor(Number(hour))));
    if (e) { const at = q.has('after') ? e.ends + (Number(q.get('after')) || 0) * 60e3 : e.starts - 40 * 60e3; return () => new Date(at + (Date.now() - began) * pace); }
  }
  if (!date && hour === null && pace === 1 && !q.has('weekend')) return () => new Date();
  if (hour !== null) from.setHours(0, Math.round(Number(hour) * 60) || 0, 0, 0);
  if (q.has('weekend')) while ((from.getDay() % 6 === 0) !== (q.get('weekend') !== '0')) from.setDate(from.getDate() + 1);
  return () => new Date(from.getTime() + (Date.now() - began) * pace);
}

// Resolves when the city is on screen.
export async function openCity(city: City, bell: Bell, sheet: Blueprint): Promise<void> {
  setProject(city.folder, false); // the server may have picked it
  const page = document.body.appendChild(document.createElement('div'));
  page.className = 'city-page';
  const parent = document.getElementById('game')!;
  const manifest = await (await fetch(ART_AT + 'city/manifest.json')).json() as Record<string, Picture>;
  const painters = Array.from({ length: PAINTERS }, () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: PHONE ? 'phone' : '' }));

  sheet.draw(city.view, 'streets');
  await sheet.shown();

  // What happens before the city is there waits for it.
  const trouble = TROUBLES.find(k => k === new URLSearchParams(location.search).get('emergency')); // ?emergency=fire: one at once (docs/emergency.md)
  const sky = sampleSky(new URLSearchParams(location.search).get('weather') ?? ''); // ?weather=storm: always that (docs/weather.md)
  const land = terrainOf(city.view), now = clockOf(location.search, city.view, land);
  const santa = new URLSearchParams(location.search).has('santa') ? flightAt(now().getTime()) - now().getTime() - 20e3 : 0; // ?santa: he comes 20 seconds from now (docs/christmas.md)
  let plain = city.view; // the city itself: the scene shows the festival ground in it too, while something is on there
  let ready = false, first: WorldEvent[] = [], early: WorldEvent[] = [], version = city.version, desk: Desk | undefined;
  await new Promise<void>((resolve, reject) => {
    for (const p of painters) p.onerror = e => reject(new Error(e.message || 'the painter stopped'));
    const scene: CityScene = new CityScene({
      view: viewAt(plain, land, now()), painters, page, art: { manifest, url: id => `${ART_AT}city/${id}.webp` },
      // As much as belongs to the hour (docs/traffic.md); ?traffic=0.5 is half of it, 0 only parked cars.
      traffic: Number(new URLSearchParams(location.search).get('traffic') ?? 1) || 0, people: Number(new URLSearchParams(location.search).get('people') ?? 1) || 0, trains: new URLSearchParams(location.search).get('trains') !== '0', // ?trains=0: none
      ...(trouble ? { emergency: trouble } : {}), ...(sky ? { sky } : {}), ...(santa ? { santa } : {}),
      now,
      // The 3D models weigh more than the rest together: fetched once the city is there.
      live: async () => {
        const [{ LiveTurn }, { files }] = await Promise.all([import('./turn.ts'), import('../../scripts/render/build.ts')]);
        files.url = path => path.replace(/^\/assets\//, ART_AT + 'models/');
        return new LiveTurn(parent, key => originOf(scene, key).base);
      },
      onPlanned: () => sheet.draw(city.view, 'railway'),
      onTell: e => desk?.tell(e), onRestore: list => desk?.restore(list),
      onReady: () => {
        ready = true;
        wishes(page, city.folder, { now, night: () => scene.night, land: () => scene.pads(), kept: !new URLSearchParams(location.search).has('date') });
        scene.restore(first);
        for (const e of early) scene.tell(e);
        early = [];
        waiting();
        resolve();
      },
    });
    const game = new Phaser.Game({
      type: Phaser.AUTO, parent: 'game', backgroundColor: '#2f6f94',
      scale: DENSE === 1 ? { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight } : { mode: Phaser.Scale.NONE, width: innerWidth * DENSE, height: innerHeight * DENSE, zoom: 1 / DENSE },
      render: { mipmapFilter: 'LINEAR_MIPMAP_LINEAR' }, scene,
    });
    if (DENSE > 1) addEventListener('resize', () => game.scale.resize(innerWidth * DENSE, innerHeight * DENSE));
    // The graphics card lost its pictures and is back: the page keeps no copy of the big ones (client/hills.ts), so it starts again.
    game.canvas?.addEventListener('webglcontextrestored', () => location.reload());

    const waiting = () => bell.setWaiting(scene.people().filter(a => a.tone === 'hand').length); // the tab's title blinks
    const travel = (folder: string, name: string) => { void sheet.close('Plan of', name).then(() => { location.search = '?project=' + encodeURIComponent(folder); }); };
    const ring = button('bell', '', '', () => ringer.click()), ringer = bell.button();
    const named = () => { const text = ringer.textContent!.replace(/^\P{L}+/u, ''), words = text[0]!.toUpperCase() + text.slice(1); ring.querySelector('span')!.textContent = words; ring.title = `${words}: ${ringer.title}`; };
    new MutationObserver(named).observe(ringer, { childList: true, characterData: true, subtree: true });
    named();
    const sides = new Sides(page, (left, right) => { scene.covered = { left: left * DENSE, right: right * DENSE }; }), work = new Work(page, sides, () => ready ? scene.people() : [], agent => scene.goTo({ agent }));
    const chats = new Chats(page, sides, work);
    scene.onAgent = agent => work.pick(agent);
    desk = new Desk(scene, page, {
      limits: () => work.limits, phone: () => work.mayPhone, name: cityName(city.view), project: city.view.name, rename: name => callCity(city.folder, name), tools: [ring, chats.toggle, work.toggle, work.another], meet: agent => work.pick(agent), covered: on => sides.tuck(on),
      plans: async () => {
        const { islands, fog } = await fetchChart();
        return {
          plans: islands.sort((a, b) => Number(b.folder === city.folder) - Number(a.folder === city.folder) || b.used - a.used).map(p => ({
            name: cityLabel(p, islands), ...(p.city ? { project: projectLabel(p, islands) } : {}), here: p.folder === city.folder, working: p.workers, needsYou: p.asking > 0,
            view: async () => { if (p.folder === city.folder) return plain; const c = await fetchCity(p.folder, true); return typeof c === 'object' ? c.view : undefined; },
            open: () => travel(p.folder, p.city ?? p.name),
          })),
          more: fog.filter(f => !f.hidden).sort((a, b) => b.used - a.used).map(f => ({ name: f.name, detail: f.folder, open: async () => { await setState(f.folder, 'started'); travel(f.folder, f.name); } })),
        };
      },
    });

    // The festival ground comes and goes with what is on there.
    let shown = scene.city;
    setInterval(() => { const view = viewAt(plain, land, now()); if (ready && view !== shown) { shown = view; void scene.setView(view); } }, 20e3);

    // The user called it something else: the airport, the festival and the match go by that name too.
    const called = (name?: string) => {
      const { called: _, ...rest } = plain;
      plain = { ...rest, ...(name ? { called: name } : {}) };
      shown = viewAt(plain, land, now());
      void scene.setView(shown);
    };

    // The new view, once at a time: the crews build what's new in it.
    let fetching = false;
    const renew = async () => {
      if (fetching) return;
      fetching = true;
      try {
        for (let seen = 0; seen !== version;) {
          seen = version;
          const c = await fetchCity(city.folder);
          if (typeof c === 'object') { version = seen = c.version; plain = c.view; shown = viewAt(plain, land, now()); void scene.setView(shown); }
        }
      } catch { /* the server stopped: it says its version again when it's back */ } finally { fetching = false; }
    };

    const source = new EventSource(api('/api/events')); // reconnects by itself
    // Back after an update: the page is from the old version, so it starts again.
    let running = '';
    const whichOne = async () => {
      const { version: now } = await (await fetch('/health')).json() as Health;
      if (!now || now === running) return;
      if (running) { location.reload(); return; }
      running = now;
      await readyThen(async () => desk?.is(now));
    };
    source.onopen = () => { desk?.online(true); void work.renew(); whichOne().catch(() => { /* gone again: it asks once more when it is back */ }); };
    source.addEventListener('terminals', () => void work.renew());
    source.onerror = () => desk?.online(false);
    source.onmessage = message => {
      const e = JSON.parse(message.data) as WorldEvent;
      if (!ready) { early.push(e); return; }
      const asked = scene.people().some(a => a.key === `${e.sessionId}:${e.agentId}` && a.tone === 'hand');
      scene.tell(e);
      if (e.kind === 'ask' && !asked) bell.ring(askLabel(e));
      waiting();
    };
    source.addEventListener('snapshot', message => {
      const events = JSON.parse(message.data) as WorldEvent[];
      if (ready) { scene.restore(events); waiting(); } else { first = events; early = []; }
    });
    source.addEventListener('city', message => {
      const now = Number(message.data);
      if (!now || now === version) return;
      version = now;
      if (ready) void renew(); else void readyThen(renew);
    });
    source.addEventListener('pulled', message => {
      const news = JSON.parse(message.data) as PulledNews;
      void readyThen(async () => { scene.setPulled(news.crews); desk?.pulled(news); });
    });
    source.addEventListener('projects', message => {
      const all = JSON.parse(message.data) as ProjectInfo[], here = all.find(p => p.folder === city.folder);
      desk?.others(here ? cityLabel(here, all) : cityName(plain), here ? projectLabel(here, all) : plain.name, all.filter(p => p !== here && p.asking > 0).map(p => cityLabel(p, all)));
      if (here && (here.city ?? '') !== (plain.called ?? '')) void readyThen(async () => called(here.city));
    });
    const readyThen = async (go: () => Promise<void>) => { while (!ready) await new Promise(r => setTimeout(r, 200)); await go(); };
    if (import.meta.env.DEV) Object.assign(window, { city: scene, desk }); // for the checks
  });
}
