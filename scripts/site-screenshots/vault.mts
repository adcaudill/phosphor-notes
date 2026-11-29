// Made-up demo vault for the website screenshots. Fictional content only:
// this is a public repo. Dates are relative to the day the script runs, so
// "due today" / "upcoming" always look right.

/** Local date `offset` days from today, as YYYY-MM-DD. */
export function day(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const today = day(0);

export const dailyNote = `---
mode: outliner
---
- Morning
    - Storm off the coast all night. Good weather for chapter two.
- Writing
    - 1,200 words on [[Projects/The Lighthouse Keeper/Chapter 2]]
    - Idea: Ada finds Marit's letters in the oil room → [[Ideas/Letters in the Oil Room]]
    - [[_task:demxtskb|Send chapter two to Jun for notes]]
- Garden
    - Garlic is in before the frost. See [[Projects/Garden Plan]]
    - [[_task:demxtska|Order seed potatoes]]
- Call with [[People/Jun Park]] about cover sketches
    - She wants the lamp room at dusk, not at night
    - Follow up on the [[Projects/Newsletter]] date
`;

export const notes: Record<string, string> = {
  'Projects/The Lighthouse Keeper.md': `# The Lighthouse Keeper

A novel about [[People/Ada Varga]], the last keeper on [[Places/Hollow Point]], and the winter the lamp went dark.

> [!TIP]
> Draft forward. Revise in January. Don't reread chapter one until the draft is done.

## Status

- [x] Outline the three acts
- [/] Draft [[Projects/The Lighthouse Keeper/Chapter 2]]
- [ ] Read up on lens maintenance in [[Reading/Lighthouse Engineering]]

## Characters

- [[People/Ada Varga]] — keeper, stubborn, keeps her log in pencil
- [[People/Tomas Reyes]] — captain of the supply boat
- [[People/Old Marit]] — Ada's predecessor, present only in letters

## Notes

The foghorn should be a character too. Every chapter opens with the weather entry from Ada's log, and the entries get shorter as the winter goes on.
`,
  'Projects/The Lighthouse Keeper/Chapter 2.md': `# Chapter 2 — The Oil Room

The supply boat was three days late, and Ada had stopped pretending not to watch for it. She kept the log open on the windowsill, the pencil tied to its spine with a length of twine, and every hour she wrote down the wind as if the wind might be persuaded by a good record.

On the fourth morning the sea went flat and grey, the colour of a spoon left out overnight. She climbed the tower anyway. Two hundred and eleven steps. She counted them the way her mother had counted rosary beads, not out of faith exactly, but because counting was something to hold.

The lamp did not need her. It had not needed anyone for years; the clockwork turned it and the oil fed it and the lens did the rest. But you can still fail a lamp that does not need you, and so she polished the brass and trimmed the wick and wrote, in the margin of the log, *all well*.

It was in the oil room, looking for a rag, that she found the tin box. Inside were letters, bundled with string, each of them addressed to Marit and none of them opened.

She sat down on the cold floor and did not open them either. Not yet. Outside, finally, she heard an engine.
`,
  'People/Ada Varga.md': `# Ada Varga

Keeper at [[Places/Hollow Point]]. Forty-one. Came to the island after her divorce and stayed eleven years.

- Writes everything down; trusts paper more than people
- Afraid of the stairs in the dark, climbs them anyway
- Relationship with [[People/Tomas Reyes]] is the spine of act two
- Inherits the post from [[People/Old Marit]]
`,
  'People/Tomas Reyes.md': `# Tomas Reyes

Captains the supply boat to [[Places/Hollow Point]] every second Tuesday, weather allowing. Talks too much; listens more than he lets on.

Appears in [[Projects/The Lighthouse Keeper/Chapter 2]].
`,
  'People/Old Marit.md': `# Old Marit

Keeper before [[People/Ada Varga]]. Never seen on the page — only through the logbooks and the [[Ideas/Letters in the Oil Room]].
`,
  'People/Jun Park.md': `# Jun Park

Illustrator. Working on the cover for [[Projects/The Lighthouse Keeper]]. Also does the header art for the [[Projects/Newsletter]].

- Prefers notes in one batch, not a drip
- Recommended [[Reading/Reading List]] picks on lighthouse architecture
`,
  'Places/Hollow Point.md': `# Hollow Point

A fictional island lighthouse, two hours by boat from the mainland. Granite tower, 211 steps, a keeper's cottage and an oil house.

Setting for [[Projects/The Lighthouse Keeper]].
`,
  'Ideas/Letters in the Oil Room.md': `# Letters in the Oil Room

What if Marit's letters were never sent *to* her, but *by* her — drafts she couldn't post? Ada reads them in act three.

Related: [[People/Old Marit]], [[People/Ada Varga]], [[Ideas/Story Seeds]]
`,
  'Ideas/Story Seeds.md': `# Story Seeds

- A ferry that only runs when someone is waiting
- Two neighbours who communicate through a shared garden → [[Projects/Garden Plan]]
- A keeper who logs the weather for a lamp that no longer works → [[Projects/The Lighthouse Keeper]]
`,
  'Reading/Reading List.md': `# Reading List

- [[Reading/Lighthouse Engineering]]
- A field guide to coastal birds
- Collected letters of a 19th-century naturalist
- Something funny, for January

See also [[Projects/Newsletter]] — readers asked for recommendations.
`,
  'Reading/Lighthouse Engineering.md': `# Lighthouse Engineering

Notes for [[Projects/The Lighthouse Keeper]].

- Lens rotation driven by clockwork; wound every few hours
- Oil lamps replaced by electric in most towers by mid-century
- Keepers logged weather, visibility, ships sighted
`,
  'Projects/Garden Plan.md': `# Garden Plan

Raised beds along the south fence. Rotation this year: alliums → brassicas → roots.

- Seeds from the [[Garden/Seed Catalog]]
- Fig needs water weekly until it goes dormant
- Ideas from [[Ideas/Story Seeds]] (yes, really)
`,
  'Garden/Seed Catalog.md': `# Seed Catalog

| Crop | Variety | Sow |
| --- | --- | --- |
| Garlic | Hardneck | November |
| Potatoes | Early waxy | March |
| Beans | Climbing | May |

Back to [[Projects/Garden Plan]].
`,
  'Projects/Newsletter.md': `# Newsletter

Monthly letter to readers. December issue: progress on [[Projects/The Lighthouse Keeper]], a few picks from the [[Reading/Reading List]], header art by [[People/Jun Park]].
`,
  [`${day(-3)}.md`]: `- Finished outline for act three of [[Projects/The Lighthouse Keeper]]
- Notes on [[People/Tomas Reyes]]'s backstory
`,
  [`${day(-2)}.md`]: `- Read two chapters of [[Reading/Lighthouse Engineering]]
- Planted garlic — [[Projects/Garden Plan]]
`,
  [`${day(-1)}.md`]: `- Started [[Projects/The Lighthouse Keeper/Chapter 2]]
- [[Ideas/Story Seeds]]: the ferry idea came back
- Coffee with [[People/Jun Park]]
`
};

const t = (fields: string): string =>
  `---\n${fields.trim()}\ncreated: ${day(-9)}T09:00:00\nupdated: ${day(-1)}T09:00:00\n---\n`;

export const tasks: Record<string, string> = {
  demxtska: t(`
id: demxtska
title: Order seed potatoes
status: todo
due: ${today}
project: Garden
tags: [ garden ]`),
  demxtskb: t(`
id: demxtskb
title: Send chapter two to Jun for notes
status: doing
priority: high
due: ${day(3)}
project: Lighthouse Keeper
checklist:
  - text: Finish the oil room scene
    done: true
  - text: Read it aloud once
    done: false
  - text: Export and send
    done: false`),
  demxtskc: t(`
id: demxtskc
title: Renew library card
status: todo
due: ${today}
tags: [ errands ]`),
  demxtskd: t(`
id: demxtskd
title: Water the fig
status: todo
due: ${today}
repeat:
  rule: FREQ=WEEKLY
  from: completion
project: Garden`),
  demxtske: t(`
id: demxtske
title: Pay studio rent
status: todo
priority: high
due: ${day(2)}
repeat:
  rule: FREQ=MONTHLY
  from: due
tags: [ bills ]`),
  demxtskf: t(`
id: demxtskf
title: Draft the December newsletter
status: todo
priority: medium
due: ${day(6)}
project: Newsletter`),
  demxtskg: t(`
id: demxtskg
title: Proof of the cover from the printer
status: waiting
waiting_on: Printer
project: Lighthouse Keeper`),
  demxtskh: t(`
id: demxtskh
title: Back up the vault to the external drive
status: todo
due: ${day(8)}
repeat:
  rule: FREQ=MONTHLY
  from: due
tags: [ admin ]`),
  demxtskj: t(`
id: demxtskj
title: Book a dentist appointment
status: todo
due: ${day(4)}
tags: [ errands ]`),
  demxtskk: t(`
id: demxtskk
title: Outline act three
status: done
project: Lighthouse Keeper
completed: ${day(-3)}T17:00:00`)
};
