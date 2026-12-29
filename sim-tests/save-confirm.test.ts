import { createServer } from 'vite';
import { ok } from './setup.ts';

// The main menu asks before an action replaces or erases a game, and only then.
const g = globalThis as any;
const real = {
  matchMedia: g.matchMedia,
  getElementById: g.document.getElementById,
  storage: { getItem: localStorage.getItem, setItem: localStorage.setItem, removeItem: localStorage.removeItem },
};
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  g.matchMedia = () => ({ matches: false });
  const { UI } = await server.ssrLoadModule('/src/ui.ts');
  const { setLang, t } = await server.ssrLoadModule('/src/i18n.ts');
  const { modalHtml } = await server.ssrLoadModule('/src/ui/modals.ts');
  const { createState } = await server.ssrLoadModule('/src/state.ts');
  const { toSaveFile } = await server.ssrLoadModule('/src/save.ts');

  const store = new Map<string, string>();
  let full = false;
  Object.assign(localStorage, {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { if (full) throw new Error('full'); store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  });
  let picker = 0;
  g.document.getElementById = (id: string) => (id === 'game-file' ? { click: () => { picker++; } } : null);

  const game = (wave: number) => { const s = createState(1); s.wave.number = wave; return s; };
  const slot = (id: string) => store.get(`hs.save.${id}`);
  /** The menu open with a wave 9 game (or the welcome menu): slot 1 holds wave 4, slot 2 wave 7, autosave wave 8, slot 3 nothing. */
  function menu(gameStarted = true) {
    store.clear(); full = false; picker = 0;
    for (const [id, wave] of [['1', 4], ['2', 7], ['auto', 8]] as const) store.set(`hs.save.${id}`, JSON.stringify(toSaveFile(game(wave))));
    const s = game(9);
    const begun: string[] = [];
    const focused: string[] = [];
    const modal = {
      hidden: false, innerHTML: '',
      querySelector: (q: string) => (q.startsWith('[data-act') ? { focus: () => { focused.push(q); } } : null),
    };
    const ui = Object.assign(Object.create(UI.prototype), {
      getState: () => s, last: {}, els: { modal }, modal: { kind: 'menu' }, gameStarted, flash: '', install: { kind: null },
      menuConfirm: null, menuBots: true, confirmUid: null, renderer: {}, renderRotate() {},
      startGame(n: number, bots: boolean) { begun.push(`new ${n} ${bots}`); this.closeModal(); },
      loadState(st: any) { begun.push(`wave ${st.wave.number}`); this.closeModal(); },
    });
    const click = (act: string) => ui.onClick({ target: { closest: () => ({ dataset: { act } }) } });
    const esc = () => ui.onKey({ key: 'Escape', target: { tagName: 'BODY' } });
    return { ui, click, esc, begun, focused, html: () => modalHtml(ui, { kind: 'menu' }) as string };
  }
  /** The confirmations in the menu's HTML. */
  const asks = (html: string) => html.match(/<section class="[^"]*menu-confirm[\s\S]*?<\/section>/g) ?? [];

  // 1. What loses nothing runs at once
  {
    const m = menu();
    m.click('save:3');
    ok('saving into an empty slot saves at once', !m.ui.menuConfirm && JSON.parse(slot('3')!).state.wave.number === 9);
  }
  for (const [act, want] of [['load:1', 'wave 4'], ['load:auto', 'wave 8'], ['new:3', 'new 3 true']]) {
    const m = menu(false);
    m.click(act);
    ok(`${act} from the welcome menu runs at once`, !m.ui.menuConfirm && m.begun.join() === want);
  }
  {
    const m = menu(false);
    m.click('importgame');
    ok('importing from the welcome menu opens the file picker at once', !m.ui.menuConfirm && picker === 1);
  }

  // 2. What loses a game asks, and Cancel or Esc changes nothing
  const cases = [
    { act: 'save:2', ask: 'Overwrite Slot 2?', loss: 'wave 7 ', button: 'Overwrite' },
    { act: 'delslot:1', ask: 'Delete Slot 1?', loss: 'wave 4 ', button: 'Delete' },
    { act: 'load:1', ask: 'Load Slot 1?', loss: 'progress since your last save', button: 'Load' },
    { act: 'load:auto', ask: 'Load Autosave?', loss: 'progress since your last save', button: 'Load' },
    { act: 'new:2', ask: 'Start a new game?', loss: 'progress since your last save', button: 'New game' },
    { act: 'importgame', ask: 'Import a saved game?', loss: 'progress since your last save', button: 'Import JSON' },
  ];
  setLang('en');
  for (const { act, ask, loss, button } of cases) {
    const m = menu();
    const before = JSON.stringify([...store]);
    const untouched = () => JSON.stringify([...store]) === before && !m.begun.length && !picker && m.ui.modal;
    m.click(act);
    const [html = '', ...more] = asks(m.html());
    ok(`${act} asks "${ask}" once and does nothing yet`, html.includes(`<b>${ask}</b>`) && !more.length && untouched());
    ok(`${act}: it says what is lost`, html.includes(loss) && !/[{}]/.test(html));
    ok(`${act}: Cancel, then ${button}`, new RegExp(`cancelmenu">Cancel<[\\s\\S]*confirmmenu">${button}<`).test(html));
    ok(`${act}: Cancel gets the focus`, m.focused.join() === '[data-act="cancelmenu"]');
    m.click('cancelmenu');
    ok(`${act}: Cancel changes nothing and returns to the button`, !asks(m.html()).length && untouched() && m.focused[1] === `[data-act="${act}"]`);
    m.click(act);
    m.esc();
    ok(`${act}: Esc only closes the confirmation`, !m.ui.menuConfirm && untouched());
    m.esc();
    ok(`${act}: a second Esc closes the menu`, m.ui.modal === null);
  }
  {
    const m = menu();
    m.click('load:auto');
    const row = m.html().split('<div class="slot ').find((x) => x.includes('menu-confirm'))!;
    ok('the row that asks still shows the wave it holds, without its buttons', row.includes('Wave 8') && !row.includes('load:auto'));
  }

  // 3. The action button does what the menu did before
  {
    const m = menu();
    m.click('save:2'); m.click('confirmmenu');
    ok('Overwrite saves', JSON.parse(slot('2')!).state.wave.number === 9 && !m.ui.menuConfirm && m.ui.flash.startsWith(t('saved')));
    m.click('delslot:1'); m.click('confirmmenu');
    ok('Delete deletes only that slot', !slot('1') && !!slot('2') && !m.ui.menuConfirm);
    m.click('importgame'); m.click('confirmmenu');
    ok('Import opens the file picker', picker === 1 && !m.ui.menuConfirm);
    m.click('confirmmenu');
    ok('with nothing to confirm, nothing happens', picker === 1);
    m.click('load:2'); m.click('confirmmenu');
    ok('Load loads', m.begun.join() === 'wave 9' && m.ui.modal === null);
  }
  {
    const m = menu();
    const change = (checked: boolean) => m.ui.onModalChange({ target: { id: 'menu-bots', checked } });
    change(false);
    m.click('new:2');
    ok('the confirmation keeps "Bot allies" switched off', /id="menu-bots" >/.test(m.html()));
    m.click('confirmmenu');
    ok('and the new game starts without bots', m.begun.join() === 'new 2 false');
  }
  {
    const m = menu();
    const old = slot('2');
    full = true;
    m.click('save:2'); m.click('confirmmenu');
    ok('with the storage full, the old save stays and the menu says so', slot('2') === old && m.ui.flash === t('loadFailed'));
  }
  {
    const m = menu();
    store.set('hs.save.1', JSON.stringify({ ...toSaveFile(game(4)), version: 1 }));
    m.click('load:1'); m.click('confirmmenu');
    ok('a save that cannot load keeps the game and says so', !m.begun.length && !m.ui.menuConfirm && m.ui.flash.startsWith(t('loadFailed')));
  }

  // 4. One at a time
  {
    const m = menu();
    m.click('save:2'); m.click('load:1');
    const html = asks(m.html());
    ok('another confirmation takes the place of the first', html.length === 1 && html[0].includes('Load Slot 1?'));
    m.click('save:3');
    ok('an action that runs at once cancels it', !m.ui.menuConfirm);
    m.click('delslot:1'); m.click('lang:es');
    ok('changing language cancels it', !m.ui.menuConfirm && !!slot('1'));
    m.click('delslot:1');
    const es = asks(m.html())[0];
    ok('in Spanish, all of it is in Spanish', ['¿Borrar Ranura 1?', 'oleada 4 ', '>Cancelar<', '>Borrar<'].every((x) => es.includes(x)));
    m.ui.closeModal();
    ok('closing the menu cancels it', !m.ui.menuConfirm);
  }
} finally {
  const { setLang } = await server.ssrLoadModule('/src/i18n.ts');
  setLang('en');
  g.matchMedia = real.matchMedia; // the test files run in one process
  g.document.getElementById = real.getElementById;
  Object.assign(localStorage, real.storage);
  await server.close();
}
