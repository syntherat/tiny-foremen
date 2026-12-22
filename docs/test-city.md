# Cedar Bay, step 8.6C

A fictional project on [city plan](city-planning.md) seed 88. The [catalogue rules](catalogue-review.md) are approved for this test. The user approved the fictional city preview on 2026-12-21. Migrated worlds require a separate review. Nothing here reads a real project or a saved town.

![Project root after three earned levels](images/test-city/centre.png)

[Original Clock Hall](images/test-city/original.png) · [Data centre](images/test-city/industry.png) · [University](images/test-city/education.png) · [Farmstead](images/test-city/farms.png) · [Alternative address](images/test-city/fallback.png) · [World](images/test-city/overview.png)

## Explore

With the art packs and Chrome installed, run `node scripts/render-test-city.ts`. Open `assets/rendered/test-city/index.html` directly. The generated page works offline. Drag to pan, scroll to zoom, select a building or choose a site from the list. Use **Show original** to compare the selected address with its opening design. The surrounding city stays at its current stage.

- **Project root** starts at Clock Hall. Two wings fill the plot. At 120 edits Capitol Square takes the same address and keeps its traditional style.
- **data** starts at Fibre Exchange. Cooling Court needs seven extra cells. The other industrial plots keep their original dimensions.
- **src** links to its additional campuses in the history panel.
- **assets** has an office because its preferred studio and museum could not fit. All eleven project folders have reachable addresses.
- **Waiting for space** lists four supporting requests on this seed. The industrial campus, hotel, police station and fire station could not find valid sites after earlier placements. The sample uses a fixed request order and does not displace earlier sites.

## Decisions and implementation

The user approved these choices on 2026-12-21.

1. Start with a central project root. Prefer a folder's purpose, then use zone, size, architectural fit and actual street distance to choose between suitable sites. Use the approved [folder preferences](city-details.md#4-urban-planning-step-86). When those fail, try an ordinary office or workshop, then share the closest ancestor's address. Inspection shows alternative and shared addresses.
2. At 1, 20 and 80 files prefer small, medium and large designs. Following the approved plot classes, the test groups designs by area up to 6, up to 12 and above 12 road cells. File counts never unlock a level. The 60/30/10 style preference uses traditional, contemporary and accents here.
3. Use exactly the required extra cells from available land or adjoining empty plots. Leave protected land, spacing, access, reservations and occupied sites intact. Try another legal location for a blocked new building. Keep an existing site and its entrance fixed. No edits to the original plan.
4. At levels 1 and 2, add a wing inside the plot when there is room, otherwise a floor. At levels 3 and 4 first try a larger design of the same kind and primary style. If unavailable, try an in-place wing, then a matching annex in the district or a campus elsewhere. Towers add floors. Levels remain earned even when no change fits. History records milestones at 10, 40, 120 and 300 credited edits. The fixture supplies synthetic totals for this review only. There is no timer or idle growth.
5. Use approved models for the first review. A wing can occupy more land and a floor can appear in history, but neither has new artwork yet. The map shows original models and larger siblings. Separate visual review comes before new geometry.

`scripts/testCity.ts` builds the sample in memory. `shared/city/selection.ts`, `placement.ts`, `clearance.ts` and `siteFit.ts` select sites. `development.ts` records work milestones, original choices and related addresses. `scripts/render-test-city.ts` renders the approved gallery models in their street orientations, packages `scripts/render/testCity.html` and verifies inspection in Chrome. The 2026-12-21 check passed all 352 tests and type checking. Chrome verified all 131 sites and the original Clock Hall. Tests cover the thresholds, plot fit, held land, growth limits, stable entrances, reachability and the sample.

This is a single-angle review map. The roads and tracks are diagrammatic. Supporting buildings use a fixed sample of starting levels. Simulated demand, construction animation, persistence and migration are outside this preview. The next migration review needs separate approval and backups.
