# Build prompt: Black Swan 4X (v1)

> Prompt for Claude to build the first playable version. Source of truth for decisions: `mechanics-notes.md` in this folder. Items marked **[default]** were not explicitly decided by Ivan; change them here before the build starts.

---

## Your role and goal

You are building the first playable version of **Black Swan**, a turn-based 4X strategy game in **TypeScript** that runs on **PC and mobile**. The defining idea is **unknowability**: the knowledge tree, resources, units, buildings and effects are procedurally generated every match from a composable effect grammar, so nothing a player learned in a previous match tells them what exists in this one. Build so that this pillar is never broken: no hand-authored units, buildings, resources or techs beyond the settler.

Work in small, testable milestones (listed at the end). After each milestone, run the tests, play a few seeded AI-vs-AI matches headlessly, and report results before moving on.

## Design pillar

"Black swan" means **the game cannot be known or learned**, not rare high-impact events. Concretely:
- The knowledge tree is hidden from every player and regenerated each match.
- Players discover what exists only by pondering things in the world.
- Enemy dice faces, resources and knowledge are hidden until revealed in play.

## Rules

### Match setup
- **Seeded and deterministic.** Every match comes from one seed. All randomness (map, content generation, ponder rolls, dice) uses a seeded RNG so any match can be replayed exactly.
- **Grid shape is random per match: triangles, hexes or squares.** All rules use an abstract grid (`neighbors(tile)`, `distance(a, b)`, `tilesWithin(tile, r)`). No rule, effect or AI code may assume a specific number of neighbors.
- **Terrain is a fixed set** (e.g. plains, forest, hills, mountains, water, desert). Only the map layout and grid shape vary.
- **2+ players**, each starting with **only a capital** and **zero knowledge**.
- **Target match length: about 60 turns (soft).** There is no turn limit. Tune map size per player count, ponder times, production costs and tree depth so AI-vs-AI matches average about 60 turns.

### Turns
- **Simultaneous turns, resolved all at once.** All players submit orders, then every player's orders resolve at the same time. No player ever acts before another, and the result never depends on player order or submission order. Internally the engine may use phases (e.g. compute all moves, then all combats), but each phase applies to all players at once, and effects triggered in the same phase resolve simultaneously against the same snapshot.

### Victory
- A player is **eliminated when their capital is destroyed**. The last player standing wins.
- Capitals cannot be moved or rebuilt.

### Cities and economy
- **Cities are the only structures on the map.** There are no tile improvements.
- A city **owns the tiles around it**, radius 1 at founding. **The radius can grow through generated effects** (see the grammar's actions).
- **Buildings exist only inside cities**, and each city has a **maximum number of building slots** (e.g. 4 **[default]**).
- **Production is Civ-style:** each city builds one item at a time from a queue.
- **Settlers** found new cities. **At the start, the settler is the only thing anyone can build.** It costs only city production time, with no resource.
- Every city has a base production rate that progresses its build queue **[default]**. Building generated items also requires the specific resources they list.
- **Resources are generated per match** and are **strictly specific**: each resource is required by particular units or buildings only.
- **Resources come from cities and their buildings.** Which resources a city can produce depends on the **terrain of its owned tiles**, through a terrain → resource mapping generated per match.
- **Resources are hidden** until a player discovers them through pondering.
- **No diplomacy** unless a generated effect grants a diplomacy option (e.g. a truce).

### Pondering (the hidden knowledge tree)
- **Who ponders:** every city, plus unit types that are generated with the `canPonder` flag. Settlers cannot ponder.
- **What can be pondered:**
  - **"Everything"**: pushes toward random knowledge.
  - **A tile** (visible tiles; starting cities ponder nearby tiles): knowledge related to that terrain.
  - **An enemy unit** you can see: knowledge related to it, or counters to it.
  - **An enemy city or building**: related knowledge.
  - **A piece of knowledge you own**: related or derived knowledge, or a tech that upgrades it.
- **Progress is per topic and per player.** It is not a pooled currency, cannot be banked, and cannot be moved between topics.
- **Pondering stacks:** several ponderers on the same topic add their progress together.
- **Progress is kept** when a ponderer switches away from a topic and comes back later.
- **Ponder time is deterministic but hidden.** It is never random and never shown. Bigger results take longer; the cost depends on both the topic and the tier of the result.
- **The result is rolled when the threshold is reached.** It is one of:
  - **Discovery**: new knowledge that unlocks a unit type, a building, a resource, a general bonus or a new mechanic (an effect).
  - **Tech**: an upgrade to the thing that was pondered.
- **Same tree for everyone, random rolls.** The generated tree is identical for all players in a match, but which result a ponder yields is random, **weighted toward knowledge connected to what the player already knows**.
- Trading, stealing and capturing knowledge are out of scope for v1.

### Units and combat
- **Unit stats:** Attack Die, Defense Die, Movement. Plus generated tags, `canPonder`, and a cost (production plus specific resources).
- **One unit per tile.**
- **Dice have custom faces.** A face has a number and optionally an effect (built from the grammar's actions).
- **Hidden faces:** a player doesn't know an enemy's faces until they have seen them rolled or pondered that unit type.
- **Combat happens when two units end up on the same tile:**
  - **Both moved in this turn:** both roll their Attack Die. The higher roll kills the other. **On a tie, both return to their starting tiles.**
  - **One was already there:** the defender rolls its Defense Die against the attacker's Attack Die. The higher roll wins and the loser dies. **Ties go to the defender.**
  - **Units that swap tiles (cross paths) in the same turn fight**, using the both-moved rule.
  - **3+ units entering one tile:** they fight in pairs, highest attack rolls first, and the winner faces the next **[default]**.
- **Every city has a Defense Die.** A unit that moves into an enemy city fights it. If the city loses, a non-capital city is **captured**; a capital is **destroyed** and its owner eliminated.

## The effect grammar (the core of generation)

All generated content is data built from these primitives. The engine interprets the data; there is no per-item code.

**Generated content types:**
- **Resources**, mapped to terrain.
- **Unit types**: dice faces, movement, `canPonder`, cost, tags.
- **Buildings**: take a slot in a city; produce resources, ponder, or unlock units.
- **Effects**: trigger + conditions + action + target.
- **Techs**: upgrades to an existing unit, building, resource or effect.

**Triggers:** start of turn; unit moves or enters a tile; combat starts; a specific die face is rolled; win / lose / tie a combat; ponder completes; city founded or captured; building built.

**Conditions:** terrain of a tile; adjacent to an enemy, a friendly unit or a city; unit type or tag; the owner knows a given knowledge; resource amount ≥ N; the unit moved or stayed this turn.

**Actions:** add, replace or remove a die face; change movement; produce or consume a resource; add ponder progress; reveal hidden faces, tiles or resources; push, retreat or return a unit; survive one lost combat; capture instead of kill; unlock a unit or building; change a city's radius; grant a diplomacy option (e.g. a truce).

**Targets:** this unit; units on or adjacent to a tile; all units of a type; this city; all owned cities; the enemy in this combat.

**Example effect:** "When this unit **enters** a **forest** tile, **add** a *retreat* face to **its** Defense Die."

### Generation requirements
- **The tree is a graph.** Nodes are knowledge items; edges mean "related to / derived from". Entry points are attached to terrain types, unit types, buildings and "Everything". Edges drive the weighted roll odds.
- **Each node has a tier**, which sets its power budget and its ponder cost.
- **Use power budgets.** Every primitive has a cost, and generated items must stay within their tier's budget.
- **Validate everything.** Reject effects that are contradictory, no-ops, impossible to trigger, or loop infinitely.
- **Simulate as part of generation.** Run fast headless AI-vs-AI matches on generated trees to flag degenerate content: a dominant unit, unreachable knowledge, or games far from 60 turns. Regenerate or reweight as needed.
- **Generate names and descriptions procedurally from the effect's parts.** No LLM or AI service anywhere in the game. Use neutral naming, because the theme (science vs magic) is undecided.

## Architecture

- **`core/`**: a pure, deterministic rules engine with no DOM. It covers game state, the grid abstraction (triangle, hex and square implementations), order resolution, combat, pondering and the effect interpreter. The same code runs on client, server and in simulations.
- **`gen/`**: the seeded generators for map, terrain → resource mapping, knowledge graph, units, buildings, effects and names, plus the validator.
- **`ai/`**: an AI that plays with knowledge it has never seen. It must score options from the grammar primitives (e.g. expected dice value, effect value heuristics) and/or by short lookahead simulation, never from hardcoded content.
- **`sim/`**: a headless runner for batches of seeded matches that reports average length, win spread and content usage.
- **`client/`**: a browser app (installable PWA) with simple 2D rendering on canvas, plus touch and mouse input and responsive layout for phones. It handles fog of war, hidden-info display (unknown faces shown as "?"), order entry and turn playback.
- **`server/`**: multiplayer. Clients submit orders and the server resolves the turn with `core/`. Single-player runs the same engine locally against `ai/`.
- **Information hiding:** clients receive only what their player is allowed to know. Never ship the full tree or other players' hidden data to a client.
- **Tests:** unit tests for grid math on all three shapes, combat resolution (every case above), ponder progress, effect interpretation and determinism (same seed and same orders give the same result).

## Milestones

1. **Core engine plus grids:** state, the three grid shapes, movement, simultaneous resolution, combat with custom dice, cities, settlers, capture and elimination. Tested headless.
2. **Generation v1:** knowledge graph, resources, units, buildings and effects from the grammar, with budgets, validator and procedural names. Pondering is wired in.
3. **AI plus simulation:** a baseline AI, the batch simulator, and tuning toward about 60 turns.
4. **Client:** a playable single-player game against the AI in the browser on desktop and mobile.
5. **Multiplayer:** server-resolved simultaneous turns with information hiding.

## Out of scope for v1
- Knowledge trading, stealing and capture.
- Diplomacy, except where an effect grants it.
- Mutating or wild dice faces.
- A final theme and art. Use placeholder visuals and neutral names.
