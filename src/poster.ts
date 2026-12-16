// The share images, as JPEG so link previews load fast (dev build only, Dev → Save share images): the overview as it is now, with the title over it for the
// link preview (public/og-image.jpg, 1200×630), and plain for the install dialog's screenshot (public/screenshots/).
// The words are English on purpose: the page's preview tags are English too.
const OG = { w: 1200, h: 630 };
const WIDE = { w: 1280, h: 720 };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
}

/** The link preview: the game on the right, a dark fade on the left under the icon, title and tagline. */
async function composeOg(shot: HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const c = document.createElement('canvas');
  c.width = OG.w; c.height = OG.h;
  const g = c.getContext('2d')!;
  g.drawImage(shot, 0, 0);
  const fade = g.createLinearGradient(0, 0, OG.w * 0.68, 0);
  fade.addColorStop(0, 'rgba(8,12,18,0.92)');
  fade.addColorStop(0.55, 'rgba(8,12,18,0.7)');
  fade.addColorStop(1, 'rgba(8,12,18,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, OG.w, OG.h);
  const low = g.createLinearGradient(0, OG.h * 0.55, 0, OG.h);
  low.addColorStop(0, 'rgba(8,12,18,0)');
  low.addColorStop(1, 'rgba(8,12,18,0.55)');
  g.fillStyle = low;
  g.fillRect(0, 0, OG.w, OG.h);

  const x = 72;
  const icon = await loadImage('/icons/icon-512.png');
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 24; g.shadowOffsetY = 6;
  g.drawImage(icon, x, 150, 112, 112);
  g.restore();

  g.fillStyle = '#ffffff';
  g.font = '800 78px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,0.45)'; g.shadowBlur = 18;
  g.fillText('Horizon', x, 352);
  g.fillStyle = '#4ee1c1';
  g.fillText('& Shelter', x, 432);
  g.shadowBlur = 0;

  g.fillStyle = '#d7dee7';
  g.font = '500 28px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText('Survive the waves. Shelter your robots.', x, 490);
  g.fillText('Claim the horizon.', x, 528);

  // a thin accent line and the facts, small
  g.fillStyle = '#4ee1c1';
  g.fillRect(x, 560, 56, 4);
  g.fillStyle = 'rgba(215,222,231,0.75)';
  g.font = '600 20px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  g.fillText('Free · Plays in your browser · Solo or co-op', x + 72, 568);
  return c;
}

async function post(name: 'og' | 'wide', c: HTMLCanvasElement): Promise<string> {
  const res = await fetch(`/__dev/share-image?name=${name}`, { method: 'POST', body: c.toDataURL('image/jpeg', 0.86) });
  if (res.status === 404) throw new Error('restart the dev server');
  const out = await res.json();
  if (!out.ok) throw new Error(out.error);
  return out.file as string;
}

/** Capture the overview twice (link preview and install screenshot) and write both into public/. */
export async function saveShareImages(capture: (w: number, h: number) => HTMLCanvasElement): Promise<string[]> {
  const og = await composeOg(capture(OG.w, OG.h));
  const wide = capture(WIDE.w, WIDE.h);
  return [await post('og', og), await post('wide', wide)];
}
