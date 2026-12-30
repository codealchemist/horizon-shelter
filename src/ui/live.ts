// Only plain text and display attributes vary in place. Keep actions, escaped
// content and complete SVG icons in the template so the browser parses changes.
type Field = { index: number; attr?: string; value: string };

export function liveTemplate(html: string) {
  const fields: Field[] = [];
  let index = -1;
  const shape = html.replace(/<svg\b[^]*?<\/svg>|<[^>]*>|[^<]+/g, (part) => {
    if (part.startsWith('</')) return part;
    index++;
    if (part.startsWith('<svg')) return part;
    if (part.startsWith('<')) {
      return part.replace(/ (style|aria-label|title|class)="([^"&]*)"/g, (_, attr, value) => {
        fields.push({ index, attr, value });
        return ` ${attr}="\0"`;
      });
    }
    if (part.includes('&')) return part;
    fields.push({ index, value: part });
    return '\0';
  });
  return { shape, fields, count: index + 1 };
}

type Template = ReturnType<typeof liveTemplate>;
const mounted = new WeakMap<HTMLElement, Template & { nodes: Node[] }>();

function collect(root: Node, nodes: Node[]) {
  for (const child of root.childNodes) {
    nodes.push(child);
    if (child.nodeName !== 'svg') collect(child, nodes);
  }
}

export function renderLive(root: HTMLElement, html: string, live = true) {
  const prev = mounted.get(root);
  const next = live ? liveTemplate(html) : null;
  if (!next || prev?.shape !== next.shape) {
    mounted.delete(root);
    root.innerHTML = html;
    if (!next) return;
    const nodes: Node[] = [];
    collect(root, nodes);
    // Fall back to normal rendering if the browser inserted extra wrappers.
    if (nodes.length === next.count) mounted.set(root, { ...next, nodes });
    return;
  }
  for (const [i, field] of next.fields.entries()) {
    if (field.value === prev.fields[i].value) continue;
    const node = prev.nodes[field.index];
    if (field.attr) (node as Element).setAttribute(field.attr, field.value);
    else node.nodeValue = field.value;
  }
  prev.fields = next.fields;
}
