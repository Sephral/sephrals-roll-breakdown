# Sephral’s Roll Breakdown Manual

This manual covers the details. For a quick overview see the [README](README.md).

## How to use it

1. Enable the module in Foundry.
2. Roll as usual.
3. Read the short line on the chat card, then click it (or the `Breakdown` button) to see dice, modifiers and the other parts of the formula.
4. For D&D 5e attack rolls, the top of the panel lists the reasons for Advantage or Disadvantage when the roll contains them.

An opened panel stays open when the chat card updates or the chat log redraws. Rolls with nothing meaningful to explain get no panel. In D&D 5e, Crucible, Pathfinder 2e and Savage Worlds this includes rolls typed into the chat, rolled with a dice tray, inline rolls and macro rolls, unless their formula names a part, as in `/r 1d20 + 2[Bless]`.

## The short line

Every card with a breakdown shows one line above the panel button, for example `+5 STR, +3 Prof, +1d4 Bless, advantage from Help` (by default, see [Choosing the parts](#choosing-the-parts) for what else it can show). It lists the modifiers with a value and a source, every die after the main die (such as a Bless die), the sum of modifiers without a source as `other`, and the reason for advantage or disadvantage when the roll names one. Filler words such as `modifier` and `attack bonus` are cut and long names end with an ellipsis. After five sources the line ends with `…`, and so does a line that is too narrow for its parts.

Some parts come from what the system knows beyond the sources and keep their place when the line is cut: `advantage` or `disadvantage` when it was chosen in the roll dialog without a named reason, `advantage and disadvantage cancel` when both apply, `crit 19–20` when the critical range of a D&D 5e d20 roll is wider than 20 (Improved Critical, item or activity thresholds, also as a pill `Critical on 19–20` in the panel), `natural 20` or `natural 1` on a Pathfinder 2e check (one degree of success better or worse), and `crit at +5` on a Crucible check of the GM with a critical threshold below the usual 6. A typed situational bonus already shows as its own part. Systems without the data add nothing.

A card with several rolls, such as an attack and its damage merged by a module, shows one entry per roll, named by the roll title or `Roll 1`, `Roll 2`. A roll without anything to say adds nothing, and a card without a line shows the `Breakdown` button as before.

The line is built from the same breakdown as the panel, so it follows every visibility rule: hidden NPC and GM rolls, GM only, owners only, hidden GM rolls and whispers show no line to those who must not see them. It works with every adapter (D&D 5e, Crucible, Pathfinder 2e, Savage Worlds, other systems) and with the breakdown stored on the message.

### Choosing the parts

The line is put together from parts, in this fixed order:

| Part | Example | Shows |
| --- | --- | --- |
| Total and dice | `27 = 17 + 3 + 7` | the total, the dice and the bonus it is made of |
| Result against AC or DC | `Hit vs AC 15`, `Failure vs DC 14`, `Critical success vs DC 20` | the result against a number the viewer may know |
| Margin | `3 over`, `2 short`, `exact` | the distance to that number |
| Chance of success | `55 % chance` or `12 % or better` | the chance line of the panel in short form |
| Bonus in total | `Bonus +7` | the sum of the modifiers |
| Where the bonuses come from | `+3 STR, +3 Prof, advantage from Help` | the line of earlier versions |
| Critical hit and fumble | `crit 19–20`, `natural 20` | the critical range and natural 20 or 1 |
| Turning point sign | a small light bulb | its tooltip carries the turning point lines |

Default: *Where the bonuses come from* and *Critical hit and fumble*, which is the line of earlier versions. The GM sets the default of the table (world setting, window *Customize the short line*, scope *For the whole table*). Each user either follows it (`Same as the GM`, the default) or picks own parts (`Only for me`). The window opens from the module settings (`Short line`, button `Customize`), from the sliders button in the opened panel of every card, from the tips window *My dice luck* (`Show me` on the tip) and with `game.modules.get("sephrals-roll-breakdown").api.openLineSettings()`. Changes apply at once to every card in the chat log. A live preview shows five made-up cards (attack with advantage, critical hit, saving throw, damage, near miss with turning points) at a chosen chat width (narrow, normal, wide) in the look the user has chosen, so the effect on a narrow chat is visible before it happens. A user who ticks no part sees no line, only the `Breakdown` button.

Privacy follows the rules of the rest of the module. *Result against AC or DC* and *Margin* only appear for a number the viewer may know: the armor class of a monster stays the GM's secret, a DC that the system hides stays hidden, and a roll without a known number simply has no result. *Chance of success* then shows `% or better`, exactly like the chance line. The turning point sign appears only when the panel would show turning point lines to this user (setting *Turning points* of the world, *Show turning points* of the user, and the resource hints only for the GM and the owners of the roller). A part that is switched off elsewhere (`Show the chance`, turning points) is greyed out in the window with the reason and stays out of the line. Parts a roll has nothing for (a damage roll has no AC) stay out as well.

One line, always: every part is a segment with a priority. When the room is short the segments with the highest priority number drop out first, later ones before earlier ones, and a `…` marks that something is missing. The order of staying power is: result against AC or DC, critical hit and fumble and the turning point sign (priority 1), total and dice (2), margin (3), chance (4), bonus in total (5), then the sources one by one from the first (6) to the last. The sources are cut to five. On a card with several rolls the roll label stays only while one of its parts does. The full list is always in the tooltip of the line (hover off) or in the preview (hover on), and a click opens the panel.

### Preview on hover

Resting the mouse on the short line (about a third of a second) shows the full breakdown next to the card as a popover, without a click. The same happens when the line has keyboard focus. The popover is a copy of the panel that is already on the card, so it shows exactly what the panel would show to that user and follows every visibility rule above: a roll without a panel has no line and nothing to preview. A click on the line still opens the panel in the card and replaces the popover, and no popover shows while the panel is open.

The popover goes to the left of the card (the chat sits at the screen edge), otherwise to the right, below or above it, and always inside the window. Moving the pointer into it keeps it open, so a long breakdown can be scrolled. It closes when the pointer leaves, on scrolling the chat or anywhere else, on a click outside, and with Escape. Scrolling right after the pointer entered the line shows nothing, so a moving chat does not flicker. Touch and pen input never hover: a tap opens the panel as before.

While the hover is on, the line has no native tooltip, because the popover replaces it. With the hover off the tooltip with all parts is back.

## The chance of a roll

Below the parts of each roll the panel (and so the hover preview) has one line about how likely the roll was, worked out from the dice before they were thrown:

* `Chance of success: 65 %` (German `Chance auf Erfolg: 65 %`) when the card has a target number: the DC of a save or check, the armor class of the one targeted creature on a D&D 5e attack, the DC of a Pathfinder 2e check, the difficulty or evasion in Daggerheart, the Defense of the one targeted creature on a Tormenta20 attack. The hint on the line names the number.
* `This result or better: 15 %` (German `Dieses Ergebnis oder besser: 15 %`) otherwise, for every roll of every system that is made of plain dice and numbers. It is the chance that the roll reaches the rolled total or more.

The engine works out the exact distribution of the formula: sums of dice, the best or worst dice of an advantage roll (`kh`, `kl`, `dh`, `dl`), minimum and maximum, rerolls (`r`, `rr`) and flat modifiers. Exploding dice stop after three explosions per die, which changes the number by far less than a percent. Counted successes, dice pools, nested dice, multiplication and anything that needs more than 100 dice or about 200 000 combinations are skipped: such a roll shows no chance line. A roll whose total the formula cannot produce (a module changed the result after the roll) shows none either.

Critical rules count where the system has simple ones. A D&D 5e attack hits on a natural result in the critical range (20 unless the roll says otherwise) and misses on a natural 1. A Pathfinder 2e check raises the degree of success by one step on a natural 20 and lowers it on a natural 1, so the chance of success is the chance of reaching at least a success. Saves and checks in D&D 5e have no such rule. In Daggerheart Hope and Fear dice that show the same number are a critical success, which succeeds whatever the total is, and the chance counts it. Damage rolls get no line.

Players only get a number they may know. The chance against a target number needs the number to be visible to the user, otherwise the line falls back to `This result or better`:

* D&D 5e DC: shown to players when the roll is not private (the same condition under which dnd5e marks the card with success or failure). A DC the GM keeps secret is not part of the roll, so it never reaches the line.
* D&D 5e armor class: shown to players only for creatures a player owns (a monster's armor class is the GM's secret). Several targets give no single armor class.
* Pathfinder 2e: the DC follows the visibility the system gives it (the DC shown on the card or the metagame setting for DCs).
* Daggerheart: a difficulty set on the roll is shown to everybody, the difficulty or evasion of a single target follows the Metagaming setting of the system for players.
* Tormenta20: the Defense of a single target is shown to players only for creatures a player owns, like the armor class in D&D 5e.
* Other systems and rolls without a known target: only `This result or better`.

The GM sees every chance. The setting `Show the chance` (client setting, default on) turns the line off for you. The Roll Breakdown API is not changed by this: the line is computed when the card is drawn and is not stored on the message.

## Turning points

For a d20 attack, check or save against a known AC or DC, the panel (and so the hover preview) adds one or two short lines about what would have changed the result. They sit below the chance line and are never extra chat messages.

Generic hints, from the numbers of the roll alone:

* a miss by 5 or less: `2 more would have hit` (an attack) or `2 more would have succeeded` (a save or check)
* a hit or success by less than 3: `2 less would have missed` or `1 less would have failed`
* a miss that only a critical hit can turn: `Only a natural 20 hits` (`19–20` with a wider critical range)
* Pathfinder 2e: `4 more for a critical success` for the next degree when it is within 5, and `1 less would have been a failure` for the degree below when it is within 2. A natural 20 or 1 counts the way the system counts it. Nothing is said when a natural result already hit the end of the scale.

Hints about what a character still has (a second line):

* D&D 5e, attacker or roller, on a miss or failed save or check by 8 or less: Heroic Inspiration (the actor has it), a Luck Point of the Lucky feat (uses left) and an active Bardic Inspiration effect when its die can cover the gap. `Still possible: Heroic Inspiration (reroll), a Luck Point (reroll)`
* D&D 5e, defender, on a hit of an attack that beat the AC by less than 5 and is no critical hit: `Shield would turn this hit into a miss`, when the defender has the Shield spell prepared (or always prepared), a spell slot left (or an at will spell, or an innate one with uses left) and has not used the reaction.
* Pathfinder 2e, roller, on a failure or critical failure: `A Hero Point is still available for a reroll` for a character with hero points left.

How the data is read: features are found by `item.system.identifier` (the slug of the item name unless changed): `lucky` for the Lucky feat (a feat with limited uses, `system.uses.value` or `max - spent`), `shield` for the spell. Heroic Inspiration is `system.attributes.inspiration` of a character. Spell slots are `system.spells.spell1` to `spell9` and `pact`, the way of casting `system.method` (`spell`, `pact`, `innate`, `atwill`, `ritual`) and `system.prepared` (0 unprepared, 1 prepared, 2 always prepared) of the spell. D&D 5e keeps no count of reactions, so a reaction counts as used only when the actor has an effect or status named Reaction (the convention of effect libraries and automation modules). Bardic Inspiration has no fixed data in D&D 5e: an active, enabled effect named Bardic Inspiration counts, and its die is read from a dice term in its changes (`+1d6`), the effect flag `flags.dnd5e.bardicInspiration` or the name (`Bardic Inspiration (d8)`). Pathfinder 2e hero points are `system.resources.heroPoints.value` of a character.

Not covered: the Battle Master's Precision Attack (the superiority die size and the maneuver have no fixed item data across the D&D 5e content), and Defensive Duelist (no reliable data about a wielded finesse weapon and the reaction). They are left out rather than guessed.

Who sees what:

* Everything needs a number the user may know, exactly like the chance line: the armor class of a monster is the GM's secret, so a player attacking a monster gets no turning point. The GM always sees them.
* Hints about a character's resources (inspiration, luck, a spell, hero points) show only to the GM and the owners of that character. A defender's Shield is shown to the owners of the defender, never to the attacker's player, and a monster's spells are never mentioned to players.
* Resource hints appear only on cards that are less than 10 minutes old, so an old card never offers a reroll the player no longer has the moment for. The hints are computed on every client when the card is drawn, from the current state of the actors, and are not stored on the message.
* The panel itself follows `Breakdown visibility`, `Hide the breakdown of NPC and GM rolls` and `Hide GM rolls from players`: a card without a panel has no turning point.

Settings: `Turning points` (world, `Off`, `GM only` or `Owners and GM`, default `Owners and GM`) and `Show turning points` (client, default on). The Roll Breakdown API is not changed by this. Systems other than D&D 5e, Pathfinder 2e and Starfinder 2e show no turning points. Starfinder 2e uses the Pathfinder 2e rules for the degree hints and the hero point line.

## Tips

The window `My dice luck` shows a quiet `Did you know?` line on top about a feature this browser has not used yet in this world: customizing the short line, the chance in the line, the turning point sign, the preview on hover and the click on the line. `Show me` opens the window of the line, `Next tip` moves on, `Hide this tip` drops it and `No tips` switches the client setting `Show tips` off. The state is kept in the browser only (`localStorage`), nothing is sent.

## My dice luck

The clover button next to the gear at the bottom of an open panel, and the entry `My dice luck` in the module settings (for every player), open a small window with the natural d20 results of the player against the expected average of 10.5: the average, the number of rolls, the natural 20s and 1s (each with the number to expect), for tonight and overall, a curve of the average through tonight's rolls and one plain sentence about it.

* A natural result is the leading d20 of a roll. With advantage or disadvantage it is the die that counts, and a die that was rerolled counts once. Rolls without a leading d20 do not count.
* Tonight is a session: it starts with the first roll after a gap of eight hours, or after the GM chose `Start a new evening` in the GM's window. The overall numbers stay.
* The numbers live in the user flag `flags.sephrals-roll-breakdown.luck` of each user. Only the client of the user who rolls writes it, so nobody needs extra permissions, and each window shows only the own numbers. The GM sees a table with every user and the button `Start a new evening` (world setting `luckEvening`, a time stamp). Foundry shares user flags with every client, so the privacy is a matter of the window, not of the data. To reset your own numbers, remove the flag: `game.user.unsetFlag("sephrals-roll-breakdown", "luck")`.

## Supported systems

Roll Breakdown has its own breakdown for D&D 5e, Crucible, Daggerheart, Pathfinder 2e, Starfinder 2e, Savage Worlds and Tormenta20. Every other system gets a general breakdown of dice and modifiers.

### D&D 5e

Roll Breakdown names the sources of most D&D 5e bonuses. It works with D&D 5e 5.x and 6.x.

Supported D&D 5e rolls:

* Attack rolls
* Damage rolls
* Saving throws
* Ability checks
* Skill checks
* Tool checks
* Concentration saves
* Death saves
* Initiative rolls (ability modifier, proficiency, initiative bonus, Alert of the 2014 rules and the optional tiebreaker)
* Healing rolls
* Hit dice
* Formulas of utility activities (Deflect Attacks: the die, the DEX modifier and the monk level)

Penalties from conditions such as exhaustion are named on attacks, checks, saves and initiative.

Bonuses that an active effect adds carry the name of that effect, also when an item or a feature brings the effect along: a Ring of Protection, the Archery fighting style or Bless show up under their own name instead of a general save or attack bonus. Magic weapons and magic ammunition name their bonus on attack and damage. Base damage keeps its name on a critical hit, for a cantrip at a higher level and for a versatile weapon used with two hands. Formulas such as Sneak Attack (`@scale.rogue.sneak-attack`) are resolved like D&D 5e does. A term of a formula is named after its reference: `@abilities.dex.mod` is the DEX modifier, `@classes.monk.levels` the monk level, `@prof` the proficiency bonus.

Melee and ranged bonuses follow the attack as D&D 5e rolls it: a spear or a dagger used in melee gets the melee bonuses (Dueling, for example), the same weapon thrown gets the ranged ones.

When a part of an initiative roll, a skill check or a saving throw has no known source, but all parts add up to the modifier the character sheet shows, that part is called sheet bonus instead of unknown modifier.

A bonus typed into the roll dialog shows up as situational bonus. Roll Breakdown keeps it in the options of the roll, because D&D 5e does not store it on the chat card. Rolls made before Roll Breakdown was active have no such note.

Bonuses may use roll data, for example an effect that adds `@prof` to the initiative bonus. The panel resolves these references with the data of the actor or the activity, as D&D 5e does when it rolls, so `3 + @prof` shows up as two parts of the initiative bonus.

When a chat card holds an attack roll and a damage roll, each of them gets its own breakdown. This includes the cards of MidiQOL and Ready Set Roll. Monk's TokenBar puts the requested rolls of several tokens on one card: each roll is explained with the bonuses of its own actor and carries the name of its token for the GM and the owner, and the visibility settings apply per roll, so players see the rolls of their heroes but not the bonuses of monsters on the same card. The same applies to the target saves on a MidiQOL card. Mob Attack Tool sums the damage of several hits into one roll: the panel names the base damage and the ability modifier times the number of hits. Chris's Premades adds many bonuses in its macros after the roll, Archery to the attack roll, Colossus Slayer, Hunter's Mark or Dueling as extra damage rolls: the panel names them after the feature or the effect of the roller that Chris's Premades automates. On Foundry 14 this covers the extra damage of its features, such as Hunter's Mark and Colossus Slayer. A saving throw is always named after the creature that rolled it, also when it was rolled from the button on a spell card or when MidiQOL shows the saves of its targets on the card of the caster.

In D&D 5e 6 active effects can carry rules that only apply when a roll is made, a bonus to attacks for example, or advantage on Strength checks. The panel names the effect behind such a bonus and lists it as a reason for advantage or disadvantage. It checks the conditions of each rule the way D&D 5e does, with the actor as it is now.

Chat cards can still differ by system version, activity type and automation modules, so not every bonus can always be named.

### Crucible

Works with skill checks, attacks with weapons, spells and skills, group checks and the initiative report of each round.

* **Dice:** each of the three dice with its size. A die that boons made larger or banes made smaller says how many of them changed it.
* **Boons and banes:** every source the roll lists, such as Flanked or Prone, with the number it adds.
* **Bonuses:** ability bonus, skill bonus and enchantment, with the abilities, the skill or the weapon behind them. These labels only appear when the bonuses and dice add up to the roll total.
* **Result:** success, failure or a critical result. For attacks the result against the defense, such as Hit, Glance, Dodge or Parry.
* **Damage:** overflow, base, action bonus, resistance or vulnerability and the total, the same parts as in the roll details of the system.
* **Targets:** on action cards each roll is titled with its target.

The DC, the defense value and the margin are shown to the GM only, the same way the Crucible card hides them from players. Initiative rolls show their result without a DC, and unaware or incapacitated combatants show their fixed initiative. On the initiative report and on group checks, players see the rolls of their own heroes, and the visibility settings apply to each roll. Players get no breakdown for combatants that are hidden from them.

### Pathfinder 2e

* **Checks and attacks:** the single bonus of the roll is split into its named modifiers, each with its type (status, circumstance, item and so on). This happens only when the modifiers add up to that bonus. Modifiers that did not count, for example because a higher bonus of the same type applies, are listed separately.
* **Fortune and misfortune:** rolling twice and roll substitutions are listed with their source. A substitution such as Assurance takes the place of the die.
* **Result:** degree of success, DC and margin. When a rule changed the degree of success, the result names the degree before it. A reroll shows the result of the roll that was kept. Players see the DC and the result only when the Pathfinder 2e settings show them to players.
* **Damage:** the dice per damage type, each damage part, extra dice and the damage modifiers, and whether a critical hit doubled the dice or the damage. Extra dice and modifiers that only count on a critical hit appear only on critical hits.
* **Persistent damage:** a hit lists the persistent damage without a result, because Pathfinder 2e rolls it at the end of each turn. That roll then gets its own breakdown.

When Pathfinder 2e hides the breakdown of a roll from players, Roll Breakdown hides it too.

Tested with Pathfinder 2e 7.12.2 on Foundry 13 and 8.6.1 on Foundry 14.

### Starfinder 2e

Starfinder 2e (system id `sf2e`, built on the Pathfinder 2e engine) uses the Pathfinder 2e adapter and the same texts. The system keeps the data of a chat message under its own flag scope (`flags.sf2e`), the adapter reads that scope first and falls back to `flags.pf2e` for messages that still carry it. Everything listed for Pathfinder 2e applies, including the Pathfinder 2e settings that hide DCs, results and NPC breakdowns from players (Starfinder 2e keeps them under `game.pf2e`). Tested with Starfinder 2e 1.7.1 on Foundry 14 (strikes with multiple attack penalty, damage, critical damage, skill checks, saves, perception, initiative, NPC strikes and damage).

### Savage Worlds

* **Trait rolls:** trait die and Wild Die, which die counted, aces, the named modifiers, the target number and the result with its raises. Modifiers that were switched off in the roll dialog are listed as not counted.
* **Rate of fire:** with more than one trait die every kept die is a result of its own, each with its raises, the same way the chat card shows them.
* **Critical failures:** Wild Cards and group rolls fail critically right away. For an Extra the panel shows a possible critical failure until the confirmation die is rolled, and only a 1 on that die confirms it.
* **Damage rolls:** the Strength die and the weapon dice with their aces, armor piercing and heavy weapons.

Initiative in Savage Worlds uses action cards instead of dice, so it gets no breakdown.

Tested with Savage Worlds 5.2.6 on Foundry 13 and 6.0.4 on Foundry 14.

### Daggerheart

Works with the official Daggerheart system on Foundry 14: trait rolls, attacks with weapons and spells, reaction rolls, the attacks of adversaries and all damage and healing rolls.

* **Duality dice:** the Hope die and the Fear die with their sizes, a reroll marked as rerolled, and the outcome of the roll as the system defines it: With Hope, With Fear or Critical success when both dice show the same number. A roll made critical by an effect says so. A reaction roll names no side, because it gives neither Hope nor Fear.
* **Advantage and disadvantage:** the d6 that was added to or taken off the total, as a die of its own. A bonus die such as the rally die of a Bard is named as well.
* **Modifiers by source:** the trait, every experience (marked as an experience in its tooltip), bonuses from effects and anything else that was added, each with the label the system stored with the roll and its value. A number the system gives no label shows as Custom modifier.
* **Difficulty:** when the roll or its single target has a difficulty or evasion, the panel shows it with Success and Failure (Hit and Miss against an evasion) and the margin. The target section of the chat card can be hidden from players in the system settings (Metagaming). Roll Breakdown follows that setting for players, the GM always sees the numbers. A difficulty set on the roll itself is printed on the card for everybody, so it is shown too. Several targets give no single number.
* **Damage and healing:** the attack and its damage share one panel. The damage shows its dice, the labeled modifiers, the damage types and, on a critical hit, the extra damage that adds the highest result of every die. Resource rolls such as stress are named after the resource.
* **Adversaries:** their attack is a single d20 (two with advantage, the higher counts) with the bonus to hit and the evasion of the target.
* **Chance:** the chance line works out the duality roll exactly, including the advantage and disadvantage die. Equal Hope and Fear dice always succeed, so the chance against a difficulty is higher than the sum alone suggests. Adversary attacks use the critical range of the roll. Damage rolls and fate rolls get no line.

The short line lists the modifiers and the advantage die and leaves out Hope and Fear, which the card shows anyway. Fate rolls (one die) get no panel.

Damage and resource names follow the system's own texts and can stay English in other languages.

Tested with Daggerheart 2.13.4 on Foundry 14.371.

### Tormenta20

Works with the Tormenta20 system, which runs on Foundry 14 only. The chat cards of the system name no skill and no modifier, so Roll Breakdown names them from the character and the item that rolled.

* **Tests:** skills (initiative included), saving throws and attribute tests. The panel names the skill and its tooltip shows how the bonus comes together: half the level, the attribute, the training and other bonuses. The empty extra bonus the system adds to every roll is not listed. The card of an attribute test carries no name, so the attribute is named when only one of the six has that value, otherwise the row reads Attribute. Creatures show the total only, because the skills of a creature are set by hand.
* **Attacks and damage:** a weapon, spell or power card is one panel with the attack and its damage. The damage shows its dice with the damage type (or healing type) as their name, the attribute and bonus rows, and a spell or power with a resistance test shows its save DC (ten plus half the level plus the key attribute plus the bonus of the item, or the DC of a creature). The resistance text of the item is in the tooltip.
* **Critical threats:** a natural result in the threat range of the weapon shows Critical threat. The system multiplies the damage dice of the same card for a threat, whether the attack hits or not, so the damage shows Critical x2 (or the multiplier of the weapon) and a note on the dice. If the attack misses, the damage is rolled normally.
* **Defense:** the system does not read targets. The client that rolls an item with exactly one target stores that Defense on the message (`flags.sephrals-roll-breakdown.t20Target`). With it the attack shows the Defense, Hit or Miss and the margin, and the chance line the chance of the total reaching it. A natural result changes nothing in that count. Players see the Defense of creatures they own, the GM sees every one. Attacks without a target or with several have no Defense and show This result or better.
* **Chance:** tests, saving throws and attacks without a known Defense show This result or better, with advantage and disadvantage (two d20 keeping one) counted exactly. Damage and healing get no line.

Skill, attribute and damage names are the module's own English and German names. The cards of the system itself stay in the language of the system.

Tested with Tormenta20 1.6.7 on Foundry 14.370.

### Other systems

Other systems get a general breakdown of dice and modifiers. Labels and special roll types of those systems may not be recognized. Modules can add support for further systems, see [Adding a system](#adding-a-system).

## Advantage and Disadvantage reasons

When the roll records the reasons, for example with modules such as MidiQOL, the breakdown shows why an attack was rolled with Advantage or Disadvantage. In D&D 5e it also names the effects and conditions that set the roll mode of the actor, such as Rage or Poisoned.

Typical examples depend on the module stack and include nearby foes, flanking, visibility, stealth, prone targets, long range or similar combat state reasons.

The module does not guess these reasons. It only shows causes the roll actually contains.

## What the panel shows

* **Dice:** every die with its result.
* **Modifiers:** fixed numbers, with their source when the roll names it.
* **Computed terms:** values computed from a formula, such as math functions.
* **Unresolved:** parts whose source the roll does not name. They stay marked instead of getting a guessed label.

The status line at the top tells you how complete the explanation is: *Exact terms*, *Derived terms* or *Partial explanation*.

Names of bonuses from the system or from other modules only appear when the roll itself contains them. Some sources, such as effect names, can therefore still show up as derived or unresolved.

## Settings

* `Language` follows Foundry (including community translations) or uses English or German.
* `Enable roll breakdowns` turns the module on or off for you.
* `Breakdown on the card` is a client setting, so every player picks their own: `Short line and breakdown button` (default), `Short line only` (a click on the line opens the panel) or `Breakdown button only` (as in earlier versions).
* `Preview on hover` is a client setting (default on): the full breakdown as a popover while the pointer rests on the short line or the line has keyboard focus. Off, the line shows its native tooltip again.
* `Short line` opens the window *Customize the short line*. The parts are stored in the world setting `lineParts` (default `sources,crit`, the default of the table) and in the client settings `lineFollow` (default on: follow the table) and `lineOwn` (own choice). The settings have no entry of their own in the list.
* `Show the chance` is a client setting (default on): the line about how likely the roll was, see [The chance of a roll](#the-chance-of-a-roll).
* `Turning points` is a world setting: `Off`, `GM only` or `Owners and GM` (default). `Show turning points` is a client setting (default on). See [Turning points](#turning-points).
* `My dice luck` opens the window with your natural d20 results, see [My dice luck](#my-dice-luck).
* `Expanded by default` opens the breakdown automatically for new supported messages.
* `Breakdown visibility` is a world setting that decides who sees the panel: `GM only`, `Owners and GM` or `Everyone`. Owners are players who made the roll or own the speaking actor. Existing worlds keep their previous choice.
* `Hide the breakdown of NPC and GM rolls` is a world setting and is on by default. Players get no panel on rolls from actors that no player owns or on GM rolls without a speaker owned by a player. This keeps monster bonuses secret. On cards with rolls of several actors, such as the Crucible initiative report or a group check, this applies to each roll.
* `Hide GM rolls from players` is a world setting and is off by default. It hides more than the panel: players see GM rolls without formula and dice, and private GM rolls not at all. Choose `Rolls of NPCs` or `All GM rolls, also for player characters`. See [Hiding GM rolls](#hiding-gm-rolls).
* `Hide formula and dice of GM rolls`, `Remove private GM rolls` and `Show critical hits and fumbles` are world settings that choose what `Hide GM rolls from players` does. All three are on by default.
* `Show unknown terms` keeps unresolved parts visible.
* `Debug logging` writes extra information to the browser console for bug reports.
* `Save debug file` (GM) saves one file for bug reports about all of Sephral’s modules, see [Debug file](#debug-file).
* `Run self test` (GM) checks the support for your game system, a test roll, the latest roll in the chat and the panel. Run it after every update of Foundry or the system. When a newer version than the tested one is installed, the GM gets a notice once. Macros call it as `game.modules.get("sephrals-roll-breakdown").api.runSelfTest()`.

The gear at the bottom of an open breakdown opens these settings, the clover next to it your dice luck.

## Hiding GM rolls

With `Hide GM rolls from players` the GM decides how much players learn from GM rolls. Choose which rolls count:

* `Rolls of NPCs`: rolls of the GM for actors that no player owns, and GM rolls without an actor.
* `All GM rolls, also for player characters`: every roll the GM makes, also a hidden perception check for a hero.

For these rolls players see:

* **Public rolls:** the total only. The formula, the dice, the d20 next to the total in D&D 5e 6, the tooltip with the parts of the roll and the breakdown panel are hidden. Inline rolls in a message of the GM keep their result without the formula on hover. With `Show critical hits and fumbles` turned off, a critical hit or a fumble looks like any other roll.
* **Private rolls:** GM rolls for the GM only, blind rolls and self rolls disappear from the chat of players. Without this, Foundry shows them as a line that the GM rolled privately.

Rolls of players never change. A card that holds rolls of several actors without a speaker, such as a Monk's TokenBar request, counts as a GM roll only when no player owns any of these actors. The GM always sees everything, and a change of these settings applies to the chat at once.

This changes only what the chat shows. The roll itself is still in the browser of every player, as it is with every module of this kind, so a player who opens the browser console can read it.

Other modules:

* **MidiQOL** has its own settings for GM rolls on its cards (`GM Attack Roll Display` and `GM Damage Roll Display` on the GM tab of its workflow settings). When one of them hides anything, Roll Breakdown leaves MidiQOL cards to MidiQOL and only handles the other cards and the private rolls. When its setting `Really Hide private/blind/self-rolls` is on, MidiQOL removes private rolls itself.
* **Dice So Nice** shows the dice of public rolls on the table. Its settings `Disable 3D dice on NPC rolls` and `Show Ghost dice for hidden rolls` decide that.
* **Pathfinder 2e** and **Savage Worlds** list the modifiers of a roll on the card. For hidden GM rolls Roll Breakdown hides these lists too. Pathfinder 2e's own setting for the breakdowns of NPC rolls keeps working as before.

## Breakdowns stored on the message

In D&D 5e the panel reads its sources from the actor, the item and the effects. Since version 1.0.15 Roll Breakdown stores the breakdown on the chat message when the roll is made, so a card keeps its sources after a reload, also when an effect such as Bless has ended since then or a bonus was changed.

* The browser that makes the roll stores it, the same moment the roll appears. A roll that is added to a card later, such as damage on a MidiQOL card or a roll of Ready Set Roll, gets its own entry when it is added. A reroll replaces the entry of that roll.
* The copy is small, usually one or two kilobytes per roll, and only rolls with a panel are stored.
* The names in the panel stay in the language of the player who rolled, like the rest of the card.
* Chat messages from before version 1.0.15 are still read from the actors as they are now.

Crucible, Pathfinder 2e, Starfinder 2e and Savage Worlds keep everything the panel needs in the roll itself, so they need no stored copy.

## Usage statistics

The module can take part in a small usage report shared by all of Sephral’s modules. Nothing is counted or sent until the GM agrees: shortly after the world starts, the active GM is asked, and the question comes back at every start until there is an answer. The answer counts for all of Sephral’s modules in the world. *Share usage statistics* in the module settings turns the report on or off at any time, and *Manage statistics* below it shows what the report contains right now.

With the GM’s consent only the active GM’s browser counts, and it sends at most one report a day. The counts are kept in a hidden world setting, so all browsers and computers of the GM count together, and turning the statistics off deletes them. A copy of a world gets its own world ID. The question lists everything the report contains, from the Foundry version to a random world ID. For Roll Breakdown it holds:

* on how many of the last 30 days the module was used
* how often a short line is shown, a panel is opened (also by a click on the line), a preview is shown by hovering the line (once per card and session), a chance line is shown (once per card and session), a turning point is shown (once per card and session), the dice luck window is opened, the settings are opened from a panel, the short line is customized and the self test runs
* how often the GM makes a roll that players see without formula and dice or not at all
* the settings *Breakdown on the card*, *Preview on hover*, the parts of the short line (list of the parts, and whether the user follows the table), *Show the chance*, *Turning points*, *Show turning points*, *Breakdown visibility*, *Expanded by default*, *Hide the breakdown of NPC and GM rolls*, *Hide GM rolls from players*, *Hide formula and dice of GM rolls* and *Remove private GM rolls* (only the chosen option)
* where errors occur in the module code: file, line, error type and whether the error arose in the module itself, in Foundry, in the game system or in another module, never the error message or the name of another module

No names, chat messages, notes, dice results or other content of the world are sent.

## Adding a system

Other modules can teach the breakdown a new game system, or replace a built-in one, with an adapter. Register it in the `setup` hook or later:

```js
Hooks.once("setup", () => {
  const api = game.modules.get("sephrals-roll-breakdown")?.api;
  api?.registerAdapter("my-system", {
    supportsMessage(message) {
      return message.rolls.length > 0;
    },
    async buildBreakdowns(message) {
      return message.rolls.map((roll) => {
        const breakdown = api.parseRoll(roll);
        breakdown.pills = [{ text: "DC 12" }];
        return breakdown;
      });
    }
  });
});
```

An adapter has two functions:

* `supportsMessage(message)` returns `true` when the chat message has rolls the adapter can explain.
* `buildBreakdowns(message)` returns (or resolves to) a list with one entry per roll that should appear in the panel. An empty list means no panel.

`api.parseRoll(roll)` returns the general breakdown of a roll, a good starting point. Each entry in the list can contain:

* `title`: a heading for this roll, for example the target.
* `formula`, `rollTotal` and `totalStaticModifier`: the formula, the total and the sum of the fixed modifiers.
* `diceTerms`: dice with `expression`, `totalText`, an optional label `sourceLabel` with the explanation `sourceDetail`, extra tags in `notes`, `muted` for dice that did not count and `lineSkip` for dice the short line leaves out.
* `modifiers`: fixed modifiers with `value`, `valueText`, `sourceLabel` and `sourceDetail`.
* `computedTerms` and `unresolvedTerms`: parts of the formula that are computed or not explained.
* `sections`: extra lists with `label`, `placement` (`"top"` above the dice, otherwise below the modifiers) and `items`, each item with `text`, `tag`, `value`, `tooltip` and `muted`.
* `pills`: short facts in the footer, each with `text`, `tooltip` and `emphasis`.

Missing fields are filled with empty values. An adapter that sets `storeBreakdowns: true` gets its breakdowns stored on the chat message when the roll is made (see [Breakdowns stored on the message](#breakdowns-stored-on-the-message)). Set it when your adapter reads the current state of actors, items or effects. An adapter that sets `waitForCard: true` gets the chat card only after the system has finished drawing it. An optional `getMessageActor(message)` returns the actor who rolled when the chat message names no speaker, so the visibility settings treat the roll as that actor's roll. `api.getAdapter(systemId)` returns the adapter registered for a system. When an adapter fails, the chat card stays as it is and the error appears in the browser console.

## Reading breakdowns

Other modules read the breakdown of a chat message with:

```js
const breakdowns = await game.modules.get("sephrals-roll-breakdown")?.api?.getBreakdown(message);
```

It takes a chat message or its id and returns one entry per roll that has a panel, with the fields listed in [Adding a system](#adding-a-system) and `rollIndex`, the index of the roll in the message. Entries from the stored copy carry `stored: true` and show the sources at the moment of the roll, the others are built from the current state. No visibility setting applies, so a module that shows the result to players has to check them itself.

The stored copy is in `flags.sephrals-roll-breakdown.breakdown` of the chat message: `{ v: 1, adapter, lang, rolls }` with one entry per roll of the message, `{ s, b }` with a signature of the roll and the breakdown without empty fields. An entry without `b` means that the roll has no panel. The copy is written right after the message is created or a roll is added, in an update of the message. Use `getBreakdown` instead of reading the flag: it checks that each entry still belongs to its roll and fills in what the copy leaves out.

## Sample windows

`game.modules.get("sephrals-roll-breakdown").api.samples()` lists chat cards with made-up rolls (attack, critical hit, damage, saving throw, skill check, a card with two rolls, an attack that just missed with turning points, a GM roll as players see it) the `My dice luck` window with made-up numbers, the window *Customize the short line* and a list of every tip, for translators and testers. Every entry has `id`, `label`, `group` and `open()`. Nothing is saved, no chat message is created and no usage counter counts.

## Module tools

When Sephral's modules bring more than two tools, one button in the token controls on the left collects them: *Sephral’s Module Tools* (grid icon). A click opens a small window that lists every tool by name, sorted into categories. With many modules it has a tab for each category, a search and the tools used last. It only shows what this user may use.

The star behind a name keeps a tool in the bar, right below the button, and another click takes it out again. Every user decides this for themselves. Until then a few tools are chosen. Switches that show a state, for example a running recording, always stay in the bar, and so do the buttons of all other modules.

Arrow keys move through the list, Enter opens a tool and Escape closes the window. With one or two tools there is no such button, and the modules keep their own buttons in the bar.

## Debug file

A debug file shows exactly what Roll Breakdown saw on a chat card. It is one file for all of Sephral’s modules in the world, and GMs save it in two places:

* Right click a chat message and choose `Save Debug File (Sephral’s Modules)` for that message.
* `Save debug file` in the module settings covers the latest 20 roll messages.

The file holds the versions of Foundry, the system and the active modules, the settings of the modules, the raw data of the messages with their rolls and what each module recorded. For Roll Breakdown that is what the breakdown read from each card (roll type, item, activity, the actor of each roll, the bonus sources it found on that actor and every label) and its recent decisions, such as why a message got no panel. Macros call it as `game.modules.get("sephrals-roll-breakdown").api.saveDebugFile(messageId)`, without an id for the latest messages.

It starts with a short summary and also lists where the world runs, the errors and warnings of the session from every source and the core and system settings the module depends on. The file contains chat text, whispers and error messages. Check it before you share it.

## Sephral’s Modules

The first button in the module settings, *Sephral’s Modules* (GMs only), opens one window for all of Sephral's modules in the world: the version, self test, settings, manual and demo video of each, a button that switches on an installed module that is off (Foundry then reloads the world for everyone), and the debug file. Below, *More from Sephral* lists other modules that fit the game system of the world, shown only after a click, each with its demo video and an *Install* button. Foundry installs modules only on its setup screen, so the button copies the module's link (manifest URL) and shows the steps with a short clip. When the GM launches the world again, the window opens once with the new module and its *Enable* button. The list is part of the module. Only a video you start is loaded, from the module page on GitHub. If the GM agreed to the usage statistics, the window also counts how it is used: opened, the other modules shown, a video or install link of one of them, a module installed or switched on from it. It never records which module.

## Help improve the breakdown

I am happy to teach the breakdown new sources when you send concrete examples of missing or wrong labels. It is careful on purpose: an unknown part is better than a wrong label.

Useful reports include:

* The game system and Foundry version
* The module stack, especially modules that change rolls
* A screenshot of the affected chat card
* A debug file of that card (see [Debug file](#debug-file))

Send them on [Discord](https://discord.gg/7BjCgDYaBP) or open an issue in this repository.
