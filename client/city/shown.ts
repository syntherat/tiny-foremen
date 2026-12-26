// What the app and its interface (app.ts, ui/) ask of the city on the screen: in pictures (scene.ts), or in 3D (client/three/scene.ts).
import type { Trouble } from '../../shared/city/emergencies.ts';
import type { Sky } from '../../shared/city/sky.ts';
import type { CityView } from '../../shared/city/view.ts';
import type { WorldEvent } from '../../shared/events.ts';
import type { CityScene } from './scene.ts';

export type Shown = Pick<CityScene, 'city' | 'isReady' | 'isTurning' | 'facing' | 'covered' | 'dense' | 'seesStreets' | 'showsCard' | 'today' | 'clock' | 'hour' | 'busy' | 'night' | 'airNow' | 'skyWords' | 'followedName' | 'onAgent'
  | 'tell' | 'restore' | 'setView' | 'setPulled' | 'raised' | 'people' | 'callOf' | 'pads' | 'window' | 'setMode' | 'listen' | 'goTo' | 'pick' | 'seeStreets' | 'followNext' | 'fit' | 'zoomBy' | 'rotate'>;
// How to open one. page: where its names and cards go. santa: ms that his flights are ahead of the clock, to try one.
export type Opening = {
  view: CityView; page: HTMLElement; now: () => Date; traffic: number; people: number; trains: boolean; emergency?: Trouble; sky?: Sky; santa?: number;
  onPlanned: () => void; onReady: () => void; onTell: (event: WorldEvent) => void; onRestore: (events: WorldEvent[]) => void; failed: (e: Error) => void;
};
