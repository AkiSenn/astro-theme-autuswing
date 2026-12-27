import rehypeRaw from 'rehype-raw';

const parse = rehypeRaw();
const blocks = new Set([
  'p',
  'div',
  'section',
  'article',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'li',
  'pre',
  'tr',
  'td',
  'th',
  'blockquote',
  'br',
]);

// 搜索保留代码，摘要与字数统计仍沿用各自规则；公式只读取原始表达式一次。
export function searchDocument(html) {
  const tree = parse({ type: 'root', children: [{ type: 'raw', value: html }] });
  const anchors = [];
  let content = '';
  let space = false;
  function append(value) {
    for (const part of value.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s/.test(part)) space = true;
      else {
        if (space && content) content += ' ';
        content += part;
        space = false;
      }
    }
  }
  function visit(node) {
    if (['script', 'style', 'template'].includes(node.tagName)) return;
    if (node.properties?.className?.includes('gutter')) return;
    if (node.properties?.dataMathSource !== undefined)
      return append(String(node.properties.dataMathSource));
    if (node.type === 'text') return append(node.value);
    const block = blocks.has(node.tagName);
    if (block) space = true;
    const start = content.length + (content && space ? 1 : 0);
    for (const child of node.children || []) visit(child);
    const id = node.properties?.id;
    if (id && /^(p|h[1-6])$/.test(node.tagName) && content.length > start)
      anchors.push([start, content.length, id, node.tagName !== 'p']);
    if (block) space = true;
  }
  visit(tree);
  return { content, anchors };
}

export function searchText(html) {
  return searchDocument(html).content;
}
