# Black Swan 4X: mechanics notes (working draft)

## Design pillar
"Black swan" here means **unknowability and unlearnability**: players can't know what exists to be discovered, and knowledge from past games shouldn't let them solve the game. It does NOT mean rare high-impact events.

## Mechanic 1: Hidden knowledge ("tech tree")
- Not a Civilization-style visible tree. The tree is hidden from all players; nobody knows what can be known.
- Players **ponder** on topics, either directly or by assigning units/buildings to ponder.
- Ponderable topics:
  - Land tiles: yields knowledge related to that terrain.
  - Enemy units: yields knowledge related to them or counters to them.
  - Enemy buildings (and likely other game objects).
  - Knowledge you already own: yields related or derived knowledge.
- After pondering long enough, the result is one of two kinds:
  - **Discovery** (a new "Science", "Magic", etc.) that unlocks a new unit, a general bonus, or a new mechanic.
  - **Tech**, an upgrade to the thing you pondered on.
- Everyone starts with zero knowledge, so the world itself (tiles, enemies) is the starting source of ideas.

### Decisions so far
- **Generated each match.** The knowledge tree is procedurally generated for every game. Ideally even new *mechanics* are generatable (big topic, to be discussed separately).
- **Shared tree, random rolls.** Within a match the tree is the same for all players, but which result a ponder yields (a Tech, or which of the possible Discoveries) is random.
- **Hidden, deterministic ponder time.** Ponder time is not random but is hidden from the player. Bigger or more significant knowledge takes longer.
- **Weighted odds.** The roll's odds are weighted by what the player already knows (related knowledge is more likely).
- **Theme undecided.** "Science"/"Magic" are placeholders for the same thing; the theme isn't chosen yet.
- **Exclusivity, trading, stealing:** deferred.

### Open questions
- Does ponder time scale with the size of the *result* (what you'll get), the *topic* (what you pondered on), or both?
- Procedural generation of the tree and of new mechanics (dedicated discussion later).

## Generation ambition
**Decision: level 3 only (composable effect grammar). No LLM.** Names and descriptions must also come from procedural rules (e.g. built from the effect's parts).

Levels considered:
1. Handmade pool, shuffled each match: easy, but players memorize the pool.
2. Templates with random numbers: easy, risks feeling samey.
3. Composable effect grammar (trigger + condition + action + target, built from engine primitives): genuinely new mechanics from combinations. Needs a fully data-driven engine from day one, plus automated simulation to filter broken or useless results. **Claude's recommendation for the core.**
4. LLM at runtime: good for names, flavor and theme. Can also propose compositions in level 3's grammar, validated by the engine. Writing new code at runtime is not reliable.

## Core loop and map
- **Turn-based, simultaneous turns.** All players give orders, then everything resolves together. Needs clear conflict rules (two units entering the same tile, attacking a unit that moved away, etc.).
- **Target length: about 60 turns per match.** Tuned via map size, ponder times, production costs and how deep the generated tree goes; automated AI-vs-AI simulations check the average. **Soft target**: no turn limit; the game still ends only when capitals fall. Add late-game pressure only if sims show games dragging.
- **Victory: destroy the enemy capital.** A player is out as soon as their capital falls; last one standing wins.
- **Terrain types: fixed set** (only the map layout and grid shape vary).
- **Grid shape is random per match:** triangles, hexes or squares. The engine must treat the grid abstractly (neighbors, distance), and the effect grammar must never assume a shape (e.g. "adjacent", not "6 neighbors").
- **Single-player vs AI and multiplayer: both.** The AI must evaluate knowledge it has never seen, so it has to reason about effects generically (e.g. by scoring the grammar parts or by simulating), not by hardcoded strategies.

### Open questions
- Conflict-resolution rules for simultaneous turns.
- Can a capital be moved or rebuilt?

## Economy and cities
- **Pondering is not a pooled currency.** Each unit/building that ponders pushes progress on *its own* topic each turn; points can't be banked or moved between topics. Several pondering units can work on different topics in parallel.
- **Cities are the only structures on the map.** No tile improvements. Buildings exist only inside cities, and each city has a maximum number of building slots.
- **New cities can be founded.**
- **Production is Civ-style:** each city builds one thing at a time.
- **Start:** each player has only a capital and zero knowledge. The capital can ponder on **"Everything"** (random knowledge) or on a nearby tile.

- **Resources are generated per match** and are strictly specific: each resource builds particular units/buildings. Resources are produced by cities and the buildings inside them.
- **New cities are founded by a settler-type unit.** A city owns the tiles around it.
- **Pondering stacks:** more units on the same topic means faster progress.
- **Progress is kept** per topic when a unit switches away and back.
- Confirmed: no structures on the map besides cities.

- **Terrain drives resources:** a city's owned tiles determine which resources it can produce (mapping generated per match).
- **Resources are hidden** until discovered through pondering.
- **Base content: only the settler.** At the start, settlers are the only buildable thing; everything else comes from knowledge.

### Open questions
- What does a settler cost, given that resources start hidden? (Proposal: a base cost in turns/city growth with no resource.)
- Can settlers (and other units) ponder while on the map?

## Units and combat
- **Unit stats: Attack Die, Defense Die, Movement.**
- **One unit per tile.**
- **Combat happens when two units end up on the same tile:**
  - Both moved there this turn: both roll their **Attack Die**; the higher roll kills the other.
  - One was already there the turn before: the defender rolls its **Defense Die** against the mover's **Attack Die**; the higher roll wins and the loser dies.
  - **Ties: the defender wins.**
  - **Units that swap tiles (cross paths) in the same turn fight.**
- **Every city has a Defense Die**, the capital included. Beating the capital's die destroys it and eliminates the player.
- **Dice have custom faces**, and faces can carry "black swan" style effects, not just numbers. Faces are a prime target for generated knowledge.
- **Pondering:** only some unit types can ponder; every city can ponder.

### Dice faces (approved)
- **Visible faces (changed Dec 2026):** all enemy face values are visible. A face's ability stays hidden until you see it rolled or ponder that unit type. The "reveal faces" verb was removed.
- **Effect faces:** a face can trigger an effect instead of / besides a number (retreat, heal, wound instead of kill, ponder progress on the enemy...).
- Rejected: mutating faces, wild faces.

- **Attack-vs-attack tie (both moved in): both units return to where they started.**
- **Non-capital cities are captured** when they lose (the capital is destroyed).

### Open questions
- 3+ units entering the same tile at once.
- Default unless Ivan objects: 3+ units entering one tile fight in pairs, highest attack rolls first, winner faces the next.

## Diplomacy
- **None by default.** Diplomacy exists only if a generated mechanic grants it (e.g. a knowledge that enables truces or trade).

## Scope and tech
- **Platforms: PC and mobile. Language: TypeScript.**
- Claude's working assumptions (to confirm): runs in the browser (installable PWA; can be wrapped for app stores later), simple 2D rendering to start, seeded RNG so a match is reproducible from its seed. Simultaneous turns suit online play well: players submit orders, the server resolves them.

## Effect grammar (v1, approved by Ivan for the first version)
Generated content types: **resources** (mapped to terrain), **unit types** (dice faces, movement, can-ponder, cost), **buildings** (slot in a city; produce resources, ponder, or unlock units), **effects** (built from the parts below), **techs** (upgrades to an existing thing).

- **Triggers:** start of turn; unit moves / enters a tile; combat starts; a specific die face is rolled; win / lose / tie a combat; ponder completes; city founded / captured; building built.
- **Conditions:** terrain of tile; adjacent to enemy / friendly / city; unit type or tag; owner knows a given knowledge; resource amount >= N; unit moved / stayed this turn.
- **Actions:** add / replace / remove a die face; change movement; produce or consume a resource; add ponder progress; reveal tiles / resources; push / retreat / return a unit; survive one lost combat; capture instead of kill; unlock a unit / building; grant a diplomacy option (e.g. truce).
- **Targets:** this unit; units on / adjacent to a tile; all units of a type; this city; all owned cities; the enemy in this combat.

### Grammar v2 verbs (added Dec 2026)
- **Dice:** reroll (keep best, or force the foe's worst), swap dice, steal a face, curse a foe's face for N turns (shown dashed), explode (max roll rolls again), mirror (copy the foe's roll, sometimes +1), grow or shrink a die.
- **Thought:** steal ponder progress, echo (a finished ponder adds progress to the next), forget (the foe loses a discovery for 2–4 turns), inspire, predict (see a foe's builds and ponder topic for N turns).
- **Movement and survival:** teleport home (a dying unit escapes this way only once), swap places with an adjacent friend, phase past the foe, split into two weaker units on death, sacrifice (death heals neighbours), summon a short-lived unit, decoy (a fake unit only humans can be fooled by).
- **Land:** raze terrain, flood or drain a coast tile, fog (hides land from foes for 2–3 turns).
- **Always-on traits:** convert (beaten foes may join you), ambush (strike first when attacked in cover), upkeep (a drawback that pays for a stronger unit), tribute and plague.
- **Balance:** escapes (teleport, split, phase, swap) and fog, forget, summon and decoy are rare chance effects, so fights still end. AI matches finish about 87–88% of the time within 200 turns.

## Details pass (built from docs/details-prompt.md)

- **Pondering:** one topic per player at a time. Power = 2 per city + building and unit ponder power (may be negative) + effects; never below 0. Grammar: `ponderPower` action (passive or for a few turns).
- **Water grammar:** unit domains land, water, amphibious (−1 per face away from home). Conditions `onWater`, `onLand`, `adjacentToWater`, `inCoastalCity`, `targetIsNaval`. Actions `grantAmphibious`, `carry`, `canAttackWater`, `waterMovement`, `coastalDefense`. Harbors are coastal-only buildings.
- **Hidden abilities:** an effect whose text names a knowledge, resource or unit type you do not know is hidden entirely. Once known, it appears in the Knowledge tree under its unit or building, marked with what revealed it.
- **Deposits:** resources sit on tiles; worked when inside a city's territory.

## Food variant (branch `food-economy`, Dec 2026)
- Ivan asked for one universal resource called **Food**, on top of the generated resources, that limits how many cities + units a realm can have at once, plus grammar verbs for it.
- Limit = 2 per city + 2 per Food deposit in territory + granaries + techs/effects. Each city eats 1, each unit 1 (some tier-3+ units 2). Replaces the supply limit.
- Food deposits are exhausted with time: 25-45 turns of harvest, one used per turn a city works it.
- Over the limit: each turn a random eater starves: a unit that eats Food, or a non-capital city that eats more than it gives (abandoned).
- Verbs: harvest, spoil, forage, siege. Conditions: hungry, foodSpare N. Generated resources and their verbs are unchanged.

## Fog of war (optional)

- Fog already existed (units and cities see `vision` / `cityVision` tiles; `reveal` and `fog` verbs). It is now an optional mechanic, `Mechanics.fog`, on by default so default matches play as before.
- Off: `visibleTiles` returns every tile, every player starts with the whole map explored, and no fog verbs or the `unseen` condition are generated.
- New verbs (fog on only): sight (passive, +1-2 vision for a unit, a city via a building, or the whole realm via a discovery), blind (a foe in a fight sees only its own tile for 1-3 turns), scry (watch the land around the nearest foe city for 2-4 turns), veil (passive unit trait: foes see it only from an adjacent tile). Condition: unseen.
- AI-vs-AI, 20 two-player matches: fog on 20/20 finished (median 67 on seeds 1000+, 57 on seeds 2000+, so mostly seed noise); fog off 19/20, median 38. With the whole map open the AI finds its foe sooner.

## Diplomacy (optional, three parts)

- `Mechanics.peace`, `.trade`, `.lore`, all off by default. With all off, content generation is byte-identical to before (tested).
- Orders carry `diplomacy: DiploOrder[]` (offer / accept / decline). Offers live in `state.deals`, open for 2 turns, answered only in a later turn, resolved in phase 0 before movement. The server sanitizes them with `cleanDiplomacy`.
- Peace reuses the existing truce machinery (`truces`, `atWar`), with an 8-turn cooldown after a peace ends and a 20-turn cap on prolong.
- AI-vs-AI, 16 three-player matches: no diplomacy 15/16 finished (median 67); all three on 13/16 (median 66); peace only 13/16 (51); trade only 15/16 (55); knowledge only 15/16 (86).

## Turn by turn and health battles (optional)

- `Mechanics.sequential`: `resolveTurn` dispatches to `resolveStep`, which runs phases 0-3 for the active player only and phases 4-7 (`endRound`) once the last player of the round has acted. `state.active`, `state.step`; events carry `step` and each view keeps the last round of single turns. `playTurn` fills in AI turns (used by the client session and the server); `awaiting` says whose orders are needed.
- `Mechanics.health` (forced off without sequential): `hp` on units and cities (8 and 12, missing = full). Assault, shore strike, bombard and city assault deal roll difference as damage; a glance does nothing; death or capture at 0. Healing in `healAll` at the round end, blocked by adjacent foes.
- Verbs: heal, toughness, pierce, regenerate; condition wounded. Some units get one of the passives when health is on.
- AI-vs-AI, 12 two-player matches: sequential normal 12/12 (median 82), sequential health 6/12 within 200 turns (median 82).

## Real time (optional third turn order)

- `Mechanics.realtime` (forced off with `sequential`), `settings.tickSeconds` (5-30, rolled last in `resolveSetup` from the `tick` choice). Turn order Random with both toggles random picks each of the three with equal odds.
- The engine is simultaneous play; `playTurn` adds the AI's picks for idle cities and an empty pondering topic for humans (`autoPick`).
- Clock: `LocalSession` and the server (`schedule` / `resolveNow`) time the turn; views carry `clock {ms, tick}`; clients send `draft` orders as they stand (deduplicated), used if the clock runs out before End turn.
