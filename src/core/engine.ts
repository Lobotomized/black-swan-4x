// The deterministic rules engine. Pure TypeScript, no DOM.
// All players' orders resolve at the same time: every phase applies to everyone at once,
// and nothing ever depends on player index or the order orders were submitted in.
//
// The rules live in two folders: base/ holds the core game (the map, units, effects, pondering, combat, movement,
// the turn itself) and mech/ holds one file per optional mechanic, each plugging its rules into the turn's hook
// points (rules.ts). This file only gathers them, so the rest of the game imports everything from here.
export * from './base/cities';
export * from './base/combat';
export * from './base/costs';
export * from './base/effects';
export * from './base/helpers';
export * from './base/knowledge';
export * from './base/movement';
export * from './base/naming';
export * from './base/orders';
export * from './base/placement';
export * from './base/pondering';
export * from './base/random';
export * from './base/sight';
export * from './base/turn';
export * from './base/verbs';
export * from './base/victory';
export * from './base/world';
export * from './base/yields';
export * from './mech/actionPoints';
export * from './mech/amenities';
export * from './mech/battleMods';
export * from './mech/borderGrowth';
export * from './mech/characters';
export * from './mech/cityStates';
export * from './mech/civBuildings';
export * from './mech/civCombat';
export * from './mech/civDeficit';
export * from './mech/civEmbark';
export * from './mech/civFood';
export * from './mech/civGrowth';
export * from './mech/civPacts';
export * from './mech/civRoads';
export * from './mech/civTechYields';
export * from './mech/civUnits';
export * from './mech/civUpkeep';
export * from './mech/civWorkerActions';
export * from './mech/civWorks';
export * from './mech/civics';
export * from './mech/diplomacy';
export * from './mech/food';
export * from './mech/generals';
export * from './mech/gold';
export * from './mech/governments';
export * from './mech/greatPeople';
export * from './mech/happiness';
export * from './mech/health';
export * from './mech/housing';
export * from './mech/instantMoves';
export * from './mech/lanes';
export * from './mech/monsters';
export * from './mech/naturalWonders';
export * from './mech/policies';
export * from './mech/population';
export * from './mech/production';
export * from './mech/promotions';
export * from './mech/ranged';
export * from './mech/razeCities';
export * from './mech/realtime';
export * from './mech/religion';
export * from './mech/ruins';
export * from './mech/science';
export * from './mech/seasons';
export * from './mech/sequential';
export * from './mech/siege';
export * from './mech/spells';
export * from './mech/strategic';
export * from './mech/support';
export * from './mech/tradeRoutes';
export * from './mech/wonders';
export * from './mech/workers';
export * from './mech/works';
