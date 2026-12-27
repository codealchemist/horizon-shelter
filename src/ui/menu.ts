// The main menu: new game, saves, import and export, install, language.
import { version } from '../../package.json';
import { getLang, Lang, t } from '../i18n';
import { Install } from '../install';
import { AUTOSAVE, slotInfo, SLOTS } from '../save';
import { esc } from './helpers';

export interface MenuCtx {
  gameStarted: boolean;
  /** A one-time message, e.g. the result of saving. */
  flash: string;
  install: Install['kind'];
  /** Show how to install by hand (browsers with no install prompt). */
  installSteps: boolean;
}

/** The welcome and pause menu. */
export function menuHtml({ gameStarted, flash, install, installSteps }: MenuCtx): string {
  const lang = getLang();
  const slotRow = (slot: string, label: string) => {
    const info = slotInfo(slot);
    const meta = info
      ? `${t('wave')} ${info.wave} · 👷 ${info.pop} · 👥 ${info.players} · <span class="muted">${new Date(info.savedAt).toLocaleString()}</span>`
      : `<span class="muted">${t('empty')}</span>`;
    return `<div class="slot ${info ? '' : 'empty'}"><div><b>${label}</b><div class="small">${meta}</div></div><div class="row">
      ${gameStarted && slot !== AUTOSAVE ? `<button class="chip" data-act="save:${slot}">${t('saveGame')}</button>` : ''}
      ${info ? `<button class="chip" data-act="load:${slot}">${t('load')}</button>` : ''}
      ${info && slot !== AUTOSAVE ? `<button class="chip" data-act="delslot:${slot}" title="${t('delete')}">✕</button>` : ''}
    </div></div>`;
  };
  return `
    <div class="card menu">
      <div class="menu-lang">${(['en', 'es'] as Lang[]).map((l) => `<button class="chip ${l === lang ? 'on' : ''}" data-act="lang:${l}">${l.toUpperCase()}</button>`).join('')}</div>
      <div class="menu-logo">🏙️</div>
      <h1>${t('title')}</h1>
      <small class="muted">v${version}</small>
      <p class="muted">${gameStarted ? `⏸ ${t('paused')}` : t('subtitle')}</p>
      ${flash ? `<div class="flash">${esc(flash)}</div>` : ''}
      <h4>${t('newGame')}</h4>
      <div class="menu-grid">
        <button class="big mode" data-act="new:1"><span class="mode-icon">👤</span>${t('solo')}</button>
        ${[2, 3, 4].map((n) => `<button class="big mode" data-act="new:${n}"><span class="mode-icon">${'👤'.repeat(n)}</span>${t('coop')} · ${n} ${t('players')}</button>`).join('')}
      </div>
      <label class="row center bots-toggle"><input type="checkbox" id="menu-bots" checked> 🤖 ${t('botAllies')}</label>
      <h4>${t('savesTitle')}</h4>
      <div class="slots">
      ${SLOTS.map((sl) => slotRow(sl, `${t('slot')} ${sl}`)).join('')}
      ${slotRow(AUTOSAVE, t('autosave'))}
      </div>
      <div class="row center wrap" style="margin-top:10px">
        ${gameStarted ? `<button class="chip" data-act="exportgame">⬇ ${t('exportJson')}</button>` : ''}
        <button class="chip" data-act="importgame">⬆ ${t('importJson')}</button>
        <input type="file" id="game-file" accept="application/json,.json" hidden>
      </div>
      ${gameStarted || install ? `<footer class="menu-foot">
        ${installSteps && install && install !== 'prompt' ? `<div>${t(`install.${install}`)}</div>` : ''}
        ${gameStarted ? `<button class="big resume" data-act="resume">▶ ${t('resume')}</button>` : ''}
        ${install ? `<button class="big install" data-act="install">⬇ ${t('install')}</button>` : ''}
      </footer>` : ''}
    </div>`;
}
