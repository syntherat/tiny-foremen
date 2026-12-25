# On your phone

Your cities, chats, agents and their terminals on your own phone, from anywhere. It is off until you switch it on.

## Letting it in

1. Install [Tailscale](https://tailscale.com/download) on the computer and on the phone, and sign in with the same account on both.
   It joins your own devices into a private network; it is free for one person.
2. On the computer press `C` for the plan drawer, then "On your phone", then "Let my phone in".
3. Scan the code with the phone's camera. The page keeps the key, so once is enough. Bookmark it: a page put on an iPhone's home screen is kept apart from Safari and would not have the key.

The computer has to be awake and Tiny Foremen has to run. "Lock the phone out", in the same place, shuts the door at once and makes the old
code worthless.

## Safety

Whoever types into a terminal can run anything on your computer ([terminal.md](terminal.md#safety)). Holding your unlocked phone is then enough for that.

| Rule | How |
|---|---|
| Nothing new is open | the server still listens on `127.0.0.1` only. Tailscale (`tailscale serve`) takes what your devices ask and passes it on, encrypted between them |
| Never the internet | Tailscale's "Funnel", which opens a page to everybody, is not used, and what comes through one is refused |
| Only you | a request has to come to the computer's own Tailscale name, from a device signed in to the same account as the computer: Tailscale says so in a header it sets itself (`Phone.who()` in `server/phone.ts`) |
| Only with a key | the phone's own, in `phone.json` in the data folder, readable by you only. The computer's key does not work on the phone, nor the phone's on the computer |
| Less than the computer | the phone cannot let another one in, send hooks, or make the computer open links |
| Nothing of yours is replaced | if Tailscale passes on something else at that port already, that stays and the page says so |

Without the key the city can be seen by your own devices, but no chat, no terminal and no plan. A program on the computer itself could
pretend to be Tailscale, but it would need the phone's key too for those.

## What is different on a phone

A window up to 720 wide or 480 high gets this layout (`SMALL` in `client/device.ts`, `client/city/phone.css`), also on a computer.

| Part | On a phone |
|---|---|
| Buttons | along the bottom: Map, Chats, Terminal, New agent, More. More has the rest |
| Chats, terminal, map, drawer | one at a time, over the whole screen |
| Cards | lie over the bottom of the city, or at the right when the phone is on its side; one alert at a time |
| Agents | four cards, the others are in the chats |
| Terminal | a row of keys a phone doesn't have: Esc, Mode (Shift and Tab), arrows, Enter, New line, Tab, Ctrl C. The keyboard comes up when you tap the terminal, not before |
| Keyboard | panels keep to the part of the screen above it (`--seen`, `--from`, set in `ui/sides.ts`) |
| Fingers | one moves the city, two make it bigger or smaller |
| Notch and home bar | everything keeps clear of them (`env(safe-area-inset-*)`) |

A screen that is touched and has no mouse (`TOUCH`) also gets the lighter city. `?light=1` and `?light=0` in the address try or refuse it.

| Lighter by | How |
|---|---|
| one side of the city, not four | the next one is drawn when you turn (1 to 4 seconds the first time in a large city; the button pulses meanwhile), and the last one let go |
| pictures loaded a few at a time | the full ones are let go as soon as the graphics card has them (`client/city/pictures.ts`) |
| hills and land from afar at half size | `SHARP` in `client/hills.ts`, `FINE` in `client/city/worker.ts` |
| fewer helpers | one painter, one worker for 3D models, gone when idle |
| at most 2 pixels to a point | sharp, without the third that many phones have (`DENSE`) |

Measured in Chrome at a phone's size, as the memory's footprint some 8 seconds after the city was ready:

| City | Page | Graphics card |
|---|---|---|
| 1,771 buildings, before | 3.4 GB | 2.0 GB |
| 1,771 buildings, now | 1.2 GB | 0.9 GB |
| the same, close to a building | 1.5 GB | 1.2 GB |

It moves at 60 pictures a second there. Memory on a real phone is not measured yet; a phone reloads a page that takes too much.

## Opening it

What is nothing on the computer itself is slow over a phone's line. So the phone gets a page of its own making (`server/packedPage.ts`):

| Part | On the computer, from the source | On the phone |
|---|---|---|
| Code | 633 files, 31 MB | 11 files, 2 MB, packed |
| The city | 1.5 MB | 0.2 MB, packed (`server/send.ts`) |
| Pictures | one request each, some 640 | in about 20 bundles (`client/artBundles.ts`), the buildings' already on the way while the land is loaded |
| The next time | asks for everything again | keeps code and art: their addresses have a version in them |

Opening a city of 243 buildings, on a line of 25 Mbit/s with 40 ms each way and a computer slowed down three times: 33 seconds before, 11 now;
the second time 26 before, 8 now. What is left is mostly the phone working the city out.

The page is packed by itself, in 1 to 2 seconds, when a phone opens it and something in `client/` or `shared/` has changed since
(`scripts/pack-page.ts`; kept in `phone-page` in the data folder). If the source has a mistake, the phone gets the page from before.
The npm package's page is made the same way.

## Files

`server/{phone,packedPage,send}.ts` (and tests, with a made-up `tailscale`), `scripts/pack-page.ts`, `shared/phone.ts`, `client/{device,artAt,artBundles}.ts`, `client/city/phone.css`,
`client/city/ui/{phoneSheet,qr}.ts`. The code maker is our own; its test holds codes that the reader in macOS read back right, so try a reader
again after a change to it.

From the source, the page's live edits don't reach the phone: load it again there.
