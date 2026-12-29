// The main menu: new game, saves, import and export, install, language.
import { version } from '../../package.json';
import { getLang, Lang, t } from '../i18n';
import { Install } from '../install';
import { AUTOSAVE, SlotInfo, slotInfo, SLOTS } from '../save';
import { esc } from './helpers';

/** A menu action that replaces or erases a game, as in its button's `data-act`. */
export interface MenuConfirm {
  act: 'delslot' | 'importgame' | 'load' | 'new' | 'save';
  /** The slot, or the number of players of a new game. */
  arg: string;
  data: string;
}

export interface MenuCtx {
  /** Whether "Bot allies" is ticked. */
  bots: boolean;
  /** The action to confirm, if one is waiting. */
  confirm: MenuConfirm | null;
  gameStarted: boolean;
  /** A one-time message, e.g. the result of saving. */
  flash: string;
  install: Install['kind'];
  /** Show how to install by hand (browsers with no install prompt). */
  installSteps: boolean;
}

const slotName = (slot: string) => (slot === AUTOSAVE ? t('autosave') : `${t('slot')} ${slot}`);
const savedDate = (info: SlotInfo) => new Date(info.savedAt).toLocaleString();

/** The question, what will be lost and the action's name, per action. */
const CONFIRM_TEXT: Record<MenuConfirm['act'], [ask: string, loss: string, button: string]> = {
  delslot: ['confirm.deleteAsk', 'confirm.deleteLoss', 'delete'],
  importgame: ['confirm.importAsk', 'confirm.replaceLoss', 'importJson'],
  load: ['confirm.loadAsk', 'confirm.replaceLoss', 'load'],
  new: ['confirm.newAsk', 'confirm.replaceLoss', 'newGame'],
  save: ['confirm.overwriteAsk', 'confirm.overwriteLoss', 'confirm.overwrite'],
};

/** Asks before an action that loses a game. `info` is what its slot holds, for the actions on a slot. */
function confirmHtml({ act, arg }: MenuConfirm, info: SlotInfo | null = null): string {
  const [ask, loss, button] = CONFIRM_TEXT[act];
  const lossText = info ? t(loss).replace('{wave}', String(info.wave)).replace('{date}', savedDate(info)) : t(loss);
  return `<section class="bc-facts bc-confirm menu-confirm">
      <b>${t(ask).replace('{slot}', slotName(arg))}</b>
      <span>${lossText}</span>
      <div><button data-act="cancelmenu">${t('cancel')}</button>
        <button class="demolish-btn" data-act="confirmmenu">${t(button)}</button></div>
    </section>`;
}

/** The welcome and pause menu. */
export function menuHtml({ bots, confirm, gameStarted, flash, install, installSteps }: MenuCtx): string {
  const lang = getLang();
  /** The confirmation under a button outside the slots, once pressed. */
  const confirmUnder = (data: string) => (confirm?.data === data ? confirmHtml(confirm) : '');
  const newButton = (players: number, label: string) => `
        <button class="big mode" data-act="new:${players}"><span class="mode-icon">${'👤'.repeat(players)}</span>${label}</button>
        ${confirmUnder(`new:${players}`)}`;
  const slotRow = (slot: string) => {
    const info = slotInfo(slot);
    const meta = info
      ? `${t('wave')} ${info.wave} · 👷 ${info.pop} · 👥 ${info.players} · <span class="muted">${savedDate(info)}</span>`
      : `<span class="muted">${t('empty')}</span>`;
    const head = `<div><b>${slotName(slot)}</b><div class="small">${meta}</div></div>`;
    if (confirm && confirm.act !== 'new' && confirm.arg === slot) {
      return `<div class="slot asking">${head}${confirmHtml(confirm, info)}</div>`;
    }
    return `<div class="slot ${info ? '' : 'empty'}">${head}<div class="row">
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
        ${newButton(1, t('solo'))}
        ${[2, 3, 4].map((n) => newButton(n, `${t('coop')} · ${n} ${t('players')}`)).join('')}
      </div>
      <label class="row center bots-toggle"><input type="checkbox" id="menu-bots" ${bots ? 'checked' : ''}> 🤖 ${t('botAllies')}</label>
      <h4>${t('savesTitle')}</h4>
      <div class="slots">
      ${SLOTS.map(slotRow).join('')}
      ${slotRow(AUTOSAVE)}
      </div>
      <div class="row center wrap" style="margin-top:10px">
        ${gameStarted ? `<button class="chip" data-act="exportgame">⬇ ${t('exportJson')}</button>` : ''}
        <button class="chip" data-act="importgame">⬆ ${t('importJson')}</button>
        ${confirmUnder('importgame')}
        <input type="file" id="game-file" accept="application/json,.json" hidden>
      </div>
      ${gameStarted || install ? `<footer class="menu-foot">
        ${installSteps && install && install !== 'prompt' ? `<div>${t(`install.${install}`)}</div>` : ''}
        ${gameStarted ? `<button class="big resume" data-act="resume">▶ ${t('resume')}</button>` : ''}
        ${install ? `<button class="big install" data-act="install">⬇ ${t('install')}</button>` : ''}
      </footer>` : ''}
    </div>`;
}
