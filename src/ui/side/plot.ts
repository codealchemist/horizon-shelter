// Build tab with no building picked: the city overview, and an empty plot's list of buildings to build.
import {
  BUILDING_TYPES,
  BUILDINGS,
  BuildingType,
  REINFORCED,
  SectorId,
} from '../../config';
import { t } from '../../i18n';
import type { Renderer } from '../../render';
import {
  canBuild,
  canBuildInZone,
  energy,
  needsReinforced,
  regionName,
} from '../../sim';
import {
  batteryStock,
  buildingAtPlot,
  GameState,
  idleWorkers,
  Plot,
  plotAt,
  plotBuildCost,
  PLOTS,
  regionOf,
  totalPlaces,
} from '../../state';
import { Theme } from '../../theme';
import { mountainRule } from '../goal';
import { r0 } from '../helpers';
import { landPanel, tagLines } from '../land';
import { droneLine } from './buildings/drone_pad';

const SECTOR_BONUS: Partial<Record<BuildingType, SectorId>> = {
  extractor: 'lowlands', generator: 'north_ridge', detection: 'north_ridge', defense: 'perimeter',
};

/** Build-panel options kept on the UI: build reinforced, and the offered region tapped on the map. */
export interface LandOpts { reinforced: boolean; offer: string | null }

export type Selection = Renderer['selected'];

/** Where a plot is: its area, or its region's name, and its number there. */
export function plotTitle(s: GameState, sel: NonNullable<Selection>): string {
  const p = plotAt(sel.sector, sel.slot);
  const reg = p && regionOf(s, p);
  return reg ? `${regionName(reg)} · #${reg.plots.findIndex((q) => q.x === p!.x && q.y === p!.y) + 1}` : `${t('s.' + sel.sector)} · #${sel.slot + 1}`;
}

/** Spare batteries: charged, recharging, out of the supply. */
export function batteryStockLine(s: GameState): string {
  const b = batteryStock(s);
  return `${t('spares')}: <b class="${b.charged ? '' : 'bad'}">${b.charged}</b>${b.charging ? ` · 🔌 ${b.charging} ${t('charging')}` : ''} / ${b.cap}`;
}

/** Nothing picked: offered land, and the city in numbers. */
export function overviewPanel(s: GameState, land: LandOpts): string {
  const en = energy(s);
  return `${land.offer || s.claims > 0 ? landPanel(s, land.offer) : ''}<p class="muted">${t('selectPlot')}</p>
    <div class="stats">
      <div>${t('energy')}: ${r0(en.generated)} / ${r0(en.consumed)} ${en.ratio < 1 ? `<span class="bad">· ${t('powerLow')} (${Math.round(en.ratio * 100)}%)</span>` : ''}</div>
      <div>${t('population')}: ${s.people.length} (${idleWorkers(s)} ${t('idleWorkers')})</div>
      <div>🛏 ${t('places')}: ${totalPlaces(s)}</div>
      <div>🔋 ${batteryStockLine(s)}</div>
      <div>✈ ${droneLine(s)}</div>
      <div>${t('maxWave')}: ${s.metrics.maxWave} · ${t('collapses')}: ${s.metrics.collapses} · ${t('mitigated')}: ${r0(s.metrics.damageMitigated)}</div>
    </div>
    <p class="muted small">${t('fatigueHint')}</p>
    ${!land.offer && s.claims === 0 && s.frontier.length ? landPanel(s, null) : ''}`;
}

/** Why a one-per-zone building can't go here, and the zones that still have room for one. */
function zoneFullHint(s: GameState, ty: BuildingType): string {
  const zones = [
    { region: undefined, label: t('minimap.homeLand') },
    ...s.regions.map((r) => ({ region: r.id, label: regionName(r) })),
  ].filter((zone) => PLOTS.some((p) => p.region === zone.region && !buildingAtPlot(s, p.sector, p.slotIndex) && canBuildInZone(s, ty, p)));
  return `<small class="bad">${t('zone.full').replace('{b}', t('b.' + ty))} ${zones.length
    ? t('zone.available').replace('{zones}', zones.map((z) => z.label).join(', '))
    : t('zone.noneAvailable')}</small>`;
}

/** The buildings to build on this plot, cheapest first. */
function buildList(s: GameState, sel: NonNullable<Selection>, theme: Theme, plot: Plot | undefined, reinf: boolean): string {
  return BUILDING_TYPES.filter((ty) => BUILDINGS[ty].buildable)
    .sort((a, b) => BUILDINGS[a].cost - BUILDINGS[b].cost).map((ty) => {
    const def = BUILDINGS[ty];
    const bonus = SECTOR_BONUS[ty] === sel.sector || (ty === 'generator' && plot?.tags?.includes('geothermal')) || (ty === 'extractor' && plot?.tags?.includes('ore'))
      ? '<span class="good">★</span>' : '';
    const zoneHint = def.perZone && plot && !canBuildInZone(s, ty, plot) ? zoneFullHint(s, ty) : '';
    return `<button class="bitem" data-act="build:${ty}" ${canBuild(s, ty, reinf, plot) ? '' : 'disabled'}>
      <span class="dot" style="background:${theme.buildings[ty].color}"></span>
      <span class="name">${t('b.' + ty)} ${bonus}<small>${t('bd.' + ty)}</small>${zoneHint}</span>
      <span class="meta">🧱${plotBuildCost(s, ty, reinf, plot)} · ⚡${def.energy > 0 ? '+' : ''}${def.energy} · ${def.buildTime}s${def.unique && s.buildings.some((x) => x.type === ty) ? ` · ${t('onlyOne')}` : ''}</span>
    </button>`;
  }).join('');
}

/** An empty plot: what is special about it, and what can be built there. */
export function emptyPlotPanel(s: GameState, sel: NonNullable<Selection>, theme: Theme, land: LandOpts): string {
  const targetPlot = plotAt(sel.sector, sel.slot);
  const tags = targetPlot?.tags ?? [];
  const forced = needsReinforced(sel.sector, sel.slot);
  const reinf = forced || land.reinforced;
  const toggle = `<div class="reinf ${forced ? 'forced' : ''}">
    <button class="${reinf ? 'toggled' : ''}" data-act="reinforce" ${forced ? 'disabled' : ''}>🏰 ${t('reinf.build')}</button>
    <span class="muted small">${forced ? t('reinf.forced') : t('reinf.hint').replace('{c}', String(Math.round((REINFORCED.costMult - 1) * 100))).replace('{h}', String(Math.round((REINFORCED.hpMult - 1) * 100)))}</span>
  </div>`;
  const mountain = targetPlot?.mountain ? `<div class="tags"><div class="tagline tag-rockfall"><b>⛰ ${t('mtn.area')}</b><span class="muted small">${mountainRule()}</span></div></div>` : '';
  return `<div class="row between"><b>${plotTitle(s, sel)}</b><button class="x" data-act="deselect">✕</button></div>${mountain}${tags.length ? `<div class="tags">${tagLines(tags)}</div>` : ''}<div class="muted">${t('emptyPlot')}</div>${toggle}<div class="blist">${buildList(s, sel, theme, targetPlot, reinf)}</div>`;
}
