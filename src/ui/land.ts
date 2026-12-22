// New land: the offered regions (claim one after each wave) and what each plot there is like.
import { REINFORCED, TERRAIN } from '../config';
import { t } from '../i18n';
import { FeatureKind, inMountains, PLOT_TAGS, PlotTag, Region } from '../regions';
import { regionName } from '../sim';
import { GameState } from '../state';
import { mountainRule } from './goal';
import { chip } from './helpers';

const tn = (key: string, n: number | string) => t(key).replace('{n}', String(n));

const FEATURE_ICON: Record<FeatureKind, string> = { mountain: '⛰', lake: '🌊', geyser: '☣', rocks: '💎', ruins: '📦' };
export const TAG_ICON: Record<PlotTag, string> = { acid: '☣', geothermal: '♨', rockfall: '⛰', ore: '💎', shore: '🌊', salvage: '📦' };

/** Value for a tag's {n} placeholder: the size of its bonus or risk, from config. */
function tagValue(tag: PlotTag): string {
  const pct = (x: number) => String(Math.round(x * 100));
  switch (tag) {
    case 'acid': return pct(1 - TERRAIN.reinforcedAcid);
    case 'geothermal': return pct(TERRAIN.geothermalGenerator);
    case 'rockfall': return pct(1 - TERRAIN.reinforcedRock);
    case 'ore': return pct(TERRAIN.oreExtractor);
    case 'shore': return pct(TERRAIN.shoreFlood - 1);
    case 'salvage': return String(TERRAIN.salvage);
  }
}

/** One line per tag: icon, name and what it does. */
export function tagLines(tags: PlotTag[]): string {
  return tags.map((tag) => `<div class="tagline tag-${tag}"><b>${TAG_ICON[tag]} ${t('tag.' + tag)}</b><span class="muted small">${tn('tagd.' + tag, tagValue(tag))}</span></div>`).join('');
}

/** A region's features and how many of its plots carry each tag. */
function regionSummary(r: Region): string {
  const kinds = new Map<FeatureKind, number>();
  for (const f of r.features) kinds.set(f.kind, (kinds.get(f.kind) ?? 0) + 1);
  const feats = [...kinds].map(([k, n]) => chip(`${FEATURE_ICON[k]} ${tn(n === 1 ? 'feat1.' + k : 'feat.' + k, n)}`)).join('');
  const tags = PLOT_TAGS.map((tag) => [tag, r.plots.filter((p) => p.tags.includes(tag)).length] as const).filter(([, n]) => n > 0)
    .map(([tag, n]) => chip(`${TAG_ICON[tag]} ${n}`, tag === 'acid' || tag === 'rockfall' ? 'warn' : 'ok')).join('');
  return `<div class="chips">${feats}</div><div class="chips" title="${t('land.plotTags')}">${tags}</div>`;
}

/** The offered regions, with a claim button each while the player holds a claim. `focus` is the one tapped on the map. */
export function landPanel(s: GameState, focus: string | null): string {
  const head = s.claims > 0
    ? `<div class="land-head good">🧭 ${tn(s.claims === 1 ? 'land.claims1' : 'land.claims', s.claims)}</div>`
    : `<div class="land-head muted">🧭 ${t('land.nextClaim')}</div>`;
  // until mountain land is claimed, mark the offers that lead there
  const climbing = !s.regions.some(inMountains);
  const climb = (r: Region) => (inMountains(r) ? `<div class="chips">${chip(`⛰ ${t('mtn.area')}`, 'warn')}</div><div class="muted small">${mountainRule()}</div>`
    : climbing && r.gy < 0 ? `<div class="chips">${chip(`⛰ ${t('mtn.way')}`)}</div>` : '');
  const cards = s.frontier.map((r) => `<div class="land-card ${r.id === focus ? 'on' : ''}">
      <div class="row between"><b>${regionName(r)}</b><button data-act="landlook:${r.id}" title="${t('land.look')}">🗺</button></div>
      <div class="muted small">${t('s.' + r.climate)} · ${tn('land.plots', r.plots.length)}</div>
      ${climb(r)}
      ${regionSummary(r)}
      <button class="big" data-act="claim:${r.id}" ${s.claims > 0 ? '' : 'disabled'}>🧭 ${t('land.claim')}</button>
    </div>`).join('');
  return `<section class="land">${head}<p class="muted small">${tn('land.hint', REINFORCED.costMult)}</p>${cards}</section>`;
}
