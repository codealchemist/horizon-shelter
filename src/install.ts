type InstallChoice = { outcome: 'accepted' | 'dismissed' };
type InstallPrompt = Event & { prompt(): Promise<void>; userChoice: Promise<InstallChoice> };
type InstallKind = 'prompt' | 'ios' | 'mac' | 'browser';

export class Install {
  private promptEvent: InstallPrompt | null = null;
  private dismissed = false;
  private installed = false;
  private prompting = false;
  private displayMode: MediaQueryList;
  private safari: 'ios' | 'mac' | null;
  onChange: () => void = () => {};

  constructor(win: Window, nav: Navigator) {
    this.displayMode = win.matchMedia('(display-mode: standalone)');
    // A tab can already be fullscreen at load. Only the manifest launch URL identifies the app.
    this.installed = win.matchMedia('(display-mode: fullscreen)').matches
      && new URLSearchParams(win.location.search).get('launch') === 'pwa'
      && !win.document.fullscreenElement;
    if (!this.installed) void this.checkInstalled(nav);
    const ua = nav.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    const safari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium|Edg|OPR/.test(ua);
    const version = Number(ua.match(/Version\/(\d+)/)?.[1] ?? 0);
    this.safari = safari && ios ? 'ios' : safari && /Macintosh/.test(ua) && version >= 17 ? 'mac' : null;

    win.addEventListener('beforeinstallprompt', (event) => {
      event.preventDefault();
      if (this.installed) return;
      this.promptEvent = event as InstallPrompt;
      this.dismissed = false;
      this.onChange();
    });
    win.addEventListener('appinstalled', () => this.markInstalled());
    this.displayMode.addEventListener('change', () => this.onChange());
    this.isIosStandalone = () => !!(nav as Navigator & { standalone?: boolean }).standalone;
  }

  private markInstalled() {
    this.installed = true;
    this.promptEvent = null;
    this.onChange();
  }

  private async checkInstalled(nav: Navigator) {
    type RelatedApp = { platform: string };
    const browser = nav as Navigator & { getInstalledRelatedApps?: () => Promise<RelatedApp[]> };
    if (!browser.getInstalledRelatedApps) return;
    let apps;
    try {
      apps = await browser.getInstalledRelatedApps();
    } catch {
      return; // Restricted tabs can reject the query.
    }
    // The manifest lists only this game as a related web app.
    if (apps.some(app => app.platform === 'webapp')) this.markInstalled();
  }

  private isIosStandalone: () => boolean;

  get kind(): InstallKind | null {
    if (this.installed || this.displayMode.matches || this.isIosStandalone()) return null;
    if (this.promptEvent && !this.prompting) return 'prompt';
    if (this.prompting) return null;
    return this.safari ?? (this.dismissed ? 'browser' : null);
  }

  async prompt() {
    const event = this.promptEvent;
    if (!event || this.kind !== 'prompt') return;
    this.promptEvent = null;
    this.prompting = true;
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === 'accepted') this.installed = true;
      else this.dismissed = true;
    } catch {
      this.dismissed = true;
    } finally {
      this.prompting = false;
      this.onChange();
    }
  }
}
