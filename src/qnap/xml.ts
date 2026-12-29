/** Small, dependency-free reader for the XML subset returned by QTS CGI endpoints. */
export type XmlNode = { name: string; attributes: Record<string, string>; text: string; children: XmlNode[] };
function decode(value: string): string {
  return value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_m, n: string) => String.fromCodePoint(Number(n)));
}
export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '#document', attributes: {}, text: '', children: [] };
  const stack = [root];
  const tokens = source.replace(/<!--[\s\S]*?-->/g, '').match(/<\?[\s\S]*?\?>|<![\s\S]*?>|<[^>]+>|[^<]+/g) ?? [];
  for (const token of tokens) {
    if (token.startsWith('<?') || token.startsWith('<!')) continue;
    if (token.startsWith('</')) { if (stack.length > 1) stack.pop(); continue; }
    if (token.startsWith('<')) {
      const match = /^<([\w:.-]+)([\s\S]*?)\/?\s*>$/.exec(token);
      if (!match) continue;
      const name = match[1] ?? '';
      const attributes: Record<string, string> = {};
      const raw = match[2] ?? '';
      for (const attr of raw.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attributes[attr[1] ?? ''] = decode(attr[3] ?? attr[4] ?? '');
      const node: XmlNode = { name, attributes, text: '', children: [] };
      stack[stack.length - 1]?.children.push(node);
      if (!token.endsWith('/>')) stack.push(node);
    } else {
      const current = stack[stack.length - 1];
      if (current) current.text += decode(token.trim());
    }
  }
  return root;
}
export function descendants(node: XmlNode, name: string): XmlNode[] {
  return node.children.flatMap(child => [ ...(child.name === name ? [child] : []), ...descendants(child, name) ]);
}
export function value(node: XmlNode, name: string): string | undefined {
  return descendants(node, name)[0]?.text || undefined;
}
