// The Research tab.
import { BuildingType, TechId, TECHS } from '../../config';
import { t } from '../../i18n';
import { RESEARCH_BONUS_MAX, researchBonus, researchSpeed, techAvailable } from '../../sim';
import { GameState, hasTech, standing } from '../../state';
import { r0 } from '../helpers';

export function researchPanel(s: GameState): string {
  // one list, cheapest first; each tech shows its branch
  const ids = (Object.keys(TECHS) as TechId[]).sort((a, b) => TECHS[a].cost - TECHS[b].cost || a.localeCompare(b));
  const active = s.activeResearch;
  const status = s.unlockedTechs.length >= ids.length ? ''
    : researchSpeed(s) === 0 ? `<div class="warn small">⚠ ${t('researchNeedsHub')}</div>`
    : `<div class="research-bonus small">${t('researchBonus').replace('{n}', String(r0(researchBonus(s) * 100)))}
        <div class="muted">${t('researchBonusHint').replace('{max}', String(r0(RESEARCH_BONUS_MAX * 100)))}</div></div>`;
  const top = active
    ? `<div class="research-active">${t('researching')}: <b>${t('t.' + active.id)}</b>
        <div class="bar"><div style="width:${(active.progress * 100).toFixed(1)}%"></div></div></div>`
    : '';
  return status + top + `
    ${ids.map((id) => {
      const def = TECHS[id];
      const done = hasTech(s, id);
      const avail = techAvailable(s, id);
      const prereqOk = !def.requires || hasTech(s, def.requires);
      let note = '';
      if (!done && !prereqOk) note = `${t('needs')}: ${t('t.' + def.requires)}`;
      else if (!done && !avail) {
        const missing = [...new Set<BuildingType>(['engineering', def.station])].filter((type) => !standing(s, type).length);
        note = `${t('needsStation')} ${missing.map((type) => t('b.' + type)).join(' + ')}`;
      }
      const btn = done ? `<span class="good">✓ ${t('unlocked')}</span>`
        : `<button data-act="research:${id}" ${!avail || !!active || s.resources.materials < def.cost ? 'disabled' : ''}>🧱${def.cost} · ${def.time}s</button>`;
      return `<div class="tech ${done ? 'done' : ''}"><div><b>${t('t.' + id)}</b> <small class="muted">${t('branch.' + id.split('_')[0])}</small>
        <div class="muted">${t('td.' + id)}</div>${note ? `<div class="warn">${note}</div>` : ''}</div>${btn}</div>`;
    }).join('')}`;
}
