# Money

Step 12.3, built 2026-12-23. What a city earns and spends in a day, and what it has saved. [Goods](goods.md) · [The interface](interface.md)

Money is only shown. It never stops, slows or hurries anything, and nothing has to be paid by hand.

| Part | File |
|---|---|
| The day's books, what an edit adds, the hours of a day | `shared/city/money.ts` |
| The savings: adding to them, turning them on and off | `server/city/money.ts` |
| The button and the card | `client/city/ui/money.ts` |

## The card

A small button with the savings sits at the top right. A click, or B, turns the button into the card, in the same place; Esc, the cross or a click on a building closes it.
The figures run from midnight to now, by the page's clock. Left over so far is often below zero in the morning: homes and shops earn most later in the day.

## The books

Worked out from what stands in the city, as on the page. Coins a day; starting values, to tune.

| Comes in | From |
|---|---|
| Homes | 11 for each resident |
| Shops, offices | 95 for each job in shops, restaurants, hotels and places to go out; 60 in offices |
| Industry | 70 for each job in workshops, factories, laboratories and on farms |
| Trade | 9,000, and 130 for each job in warehouses |

| Goes out | For |
|---|---|
| Transport | 14 for each cell of street built, 150 for each station |
| Health, safety | 95 for each job there, but at most 6 for each resident; and 4 for each resident |
| Schools | 100 for each job there, 3 for each resident |
| Power, water | 5 for each resident, 6 for each job |
| Upkeep | 70 for each building |

## Savings

- Each edit by an agent adds a hundredth of what a day leaves over, rounded to 10, and never less than 10. Nothing takes from them.
- With no edits they stay as they are. The card says so once nobody has worked for two minutes.
- A city starts with half of that amount for every edit it has had: about what they'd have added while it grew.
- Saved with the city (`savings`, in `city_infrastructure`), in the same write as the edits' own work.

| City | Savings |
|---|---|
| a new one | kept from the start |
| one from before | shown as an estimate until `tiny-foremen city money` (stop the server first; it asks, and backs up the city database) |
| `tiny-foremen city money undo` | forgets them; everything else stays as it was |

Checks: `node --test shared/city/money.test.ts server/city/switch.test.ts client/city/ui/ui.test.ts`.
