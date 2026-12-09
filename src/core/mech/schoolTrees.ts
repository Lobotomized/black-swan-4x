// A mechanic: Holy, Death and Nature (a Prebuilt skill). Its content is made in src/gen/schooltrees.ts: the knowledge
// tree goes, and three hand-made trees (Holy, Death, Nature) take its place, each a skill tree researched with its own
// power that cities do not make. Its rules live in the shared parts it uses: Schools any city can build (canBuildBuilding),
// the Ranged die (rangedShot), the shiftFaces verb (the Plague Doctor, War Training) and tech bonuses (raise, tree power).
import { mechanicOn } from '../base/helpers';
import type { GameState } from '../types';

/** Holy, Death and Nature: the switch is on and the match holds its trees (so the client hides the empty Knowledge tree). */
export const schoolTreesOn = (state: GameState) => mechanicOn(state, 'schoolTrees') && !!state.settings.trees?.some(t => t.id === 'holy') && !Object.values(state.content.knowledge).some(k => !k.tree);
