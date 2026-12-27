import {
  BUILDINGS,
  BuildingType,
  BUNKER,
  CAPS,
  PRODUCTION,
} from '../../config';
import { t } from '../../i18n';
import { eventNames } from '../../report';
import { energy, incomeCapacity, materialRate } from '../../sim';
import { Building, isBuilt, materialCap, operational } from '../../state';
import {
  bLabel,
  chip,
  filterRow,
  InfoCtx,
  insight,
  miniBars,
  mxFrame,
  pastReport,
  r0,
  ruleCards,
  sparkline,
  stackBar,
  trendDelta,
} from '../helpers';

export function materialsHtml(c: InfoCtx): string {
  const s = c.s;
  const tab = c.tab || 'overview';
  const stock = Math.floor(s.resources.materials);
  const cap = materialCap(s);
  const ratio = energy(s).ratio;
  const nowMin = s.incomePerSec * 60;
  const capMin = incomeCapacity(s) * 60;
  const prot = operational(s, 'warehouse').length > 0 ? PRODUCTION.warehouseProtection : 0;
  const vaultSafe = Math.min(stock, BUNKER.vault);
  const whSafe = Math.round(Math.max(0, stock - BUNKER.vault) * prot);
  const atRisk = Math.max(0, stock - vaultSafe - whSafe);
  const crewOf = (b: Building) => s.people.filter((p) => p.job === b.uid && !p.injured).length;
  const producers = s.buildings.filter((b) => b.type === 'extractor' || b.type === 'main_shelter');
  const idleEx = producers.filter((b) => b.type === 'extractor' && isBuilt(b) && crewOf(b) === 0).length;
  const past = pastReport(s);
  const full = stock / cap;

  const chips = [
    chip(`📦 ${Math.round(full * 100)}% ${t('mat.full')}`, full >= 0.9 ? 'warn' : ''),
    chip(`${nowMin >= 0.05 ? '▲' : '■'} ${nowMin.toFixed(1)} /min`, nowMin > 0 ? 'ok' : 'bad'),
    prot ? chip(`🏬 ${t('mat.whProtects').replace('{p}', String(Math.round(prot * 100)))}`, 'ok') : '',
  ].join('');
  let ins = '';
  if (idleEx) ins = insight('⛏', t('ins.idleExtractors').replace('{n}', String(idleEx)), 'warn');
  else if (full >= 0.9) ins = insight('📦', t('ins.storageFull'), 'warn');
  else if (capMin < 0.05) ins = insight('⛏', t('ins.noIncome'), 'bad');

  let body = '';
  if (tab === 'overview') {
    const byType = (type: BuildingType) => producers.filter((b) => b.type === type)
      .reduce((a, b) => a + materialRate(b, Math.min(crewOf(b), BUILDINGS[b.type].maxWorkers), ratio) * 60, 0);
    const losses = s.reports.slice(-8);
    body = `<div class="groups">
      <section class="group"><h4>📦 ${t('mat.storage')}</h4>
        <div class="meter-head"><span>${t('mat.stock')}</span><b>${stock} / ${cap}</b></div>
        ${stackBar([
          { label: t('mat.vault'), value: vaultSafe, color: '#4ee1c1' },
          { label: t('mat.whSafe'), value: whSafe, color: '#4ea8de' },
          { label: t('mat.atRisk'), value: atRisk, color: '#f2a93b' },
          { label: t('mat.free'), value: Math.max(0, cap - stock), color: '#2a313c' },
        ])}</section>
      <section class="group"><h4>⛏ ${t('mat.income')}</h4>
        <div class="kv2"><div><b>${nowMin.toFixed(1)}</b><span>${t('mat.now')}</span></div><div><b>${capMin.toFixed(1)}</b><span>${t('mat.withCrews')}</span></div></div>
        ${stackBar([
          { label: t('b.extractor'), value: Math.round(byType('extractor')), color: '#f2a93b' },
          { label: t('mat.scavenging'), value: Math.round(byType('main_shelter')), color: '#c9a227' },
        ])}</section>
      <section class="group wide"><h4>🌪 ${t('mat.losses')}</h4>
        ${losses.length ? miniBars(losses.map((r) => ({ label: String(r.wave), value: r.resources.materialsLost, cur: r === losses[losses.length - 1],
          title: `${t('wave')} ${r.wave} · ${eventNames(r)}: −${r0(r.resources.materialsLost)} · ${t('report.saved')} ${r0(r.resources.materialsProtected)}` })), '#ff8a7a')
          : `<p class="muted small">${t('m.noEvents')}</p>`}</section>
    </div>`;
  } else if (tab === 'list') {
    const f = c.filter;
    const tests: [string, string, (b: Building) => boolean][] = [
      ['all', t('m.all'), () => true],
      ['working', t('pop.st.working'), (b) => b.present > 0],
      ['nocrew', t('mat.noCrew'), (b) => isBuilt(b) && crewOf(b) === 0],
      ['damaged', t('mat.damaged'), (b) => b.hp < b.maxHp * 0.7],
    ];
    const test = (tests.find(([id]) => id === f) ?? tests[0])[2];
    const rows = producers.filter(test).sort((a, b) => materialRate(b, crewOf(b), ratio) - materialRate(a, crewOf(a), ratio));
    body = filterRow(tests.filter(([id, , fn]) => id === 'all' || producers.some(fn)).map(([id, l, fn]) => [id, l, producers.filter(fn).length]), f)
      + (rows.length ? `<div class="plist">${rows.map((b) => {
        const max = BUILDINGS[b.type].maxWorkers;
        const now = b.present > 0 ? materialRate(b, b.output, ratio) * 60 : 0;
        const hp = b.hp / b.maxHp;
        return `<div class="prow brow">
          <span class="pdot" style="background:${c.theme.buildings[b.type].color}"></span>
          <span class="pname"><span>${bLabel(s, b.uid)}</span><small>👷 ${b.present}/${crewOf(b)} · max ${max}${isBuilt(b) ? '' : ` · ${t('underConstruction')}`}</small></span>
          <span class="pfat"><span class="ebar ${hp < 0.4 ? 'bad' : hp < 0.7 ? 'warn' : 'good'}"><i style="width:${Math.round(hp * 100)}%"></i></span><small>${t('hp')} ${r0(b.hp)}/${b.maxHp}</small></span>
          <b class="num ${now ? '' : 'muted'}">${now.toFixed(1)}<small>/min</small></b>
        </div>`;
      }).join('')}</div>` : `<p class="muted empty-note">${t('m.noneHere')}</p>`);
  } else {
    body = ruleCards([
      ['⛏', t('rule.mat.1.t'), t('rule.mat.1.b').replace('{r}', String(PRODUCTION.extractorPerWorker * 60)).replace('{b}', String(Math.round(PRODUCTION.lowlandsExtractorBonus * 100)))],
      ['🏠', t('rule.mat.2.t'), t('rule.mat.2.b')],
      ['📦', t('rule.mat.3.t'), t('rule.mat.3.b').replace('{base}', String(CAPS.materialsBase)).replace('{wh}', String(CAPS.materialsPerWarehouse))],
      ['🛡', t('rule.mat.4.t'), t('rule.mat.4.b').replace('{v}', String(BUNKER.vault)).replace('{p}', String(Math.round(PRODUCTION.warehouseProtection * 100)))],
    ]);
  }
  return mxFrame({
    icon: '🧱', hue: 'materials', eyebrow: t('materials'),
    headline: `<b>${stock}</b><span class="muted unit">/ ${cap}</span>${sparkline([...s.reports.map((r) => r.before.materials), stock], '#f2a93b')}${trendDelta(stock, past?.before.materials, past?.wave)}`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['list', `${t('mat.producers')} <span class="muted">${producers.length}</span>`], ['how', t('m.how')]],
  });
}
