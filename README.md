# Black Swan

A turn-based 4X strategy game where **nothing can be known in advance**. Every match generates a new world *and* a new body of knowledge: resources, units, buildings and even game mechanics are composed from an effect grammar, hidden from every player, and discovered only by **pondering** things in the world.

- **Pondering, not a tech tree.** Cities and some units ponder topics: a tile's terrain, an enemy unit, a building, knowledge you already have, or *Everything*. After an unknowable (but fixed) amount of thought, a result is rolled. It is either a **Discovery** (a new resource, unit, building or mechanic) or a **Tech** that upgrades what you pondered. Results are weighted toward what you already know.
- **Dice combat.** Units have an Attack Die, a Defense Die and Movement. Two units that both moved in roll attack against attack; a unit that held its ground rolls defense, and the defender wins ties. If both moved in and tie, both fall back. Dice have **custom faces**, some carry effects, and enemy faces stay **hidden** until you see them rolled or ponder that unit.
- **Simultaneous turns.** Everyone gives orders, then everything resolves at once.
- **Grid shape changes every match:** hexes, squares or triangles.
- **Win by destroying every enemy capital.** Other cities are captured.
- **Art:** a cartographer's ink map. Unknown land is blank parchment, and unit sigils are generated from their stats.

## Running it

Requires Node 20+.

```bash
npm install
npm run dev        # play in the browser at http://localhost:5173 (single player and hotseat)
```

**Online multiplayer**

```bash
npm run build      # build the client into dist/
npm run server     # serves the game and the multiplayer socket on http://localhost:8787
```

Open the server URL on each device. One player picks the seats and presses **Host these seats online**, then shares the 5-letter code. The others enter the code and press **Join**. The match starts when every human seat is filled. Matches are saved under `saves/` and survive a server restart. Add `?rejoin=1` to the URL to return to your last online match.

**Phones:** the client is responsive and installable as a PWA (Add to Home Screen) when served over HTTPS.

**Other commands**

```bash
npm test                     # rules, generation and information-hiding tests
npm run typecheck
npm run sim -- 20 2          # 20 headless AI-vs-AI matches with 2 players: length and win spread
npm run sim -- 10 4 tri      # 4 players on triangle grids
```

## Controls

- **Tap or click** a unit or city to select it. With a unit selected, tap a tile to send it there. It keeps marching over the following turns.
- **Drag** to pan. **Pinch** or use the **mouse wheel** to zoom.
- City panel: choose what to build and what to ponder. Unit panel: hold, found a city (settlers), or ponder (units that can).
- **Knowledge** lists your discoveries. **Chronicle** shows what happened last turn. **Enter** ends the turn.

## Code layout

| Folder | What it does |
| --- | --- |
| `src/core` | Deterministic rules engine (no DOM): grid abstraction, simultaneous resolution, combat, pondering, effect interpreter, and `viewFor()` information hiding. |
| `src/gen` | Seeded generators: map, resources, units, buildings, effect grammar and validator, knowledge graph, techs, procedural names. |
| `src/ai` | Generic AI. It judges content by its parts (dice, movement, effect cost) and only uses what its player could know. |
| `src/sim` | Headless batch simulator used for tuning. |
| `src/client` | Browser client: ink renderer (canvas), panels, menus, local and remote sessions. |
| `src/server` | Node WebSocket server for online play. |
| `docs/` | The agreed mechanics notes and the build prompt this was built from. |

## Decisions made during the build

These went beyond the agreed spec. Each one is easy to change.

- **Supply limit:** each city supports 4 units, plus 2 more (`unitsPerCity` in `src/gen/game.ts`). Without it, AI armies grew without bound and jammed the map.
- **Wall erosion (late-game pressure):** from turn 70, every 6 turns each city loses its strongest wall face. The simulations showed some games dragging, so this follows the agreed "add pressure only if games drag". Settings: `erosionStart` and `erosionEvery`.
- **Truces** (a generated mechanic) can't be renewed back to back. After one ends there is a 12-turn cooldown. Without it, two players could stay locked in a truce forever.
- **Generated effects that stack permanently** (for example "add a wall face") may only fire on one-time triggers such as "when built", so they can't grow every turn.
- **Starting units:** everyone starts with a capital only. At first only settlers can be built.
- **Settlers** cost 14 production. A city can't be founded within 2 tiles of another city.
- **Map size** scales with the number of players. Triangle maps get slightly more tiles to keep travel distances similar.

## Match length (AI vs AI, 80 seeds for 2 and 4 players, 40 for 3)

| Players | Median turns | Middle half |
| --- | --- | --- |
| 2 | about 55 | 38–67 |
| 3 | about 55 | 45–96 |
| 4 | about 86 | 60–115 |

Two-player matches hit the 60-turn target. Matches with 4 players run longer, because three capitals have to fall. About 3–8% of AI-vs-AI matches still stall past 200 turns.
