// Generate only the named synthetic cases. Never read a user-supplied project.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { small, developed, crowded, harbour, vale, bridged, busy, farBridge } from './migration/fixtures.ts';
import { study } from './migration/study.ts';
import { studyPage } from './migration/studyPage.ts';

const out = new URL('../assets/rendered/access/',import.meta.url);
fs.mkdirSync(out,{ recursive: true });
const towns = [small(),developed(),crowded(),harbour(),vale(),bridged(),farBridge(),busy()];
const browser = await chromium.launch({channel:'chrome'});
try {
  const tab = await browser.newPage({viewport:{width:1400,height:1060}});
  const errors: string[] = [];
  tab.on('pageerror', e=>errors.push(e.message));
  for (const town of towns) {
    const data = study(town);
    const file = new URL(town.name+'.html',out);
    fs.writeFileSync(file,studyPage(data,towns.map(t=>t.name)));
    await tab.goto(file.href);
    for (const [i,[name,s]] of data.stages.entries()) {
      await tab.locator('[data-stage]').nth(i).click();
      assert.equal(await tab.locator('#entries tr').count(),s.folders.length);
      console.log(town.name,name,s.own,s.suites,s.overflow,s.parkingReview?.links.length);
    }
    await tab.screenshot({path:fileURLToPath(new URL(town.name+'.png',out)),fullPage:true});
    const kept = data.carried;
    console.log(town.name,'carried',kept.places.filter(p=>p.site).length+'/'+kept.places.length,kept.harbour?.now,kept.bridges.lost,kept.streets.old,kept.streets.now);
    const target = tab.locator('#carried tbody tr').first();
    await target.click();
    await tab.selectOption('#filter',{label:'Linked'});
    const rows = tab.locator('#entries tr');
    assert.equal(await rows.count(),data.carried.final.folders.filter(f =>
      data.carried.final.parkingReview!.links.some(l=>l.building===f.host)).length);
    if (await rows.count()) {
      await rows.first().click();
      assert.ok(await tab.locator('#focusSite polyline').getAttribute('points'));
      await tab.screenshot({path:fileURLToPath(new URL(town.name+'-parking.png',out)),fullPage:true});
    }
    assert.deepEqual(errors,[]);
  }
} finally { await browser.close(); }
