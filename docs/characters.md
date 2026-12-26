# Characters

Our own people for the cities. They play the agents, and the townspeople and crews are built the same way.

| File | Does |
|---|---|
| `scripts/render/castModels.ts` | the body, its skeleton, what each one wears and holds, how they walk |
| `scripts/render/castMoves.ts` | feelings and moves, each character's own |
| `scripts/render/castBasics.ts` | the moves the app needs that nobody has of their own: stand (each in their own way), carry, read, type, ask, be stuck |
| `scripts/render-people.ts`, `render/castSheet.{html,ts}` | draws the sheets into `client/public/art/cast/`, then the review pictures |
| `scripts/render/castReview.{html,ts}` | the finished sheets, every move and all 8 ways round; add `?play` to watch |
| `shared/city/people.ts` | who there is, the moves on a sheet, which frame to show when, who plays which agent |
| `client/city/moves.ts` | one of them at their moves: which picture of the sheet shows them now, and the sign beside them |
| `client/city/foreman.ts` | one of them on screen: fetches the sheet and shows it |
| `scripts/render/castMoves.html`, `castMovesPage.ts` | the moves side by side; add `?play` to watch, `?who=Juno,Moss` for some |
| `scripts/render/cast.{html,ts}` | the review sheet: close by, walking, and as small as the city shows them |

| Name | Job | Known by | Holds |
|---|---|---|---|
| Juno | plans the city | black bun, round glasses, teal jacket | a plan and a pencil |
| Rook | builds things | red beard, yellow hard hat, orange vest | a hammer |
| Moss | grows the farms | straw hat, green dungarees | a watering can |
| Pixel | writes the code | pink bob, headphones, purple hoodie | a laptop |
| Dash | brings things in | red cap, yellow jacket, shorts | a parcel |
| Ember | fixes and welds | red curls, goggles, leather apron | a spanner |
| Nova | tests everything | silver hair, orange glasses, lab coat | a flask |
| Otis | sails the ferries | white beard, captain's cap, navy coat | a spyglass |
| Wren | reads every page | yellow headscarf, long green cardigan | books |
| Flint | lays the tracks | striped cap, moustache, blue overalls | a lantern |
| Olive | feeds the crew | tall white hat, plaits, green apron | a pan and a spoon |
| Ziggy | catches the bugs | green mohawk, denim vest, rucksack | a net |

## Townspeople and the building crew

24 people without names fill the new cities' streets ([townspeople.md](townspeople.md)), and the crew there has a look
to match. Softer colours than the twelve and no ring or label, so the agents stand out.

| File | Does |
|---|---|
| `scripts/render/townsfolk.ts` | who there is (`FOLK`, `CREW`), put together from hair or hats, clothes and things to carry; how they walk and stand |
| `scripts/render-townsfolk.ts fans players ballplayers gridders` | the audience, and the football, baseball and American football players of a stadium, half as sharp, each on a sheet of their own (`FANS`, `PLAYERS`, `BALLPLAYERS`, `GRIDDERS` in `townsfolk.ts`) |
| `scripts/render-townsfolk.ts band crowd` | the five of the band with their instruments, and townspeople who cheer, dance and stroll at a concert or festival (`BAND`, `CROWD`; [events.md](events.md)) |
| `scripts/render-townsfolk.ts` | draws everything: the three picture sheets and the review sheet (`--review`: only that) |
| `scripts/render/folkSheet.{html,ts}` | the picture sheets, `client/public/art/cast/{townspeople,crew,guests,porters}.{png,json}`: 8 ways round, shadow included |
| `scripts/render/studio.ts` | the stage, cutting and packing, shared with the twelve's sheets |
| `scripts/render/townsfolk.html`, `townsfolkPage.ts` | the review sheet, `assets/rendered/cast/townspeople.png` |

| Kind | How many | For instance |
|---|---|---|
| Grown-ups | 17 | office workers, students, shoppers, a runner, a nurse |
| Old people | 3 | two with a stick, a little bent, slower steps |
| Children | 4 | two thirds as tall, bigger heads |
| Crew | 3 | bright yellow vests, white or blue hard hats (yellow with orange is Rook's), a hammer, a shovel, a plank |

Two porters in work clothes load and unload trucks ([goods.md](goods.md)): they walk, stand and carry a crate. The crew also hammers and digs. `guests` is the same crew in red helmets, for a teammate's work ([pulled-work.md](pulled-work.md)). The sheets keep 64 shades of each colour (`shrink.py --fine`): 256 colours are too few
for so many people.

To add somebody, add a line to `FOLK` and one to `TOWNSPEOPLE` in `shared/city/folk.ts`, in the same place, and draw again.

## Feelings and moves

Eleven faces: glad, calm, busy, cross, sad, amazed, furious, asleep, dreamy, cheeky, wild. Each character does everything
in their own way.

| Name | Walks | Works | Celebrates | Gets upset | Rests | Own emote |
|---|---|---|---|---|---|---|
| Rook | slow, swaying | big overhead swings | flexes both arms | folds arms, stamps | sits and snores | beats their chest |
| Pixel | small steps to the beat | types fast | spins in the air | hides their face | sits cross-legged, nodding | the robot |
| Ziggy | skips | lunges with the net | a backflip | holds their head and stamps | lies back, foot swinging | air guitar |
| Olive | proud, pan held out | stirs and tosses | a cook's kiss | hands on hips, tapping | fans themself | tastes it, spoon up |
| Juno | quick and upright, reading the plan | sketches, steps back to look | a neat fist pump | rubs their eyes behind the glasses | sips tea, one hand behind | frames the view with their fingers |
| Moss | long easy strides | waters, crouches to look | a star jump, holding the hat | kicks at the dirt, hat down | lies back, asleep | smells a flower and sighs |
| Dash | runs, always | runs with the parcel | slides on their knees | checks a watch, throws up their hands | bends over, catching breath | spins on one foot, salutes |
| Ember | loose, hands in pockets | leans into the spanner | twirls the spanner | blows a curl away, then throws their arm down | sits on a toolbox, swinging feet | blows smoke off the spanner |
| Nova | darts, stops to write something down | swirls the flask, amazed | small quick claps, bouncing | the flask puffs, they shake it off | thinks, chin in hand | an idea: finger up |
| Otis | rolling, as at sea | scans with the spyglass | a salute, then a jig | tugs the beard, grumbling | rocks on their heels, humming | turns the ship's wheel |
| Wren | light, nose in a book | turns pages | hugs the story, twirls | snaps the book shut, looks away | nods off over the page, wakes with a start | balances on one leg |
| Flint | heavy, eyes on the rails | swings the lantern | pulls an unseen whistle | throws down an unseen cap, stamps | leans, arms folded, boots crossed | a train, arms as its rods |

## In the city

| | |
|---|---|
| Who | picked by the agent's id, so always the same. Nobody is out there twice until all twelve are. The page remembers who played whom, also after a reload |
| Name | the label says it, then what kind of agent it is: "Juno, Lead". So do alerts, the map and the search, which finds both |
| Kind | no small hats as in the old towns: these wear their own. The ring under the feet has the agent's colour |
| Moves | editing, planting and builds: their own work; reading and tests: read; a command: type |
| At a door | they turn a little from it, or you would only see their backs |
| Loading | a sheet is fetched when somebody first plays that character |

### What they feel

| When | They | For |
|---|---|---|
| a test run or a build passed, or anything worked after 3 failures in a row | cheer | 1.6 s or more, in whole rounds of the move |
| anything failed | upset | the same |
| 3 failures in a row, or 3 minutes on one thing | stuck, and the label says "keeps failing" or "stuck a while" | 4 s, then 6 s at work, over and over until something works |
| it just arrived, its to-do list is all done, or its turn ended well | their own emote | the same as cheering |
| it needs an answer | ask, above all else | until it's answered |
| its turn is over | rest | until the next one |

- A feeling waits until they stand still: nobody cheers in a car.
- A small sign floats up beside the head (♥ ♪ ✦ !! ! ? • • • z): each has their own for each feeling. Their sheet says which. None for work or ask, as the label says that.
- A page that opens or reconnects shows what's so (stuck, resting, asking), not what they felt before.
- Rules: `shared/stuck.ts` (the old towns' too) and `feels()` in `client/city/agent.ts`; signs: `client/city/moves.ts`.

## The sheets

`node scripts/render-people.ts [name ...]` draws them in about 15 seconds; `--review` only makes the review pictures (`assets/rendered/cast/`).

| | |
|---|---|
| Moves | 8 ways round: stand, walk, carry, work (their own tool), read, type. Towards you only, for the face: ask, cheer, upset, stuck, rest, emote |
| Frames | about 480 each, cut to what is on them and packed; every sheet is 2048 by 1024, because only sides that are powers of two shrink smoothly from afar |
| Size | drawn at 88 pixels to a person's height, against 57 before; about 0.25 MB each, 3 MB for all twelve |
| With them | `<name>.json`: each frame's place, where its corner and the top of the head are from the feet, how long a move takes, and the sign that may float over it |
| Colours | 256 a sheet, as PNG. Lossy WebP left pale edges round them |

Wren's reading and Pixel's typing are their own work. A knee doesn't go through aprons, coats and dresses: `drape()` in `castModels.ts` moves the cloth.

## How they are built

- One skeleton of 11 joints for all, with elbows and knees: every move fits everybody.
- Clothes and hair are wrapped round the body's own outline, so they follow it and leave no gaps.
- A new one is an entry in `DESIGNS`: skin, hair, clothes, a pose and what they hold.
- Names are one word. These twelve play the agents. The townspeople who fill the streets later have no names.
