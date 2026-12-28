// The Reports and Log tabs.
import { t } from '../../i18n';
import { eventNames } from '../../report';
import { GameState } from '../../state';
import { esc, fmt } from '../helpers';
import { trendCharts } from '../report';

export function reportsPanel(s: GameState): string {
  if (!s.reports.length) return `<p class="muted">${t('noReports')}</p>`;
  const list = [...s.reports].reverse().map((r) => `
    <button class="ritem" data-act="report:${r.id}">
      <span class="grade-s g-${r.grade}">${r.grade}</span>
      <span class="name">${t('wave')} ${r.wave} · ${eventNames(r)}<small>✚ ${r.people.injured} · ✝ ${r.people.killed} · 🏚 ${r.structures.destroyed.length} · ${t('report.prosperity')} ${(r.after ?? r.before).index}</small></span>
    </button>`).join('');
  return `${s.reports.length > 1 ? `<div class="charts side">${trendCharts(s.reports, s.reports[s.reports.length - 1].id)}</div>` : ''}<div class="blist">${list}</div>`;
}

export function logPanel(s: GameState): string {
  return `<div class="log">${s.log.map((l) => `<div class="log-${l.kind}"><span class="muted">W${l.wave} ${fmt(l.t)}</span> ${esc(l.msg)}</div>`).join('')}</div>`;
}
