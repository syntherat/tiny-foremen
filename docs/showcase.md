# Harbour City, step 8.5 review

**Verified and approved by the user on 2026-12-20.** This is a curated demonstration. The live application and real saves are untouched. The [designs](buildings.md), [city plan](city-plan.md) and [architecture](city-architecture.md) are approved. Review the demonstration separately before any integration.

![Downtown](images/showcase/downtown.png)
![Night lights](images/showcase/night.png)

[Whole island](images/showcase/overview.png) · [Walk behind towers](images/showcase/walk.png) · [Street cutaway](images/showcase/street.png) · [Planning view](images/showcase/plan.png) · [Inspect Skybridge Twins](images/showcase/inspect.png) · [Waterfront](images/showcase/district7.png) · [University](images/showcase/university.png)

## Open or reproduce

Open `assets/rendered/showcase/city.html` in a browser if available. It is a standalone local file, about 28 MiB, containing all pictures and the viewer. Generated assets stay outside Git. The review pictures above remain available independently.

To rebuild from a checkout with the [art packs](art.md), Node 24, development dependencies and Chrome, run from the repository root.

```sh
node scripts/showcase/render.ts
node scripts/showcase/preview.ts
```

The first command renders the four views and a separate manifest. The second packages the HTML, checks the temporary Vite page and the standalone file in Chrome and writes screenshots beside the HTML. If only the viewer changed and the manifest exists, run just the second command. Neither script needs a project, a town server, hooks or a real save. The original renderer stayed running after finishing its manifest once and was stopped manually. Check for that before rerunning.

Drag and scroll to explore. Q/E turn the city in live 3D (approved 2026-12-21; add `?slow=10` to the address to watch it slowly). V cycles city, cutaway and footprints. N toggles lighting. W follows the demonstration walk on a single pavement. Choose one of eight destinations or any design by name. Select a building to inspect it, click the ground to check sightlines and use Overview or Escape to see the island.

## Catalogue merge verification

On 2026-12-21 the standalone Chrome preview passed after the catalogue expanded to 117 designs. The curated menu still selected all 81 original exhibits without page errors. The check covered day and night, four rotations, all three modes, seven destinations, the worker walk and inspection. The median selection time was 17.7 ms and the maximum was 32.3 ms for loaded artwork.

## Checkpoint

- `shared/city/designs.ts` and `catalogue.ts` and the compact and parking rows supply 138 designs of 40 kinds. The exhibition, menu and preview renderer keep the original 81 designs of 27 kinds. Separate tests check the full gallery and this exhibition. `scripts/render/gallery.ts` connects their model recipes to the sheets and preview. Preserve the approved source sheets. Future simulation capacities are still to come.
- `scripts/showcase/layout.ts` arranges 146 sites in 45 exhibition blocks. Gallery indices are only for this fixture. `layout.test.ts` checks uniqueness, coverage, dimensions, frontage and overlap. Both tests passed.
- `scripts/showcase/render.ts` produced 324 design views and 44 supporting views. `viewer.ts` uses Phaser, the existing walking cast and a canvas texture. It culls blocks and offscreen sprites, reduces distant detail, approximates upper-storey fading and suppresses oversized false window lights. The road network uses existing kit shapes. Buildings, cars, boats and background figures are examples. The highlighted worker walks. There is no active traffic, population, economy or live integration.
- `preview.ts` checked four rotations, day/night, modes, worker movement, districts, inspection and all 81 design selections. The last Chrome pass measured about 17.7 ms median and 31.7 ms maximum for already loaded design selection. These are not frame rates or load times. The full performance targets, detailed building layers, animated lifts and beacons, crowd simulation and real-world migration remain outstanding.
- **Verification done, 2026-12-20.** The University preset now centres on the campus at (25, 4) and shows it whole. The demo was repackaged and the Chrome pass covered four rotations, day and night, all three modes, the walk, seven destinations, inspection and all 81 designs with no page errors (17.5 ms median, 30.8 ms maximum per design selection). `npm test` (309 tests), `npm run check` and `npm run build` pass. `node scripts/render-scale.ts` still works after the gallery refactor: all eleven sheets came out pixel-identical to the approved ones in `docs/images/buildings/`. The eight review pictures here are unchanged by the repackage.
- **Known limit of the demo.** Street cutaway fades whole tall buildings instead of cutting them to their lower floors. A true cut needs the layered building art (ground, structure, upper floors, rooftop) from [architecture section 12](city-architecture.md#12-rendering-and-visibility), which belongs to the real integration, not this demo.
- **Approved, 2026-12-20.** The user approved the demonstration as shown, including the cutaway limit above. Step 8.5 is complete. Next is step 8.6A (permanent world identity, SQLite, backups and the migration framework, see [architecture](city-architecture.md#17-demonstration-and-work-order)). Real worlds stay untouched until the migrated test copies are reviewed (8.6D).
