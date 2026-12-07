// The client: the gold panel.
import type { ViewCity } from '../../core/view';
import { esc } from '../cards';
import { cityBuild, cityBuy, cityBuyTile, instant } from '../orders';
import { renderPanel } from '../sidepanel';
import { ui } from '../state';
import { hideToast, toast } from '../toast';
import { drawTop } from '../topbar';

// ---------------- Gold
/** Gold you have left this turn, after the purchases you've ordered. */
export function goldLeft(except?: number): number {
  const v = ui.view!;
  let g = v.gold?.amount ?? 0;
  for (const id of cityBuy) if (id !== except) g -= buyCost(v.cities.find(c => c.id === id)!, cityBuild.has(id) ? cityBuild.get(id) ?? null : v.cities.find(c => c.id === id)?.build ?? null) ?? 0;
  for (const [id, t] of cityBuyTile) if (id !== except) g -= v.cities.find(c => c.id === id)?.buyTiles?.[t] ?? 0;
  for (const x of ui.pendingGifts) g -= x.gold;
  return g;
}
/** The price of buying this build in this city (null: it can't be bought). */
export function buyCost(c: ViewCity | undefined, build: string | null): number | null {
  if (!c || !build) return null;
  if (build === c.build) return c.buy?.price ?? null;
  return c.buildOptions?.find(o => o.id === build)?.goldPrice ?? null;
}
/** Gold in a city panel: buy what it builds, and buy a tile. */
export function goldSection(c: ViewCity, build: string | null): string {
  const v = ui.view!;
  let h = `<h3>Gold · ${v.gold!.amount} in the treasury</h3>`;
  const price = buyCost(c, build), left = goldLeft(c.id);
  if (build && price !== null) {
    const opt = c.buildOptions?.find(o => o.id === build);
    const why = build === c.build && c.buy?.problem && !c.buy.problem.startsWith('costs') ? c.buy.problem : opt && !opt.affordable ? 'missing resources or Food' : left < price ? `you have ${left} gold to spend` : '';
    if (cityBuy.has(c.id)) h += `<p><b>Bought for ${price} gold</b>: it is done when the turn ends. <button class="ink-btn small" id="c-unbuy">Cancel</button></p>`;
    else h += `<p><button class="ink-btn small" id="c-buy" ${why || ui.submitted ? 'disabled' : ''}>Buy now for ${price} gold</button>${why ? ` <span class="muted small">(${esc(why)})</span>` : ''}</p>`;
  } else if (build?.startsWith('building:') && v.buildings[build.slice(9)]?.wonder) h += `<p class="muted small">Wonders cannot be bought.</p>`;
  const tiles = Object.values(c.buyTiles ?? {});
  if (cityBuyTile.has(c.id)) h += `<p><b>Buying a tile for ${c.buyTiles?.[cityBuyTile.get(c.id)!] ?? '?'} gold</b> when the turn ends. <button class="ink-btn small" id="c-untile">Cancel</button></p>`;
  else if (tiles.length) h += `<p><button class="ink-btn small" id="c-tile" ${ui.submitted || left < Math.min(...tiles) ? 'disabled' : ''}>Buy a tile</button> <span class="muted small">${goldRange(tiles)}, next to this city's land</span></p>`;
  return h;
}
export const goldRange = (ps: number[]) => Math.min(...ps) === Math.max(...ps) ? `${ps[0]} gold` : `${Math.min(...ps)} to ${Math.max(...ps)} gold`;
/** A tap while a city picks a tile to buy. */
export function buyTileAt(tile: number) {
  const bt = ui.buyingTile!;
  const price = bt.prices[tile];
  if (price === undefined) { toast('Pick one of the highlighted tiles next to this city\'s land.', 2500); return; }
  if (goldLeft(bt.city) < price) { toast(`That tile costs ${price} gold.`, 2500); return; }
  ui.buyingTile = null; hideToast();
  // Moves at once: the tile is bought now and joins the city's land on the map at once
  if (instant() && ui.view!.turnOrder?.active === ui.view!.me) ui.session!.move!({ player: ui.view!.me, units: [], cities: [{ city: bt.city, buyTile: tile }] });
  else cityBuyTile.set(bt.city, tile);
  ui.selection = { kind: 'city', id: bt.city }; drawTop(); renderPanel();
}
