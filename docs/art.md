# Art

## Packs

| Art | By | Licence | Used for |
|---|---|---|---|
| Isometric Miniature Dungeon, Library, Farm | Kenney | CC0 | walls, floors, items, fences, crops, the character |
| Nature Kit 2.1 | Kenney | CC0 | trees, pines, palms, cacti, rocks, flowers, statues, camp things |
| Free isometric plants-pack | rubberduck | CC0 | bushes, grass tufts, pines |
| Isometric Trees | Jaqueline Martin - www.jaqmarti.de (Chibizilla) | CC-BY 4.0 | trees (the credit must be shown) |

Only the pieces used are copied into `client/public/art/` (each pack's licence
next to them) by `scripts/copy-art.ts`. The full packs aren't in the
repo; if you download them, `assets/` is a good place: git and the town both ignore it.

Drawn in code (no art): roofs and what stands on them, hats, animals, the
scarecrow, scaffolding, effects, the minimap.

The nature kit is neon as it comes: `client/nature.ts` repaints it per biome into one
texture when the page opens. The plants-pack and Chibizilla's trees are no longer drawn
(the files and their credits are still here).

## Placing pieces (`client/art.ts`)

- Kenney pieces are 256 by 512 canvases with the floor diamond centred at
  (128, 428); drawn at 32/256 scale on a tile. A storey is 22 pixels.
- Facings N, E, S, W match the tile sides of the same names; only S and E walls face the viewer.
- The worker: feet at (128, 456), drawn 1.5x; 8 directions; animations Run
  (10 frames), Pickup (10), Idle (1). `client/heads.ts` has where its head is in every frame.
- Window openings in the front wall pieces were measured from the images
  (`WINDOW_OPENING` in `client/buildings.ts`) for the lit windows.

## Adding art

Download the pack, add the pieces to the lists in `scripts/copy-art.ts` and
`client/art.ts`, run the script (its top comment lists the flags), and add
the credit to `README.md` and this doc.
