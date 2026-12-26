# Black Swan: working rules

## Where the rules live

- `src/core/engine.ts` only gathers the rules; import from it as before.
- `src/core/base/` is the core game: the map and units (`world.ts`), effects and verbs, pondering, combat, movement, costs and yields, victory, and the turn itself (`turn.ts`).
- `src/core/mech/` holds one file per optional mechanic: its `xOn` check, its rules, and its `defineMechanic` hooks. A new mechanic gets a new file here (and an `export *` line in `engine.ts`).
- `src/core/mechanics.ts` is the list of how options depend on each other; `src/core/rules.ts` the turn's hook points.

## Every mechanic and option is set from the start menu

Ivan's standing rule: anything that changes how a match plays must be choosable on the start menu, and must offer **Random**. New features follow the same pattern without being asked.

- **Optional mechanics** (whole systems, such as Food and Fog of war) get **On / Off / Random**.
  - Add the flag to `Mechanics` and `DEFAULT_MECHANICS` in `src/core/types.ts`.
  - Add the toggle to `TOGGLES` in `src/client/options.ts` and place its row on the menu (`showMenu` in `src/client/menu.ts`). Its panel, if it has one, goes in its own file in `src/client/panels/`. The server passes `mechanics` through.
  - **Off must leave no trace.** The match plays like the game before the mechanic existed:
    - no generated content for it (buildings, techs, unit traits);
    - no grammar verbs or conditions (list them in `MECHANIC_VERBS` and `MECHANIC_CONDITIONS` in `src/gen/effects.ts`, and only roll a condition when its mechanic is on);
    - no rules in the engine (guard them with a check like `foodOn(state)` or `fogOn(state)`);
    - no UI (the view sends `null`, and the client hides it).
  - Add a test that generates and plays a match with the mechanic off and finds nothing of it.
- **Options that depend on another** (Health battles only exist with turn-by-turn play) are declared once, in `MECHANIC_RULES` in `src/core/mechanics.ts` (`requires`, `requiresAny`, `excludedBy`). From there the menu greys them out and writes "Needs ..." under them, `resolveSetup` switches them off (`settleSetup`), and the engine's `mechanicOn(state, id)` checks them. Do not repeat a dependency anywhere else: the engine's `xOn` checks use `mechanicOn`, and only add checks on the content (such as the Civ 5 tree being in the match). `test/registry.test.ts` checks every dependency leaves no trace when its parent is off.
- **A mechanic's rules plug into the turn's hook points** (`src/core/rules.ts`) instead of adding checks to the turn: `defineMechanic({ id, on, hooks, mods, battle })` with its `xOn` check as `on`. The points are `choices` (what realms chose this turn), `beforeYields` / `realmYields` / `afterYields` (the end of the round), `newTurn`, `thought` and `goldIncome` (parts of a realm's ponder power and gold), the `cityOutput` modifier, and `battle` (a share of strength in a fight). Each hook has an order number (spaced by 100; the core game's own steps are hooks too) that fixes where it runs; pick one that leaves every other mechanic where it was, so old matches play the same. Add a new point when a mechanic needs one rather than an `if (xOn(state))` in the turn.
- A mechanic with its own grammar verbs should also make sure they actually show up when it is on (for example, a guaranteed discovery or unit trait), and a test should check both that they appear when on and never when off.
- **Trees** besides Knowledge (Culture, Magic, ...) are entries in `TREE_DEFS` (`src/core/treeDefs.ts`): name, mark, colour, power, words and themes. A new tree is its mechanic flag and toggle (as above) plus one entry there, added at the end; the generator, engine, view, AI, orders and the client's buttons and tree screen all read the list. Never write `'culture' | 'magic'`: use the tree id (`Lane`). **Skill trees** from the start menu (`NewGameOptions.trees`, rolled by `resolveTrees` into `settings.trees`) add new trees (`s1`, `s2`, ...) or set the built-in ones; each has its own depth, breadth, city yield and rules (`SkillTree.rules`: learn in order, visible, Science, Eurekas), which stand in for the Knowledge tree's while it is worked (`withLane` → `setTreeRules`). Their power is the `treePower` verb. The menu's Skill trees section is `src/client/panels/trees.ts`; the Knowledge tree's **Prebuilt skills** list (`PREBUILT_SKILLS` in `src/core/trees.ts`, resolved in `resolveSetup`) stands for the Civ 5/6 tree and cost options, and presets name their trees (`Preset.trees`) and prebuilt skill (`Preset.tree`) instead of those switches.
- **Map resources** (Stone, the Altars of Nature, Death and Holiness, the Nature, Death and Holy Shrines) are entries in `MAP_RESOURCES` (`src/core/mech/mapResources.ts`): name, density, and what each gives (production to the city, a skill tree's power to the realm, or mana for a school's spells: `shrines.ts`). A new one is its mechanic flag and amount (`Mechanics`, `ExpansionSettings`), one entry there (at the end), its mark in `MAP_RESOURCE_LOOKS` (`src/client/ink.ts`) and its two menu entries in `options.ts`; placement (one resource a tile), the menu rows, the Chronicle, the view, the map, the tooltip and its yield read the list.
- **Ways to win** are mechanics too (`win*` in `Mechanics`, listed in `WIN_IDS`); their numbers are in `VictorySettings`. At least one is always on (`resolveSetup` falls back to Conquest). A new one needs a check in `checkVictory`, an entry in `victoryConditions` (which feeds the Victory panel and the world event), and some AI behaviour that pursues it.
- **Numeric options** (depth, breadth, abundance, ...) get:
  - **presets** that are ranges rolled at match start (the "soft" choices);
  - **Random**, which covers the full range;
  - **Exact**, a typed number (the "strong" choice).
  - Use `SettingChoice` and `resolveChoice`. Ranges such as `DEPTH_RANGE` live in `src/core/types.ts`; the menu entries are in `SETTINGS` in `src/client/options.ts`.
- **All rolling happens in `resolveSetup`** (`src/gen/game.ts`), seeded from the match seed:
  - The same seed and choices always give the same world, so online players agree.
  - Roll new settings **after** the existing ones, so adding a setting never changes what older settings roll for a seed.
- **Defaults reproduce the standard game.** Leaving a new option at its default must not change existing matches.
- **The first Chronicle entry says what was rolled** (the `world` event in `createGame`). Extend it for new settings.
- **The menu opens on the Holy, Death and Nature mode** each time the game loads; it, its Spellbook version and its Dynasties version are the only modes on the main menu; Starter and the rest are under Advanced (Ivan's choice); the player changes anything from there. Choices are still saved in `localStorage` while the page is open (and Bot personalities is kept across loads), and the README's "Start screen settings" table lists every option.

## Checks before pushing

- `npm test` and `npm run typecheck`. `test/golden.test.ts` plays 35 fixed AI matches and compares fingerprints: a change that is meant to leave play alone must keep them; a change meant to alter play regenerates them (`UPDATE_GOLDEN=1 npx vitest run test/golden.test.ts`) and says why in the commit.
- For balance-affecting changes, AI-vs-AI simulations at the extremes of each new option (`npm run sim`).
- When the menu changes, look at it at desktop and phone width.
