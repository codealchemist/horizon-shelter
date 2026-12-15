import { BUILDINGS, BuildingType, PRODUCTION, SectorId } from '../../config';
import { t } from '../../i18n';
import { energy } from '../../sim';
import { isBuilt } from '../../state';
import { bLabel, chip, filterRow, InfoCtx, insight, mxFrame, r0, ruleCards, stackBar } from '../helpers';

export function energyHtml(c: InfoCtx): string {
  const s = c.s;
  const tab = c.tab || 'overview';
  const en = energy(s);
  const spare = en.generated - en.consumed;
  const broken = s.buildings.filter((b) => b.type === 'generator' && isBuilt(b) && b.defect).length;
  const typeOf = (uid: string) => s.buildings.find((b) => b.uid === uid)?.type;
  const chips = [
    en.ratio < 1 ? chip(`⚠ ${t('en.running').replace('{p}', String(Math.round(en.ratio * 100)))}`, 'bad') : chip(`✓ ${t('en.enough')}`, 'ok'),
    broken ? chip(`🔧 ${broken} ${t('en.broken')}`, 'bad') : '',
    chip(`⚡ ${r0(en.generated)} ${t('en.made')} · ${r0(en.consumed)} ${t('en.used')}`),
  ].join('');
  let ins = '';
  if (broken) ins = insight('🔧', t('ins.genBroken'), 'bad');
  else if (en.ratio < 1) ins = insight('⚡', t('ins.powerShort').replace('{p}', String(Math.round(en.ratio * 100))), 'bad');
  else if (spare < 6) ins = insight('⚡', t('ins.powerTight').replace('{n}', String(r0(spare))), 'warn');

  // Built buildings that would draw power but currently don't (no crew, or broken down)
  const idle = s.buildings.filter((b) => isBuilt(b) && b.hp > 0 && BUILDINGS[b.type].energy < 0 && !en.consumers.some((c) => c.label === b.uid));
  let body = '';
  if (tab === 'overview') {
    const types = [...new Set(en.consumers.map((c) => typeOf(c.label)).filter((x): x is BuildingType => !!x))];
    const gens = en.sources.filter((x) => typeOf(x.label) === 'generator').reduce((a, x) => a + x.value, 0);
    const core = en.sources.filter((x) => typeOf(x.label) === 'main_shelter').reduce((a, x) => a + x.value, 0);
    const base = en.sources.find((x) => x.label === 'base')?.value ?? 0;
    body = `<div class="groups">
      <section class="group wide"><h4>⚖ ${t('en.balance')}</h4>
        <div class="balance"><div class="bal-row"><span>${t('en.supply')}</span><div class="sbar"><div style="width:${Math.min(100, (en.generated / Math.max(en.generated, en.consumed, 1)) * 100)}%;background:#ffd93d"></div></div><b>${r0(en.generated)}</b></div>
          <div class="bal-row"><span>${t('en.demand')}</span><div class="sbar"><div style="width:${Math.min(100, (en.consumed / Math.max(en.generated, en.consumed, 1)) * 100)}%;background:${en.ratio < 1 ? 'var(--bad)' : '#8b95a5'}"></div></div><b>${r0(en.consumed)}</b></div></div>
        <div class="muted small">${spare >= 0 ? t('en.spareTxt').replace('{n}', String(r0(spare))) : t('en.shortTxt').replace('{n}', String(r0(-spare))).replace('{p}', String(Math.round(en.ratio * 100)))}</div></section>
      <section class="group"><h4>🔌 ${t('info.sources')}</h4>${stackBar([
        { label: t('b.generator'), value: r0(gens), color: '#ffd93d' },
        { label: t('en.core'), value: r0(core), color: '#c9a227' },
        { label: t('info.baseGrid'), value: r0(base), color: '#8b7a3a' },
      ])}</section>
      <section class="group"><h4>💡 ${t('info.consumers')}</h4>${types.length ? stackBar(types.map((ty) => ({
        label: t('b.' + ty), value: r0(en.consumers.filter((c) => typeOf(c.label) === ty).reduce((a, c) => a + c.value, 0)), color: c.theme.buildings[ty].color,
      })).sort((a, b) => b.value - a.value)) : `<p class="muted small">${t('info.none')}</p>`}
        ${idle.length ? `<div class="muted small" style="margin-top:6px">${(idle.length === 1 ? t('en.idleNote1') : t('en.idleNote').replace('{n}', String(idle.length)))}</div>` : ''}</section>
    </div>`;
  } else if (tab === 'list') {
    type Row = { uid: string; value: number; note: string; sector?: SectorId };
    const sectorOf = (uid: string) => s.buildings.find((b) => b.uid === uid)?.sector;
    const rows: Row[] = [
      ...en.sources.map((x) => ({ uid: x.label, value: x.value, note: '', sector: sectorOf(x.label) })),
      ...en.consumers.map((x) => ({ uid: x.label, value: -x.value, note: '', sector: sectorOf(x.label) })),
      ...idle.map((b) => ({ uid: b.uid, value: 0, note: b.defect ? t('en.noteBroken') : t('en.noteNoCrew'), sector: b.sector })),
    ];
    const sectors = [...new Set(rows.map((r) => r.sector).filter((x): x is SectorId => !!x))];
    const tests: [string, string, (r: Row) => boolean][] = [
      ['all', t('m.all'), () => true], ['src', t('info.sources'), (r) => r.value > 0], ['use', t('info.consumers'), (r) => r.value < 0],
      ['off', t('en.notDrawing'), (r) => r.value === 0],
      ...sectors.map((sec) => [sec, t('s.' + sec), (r: Row) => r.sector === sec] as [string, string, (r: Row) => boolean]),
    ];
    const f = c.filter;
    const test = (tests.find(([id]) => id === f) ?? tests[0])[2];
    const list = rows.filter(test).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
    body = filterRow(tests.filter(([id, , fn]) => id === 'all' || rows.some(fn)).map(([id, l, fn]) => [id, l, rows.filter(fn).length]), f)
      + `<div class="plist">${list.map((r) => {
        const ty = typeOf(r.uid);
        return `<div class="prow erow">
          <span class="pdot" style="background:${ty ? c.theme.buildings[ty].color : '#8b7a3a'}"></span>
          <span class="pname"><span>${bLabel(s, r.uid)}</span>${r.note ? `<small>${r.note}</small>` : ''}</span>
          <b class="num ${r.value > 0 ? 'good' : r.value < 0 ? '' : 'muted'}">${r.value > 0 ? '+' : r.value < 0 ? '−' : ''}${Math.abs(r.value).toFixed(r.value % 1 ? 1 : 0)}</b>
        </div>`;
      }).join('')}</div>`;
  } else {
    body = ruleCards([
      ['🔌', t('rule.en.1.t'), t('rule.en.1.b')],
      ['🏭', t('rule.en.2.t'), t('rule.en.2.b').replace('{n}', String(BUILDINGS.generator.energy)).replace('{b}', String(Math.round(PRODUCTION.northRidgeGenDetBonus * 100)))],
      ['💡', t('rule.en.3.t'), t('rule.en.3.b')],
      ['⚠', t('rule.en.4.t'), t('rule.en.4.b')],
    ]);
  }
  return mxFrame({
    icon: '⚡', hue: 'energy', eyebrow: t('energy'),
    headline: `<b class="${spare < 0 ? 'bad' : ''}">${spare >= 0 ? '+' : '−'}${Math.abs(r0(spare))}</b><span class="muted unit">${spare >= 0 ? t('en.spare') : t('en.short')}</span>`,
    chips, insight: ins, tab, body,
    tabs: [['overview', t('m.overview')], ['list', `${t('en.buildings')} <span class="muted">${en.sources.length + en.consumers.length + idle.length}</span>`], ['how', t('m.how')]],
  });
}
