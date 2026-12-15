import { PHASES } from '../../config';
import { t } from '../../i18n';
import { forecast, warningLevel } from '../../sim';
import { isBuilt, operational, threat } from '../../state';
import { chip, fmt, InfoCtx, insight, mxFrame, ruleCards } from '../helpers';
import { historyBlock } from '../report';

export function waveHtml(c: InfoCtx): string {
  const s = c.s;
  const tab = c.tab || 'overview';
  const w = s.wave;
  const fc = forecast(s);
  const lvl = warningLevel(s);
  const left = w.durationSec - w.elapsedSec;
  const detection = operational(s, 'detection').length > 0;
  const damaged = s.buildings.filter((b) => isBuilt(b) && b.hp < b.maxHp * 0.7 && !b.repairing).length;
  const chips = [
    fc.revealed ? chip(`⚠ ${w.events.map((e) => t('d.' + e)).join(' + ')}`, 'bad') : chip(`❔ ${t('wv.unknown')}`),
    chip(`📡 ${t('warningLevel')} ${lvl}`, lvl ? 'ok' : ''),
    chip(`${t('wv.threat')} ×${threat(s).toFixed(2)}`),
  ].join('');
  let ins = '';
  if (fc.revealed && !w.impactTriggered && !s.cover) ins = insight('⚠', t('ins.strikeSoon').replace('{t}', fmt(fc.secondsToImpact)), 'bad', ['cover', t('takeCover')]);
  else if (!fc.revealed && !detection) ins = insight('📡', t('ins.noSensors'), 'warn');
  else if (w.phase === 'recovery' && damaged) ins = insight('🔧', t('ins.repairBefore').replace('{n}', String(damaged)), 'warn');

  let body = '';
  if (tab === 'overview') {
    const pos = Math.min(100, (w.elapsedSec / w.durationSec) * 100);
    const levels = [0, 1, 2, 3].map((i) => `<div class="lvl ${i <= lvl ? 'on' : ''} ${i === lvl ? 'cur' : ''}"><b>${i}</b><span>${t('wv.lvl' + i)}</span></div>`).join('');
    body = `<div class="groups">
      <section class="group wide"><h4>⏱ ${t('wv.timeline')}</h4>
        <div class="timeline"><div class="phase-strip">${PHASES.map((p) => `<div class="ph-${p.id} ${w.phase === p.id ? 'cur' : ''}" style="flex:${p.end - p.start}">${t('phase.' + p.id)}<small>${fmt((p.end - p.start) * w.durationSec)}</small></div>`).join('')}</div>
          <div class="tl-mark" style="left:${pos}%"></div></div>
        <div class="legend"><span>${t('info.timeLeft')} <b>${fmt(left)}</b></span>${!w.impactTriggered ? `<span>${t('wv.impactIn')} <b>${fmt(fc.secondsToImpact)}</b></span>` : ''}</div></section>
      <section class="group"><h4>🔮 ${t('wv.forecast')}</h4>
        ${fc.revealed ? `<div class="fc-ev">${w.events.map((e) => `<b>${t('d.' + e)}</b>`).join(' + ')}</div>` : `<div class="fc-ev muted">${t('wv.unknownLong')}</div>`}
        ${fc.riskSectors.length ? `<div class="mx-chips">${fc.riskSectors.map((sec) => chip(t('s.' + sec), 'bad')).join('')}</div>` : `<div class="muted small">${t('wv.sectorsUnknown')}</div>`}</section>
      <section class="group"><h4>📡 ${t('warningLevel')}</h4><div class="levels">${levels}</div></section>
    </div>`;
  } else if (tab === 'list') {
    body = s.reports.length ? historyBlock(s.reports, -1, c.filter) : `<p class="muted empty-note">${t('m.noEvents')}</p>`;
  } else {
    body = ruleCards([
      ['🏗', t('rule.wv.1.t'), t('rule.wv.1.b')],
      ['⚠', t('rule.wv.2.t'), t('rule.wv.2.b')],
      ['📡', t('rule.wv.3.t'), t('rule.wv.3.b')],
      ['📈', t('rule.wv.4.t'), t('rule.wv.4.b')],
    ]);
  }
  return mxFrame({
    icon: '⏱', hue: 'wave', eyebrow: t('info.wave.title'),
    headline: `<b>${t('wave')} ${w.number}</b><span class="phase ph-${w.phase}">${t('phase.' + w.phase)}</span><span class="muted small">${fmt(left)} ${t('wv.left')}</span>`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['list', `${t('wv.past')} <span class="muted">${s.reports.length}</span>`], ['how', t('m.how')]],
  });
}
