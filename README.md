# Black Swan

> **Food** is an optional mechanic (start menu: On / Off / Random). With it on, one universal resource sits on top of the generated resources and limits how many cities and units a realm can keep at once. With it off, the game plays as it did before Food. Every mechanic and option is set from the start menu; see `CLAUDE.md`.

## Start screen settings

Each of these can be a **preset** (a "soft" choice that covers a range; the match rolls a value inside it), **Random** (anything in the full range), or an **Exact** number (a "strong" choice). The rolled values are seeded, so a seed plus the same choices always gives the same world, and online players all get the same one. The first Chronicle entry of a match says what was rolled. Choices are remembered between visits.

At least one way to win is always in play: if every victory condition is off or rolls off, Conquest is used. All of them, and everyone's progress, show in the Victory panel from turn one. If two realms win in the same round, the higher score wins.

| Setting | Presets | Random / Exact range |
| --- | --- | --- |
| Mode (preset) | Classic (the defaults: hidden tree, pondering, simultaneous turns, no health), Civilization (the Civilization tree, open tree + Science, policies, wonders, population, production, works, neighbourhoods, ruins, land monsters as barbarians, all diplomacy, turn by turn with health, Conquest or Score), Arcane (spellbook in a Magic tree, two worlds, every kind of monster at tier 3, wonders, population, ruins), Dynasty (action points, policies with a Culture tree, population, works, neighbourhoods, all diplomacy, Score), Wilds (scarce Food ×0.6, every kind of monster at 3-4 lairs per 100 tiles, ruins, seasons, razed cities, Stockpile), Skirmish (small map ×0.6, tree 2-3 deep, nothing extra), Draft (draft mode, 5-8 cards), Chaos (every switch and number Random) | A preset sets every option on the screen (the ones it does not name go back to their defaults); each can still be changed afterwards, and the menu then says Custom. Defined in src/core/presets.ts |
| Map size (tiles, for the number of realms) | Small ×0.6, Normal ×1 (default, the standard map), Large ×1.6, Huge ×2.5 | ×0.5-3. Rolled in resolveSetup after the season length; the world event names it ("a large map of 270 tiles (×1.6)") |
| Tree (generated or pre-built) | Generated (default: a new tree every match), Even Ground (4 tiers ×1), Long Road (6 ×0.8), Broad Plains (3 ×1.5), Tidewater (4 ×1.2, sea-going), Scholars' Path (5 ×1, scholar units), Civilization (5 eras ×1, real-world names), Random (any of these) | A pre-built tree is generated from its own fixed seed, so it is the same in every match that picks it (the map still comes from the match seed), and it sets its own depth and breadth. Each was picked from hundreds of generated trees: every tier has an attacker and a defender, strength rises tier by tier, no resource gates most of the army, there is a transport ship, early study, Food and walls, and 8 AI-vs-AI games all finished with wins spread across seats. Civilization renames the tree after real history: resources (Iron, Horses, Wheat, Gold, Fish...), discoveries (Agriculture, Bronze Working, Writing, Feudalism, Gunpowder...), units by role and era (Warriors, Spearmen, Knights, Musketmen, Galley, Frigate...), buildings (Granary, Library, Walls, Market, University...), and, when in play, wonders, works, policy branches and barbarians. The Civilization mode uses it. Rolled in resolveSetup from its own seed; the world event names it. Defined in src/core/trees.ts and src/gen/themes.ts |
| Knowledge tree depth (tiers) | Shallow 2-3, Standard 3-5, Deep 5-7 | 2-8 |
| Knowledge tree breadth (units, buildings, discoveries per tier) | Narrow ×0.5-0.8, Standard ×0.8-1.2, Wide ×1.2-1.7, Vast ×1.7-2.5 | ×0.5-3 |
| Ranged attacks | On, Off (default), Random | Only with turn-by-turn play (with simultaneous turns it is switched off in resolveSetup). One archer-like land unit in every tier and up to two warships get the ranged verb (range 2, or 3 from tier 3), from their own seed after everything else; cities with walls (a building that adds wall faces) shoot 2 tiles. A shot replaces the unit's move and costs an action point. Dice as always: the shooter's Attack die (a city's wall die) against the target's Defense die (+fortify), ties to the target; the target never strikes back. A hit destroys a unit (health battles: the difference is damage) and cracks a wall face or wears a city down to 1 health, never taking it. The AI shoots the softest foe in range, but a unit marching into a city keeps marching. World event: how many kinds of unit shoot |
| Support units | On, Off (default), Random | In the style of Civilization VI. In each of the first three tiers, the weakest fighter (by Attack die; not an archer; only in a tier with two or more fighters) becomes a support unit, from their own seed after everything else: its Attack die is blanked, it gains the aid verb (the unit it escorts rolls +1, +2 from tier 3) and one more grammar ability that fires (a turn-start or combat effect), which works through the unit it escorts. Move it onto a friendly land fighter that holds still (or a fighter onto a lone support unit) and it joins: one escort per fighter, it rides along (like cargo), and steps off when given a move of its own. A support unit never attacks: its moves stop short of foes and foreign cities. A support unit standing alone, with an enemy fighter on its tile or next to it and no friendly fighter beside it, is captured (also when its fighter falls); an enemy that walks onto it captures it. The AI builds one for every three fighters once it has three, pairs each with the nearest fighter without one (that fighter waits a turn for it), and keeps them out of its armies. In the Civilization tree they are the Battering Ram, Siege Tower, Medic... A ✚ badge marks a fighter with an escort. World event: names the support units. Adds the aid verb |
| Food (the whole mechanic) | On, Off, Random | Off plays like the original game: no Food, supply limit of 4 units per city + 2 |
| Food abundance (deposits and how long they last) | Scarce ×0.5, Standard ×1, Plentiful ×1.5, Lavish ×2 | ×0.5-2 |
| Fog of war (the whole mechanic) | On, Off, Random | Off: the whole map, every city and every unit is visible from turn 1, and no fog verbs are generated |
| Turn order | Simultaneous (default), One after another, Real time, Random (one of the three) | One after another: players move in turn and see each move; production and pondering happen at the end of each round. Real time: like simultaneous, but each turn resolves on a timer |
| Turn every (real time only) | 5 s, 10 s, 20 s, 30 s | Random 5-30 s, or Exact seconds |
| Battles (turn by turn only) | Normal (default), Health, Random | Health: units 8 and cities 12 health; a blow does attack roll minus defense roll (nothing if that is 0 or less) |
| Diplomacy: peace treaties | On, Off, Random (off by default) | Off: no peace offers; truces from abilities still happen as before |
| Diplomacy: resource trade | On, Off, Random (off by default) | Off: no resource trading |
| Diplomacy: knowledge trade | On, Off, Random (off by default) | Off: no trading of discoveries |
| Learn in order | On, Off (default), Random | Nothing can be learned (pondered, researched, traded or stolen) before everything its effect names: the resources a unit, building, work or spell is made of or yields, units its abilities act on, discoveries its conditions ask about. Science plans those steps first; a trade may bundle them |
| Visible tree | On, Off (default), Random | Every discovery in the match, and what leads to it, is on the Knowledge screen from turn one ("The whole tree"; "What you found" is the old view) |
| Discovery (visible tree only) | Pondering (default), Science, Random | Science: pick any discovery on the tree as a goal, however far. Research (the same power as pondering) pays for each missing step on the cheapest way there; refinements can be goals too. Steps cost 1.8× a ponder, since nothing is wasted. Adds the eureka and mentor verbs |
| Magic (spellbook, Global Effects) | On, Off (default), Random | Spells are discoveries in the knowledge tree (found by pondering, or set as a Science goal). The Spells button opens the spellbook: cast a spell by spending resources, on a tile you can see (a foe's unit, your unit, a tile, a foe's city) or on your whole realm or army. The cast happens at the start of the turn's resolution, then the spell rests for its cooldown. Spells use the effect grammar: bolts (smite), curses, blessings, summons, fog, blight, tribute, bounty, Food and more. Each spell has three refinements (stronger, cheaper, quicker, farther-reaching), found by pondering the spell or as Science refinements. Adds the attune and channel verbs |
| Social policies | On, Off (default), Random | In the style of Civilization V. Every city makes 1 culture a turn (one building per match makes more, and some effects add culture). Spend it from the Policies button: embrace a branch (its opening effect), then adopt its four policies one by one (some need another first); adopting all of them grants the branch's crown. The first two branches are open from the start; later ones open after 3 discoveries per place in line, and two of them may shut each other out. Each adoption costs more than the last (and a little more per city). Every opening, policy and crown is generated from the effect grammar around a theme (culture, war, bounty, learning, order). Adds the culture and zeal verbs and the "adopted N+ policies" condition |
| Governments | On, Off (default), Random | In the style of Civilization VI, and independent of Social policies (both can be on). 4 to 6 governments, from their own seed after everything else: each has one bonus (an effect from the grammar, leaning military, economic or diplomatic) and slots for military, economic, diplomatic and wildcard cards; later governments open after more discoveries and have more slots (up to 2 wildcards). 4 to 8 policy cards of each kind (×breadth), from the grammar around their kind's verbs, some open from the start and the rest after more discoveries. From the Government button: take a government, slot cards (a card fits a slot of its kind or a wildcard) and swap them any turn for free; the government can change once every 5 turns and a new one keeps the cards that fit. Effects that fire once (on a building, a founding, a capture) are never rolled, so swapping gains nothing. One building per match carries the charter verb (+1 wildcard slot while its city stands). The AI takes the open government with the most slots and fills it with its strongest cards. In the Civilization tree governments and cards take real-world names (Chiefdom, Autocracy, Oligarchy...). World event: how many governments and cards. Adds the charter verb |
| Civics as choices | On, Off (default), Random | In the style of Humankind. 6 to 12 civic decisions (by depth), from their own seed after everything else, each with two options named for its two sides ("Sworn Temples" or "Free Temples"): a lasting effect from the grammar, around that side's verbs, and a move of 2 or 3 along one of four ideal axes (Order or Liberty, Tradition or Progress, Homeland or Openness, Community or Ambition), sometimes 1 along another. The first opens after 1 discovery, the rest after more discoveries, or (some) when the realm has enough cities. Each side of each axis has two ideals from the grammar: lean 3 toward it for the first, 6 for the second (the axes run from −10 to 10); drifting back takes them away. From the Civics button: pick an option for each open decision (it takes hold when the turn ends); the panel shows the axes, the ideals held and what was settled. One building carries the sway verb (the realm leans 1 or 2 toward a side when it is raised). The AI picks the stronger option, favouring the way it already leans. World event: how many decisions. Adds the sway verb |
| Characters and family tree | On, Off (default), Random | In the style of Old World. Every realm has a ruler with four stats from 0 to 10 and a few traits. Wisdom adds a third of itself in ponder power; Valor of 7 or more lifts every roll of the realm's units by 1 (2 or less drags them down by 1); Charisma adds a third of itself in production in the capital; Stewardship raises the Food limit by a third of itself (with no Food, a quarter of it in production in the capital). 12 traits, from their own seed after everything else, each a lasting or firing effect from the grammar around its theme's verbs (Brave, Scholarly, Shrewd, Pious, Steward and so on), held while that ruler reigns. One turn is a year. At the start (from its own seed) each realm has a ruler aged 25 to 35 with 2 traits, a spouse and a child; the ruler and the heir marry (20% a year from 18), have up to 5 children (15% a year while young enough), and everyone dies at a hidden age (50 to 78; a few children die young). The throne passes to the eldest child, then that child's line, then the next child, then brothers and sisters; with none, a weak distant cousin. A child's stats are their parents' average, give or take 2, and each parent's trait passes on 40% of the time (plus a 35% chance of a new one), so an heir may be better or worse. From the Dynasty button: the ruler and what each stat gives, the heir compared with the ruler and the line of succession, a family tree (generations in rows, couples side by side; tap a person), and the rival rulers. One building carries the tutor verb. World event: the traits. Adds the tutor verb (your heir, or your ruler with no heir, gains 1 to 3 in a stat for good) |
| Gold and buying | On, Off (default), Random | In the style of Civilization VI. Every city makes 3 gold a turn and the capital 2 more; two first- or second-tier buildings carry the coin verb (+gold a turn), and one land unit the plunder verb (gold on a win), from their own seed after everything else. Upkeep: every unit 1 gold a turn (2 from tier 3; settlers and other founders nothing), every building past the first tier 1 (wonders nothing). A treasury that would go below 0 disbands units, the costliest first. From a city's panel: buy what it is building for 2.5 gold per production still owed (done when the turn ends; it still needs its resources and Food; wonders cannot be bought), or buy a tile next to its land, within 2 of its reach and owned by no one (10 + 6 per step beyond its reach + 4 per tile it has bought); a bought tile is that city's land for good. Gold shows in the top bar with what comes in and goes out. The AI buys settlers, buildings and soldiers for threatened cities, anything else when rich, stops raising soldiers when the treasury is short, and buys tiles when rich. World event: notes gold. Adds the coin and plunder verbs |
| Housing | On, Off (default), Random | Only with Population (without it, it is switched off in resolveSetup). In the style of Civilization VI. Each city houses 3 citizens, 2 more by the water (coastal), plus the shelter verb on its buildings and the realm's abilities, plus 1 for each work on its land. One citizen short of the cap, only half the spare Food goes to growth; at the cap, none. Two buildings of the first three tiers carry the shelter verb, from their own seed after everything else (and with Governments, economic cards may roll it). The AI builds shelter when a city is nearly full. The city panel shows housing and where it comes from. World event: notes housing. Adds the shelter verb |
| Amenities | On, Off (default), Random | In the style of Civilization VI. A city needs one amenity for every two citizens (rounded up); without Population, one plus one for every two buildings (wonders aside). It has 1 of its own (the capital 2), 1 for every three kinds of resource the realm gathers, and what buildings, wonders and abilities add (the delight verb). Have minus need sets its mood: +3 or more ecstatic (+20% production), +1 happy (+10%), 0 content, −1 or −2 displeased (−15%, half growth), −3 or less unrest (−35%, no growth). Two buildings of the first three tiers and every wonder carry the delight verb, from their own seed after everything else (and with Governments, diplomatic cards may roll it). The AI builds delight when a city is displeased. The city panel shows the mood and its sources. World event: notes amenities. Adds the delight verb |
| Culture tree | On, Off (default), Random | A second knowledge tree, worked with culture instead of ponder power (every city makes 1 culture a turn; some buildings and abilities more). It follows every Knowledge-tree option: pondered (pick a topic for it) or researched with Science (pick a goal, tap any node on its tree), hidden or visible, learn in order, the same depth and breadth. Its discoveries are abilities for the realm (from the effect grammar), buildings, and with Social policies new policies (not needed for a crown). Its own chip in the top bar and its own tab on the tree screen; Next asks for a topic or goal in every tree. Adds the culture and zeal verbs |
| Magic tree | On, Off (default), Random | A third knowledge tree, worked with magic (every city makes 1 magic a turn; buildings and abilities with the new mana verb make more), with every Knowledge-tree option as above. With the spellbook on, every spell (and its refinements) is learned here instead of in the Knowledge tree; its other discoveries are magical abilities and buildings. Adds the mana verb |
| Taken cities | Conquer (default), Destroy, Random | Destroy: a city that falls is razed and its land is free again. Under Conquest a fallen capital still ends its realm, and its other cities are razed with it; without Conquest the capital moves to the oldest city left |
| Draft mode | On, Off (default), Random | Before turn 1 the match deals its rules as cards: the deal draws from the dealable options (Food, the three diplomacy options, the three kinds of monsters, the open tree, Science, the spellbook, works, neighbourhoods, taken cities destroyed, strict order, policies, seasons, wonders, production, the Culture and Magic trees, population, ruins, action points, two worlds, and the Dominion, Score, Centre and Stockpile victories). The cards dealt are on and the rest of the pool is off, whatever the menu says; the turn order, battles, fog, Conquest and the Food victory stay as set. Science always comes with the open tree. Dealt from its own seed after every other roll. The cards show face up in a panel before turn 1 (and in the world event); the rules strip keeps them in view |
| Cards dealt (draft mode) | Few 3-4, Standard 5-8 (default), Many 9-10 | 3-10 |
| Two worlds | On, Off (default), Random | A second world, drawn beside the first, with the same grid and its own terrain (10-16% water, more forest, hills, mountains and desert) and its own monsters, a tier fiercer than the Monsters setting, on lairs away from the portals (with roaming monsters off, too). The only ways between the worlds are portals: about one per 70 tiles, at least 2, each a pair of tiles that are neighbours (the near end on the main landmass away from the capitals, the far end the same spot in the second world or the nearest land). Every realm starts in the first world. Generated from its own seeds, so the first world is the map it would be without it. The Otherworld / Known world button switches the view. Brings the monster verbs (bane, tame, ward, beckon, rouse, bounty) and the near-a-monster condition |
| Action points | On, Off (default), Random | A shared pool of orders each turn for all of a realm's units: 3, plus 1 per city, plus the command verb. Every unit that moves or founds a city spends one; the rest hold (and still fight where they stand). Unspent points are lost. The engine pays for orders in the order given and reports the ones left unheeded; the client refuses a move once the pool is spent, marches toward stored destinations only while points remain, and shows the pool as a resource chip ("◆ Orders 3/8"). The AI spends its points on founding, fights, defence, settlers and ruins first. Adds the command verb to the effect grammar ("+N action points each turn" on buildings and realm-wide effects); two buildings per match always have it |
| Ruins | On, Off (default), Random | About one ruin (Ω) per 30 land tiles, at least 3 tiles from the capitals and from each other. The first unit to enter one searches it, once. About 7 in 10 give a reward: a cache of a resource you know, lore (+2 ponder power for 5 turns), a relic (its lowest attack face +1), old maps (the land around is charted), survivors (a free unit), or culture when culture is in play. The rest spring a trap: a collapse (its best defense face −1), a curse (−2 ponder power for 5 turns), a beast (with monsters on), or the unit is lost. What a ruin holds is rolled from its own seed. Adds the delve verb to the effect grammar ("springs no traps in ruins, and finds more there"; doubled rewards); one unit per match always has it. The AI searches ruins within 4 tiles |
| Natural wonders | On, Off (default), Random | In the style of Civilization VI. Six natural wonders are generated (from their own seed, after everything else) and about one per 60 land tiles, 2 at least, is placed on land at least 4 tiles from every capital and 5 from each other, never where it would choke a pass (from their own seed too). No unit may enter one. The first realm to bring a unit within 2 tiles, or to hold land next to it, finds it and gains its find at once (a grammar effect such as pondering, resources, culture, gold or acclaim, at three times the usual amount). Every city whose land holds or borders one has its gift while it does: a hidden building with the marvel verb (+production each turn) and one more ability from the grammar; it takes no slot, costs no upkeep and adds no score. Shown on the map (✺) with its name; tap or hover for its find and gift. World event: how many. Adds the marvel verb |
| Population | On, Off (default), Random | Cities grow in size from Food. Each citizen works one tile of the city's land (plains and water 2 Food; forest 1 Food 1 production; hills 2 production; mountains and desert 1 production; a Food deposit +1 Food, a resource deposit +1 production) or a building as a specialist (+2 ponder power each; one per building). The centre gives 2 Food and 1 production. Citizens eat 2 Food each; the surplus is stored, and at 6 + 4×size the city grows; a shortage shrinks it (never below 1). A captured city loses a citizen. Each city has a focus (Balanced, Food, Production, Knowledge) that decides which tiles the citizens pick; the worked tiles light up on the map. A city's production is its base plus what its citizens work, instead of a share of its land. Adds the grow verb to the effect grammar ("+N Food for this city's growth each turn"); two buildings per match always have it |
| Production | On, Off (default), Random | Every city has a production amplifier, 100% to start: what it builds each turn is its production times the amplifier (rounded). Adds the amplify verb to the effect grammar: "+N% production in this city" on buildings, "+N% production in every city of yours" on realm-wide effects. Two buildings per match always have it. The city panel shows the sum (e.g. "3 production × 120% amplifier") |
| Buildings outside cities (works) | On, Off (default), Random | Cities raise works on free tiles of their own land: mines and camps that yield a resource, farms (Food), shrines (ponder power), workshops (+production for the city), forts (your units on or next to it roll higher when defending), watchtowers (sight, with fog) and warding stones (with monsters). Each kind is a discovery and stands only on certain land. Pick it in the city panel, then tap a highlighted tile. A foe at war (or a monster) ending its move on a work razes it. Adds the fortify and industry verbs and the "on or next to one of your works" condition |
| Neighbourhoods | On, Off (default), Random | Adjacency bonuses (in the style of Civilization VI districts). Every city building looks at the tiles around its city, and every work at the tiles around itself: each matching neighbour (a kind of land, water, another work, or a city) adds to its production, ponder power, Food or a resource, e.g. "+1 production for every 2 plains tiles next to its city" |
| Wonders | On, Off (default), Random | Great buildings, each a discovery, that only one city in the world can raise. A wonder takes no building slot, has a big yield and two strong effects, and counts 8 towards score (a building counts 2). When one is raised (everyone is told), every other city building it stops and loses its work. The Victory panel lists the wonders and where they stand |
| Seasons | On, Off (default), Random | Spring, summer, autumn and winter turn in a cycle. The season changes nothing by itself: only abilities care. Adds the season condition ("in winter: ..."), the hasten verb (the season turns ahead, for everyone) and the perennial verb (a unit whose seasonal abilities work in every season; two unit kinds per match have it) |
| Season length (seasons only) | Fleeting 2-3, Standard 4-6, Long 8-10, Endless 12-15 turns | 2-15 turns (default 5) |
| Land monsters | On, Off (default), Random | Beasts owned by no one (the Wilds) roam near their lairs and attack units within three tiles. They never take cities |
| Sea monsters | On, Off (default), Random | The same, on open water |
| Shore monsters | On, Off (default), Random | Amphibious beasts that lair on the coast |
| Monsters: how many | Few 0.5-1.5, Some 1.5-2.5, Many 3-4, Swarming 5-6 lairs per 100 tiles of their ground | 0.5-6 (default 2). A quiet lair breeds a new beast now and then, up to 1.5 per lair |
| Monsters: how strong | Feeble tier 1, Fair tier 2, Fierce tier 3-4, Legendary tier 5 | Tier 1-5 (default 2); beasts of that tier or one below. With any monsters on, the grammar gains bane (rolls higher against monsters), tame (a beaten monster joins you), ward (a building keeps monsters away) and the "near a monster" condition; one unit kind is a born tamer, one building wards, and one discovery gives bane. Three more verbs: beckon (a monster next to a unit, or within 2 tiles of a city, leaves the Wilds and joins you; a 25% chance each turn), rouse (for N turns the monsters spare you and hunt your rivals: they range up to 6 tiles for their units and raid their cities; a raid that wins costs the city its work in progress and its newest building, and never takes it) and bounty (each monster slain brings N thought). One building beckons, one rouses on completion, and one unit kind hunts for a bounty in every match with monsters |
| Victory: Conquest | On (default), Off, Random | Take every rival capital. Off: a fallen capital moves to the realm's oldest city, and a realm ends only when its last city falls |
| Victory: Dominion | On, Off (default), Random | Hold a share of all land for some rounds in a row |
| Dominion share | Third 30-40%, Half 45-55%, Most 60-70%, Nearly all 75-80% | 30-80% (default 50%) |
| Victory: Hold the centre | On, Off (default), Random | A marked tile near the middle of the map; hold it (a unit on it, or inside your borders) for some rounds in a row. Adds the "near the centre" condition |
| Victory: Score | On, Off (default), Random | When the time limit ends, the highest score wins. Score: cities ×10, discoveries ×3, buildings ×2 (wonders ×8), units, wealth/25, acclaim. Adds the acclaim verb |
| Time limit (Score) | Sprint 40-70, Standard 120-180, Long 200-250, Epic 270-300 | 40-300 turns (default 150) |
| Victory: Food surplus (needs Food) | On, Off (default), Random | Keep enough spare Food for some rounds in a row |
| Food surplus | Modest 5-10, Ample 15-20, Rich 25-30, Feast 35-40 | 5-40 (default 20) |
| Victory: Stockpile | On, Off (default), Random | Hold this many resources at once (all kinds together, not Food) |
| Stockpile | Small 100-250, Standard 400-600, Large 800-1200, Hoard 1500-2000 | 100-2000 (default 500) |
| Rounds to hold (Dominion, centre, Food) | Brief 3-5, Standard 8-12, Long 15-20, Siege 25-30 | 3-30 (default 10) |

The Diplomacy section also has quick picks: All on, All off, and **Random subset** (each part rolled on its own from the seed).

Grid shape and seed also have a random option. Depth 4 and breadth ×1 generate the original standard tree. In AI-vs-AI tests the extremes (depth 2 and 8, breadth ×0.5 and ×3) all produced valid trees and every match finished.

## Turn by turn and health battles

- **Real time** (a third turn order): everyone plans at once, as in simultaneous play, but the turn resolves when the clock (5-30 seconds, shown in the top bar) runs out. Whatever orders you have given by then are carried out, even without pressing End turn; idle cities and an empty pondering topic get the AI's pick. If every human ends the turn early, it resolves right away and the clock restarts. Online, the server keeps the clock. In hotseat, End turn passes the device to the next player, and there are no handoff screens between turns while the clock runs.

- **Turn order** (start screen): Simultaneous is the original game, where everyone plans and orders resolve together. **One after another**: the first player moves, then the next sees the result and moves, and so on. When the last player has moved, the round ends for everyone: production, pondering, Food, upkeep. Units that are not moving hold still, so every fight is an attack on a unit that stayed put. AIs, hotseat (the device is passed to whoever is up) and online (only the active player can end the turn) all follow the order.
- **Battles** (only with turn by turn): Normal is the original, where the loser of a fight dies. **Health**: units have 8 health and cities 12. A blow does the attacker's roll minus the defender's roll; if that is 0 or less it glances off and nobody is hurt. The attacker stays on its tile until the defender's health runs out; then it dies (or the city is taken, starting half mended). With no foe next to them, units mend 1 a round in their own land (2 in their own city) and cities mend 1.
- Health grammar, only generated with health battles: **heal** (mend health: a unit, or a city and the unit in it), **toughness** (passive: more health), **pierce** (passive: every blow does more damage), **regenerate** (passive: mends every round anywhere), and the condition **wounded**.
- In AI-vs-AI tests (12 two-player matches, 200-turn cap): turn by turn, normal battles, 12/12 finished (median 82). With health battles, 6/12 finished in 200 turns (median 82): wearing a city down takes many blows.

## Diplomacy

Three parts, each optional on the start menu (all off by default, so a default match is unchanged). The **Diplomacy** button in the top bar opens the diplomacy screen: every realm you have met sits around a table, with a line for each peace between any two of them and the turns it has left (no line means war). Beside it is the list of your agreed deals; pick a realm on the table to see only your deals with it. **Offers** on that screen opens the panel where you answer offers and make your own. A realm counts as met once you have seen one of its units or cities, or dealt with it.

- **Offers**: made when you end your turn; the other realm can accept or decline in either of its next two turns. An accepted deal happens at the start of that turn, before anyone moves. If a side no longer has what it promised, the deal falls through.
- **Peace treaties**: peace for 3-20 turns. While it holds, neither side can attack the other or enter its cities. After a peace ends, a new one can't be made for 8 turns.
- **Resource trade**: any amounts of resources you both know.
- **Knowledge trade**: teach a discovery you know and they don't, or ask for one of theirs.
- A single offer can mix all three (for example, peace in exchange for resources).
- **History**: the panel lists every past offer you made or received, with its terms, the turns it was made and closed, and what became of it (accepted, declined, fell through, lapsed).
- The AI offers peace when it is weaker or losing, trades a surplus resource for one it needs, and swaps discoveries of similar worth with realms no stronger than itself. It accepts deals that are worth more to it than they cost.

Grammar verbs, only generated when their part is on (each part in play also brings one discovery that uses them):

- Peace: **prolong** (every peace you hold lasts longer, up to 20 turns ahead), **envoy** (in a fight, the foe is offered peace), condition **at peace**.
- Trade: **tariff** (passive: each resource you receive in a deal comes with extra), **barter** (swap some of your most plentiful resource for your scarcest).
- Knowledge: **scholars** (passive: each discovery you are taught advances your pondering), **stealLore** (learn one discovery the foe knows and you don't).

## Fog of war

Optional (start screen: On / Off / Random, on by default). On, you see only what your units and cities see, and the map starts unexplored. These grammar verbs exist only when fog is on:

- **reveal**: nearby land is mapped.
- **fog**: the land around a unit or city is hidden from foes for a few turns.
- **sight** (passive): a unit, a city (from a building), or your whole realm (from a discovery) sees 1-2 tiles further.
- **blind**: a foe struck in a fight sees only its own tile for 1-3 turns.
- **scry**: you watch the land around the nearest foe city for 2-4 turns.
- **veil** (passive unit trait): foes see the unit only from right next to it.
- **unseen** (condition): the ability fires only while no foe can see the unit.

Off plays like the game with no fog: no unexplored land, no hidden units, none of the verbs above.

## Food

- **Food is a limit, not a stockpile.** Your Food limit: 2 per city, +2 for each Food deposit inside a city's land, granaries, Food techs and effects. Every city eats 1, every unit eats 1 (some heavy units eat 2). It replaces the old supply limit.
- **Food abundance** (start screen: scarce ×0.5, standard, plentiful ×1.5, lavish ×2) scales how many Food deposits the map holds and how long each lasts. Every capital still starts with three.
- **Food deposits run out.** Each holds 25-45 turns of harvest and loses one every turn a city works it (unworked ones keep). You get a warning at 5 turns left (the sheaf gets a red rim); spent ones vanish. Every capital starts with three in its first ring. Hover a deposit to see how many turns it has left.
- **Known from the start**, unlike the generated resources. The top bar shows `Food used/limit`; tap it for where it comes from and who eats it.
- **Units wait for Food.** A unit that has its production and resources still waits in the city until there is Food to feed it.
- **Hunger.** If you eat more than your limit (an exhausted deposit, a lost city, a spoiled harvest), one random eater starves each turn until you fit again: any unit that eats Food, or a city that eats more Food than it gives (it is abandoned). Your capital never starves, and neither does a city that feeds you, since losing it would only deepen the famine. Foragers outside your land and summoned units eat nothing, so they never starve.
- **Granaries** are a new building family (every match has at least one). **Food techs** come from pondering land (+1 each, two per terrain).
- **Food verbs in the grammar:** *harvest* (+Food, always or for a few turns), *spoil* (the foe loses Food for a few turns), *forage* (eats no Food outside your land), *siege* (enemy cities next to it give less Food), and the conditions *while hungry* (at your limit) and *with N Food to spare*. The resource verbs (produce, tribute, upkeep, "if you hold N of a resource") are unchanged.
- **The AI** keeps Food free for settlers, settles near fresh Food deposits, builds granaries when Food runs low, values units per Food when it's tight, and drops units it can't feed.

In AI-vs-AI simulations on the same seeds: 2 players, 20/20 matches finished (median 54 turns) against 16/20 (median 49) on `master`; 4 players, 10/10 finished (median 104) against 7/10 (median 51). With deposits running out, starvation happens about once or twice per match (25 deaths across 20 two-player matches).


A turn-based 4X strategy game where **nothing can be known in advance**. Every match generates a new world *and* a new body of knowledge: resources, units, buildings and even game mechanics are composed from an effect grammar, hidden from every player, and discovered only by **pondering** things in the world.

- **Pondering, not a tech tree.** Cities and some units ponder topics: a tile's terrain, an enemy unit, a building, knowledge you already have, or *Everything*. After an unknowable (but fixed) amount of thought, a result is rolled. It is either a **Discovery** (a new resource, unit, building or mechanic) or a **Tech** that upgrades what you pondered. Results are weighted toward what you already know.
- **Dice combat.** Units have an Attack Die, a Defense Die and Movement. Two units that both moved in roll attack against attack; a unit that held its ground rolls defense, and the defender wins ties. If both moved in and tie, both fall back. Dice have **custom faces**, some carry effects, and enemy faces stay **hidden** until you see them rolled or ponder that unit.
- **Simultaneous turns.** Everyone gives orders, then everything resolves at once.
- **Grid shape changes every match:** hexes, squares, triangles, pentagons (the Cairo tiling), heptagons (hexes with one bent edge, 6 neighbors) or octagons (8 neighbors: the small diamonds between them join diagonal tiles).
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
- **Route preview:** with a unit selected, hovering a tile (mouse) shows the whole way there, a numbered ring where each turn's march ends, and the number of turns. On a touch screen the first tap on a tile shows the preview and the second tap gives the order. A unit already heading somewhere shows its route while selected.
- **◎ Next unit** (top bar) or **Tab** selects the next unit with no orders and brings it into view; **Shift+Tab** goes back. The button counts the units still waiting.
- **Drag** to pan. **Pinch** or use the **mouse wheel** to zoom.
- City panel: choose what to build. Each option has an **ⓘ** card (what it is, what it does, its cost) and resource chips: dark means you have it, amber means you are gathering it, struck-through means none of your cities works it, **?** means a resource you have not discovered.
- Tap any unit, yours or an enemy's, to see its card: dice, movement, abilities and upgrades. Every enemy face value is shown; a face's special ability stays hidden until you learn it.
- **Ponder** chip (top bar): you ponder one topic at a time: a kind of land or water inside your territory, a unit you can train, a building you have seen, or something you know. There is no "ponder everything". Ponder power comes from cities (2 each), plus some buildings and units (sages raise it, some heavy units lower it).
- **Tech** lists all your unit types and the upgrades each one got, and which tech gave it. Upgraded faces are highlighted on the dice.
- **Knowledge** is a tree of everything you know, by what led to it. Abilities that name something you had not discovered stay hidden until you discover it, then appear under their unit or building. Drag to pan, wheel or pinch to zoom.
- Ships: tap a ship next to land to strike the shore or bombard a city. Move a land unit onto a ship with room to board it, then move the ship and step off on a coast.
- **Ranged attacks** (turn by turn): select a unit that shoots, or a city with walls; foes in range are ringed in red. Tap one to shoot at it when the turn ends (instead of moving); tap it again to call the shot off. The shot shows as a red arc with a crosshair.
- **Quick orders:** every build option in a city panel has an **All** button. Every other city that can build it switches to it (works and wonders are left out). **⇶ Move all** in the top bar, then a tap on the map, sends every unit, settlers too, toward that tile (a settler told to found a city stays), turn after turn, as far as action points allow. Esc cancels.
- **Chronicle** shows what happened last turn. **Enter** ends the turn.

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

- **Food replaces the supply limit** of `master` (4 units per city + 2). Tunable: `foodPerCity` and `foodPerDeposit` in `src/gen/game.ts`; deposit sizes in `placeFoodDeposits`.
- **Wall erosion (late-game pressure):** from turn 70, every 6 turns each city loses its strongest wall face. The simulations showed some games dragging, so this follows the agreed "add pressure only if games drag". Settings: `erosionStart` and `erosionEvery`.
- **Truces** (a generated mechanic) can't be renewed back to back. After one ends there is a 12-turn cooldown. Without it, two players could stay locked in a truce forever.
- **Generated effects that stack permanently** (for example "add a wall face") may only fire on one-time triggers such as "when built", so they can't grow every turn.
- **Starting units:** everyone starts with a capital only. At first only settlers can be built.
- **Settlers** cost 14 production. A city can't be founded within 2 tiles of another city.
- **Resource deposits** are marked on the map once you know the resource. A city gathers 2 per turn from each deposit inside its territory. Each capital starts with 2 deposits nearby.
- **Water:** 25–33% of each map is water, with some islands. All capitals start on the main landmass. Ships are tier 2 or higher, need one resource and can't take cities (they crack walls).
- **Building names** no longer include a resource's name, so a building can't reveal a resource you haven't found.
- **Map size** scales with the number of players. Triangle maps get slightly more tiles to keep travel distances similar.

## Match length (AI vs AI, after the water and pondering update)

| Players | Median turns |
| --- | --- |
| 2 | about 73 |
| 3 | about 68 |
| 4 | about 80 |
| 5–6 | about 89 |

After the grammar v2 verbs, about 12% of AI-vs-AI matches still stall past 200 turns, mostly at chokepoints between armies with matching dice. The AI builds ships and uses them to strike and guard coasts, but it rarely ferries armies to islands.

Saves from the first build can't be loaded (the state format changed).
