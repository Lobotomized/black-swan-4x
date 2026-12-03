# Black Swan — Details pass (build prompt v2)

You are continuing work on **Black Swan**, the TypeScript 4X at `C:\Projects\BlackSwanGame` (container copy: `/home/user/black-swan-4x`). The first version is complete. Read `docs/build-prompt.md` and `docs/mechanics-notes.md` first, because everything there still holds unless this document overrides it.

Work without asking questions. Keep animations simple. Keep the cartographer's ink-map style for every new screen. Everything must work on PC and phone. Information hiding still applies: the client only ever receives a `PlayerView`, and nothing in this pass may leak hidden knowledge.

When you are done:
- All tests pass, with new tests for the engine changes.
- AI-vs-AI simulations still give medians near 60 turns.
- Each new UI flow is checked in a browser at desktop and phone sizes.

---

## 1. Pondering rework (engine change, do this first)

**Rules**
- Each player ponders **exactly one topic at a time**: one global slot per player, not one per city or unit.
- Switching topics keeps the progress already made on the old topic, because progress per topic still stacks. A pre-rolled hidden result stays tied to its topic.
- **Ponder power** = `cityPonderPower (2) × number of cities owned` + the sum of all ponder power modifiers.
  - Progress per turn equals ponder power.
  - Ponder power is never below 0. At 0, no progress is made, and the UI says so.
- Units no longer ponder by themselves. The "thinker" role and the "can ponder" flag go away. A unit's only contribution to pondering is through ponder power modifiers.
- The available topics stay the same: Everything, tiles/terrain, enemy units, buildings, knowledge already owned.
  - Topics that need a target (a tile, an enemy unit type) still need that target to be visible or remembered. The player picks the target when choosing the topic.

**Grammar**
- Add an action `ponderPower(±n)`. It is allowed on unit, building, tech and global hosts.
  - On a unit it is a passive aura that counts while the unit is alive.
  - On a building it counts while the building stands.
  - On a tech it is permanent.
  - Triggered variants are allowed, e.g. "on kill: +1 ponder power for 3 turns". Duration-limited versions are fine, but permanent stacking on repeating triggers stays forbidden.
- Cost model:
  - `+n` costs budget, like a stat.
  - `−n` refunds budget, and is a drawback that lets strong units and buildings exist.
  - Clamp the per-host magnitude to ±3.
  - The validator must keep −n hosts from appearing before the player can reasonably have at least 2 cities' worth of power. For example, no −n on tier-1 units.
- Content generator:
  - Replace the thinker role with a "sage" role: weak dice and +1 to +2 ponder power.
  - Give some striker and hybrid units −1 or −2 ponder power as a drawback, in exchange for better dice.
  - Some study buildings give +ponder power.
- `describeEffect` text: "+2 ponder power", "−1 ponder power while alive".

**AI**
- Picks one topic. The heuristic: prefer the topic with the most stored progress relative to a cheap estimate, otherwise Everything.
- Values sage units by their ponder power.
- Avoids building −n units when its own ponder power would drop below about 2 per city, unless it is at war and losing.

**UI**
- The knowledge panel shows the current topic, current ponder power with a breakdown on tap (cities, units, buildings, techs, each line with its source), and a progress bar per topic.
- Thresholds stay hidden, so the bar shows only the progress amount, never the total.

Update tests:
- single slot
- switching keeps progress
- power scales with city count
- modifiers apply and clamp at 0
- the validator rejects −n on tier-1 units

Re-run the balance sims and retune `TIER_COST` and `topicFactor` so pondering pace stays roughly as before for a 2–3 city empire.

---

## 2. City territory must be obvious

- Fill each owned tile with the owner's color as a light ink wash, about 18–25% opacity, layered under terrain glyphs.
- Draw a thicker, owner-colored border on the outer edge of each **city's** territory, not only the empire's outer edge. Between two cities of the same player, use a thin dashed line.
- Hovering (PC) or tapping (mobile) a city highlights exactly that city's tiles (stronger wash and a glow edge). Its radius is also listed in the city panel.
- Territory of other players is drawn the same way, but only on explored tiles.
- The territory layer must stay cached and only rebuild when ownership changes, so it doesn't hurt performance.

---

## 3. Know what you build before you build it

- Every entry in the production queue picker has an info button, and a long-press on mobile, that opens a **card**:
  - **Unit:** name, sigil, Attack Die and Defense Die with all faces drawn (effect faces with their effect text), Movement, ponder power modifier, passive and triggered effects, production cost, required resources (with whether you have them), and which upgrades from your techs it would spawn with.
  - **Building:** name, glyph, what it does (all effects in plain text), cost, required resources, slot usage (x/4 in this city).
  - **Settler:** the same card format.
- Items whose resources you don't have stay visible but greyed out, with the missing resource named.
- The cards reuse the same component as section 4.

### 3b. Resource requirements must be obvious everywhere

- **Queue picker rows** show each required resource as a small glyph with an amount (e.g. ⟡×2) right next to the production cost, not only inside the card. Items that need no resource show nothing extra.
- Every glyph is colored by status:
  - **have:** normal ink
  - **known, but not worked by any of your cities:** red outline, with the hint "not in your territory"
  - **not discovered:** never happens in the list, since you can't know an item that needs an unknown resource. If generation allows it, show "requires an unknown resource" with no name.
- **Queued items** whose resource is lost (a city captured, a tile lost) show a red resource glyph in the queue and a chronicle line: "Production of X stalled: needs Y".
- **The resource's own card and tile panel** list every known unit and building that needs it, so you can see the link in both directions.
- In the **Knowledge tree**, a resource node's card lists its dependent items the same way.
- The **Tech screen** and **unit cards** show the unit's resource needs next to its cost.
- The **engine and view** must expose, per known item, `requires: {resourceId, amount}[]` and per resource the player's current access or amount, so the client never infers this itself.

---

## 4. Unit cards for units on the map

- Tapping or clicking any unit opens its card.
- **Own unit:** everything from section 3, plus current state (position, this turn's orders, kills or history if tracked) and a list of upgrades applied (see section 7).
- **Enemy unit:** type name and sigil. Dice faces you have **seen** in combat (`seenFaces`) are drawn, and unseen faces are drawn as blank "?" faces. Movement and other stats are shown only if the unit type is known (`seenUnitTypes`, or discovered through pondering enemy units). Effects you haven't learned are not shown. Upgrades the enemy has are never shown unless a grammar effect reveals them.
- All of this comes from `PlayerView`. The server must never send unseen faces.

---

## 5. Knowledge and tech as a tree

- A new **Knowledge** screen shows everything the player knows as a tree or graph: discoveries (units, buildings, resources, bonus mechanics) and techs.
- Edges come from how each item was found. The item it was pondered from (the topic or source item) is the parent. Techs attach to their subject (unit, building, resource or knowledge). Items from "Everything" attach to a root node.
- **Only known items are shown.** No placeholders, no "?" nodes, nothing that hints at the size or shape of the hidden tree.
- Each node uses its glyph or sigil and name. Tapping a node opens its card (section 3 or 4 format, or effect text for bonuses and techs) and shows the turn it was found.
- Layout: a simple layered tree from the root, drawn in ink style. It supports pan and zoom with the same input code as the map. It must stay readable with 40+ nodes on a phone.
- The engine must record `foundFrom` and `turnFound` for every known item and tech, if it doesn't already.

---

## 6. Discovered resources appear on the map

- Once a player discovers a resource, its glyph is drawn on every **explored** tile that carries it, including tiles explored before the discovery.
- Undiscovered resources are never drawn and never sent in the view. Add a test that the view strips them.
- The tile panel lists the resource, which units and buildings need it, and whether one of your cities works it, meaning it is inside your territory.
- The resource glyph style matches the ink set: small, sits in a tile corner, and doesn't hide the terrain glyph.

---

## 7. Tech screen and upgrade visibility

- A new **Tech** screen lists every unit type you can build (and have built), each row with:
  - Base stats (both dice, Movement, ponder power).
  - Each upgrade applied to that type, in order: the tech name, what it changed (e.g. "Attack face 3 → 5", "+1 Movement"), and the turn it was gained.
  - The current resulting stats.
  - The number of units of that type you have alive.
- Also show building techs and global techs in their own sections.
- On the map, upgraded units get a small upgrade mark: tick marks under the sigil, one per upgrade, up to 3, then "+n".
- In the unit card, upgraded faces and stats are highlighted, and each highlighted value names the tech that changed it.
- The engine must keep an upgrade log per player and unit type (`techId`, change description, turn) rather than only the merged `unitMods`.

---

## 8. Water: map, units, grammar

Today water is about 16% of tiles, impassable, and the map keeps only one landmass. Make water a real part of the game.

**Map**
- Raise water to about 25–35%. Add inner seas, lakes and coastlines with bays.
- Allow small islands again, removing the "largest land component only" rule.
- **Every capital must still be reachable from every other capital by land.** Because the tree is random, a player may never discover a ship, so a war must never depend on one. Capitals stay on the main landmass. Islands are optional prizes, reachable only through naval or amphibious units.
- City placement rules (distance ≥ 3) stay. A city is **coastal** if any tile in its territory is water.

**Water tiles in territory**
- Water tiles count toward city tiles for production at a lower rate than land: 1 per 4 instead of 1 per 3.
- Water can carry generated resources. Generate 1–2 water-only resources, tied to `water` like land resources are tied to their terrain.
- Water is a ponder topic (`terrain:water`), the same as the other terrains.

**Unit domains**
- Each unit type gets a domain: `land` (the default), `water` or `amphibious`.
  - **Water** units move only on water tiles. They can only be built in coastal cities. The production picker greys them out elsewhere with the hint "needs a coastal city".
  - **Amphibious** units move on both. On the tile type that isn't their main one, they suffer the grammar's "out of element" penalty: −1 on every die face, shown on their card.
- Combat between domains:
  - A water unit can attack a land unit or a city on an **adjacent coastal tile** without moving. This is a "bombard" style assault: attack is rolled against defense, ties go to the defender, and the attacker never enters the land tile.
  - Water units can damage and kill, but **cannot capture or destroy cities**. Only land or amphibious units entering the city tile can do that. Bombarding a city only reduces its walls, through the existing wall mechanic, and never takes it.
  - Land units cannot attack water tiles unless the grammar gives them that, for example "can attack adjacent water".
  - All other collision rules (simultaneous entry, swaps, 3+ units in pairs) apply unchanged to units that share a domain on the same tile type.
- **Transport** is done through the grammar, not as a hard-coded rule. A water unit can roll the action `carry(n)`. A land unit that moves onto a friendly carrier with free capacity embarks. It moves with the carrier, and disembarks by moving onto adjacent land. If the carrier dies, its cargo dies. Keep capacity at 1–2, and keep the engine logic simple and deterministic.

**Grammar additions**
- Conditions: `onWater`, `onLand`, `adjacentToWater`, `inCoastalCity`, `targetIsNaval`.
- Actions:
  - `grantAmphibious`, for techs that let a land unit type enter water.
  - `carry(n)`, for water units.
  - `canAttackWater`, for land units.
  - `waterMovement(+n)`.
  - `coastalDefense(+n)`, for city defense dice against naval attacks.
- Buildings: a "harbor" family, with procedural names, that can only be built in coastal cities. Examples:
  - +production from water tiles
  - cheaper water units
  - +1 city radius on water only
  - +ponder power from water tiles
- Techs can target water units the same as land units. The Tech screen (section 7) groups units by domain.
- Validator:
  - Water-only effects (`onWater`, `waterMovement`, `carry`) are rejected on hosts that can never be on water.
  - `carry` is rejected on land units.
  - Every water unit must be reachable by the generator only after at least one coastal-relevant node exists. Rule: water units have tier ≥ 2, or a terrain:water source.

**Content generation**
- Generate 2–3 water unit types and 0–1 amphibious type per match, using the same role budgets (striker, guard, runner, sage, hybrid). A water runner with `carry(1)` should be common but not guaranteed.

**AI**
- Builds water units only if it has a coastal city and a reason. Reasons:
  - an enemy coastal city or unit within reach by sea
  - an island worth settling
  - enemy naval units threatening its coast
- Uses carriers to settle islands when land is scarce.
- Keeps 1 water guard near a threatened coastal city.

**UI**
- Water units have a distinct sigil frame: a wave underline.
- Bombard attacks are shown with a dotted arc, not a movement path.
- Embarked units appear as a small badge on the carrier.
- Cards show the domain and any out-of-element penalty.

**Tests**
- Capitals are connected by land on every generated map (500 seeds, all shapes).
- Water units can't leave water.
- Bombard can't capture.
- Carry: embark, move, disembark, and cargo dies with the carrier.
- Water-only effects are rejected on land hosts.

---

## Order of work

1. Pondering rework (engine, grammar, AI, tests, rebalancing sims).
2. Engine and view data for the UI: `foundFrom`, `turnFound`, the upgrade log, resource visibility, enemy unit knowledge.
3. The shared card component, then the build cards and unit cards.
4. Territory rendering.
5. Resource glyphs.
6. The Tech screen and map upgrade marks.
7. The Knowledge tree screen.
8. Water: map generation, domains, combat, carry, grammar, content, AI, UI (section 8). Re-run sims, because naval play may lengthen games.
9. Browser checks on desktop and phone, the full test suite, sims, and an updated README and `docs/mechanics-notes.md`. Commit in logical steps.
