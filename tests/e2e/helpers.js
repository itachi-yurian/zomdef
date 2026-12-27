/** On the device of somebody who played here before, as a guest: no rules to agree to, no login screen, no offer to start the training. */
const PLAYED = { 'zd.tut': '1', 'zd.name': 'Somebody', 'zd.login': 'guest', 'zd.rules': '1' };

/** `page` (or a whole browser context) belongs to such a player. `more`: what else is on the device; what is there stays. */
export async function played(page, more = {}) {
  await page.addInitScript((had) => { for (const [k, v] of Object.entries(had)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v); }, { ...PLAYED, ...more });
  return page;
}

/** Puts `had` on the device and opens the game anew, as on another day (the server doesn't know them any more). */
export async function comeBack(page, had) {
  await page.waitForSelector('#btn-play'); // (connected: nothing the server says now comes in between)
  await page.evaluate((h) => { sessionStorage.clear(); for (const [k, v] of Object.entries(h)) localStorage.setItem(k, String(v)); }, had);
  await page.reload();
}
