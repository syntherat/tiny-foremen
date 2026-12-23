// Every project, for the plan drawer (client/city/ui/drawer.ts).

import type { ProjectInfo } from './town.ts';

// started: it has a city. fog: known from Claude's records, never started.
// hidden: in the fog, and not listed.
export type ProjectState = 'started' | 'fog' | 'hidden';

type Started = ProjectInfo & { used: number }; // ms: when Claude last worked there, or you last visited
type Unstarted = { folder: string; name: string; used: number; hidden: boolean };

export type Chart = { islands: Started[]; fog: Unstarted[] };
