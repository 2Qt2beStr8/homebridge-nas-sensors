/** A small reader for the XML that QTS answers with: elements, attributes, CDATA and entities. */

export interface XmlNode {
  name: string;
  attributes: Record<string, string>;
  /** The trimmed text of the element. CDATA is taken as it is. */
  text: string;
  children: XmlNode[];
}

const ENTITIES = new Map([['lt', '<'], ['gt', '>'], ['amp', '&'], ['quot', '"'], ['apos', "'"]]);
/** A start tag. Quotes may contain a ">". */
const TAG = /<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/y;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
/** Deeper elements are only text. A NAS does not nest this deep, and a recursion has to end. */
const MAX_DEPTH = 64;

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, name: string) => {
    if (!name.startsWith('#')) {
      return ENTITIES.get(name) ?? whole;
    }
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number.parseInt(name.slice(1), 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function after(source: string, from: number, end: string): number {
  const at = source.indexOf(end, from);
  if (at === -1) {
    throw new Error('The XML ends too early.');
  }
  return at + end.length;
}

/** The result is a document node. Its children are the root elements. Throws an Error if the XML is broken. */
export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: '', attributes: {}, text: '', children: [] };
  const stack = [root];
  const current = (): XmlNode => stack[stack.length - 1] ?? root;
  let at = 0;
  while (at < source.length) {
    if (source[at] !== '<') {
      const next = source.indexOf('<', at);
      const end = next === -1 ? source.length : next;
      current().text += decode(source.slice(at, end));
      at = end;
    } else if (source.startsWith('<![CDATA[', at)) {
      const end = source.indexOf(']]>', at);
      if (end === -1) {
        throw new Error('The XML ends too early.');
      }
      current().text += source.slice(at + 9, end);
      at = end + 3;
    } else if (source.startsWith('<!--', at)) {
      at = after(source, at + 4, '-->');
    } else if (source.startsWith('<?', at)) {
      at = after(source, at + 2, '?>');
    } else if (source.startsWith('<!', at)) {
      at = after(source, at + 2, '>');
    } else if (source.startsWith('</', at)) {
      const end = after(source, at, '>');
      if (stack.length < 2 || current().name !== source.slice(at + 2, end - 1).trim()) {
        throw new Error('The XML has a closing tag without its opening tag.');
      }
      const done = stack.pop();
      if (done) {
        done.text = done.text.trim();
      }
      at = end;
    } else {
      TAG.lastIndex = at;
      const match = TAG.exec(source);
      if (!match) {
        throw new Error('The XML has a broken tag.');
      }
      const [, name = '', rawAttributes = '', closed = ''] = match;
      const node: XmlNode = { name, attributes: {}, text: '', children: [] };
      for (const found of rawAttributes.matchAll(ATTRIBUTE)) {
        node.attributes[found[1] ?? ''] = decode(found[2] ?? found[3] ?? '');
      }
      current().children.push(node);
      if (closed === '') {
        stack.push(node);
      }
      at = TAG.lastIndex;
    }
  }
  if (stack.length !== 1) {
    throw new Error('The XML has an element that is not closed.');
  }
  return root;
}

/** The first element along this path of names. */
export function find(node: XmlNode | undefined, ...names: string[]): XmlNode | undefined {
  let current = node;
  for (const name of names) {
    current = current?.children.find(child => child.name === name);
  }
  return current;
}

/** All children with this name. */
export function all(node: XmlNode | undefined, name: string): XmlNode[] {
  return node?.children.filter(child => child.name === name) ?? [];
}

/** The text of the element along this path. Undefined if it is missing or empty. */
export function value(node: XmlNode | undefined, ...names: string[]): string | undefined {
  const text = find(node, ...names)?.text;
  return text === undefined || text === '' ? undefined : text;
}

/** An element as plain objects: the name of a child is the key and its text the value. Children with the same name make a list. Attributes are left out. */
export function toObject(node: XmlNode, depth = 0): unknown {
  if (node.children.length === 0 || depth >= MAX_DEPTH) {
    return node.text;
  }
  const groups = new Map<string, unknown[]>();
  for (const child of node.children) {
    const item = toObject(child, depth + 1);
    const list = groups.get(child.name);
    if (list) {
      list.push(item);
    } else {
      groups.set(child.name, [item]);
    }
  }
  // fromEntries makes own properties, so an element called __proto__ changes nothing.
  return Object.fromEntries([...groups].map(([name, items]) => [name, items.length === 1 ? items[0] : items]));
}
