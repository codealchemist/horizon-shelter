import { ok } from './setup.ts';

const { createState } = await import('../src/state.ts');
const { startWave, tick } = await import('../src/sim.ts');
const { hudHtml, phasebarHtml } = await import('../src/ui/hud.ts');
const { goalCard, goalSummary } = await import('../src/ui/goal.ts');
const { liveTemplate, renderLive } = await import('../src/ui/live.ts');

// Stand in for the browser's nodes and count assignments to innerHTML.
function block() {
  return {
    builds: 0,
    childNodes: [] as any[],
    set innerHTML(html: string) {
      this.builds++;
      this.childNodes = Array.from({ length: liveTemplate(html).count }, () => ({
        childNodes: [], setAttribute(name: string, value: string) { Object.assign(this, { [name]: value }); },
      }));
    },
  };
}

const s = createState(1);
startWave(s, 4);
s.wave.elapsedSec = 45; // Cross a whole percentage point on the 20-wave ring.
const blocks = [hudHtml, phasebarHtml, goalCard, goalSummary].map(render => ({ render, root: block() }));
for (let i = 0; i <= 300; i++) {
  if (i) tick(s, 0.2);
  for (const { render, root } of blocks) renderLive(root as any, render(s));
}
for (const { render, root } of blocks) {
  ok(`${render.name} mounted once in a minute`, root.builds === 1);
  ok(`${render.name} updated in place`, root.childNodes.some(n => n.nodeValue || n.style));
}
const header = blocks[0].root;
s.speed = 2;
renderLive(header as any, hudHtml(s));
ok('Showing the speed chip rebuilds the header', header.builds === 2);
