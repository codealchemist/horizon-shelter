import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { ok } from './setup.ts';

// The layout that keeps parallel changes apart (CLAUDE.md, "Keeping changes apart"), and that every button has a handler.
const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');
const files = (dir: string, ext: string) => (readdirSync(new URL(dir, root), { recursive: true }) as string[])
  .filter((f) => f.endsWith(ext)).map((f) => `${dir}/${f.replaceAll('\\', '/')}`);
/** Lines longer than `max` that `pick` selects, as "file:line". */
const tooLong = (paths: string[], max: number, pick = (_line: string) => true) => paths.flatMap((path) => read(path).split('\n')
  .flatMap((line, i) => (line.length > max && pick(line) ? [`${path}:${i + 1}`] : [])));

const imports = tooLong(files('src', '.ts'), 120, (line) => /^(import|export) .* from '/.test(line));
ok(`no import is longer than 120 characters: put one name per line (${imports.join(' ') || 'none'})`, !imports.length);
const gdd = files('docs/gdd', '.md');
const prose = tooLong(gdd, 300);
ok(`no line of the GDD is longer than 300 characters: one sentence per line (${prose.join(' ') || 'none'})`, !prose.length);
const index = read('docs/gdd/gdd.md');
const sections = gdd.filter((path) => path !== 'docs/gdd/gdd.md').map((path) => path.slice('docs/gdd/'.length));
ok(`the GDD's index links all ${sections.length} section files`, sections.length > 0 && sections.every((name) => index.includes(`(${name})`)));
const linked = [...index.matchAll(/\]\(([\w-]+\.md)\)/g)].map((m) => m[1]);
const broken = linked.filter((name) => !sections.includes(name));
ok(`every file the GDD's index links exists (${broken.join(' ') || 'none missing'})`, linked.length > 0 && !broken.length);

const before = (globalThis as any).matchMedia;
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  (globalThis as any).matchMedia = () => ({ matches: false });
  const { ACTION_AREAS } = await server.ssrLoadModule('/src/ui/actions/index.ts');
  const names = Object.values(ACTION_AREAS).flatMap((area) => Object.keys(area as object));
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  ok(`no action is in two area files (${twice.join(' ') || 'none'})`, !twice.length);
  const used = ['index.html', 'src/ui.ts', ...files('src/ui', '.ts')]
    .flatMap((path) => [...read(path).replace(/^\s*(\/\/|\/?\*).*/gm, '').matchAll(/data-act="([a-zA-Z][\w-]*)/g)].map((m) => m[1]));
  const missing = [...new Set(used)].filter((n) => !names.includes(n));
  ok(`every button's action has a handler (${missing.join(' ') || 'none missing'})`, used.length > 50 && !missing.length);
} finally {
  (globalThis as any).matchMedia = before; // the test files run in one process
  await server.close();
}
