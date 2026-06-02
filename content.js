const DEFAULT_PROMPT_PRESET_KEY = globalThis.DeepSeekPromptPresets?.defaultKey || 'default';

function getPromptPresetKey(value) {
  const key = String(value || '').trim();

  if (!key) {
    return DEFAULT_PROMPT_PRESET_KEY;
  }

  return globalThis.DeepSeekPromptPresets?.getPromptPreset(key) ? key : DEFAULT_PROMPT_PRESET_KEY;
}

function getPromptPresetLabel(promptPresetKey) {
  return globalThis.DeepSeekPromptPresets?.getPromptPreset(promptPresetKey)?.label || '现有的提示词（默认）';
}

const DEFAULT_SESSION_NAME = 'chat';

function normalizeFileNameSegment(value, fallback = DEFAULT_SESSION_NAME) {
  const text = normalizeLineBreaks(value).replace(/\s+/g, ' ').trim();

  if (!text) {
    return fallback;
  }

  return text
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-_]+|[.-_]+$/g, '') || fallback;
}

function isGenericSessionTitle(value) {
  const text = normalizeLineBreaks(value).toLowerCase();

  if (!text) {
    return true;
  }

  return [
    'deepseek',
    'into the unknown',
    'new chat',
    'new conversation',
    'conversation',
    'session',
    'chat',
    'home',
    'history',
    'search',
    'settings',
    'login',
    'sign in',
    'sign up'
  ].some((term) => text === term || text.includes(`${term} `) || text.includes(` ${term}`));
}

function getDocumentTitleSessionName() {
  const rawTitle = normalizeLineBreaks(document.title || '');

  if (!rawTitle) {
    return '';
  }

  const prefixedMatch = rawTitle.match(/^DeepSeek\s*[-|—–:]\s*(.+)$/i);

  if (prefixedMatch && prefixedMatch[1] && !isGenericSessionTitle(prefixedMatch[1])) {
    return prefixedMatch[1].trim();
  }

  const suffixedMatch = rawTitle.match(/^(.+?)\s*[-|—–:]\s*DeepSeek$/i);

  if (suffixedMatch && suffixedMatch[1] && !isGenericSessionTitle(suffixedMatch[1])) {
    return suffixedMatch[1].trim();
  }

  if (!isGenericSessionTitle(rawTitle) && rawTitle.length <= 80) {
    return rawTitle;
  }

  return '';
}

function scoreSessionTitleCandidate(element) {
  if (!(element instanceof HTMLElement) || !isVisibleElement(element)) {
    return Number.NEGATIVE_INFINITY;
  }

  if (element.closest('textarea, input, select, button, form, dialog, [role="toolbar"], [aria-hidden="true"]')) {
    return Number.NEGATIVE_INFINITY;
  }

  const text = normalizeLineBreaks(element.innerText || element.textContent || '');

  if (!text || text.length < 2 || text.length > 80 || text.includes('\n')) {
    return Number.NEGATIVE_INFINITY;
  }

  if (isGenericSessionTitle(text)) {
    return Number.NEGATIVE_INFINITY;
  }

  const rect = element.getBoundingClientRect();
  const topScore = Math.max(0, 260 - rect.top);
  const sizeScore = Math.max(0, 80 - Math.abs(text.length - 28) * 2);
  const headingScore = /^H[1-3]$/.test(element.tagName) || element.getAttribute('role') === 'heading' ? 40 : 0;
  const className = [element.className, element.getAttribute('data-testid'), element.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase();
  const titleHintScore = /(title|heading|session|conversation|chat)/.test(className) ? 25 : 0;

  return topScore + sizeScore + headingScore + titleHintScore;
}

function findSessionTitleCandidate() {
  const selectors = [
    'header h1',
    'header h2',
    'header h3',
    'main h1',
    'main h2',
    'main h3',
    '[role="heading"]',
    '[class*="title"]',
    '[data-testid*="title"]',
    '[aria-label*="title"]',
    'header button',
    'header a',
    'button',
    'a',
    'span',
    'div'
  ];

  const candidates = new Set();

  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach((element) => candidates.add(element));
  }

  return Array.from(candidates)
    .map((element) => ({ element, score: scoreSessionTitleCandidate(element) }))
    .filter(({ score }) => Number.isFinite(score) && score > Number.NEGATIVE_INFINITY)
    .sort((left, right) => right.score - left.score)[0]?.element || null;
}

function getConversationSessionName() {
  const fromTitle = getDocumentTitleSessionName();

  if (fromTitle) {
    return fromTitle;
  }

  const candidate = findSessionTitleCandidate();
  const candidateText = normalizeLineBreaks(candidate?.innerText || candidate?.textContent || '');

  if (candidateText && !isGenericSessionTitle(candidateText)) {
    return candidateText;
  }

  return DEFAULT_SESSION_NAME;
}

function getConversationSessionSlug() {
  return normalizeFileNameSegment(getConversationSessionName());
}

function buildExportFileNames() {
  const sessionSlug = getConversationSessionSlug();

  return {
    rawFileName: `deepseek-${sessionSlug}-transcript.md`,
    lastReplyFileName: `deepseek-${sessionSlug}-last-reply.md`,
    summaryFileName: `deepseek-${sessionSlug}-ai-summary.md`,
    contextSummaryFileName: `deepseek-${sessionSlug}-context-summary.md`,
    promptFileName: `deepseek-${sessionSlug}-summary-prompt.md`
  };
}

const MESSAGE_SELECTORS = [
  'div.ds-message',
  'div.ds-markdown.ds-assistant-message-main-content',
  'div.ds-markdown.ds-user-message-main-content',
  'div.ds-markdown.ds-message-main-content',
  '[data-message-id]',
  '[data-message-author-role]',
  '[data-role="user"]',
  '[data-role="assistant"]',
  '[data-testid*="message"]',
  '[data-testid*="chat"]',
  '[aria-label*="message"]',
  '[class*="message"]',
  '[class*="assistant"]',
  '[class*="user"]',
  '[class*="markdown"]',
  '[role="article"]',
  'article'
];

const COMPOSER_SELECTORS = [
  'textarea',
  '[contenteditable="true"]',
  '[role="textbox"]',
  'input[type="text"]'
];

const SEND_BUTTON_HINTS = [
  /发送/i,
  /send/i,
  /提交/i,
  /submit/i,
  /发出/i
];

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function normalizeLineBreaks(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeForComparison(value) {
  return normalizeLineBreaks(value).toLowerCase().replace(/\s+/g, ' ').trim();
}

const MARKDOWN_BLOCK_TAGS = new Set([
  'DIV',
  'SECTION',
  'ARTICLE',
  'MAIN',
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'PRE',
  'TABLE',
  'HR',
  'FIGURE',
  'HEADER',
  'FOOTER',
  'ASIDE'
]);

function escapeMarkdownInlineText(value) {
  return String(value || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/\|/g, '\\|');
}

function normalizeMarkdownParagraph(value) {
  return String(value || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function stripLeadingThoughtPrefix(value) {
  return String(value || '')
    .replace(/^\s*(Thought for \d+\s+seconds?|思考了?\d+\s*秒(?:钟)?|已思考\s*\d+\s*秒)\s*/i, '')
    .trim();
}

function getInlineCodeFence(text) {
  const codeText = String(text || '');
  const longestRun = (codeText.match(/`+/g) || []).reduce((max, run) => Math.max(max, run.length), 0);
  return '`'.repeat(Math.max(1, longestRun + 1));
}

function getCodeBlockLanguage(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const codeNode = node.querySelector('code');
  const className = [
    node.className,
    codeNode?.className,
    node.getAttribute('data-language'),
    codeNode?.getAttribute('data-language')
  ]
    .filter(Boolean)
    .join(' ');

  const match = className.match(/(?:language|lang)-([a-z0-9_+-]+)/i);
  return match ? match[1] : '';
}

function isMarkdownBlockElement(node) {
  return node instanceof HTMLElement && MARKDOWN_BLOCK_TAGS.has(node.tagName);
}

function serializeMarkdownInlineNode(node) {
  if (!node) {
    return '';
  }

  if (node.nodeType === Node.TEXT_NODE) {
    return escapeMarkdownInlineText(node.textContent || '');
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const element = node;
  const tagName = element.tagName;

  if (tagName === 'BR') {
    return '\n';
  }

  if (tagName === 'STRONG' || tagName === 'B') {
    const content = serializeMarkdownInlineChildren(element);
    return content ? `**${content}**` : '';
  }

  if (tagName === 'EM' || tagName === 'I') {
    const content = serializeMarkdownInlineChildren(element);
    return content ? `*${content}*` : '';
  }

  if (tagName === 'CODE' && element.parentElement?.tagName !== 'PRE') {
    const codeText = normalizeMarkdownParagraph(element.textContent || '').replace(/\n+/g, ' ');
    const fence = getInlineCodeFence(codeText);
    return `${fence}${codeText}${fence}`;
  }

  if (tagName === 'A') {
    const href = element.getAttribute('href') || '';
    const linkText = serializeMarkdownInlineChildren(element) || href;

    if (!href) {
      return linkText;
    }

    const safeHref = /\s/.test(href) ? `<${href}>` : href;
    return `[${linkText}](${safeHref})`;
  }

  if (tagName === 'IMG') {
    const alt = escapeMarkdownInlineText(element.getAttribute('alt') || '');
    const src = element.getAttribute('src') || '';
    return src ? `![${alt}](${src})` : '';
  }

  if (tagName === 'SUP') {
    const content = serializeMarkdownInlineChildren(element);
    return content ? `<sup>${content}</sup>` : '';
  }

  if (tagName === 'DEL' || tagName === 'MARK' || tagName === 'SPAN' || tagName === 'SMALL' || tagName === 'SUB') {
    return serializeMarkdownInlineChildren(element);
  }

  return serializeMarkdownInlineChildren(element);
}

function serializeMarkdownInlineChildren(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  return normalizeMarkdownParagraph(Array.from(node.childNodes).map((child) => serializeMarkdownInlineNode(child)).join(''));
}

function serializeMarkdownContainer(node, depth = 0) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const blocks = [];
  const inlineBuffer = [];

  const flushInlineBuffer = () => {
    const paragraph = normalizeMarkdownParagraph(inlineBuffer.map((child) => serializeMarkdownInlineNode(child)).join(''));

    if (paragraph) {
      blocks.push(paragraph);
    }

    inlineBuffer.length = 0;
  };

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if ((child.textContent || '').trim()) {
        inlineBuffer.push(child);
      }
      continue;
    }

    if (child.nodeType === Node.ELEMENT_NODE && isMarkdownBlockElement(child)) {
      flushInlineBuffer();

      const block = serializeMarkdownBlockNode(child, depth);
      if (block) {
        blocks.push(block);
      }

      continue;
    }

    inlineBuffer.push(child);
  }

  flushInlineBuffer();

  return blocks
    .map((block) => normalizeLineBreaks(block).trim())
    .filter(Boolean)
    .join('\n\n');
}

function serializeMarkdownList(node, depth = 0) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const items = Array.from(node.children).filter((child) => child.tagName === 'LI');

  return items
    .map((item, index) => serializeMarkdownListItem(item, depth, node.tagName === 'OL', index + 1))
    .filter(Boolean)
    .join('\n');
}

function serializeMarkdownListItem(node, depth = 0, ordered = false, index = 1) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const content = serializeMarkdownContainer(node, depth + 1).trim();

  if (!content) {
    return '';
  }

  const indent = '  '.repeat(depth);
  const prefix = ordered ? `${index}. ` : '- ';
  const lines = content.split('\n');
  const firstLine = lines.shift()?.trim() || '';
  const continuation = lines
    .map((line) => {
      if (!line.trim()) {
        return '';
      }

      return `${indent}  ${line}`;
    })
    .join('\n');

  return continuation ? `${indent}${prefix}${firstLine}\n${continuation}` : `${indent}${prefix}${firstLine}`;
}

function serializeMarkdownBlockQuote(node, depth = 0) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const content = serializeMarkdownContainer(node, depth).trim();

  if (!content) {
    return '';
  }

  const indent = '  '.repeat(depth);

  return content
    .split('\n')
    .map((line) => (line.trim() ? `${indent}> ${line}` : `${indent}>`))
    .join('\n');
}

function serializeMarkdownCodeBlock(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const codeNode = node.querySelector('code');
  const codeText = normalizeLineBreaks(codeNode?.textContent || node.textContent || '').replace(/^\n+|\n+$/g, '');
  const language = getCodeBlockLanguage(node);
  const fence = language ? `\`\`\`${language}` : '```';

  return `${fence}\n${codeText}\n\`\`\``;
}

function serializeMarkdownTableCell(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  return normalizeMarkdownParagraph(serializeMarkdownInlineChildren(node))
    .replace(/\n+/g, '<br>')
    .replace(/\|/g, '\\|');
}

function serializeMarkdownTable(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const table = node.tagName === 'TABLE' ? node : node.closest('table');

  if (!(table instanceof HTMLElement)) {
    return '';
  }

  const rows = Array.from(table.querySelectorAll('tr')).filter((row) => row.closest('table') === table);

  if (!rows.length) {
    return '';
  }

  const tableRows = rows.map((row) => Array.from(row.children).filter((cell) => cell.tagName === 'TH' || cell.tagName === 'TD'));
  const theadRow = Array.from(table.querySelectorAll('thead tr')).find((row) => row.closest('table') === table) || null;
  let headerCells = [];
  let bodyRows = rows;

  if (theadRow) {
    headerCells = Array.from(theadRow.children).filter((cell) => cell.tagName === 'TH' || cell.tagName === 'TD');
    bodyRows = rows.filter((row) => row !== theadRow && row.closest('thead') === null);
  } else if (tableRows[0]?.some((cell) => cell.tagName === 'TH')) {
    headerCells = tableRows[0];
    bodyRows = rows.slice(1);
  } else {
    headerCells = tableRows[0] || [];
    bodyRows = rows.slice(1);
  }

  const columnCount = Math.max(
    headerCells.length,
    ...bodyRows.map((row) => Array.from(row.children).filter((cell) => cell.tagName === 'TH' || cell.tagName === 'TD').length)
  );

  if (columnCount === 0) {
    return '';
  }

  const normalizeCells = (cells) => {
    const values = cells.map((cell) => serializeMarkdownTableCell(cell));

    while (values.length < columnCount) {
      values.push('');
    }

    return values;
  };

  const header = normalizeCells(headerCells);
  const separator = Array(columnCount).fill('---');
  const body = bodyRows.map((row) => normalizeCells(Array.from(row.children).filter((cell) => cell.tagName === 'TH' || cell.tagName === 'TD')));

  const lines = [
    `| ${header.join(' | ')} |`,
    `| ${separator.join(' | ')} |`,
    ...body.map((row) => `| ${row.join(' | ')} |`)
  ];

  return lines.join('\n');
}

function serializeMarkdownBlockNode(node, depth = 0) {
  if (!node) {
    return '';
  }

  if (node.nodeType === Node.TEXT_NODE) {
    return normalizeMarkdownParagraph(escapeMarkdownInlineText(node.textContent || ''));
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const element = node;
  const tagName = element.tagName;

  if (/^H[1-6]$/.test(tagName)) {
    const headingLevel = Number(tagName.slice(1));
    const content = serializeMarkdownInlineChildren(element);
    return content ? `${'#'.repeat(headingLevel)} ${content}` : '';
  }

  if (tagName === 'P') {
    return serializeMarkdownInlineChildren(element);
  }

  if (tagName === 'HR') {
    return '---';
  }

  if (tagName === 'PRE') {
    return serializeMarkdownCodeBlock(element);
  }

  if (tagName === 'UL' || tagName === 'OL') {
    return serializeMarkdownList(element, depth);
  }

  if (tagName === 'LI') {
    const parent = element.parentElement;
    const ordered = parent?.tagName === 'OL';
    const siblings = parent ? Array.from(parent.children).filter((child) => child.tagName === 'LI') : [];
    const index = siblings.indexOf(element) + 1 || 1;
    return serializeMarkdownListItem(element, depth, ordered, index);
  }

  if (tagName === 'BLOCKQUOTE') {
    return serializeMarkdownBlockQuote(element, depth);
  }

  if (tagName === 'TABLE') {
    return serializeMarkdownTable(element);
  }

  if (tagName === 'BR') {
    return '';
  }

  if (tagName === 'CODE' || tagName === 'STRONG' || tagName === 'B' || tagName === 'EM' || tagName === 'I' || tagName === 'A' || tagName === 'IMG' || tagName === 'SUP' || tagName === 'DEL' || tagName === 'MARK' || tagName === 'SPAN' || tagName === 'SMALL' || tagName === 'SUB') {
    return serializeMarkdownInlineChildren(element);
  }

  if (MARKDOWN_BLOCK_TAGS.has(tagName)) {
    return serializeMarkdownContainer(element, depth);
  }

  return serializeMarkdownContainer(element, depth) || serializeMarkdownInlineChildren(element);
}

function findMarkdownReplyRoot(node) {
  if (!(node instanceof HTMLElement)) {
    return null;
  }

  const selectors = [
    '.ds-markdown.ds-assistant-message-main-content',
    '.ds-markdown.ds-user-message-main-content',
    '.ds-markdown.ds-message-main-content',
    '.ds-assistant-message-main-content',
    '.ds-user-message-main-content',
    '.ds-message-main-content',
    '.ds-markdown',
    '.markdown',
    '[class*="markdown"]'
  ];

  if (node.matches(selectors.join(','))) {
    return node;
  }

  for (const selector of selectors) {
    const found = node.querySelector(selector);

    if (found instanceof HTMLElement) {
      return found;
    }
  }

  return node;
}

function extractReplyMarkdown(reply) {
  const replyNode = reply && typeof reply === 'object' ? reply.node : null;
  const replyText = reply && typeof reply === 'object' ? reply.text : reply;
  const markdownRoot = findMarkdownReplyRoot(replyNode);

  if (!(markdownRoot instanceof HTMLElement)) {
    return normalizeLineBreaks(replyText || '');
  }

  const clone = markdownRoot.cloneNode(true);
  clone.querySelectorAll('button, [role="button"], input, textarea, select, option, svg, img, [aria-hidden="true"]').forEach((element) => {
    element.remove();
  });

  const markdown = serializeMarkdownBlockNode(clone) || normalizeLineBreaks(replyText || '');
  return stripLeadingThoughtPrefix(normalizeLineBreaks(markdown));
}

function extractMessageMarkdown(message) {
  return stripLeadingThoughtPrefix(extractReplyMarkdown(message)) || normalizeLineBreaks(message?.text || '');
}

function isVisibleElement(element) {
  if (!(element instanceof HTMLElement)) {
    return false;
  }

  const style = window.getComputedStyle(element);

  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return false;
  }

  const rect = element.getBoundingClientRect();

  return rect.width > 20 && rect.height > 12;
}

function extractNodeText(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const clone = node.cloneNode(true);
  clone.querySelectorAll('button, [role="button"], input, textarea, select, option, svg, img, [aria-hidden="true"]').forEach((element) => {
    element.remove();
  });

  return normalizeLineBreaks(clone.innerText || clone.textContent || '');
}

function getStableNodeIdentifier(node) {
  if (!(node instanceof HTMLElement)) {
    return '';
  }

  const attributes = [
    node.getAttribute('data-message-id'),
    node.getAttribute('data-id'),
    node.getAttribute('data-testid'),
    node.getAttribute('id')
  ].filter(Boolean);

  return attributes.join('|');
}

function buildMessageFingerprint(node, role, text) {
  const stableIdentifier = getStableNodeIdentifier(node);

  if (stableIdentifier) {
    return `${role}|id|${stableIdentifier}`;
  }

  return `${role}|text|${normalizeForComparison(text).slice(0, 2400)}|${text.length}`;
}

function topLevelOnly(nodes) {
  return nodes.filter((node) => !nodes.some((other) => other !== node && other.contains(node)));
}

function sortDocumentOrder(nodes) {
  return nodes.slice().sort((left, right) => {
    if (left === right) {
      return 0;
    }

    return left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
}

function findConversationRoots() {
  const selectors = [
    'main',
    '[role="main"]',
    'article',
    '[data-testid*="conversation"]',
    '[class*="conversation"]',
    '[class*="chat"]'
  ];

  const roots = new Set();

  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach((element) => roots.add(element));
  }

  const visibleRoots = Array.from(roots).filter(isVisibleElement);

  if (visibleRoots.length > 0) {
    return visibleRoots;
  }

  return [document.body].filter(Boolean);
}

function countMessageSignals(root) {
  let count = 0;

  for (const selector of MESSAGE_SELECTORS) {
    count += root.querySelectorAll(selector).length;
  }

  return count;
}

function scoreConversationRoot(root) {
  const textLength = extractNodeText(root).length;
  const composerSignals = root.querySelectorAll(COMPOSER_SELECTORS.join(',')).length;

  return countMessageSignals(root) * 100 + Math.min(textLength / 1000, 30) + composerSignals * 2;
}

function findConversationRoot() {
  const roots = findConversationRoots();
  return roots.sort((left, right) => scoreConversationRoot(right) - scoreConversationRoot(left))[0] || document.body;
}

function isPotentialMessageBlock(node) {
  if (!(node instanceof HTMLElement)) {
    return false;
  }

  if (!isVisibleElement(node)) {
    return false;
  }

  if (node.closest('textarea, input, select, button, form, nav, header, footer, aside, dialog, [role="toolbar"]')) {
    return false;
  }

  if (node.matches('div.ds-message, div.ds-markdown.ds-assistant-message-main-content, div.ds-markdown.ds-user-message-main-content, div.ds-markdown.ds-message-main-content')) {
    return true;
  }

  const text = extractNodeText(node);

  if (text.length >= 12) {
    return true;
  }

  return Boolean(node.querySelector('pre, code, p, li, blockquote, h1, h2, h3, h4, h5, h6')) && text.length >= 4;
}

function collectMessageNodes(root) {
  const preferredSelectors = [
    'div.ds-message',
    'div.ds-markdown.ds-assistant-message-main-content',
    'div.ds-markdown.ds-user-message-main-content',
    'div.ds-markdown.ds-message-main-content',
    '[data-message-id]',
    '[data-message-author-role]',
    '[data-role="user"]',
    '[data-role="assistant"]',
    '[data-testid*="message"]'
  ];

  const preferredNodes = new Set();

  for (const selector of preferredSelectors) {
    root.querySelectorAll(selector).forEach((node) => preferredNodes.add(node));
  }

  const preferredBlocks = topLevelOnly(Array.from(preferredNodes).filter(isVisibleElement));

  if (preferredBlocks.length >= 2) {
    return sortDocumentOrder(preferredBlocks);
  }

  const candidateNodes = new Set();

  for (const selector of MESSAGE_SELECTORS) {
    root.querySelectorAll(selector).forEach((node) => candidateNodes.add(node));
  }

  let nodes = Array.from(candidateNodes).filter(isPotentialMessageBlock);
  nodes = topLevelOnly(nodes);

  if (nodes.length >= 2) {
    return sortDocumentOrder(nodes);
  }

  const directChildren = Array.from(root.children || []).filter(isPotentialMessageBlock);

  if (directChildren.length >= 2) {
    return sortDocumentOrder(topLevelOnly(directChildren));
  }

  const blockNodes = Array.from(root.querySelectorAll('div, section, article, li, p, blockquote')).filter(isPotentialMessageBlock);
  const fallback = topLevelOnly(blockNodes);

  if (fallback.length > 0) {
    return sortDocumentOrder(fallback);
  }

  return sortDocumentOrder(nodes);
}

function inferRole(node, index) {
  const descendantAssistantMarker = node.querySelector('.ds-assistant-message-main-content, [data-message-author-role="assistant"], [data-role="assistant"]');
  const descendantUserMarker = node.querySelector('.ds-user-message-main-content, [data-message-author-role="user"], [data-role="user"]');
  const hints = [
    node.getAttribute('data-message-author-role'),
    node.getAttribute('data-role'),
    node.getAttribute('aria-label'),
    node.getAttribute('data-testid'),
    node.className,
    node.parentElement?.className,
    node.closest('[data-message-author-role]')?.getAttribute('data-message-author-role'),
    node.closest('[data-role]')?.getAttribute('data-role'),
    node.closest('[aria-label]')?.getAttribute('aria-label'),
    node.closest('[class]')?.className
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (descendantAssistantMarker) {
    return 'assistant';
  }

  if (descendantUserMarker) {
    return 'user';
  }

  if (/(assistant|deepseek|ai|bot|model|回答|助手|回复)/.test(hints)) {
    return 'assistant';
  }

  if (/(user|you|me|question|prompt|提问|问题|我)/.test(hints)) {
    return 'user';
  }

  if (index === 0) {
    return 'user';
  }

  return index % 2 === 0 ? 'user' : 'assistant';
}

function snapshotConversation() {
  const root = findConversationRoot();
  const nodes = collectMessageNodes(root);
  const messages = nodes
    .map((node, index) => {
      const role = inferRole(node, index);
      const text = extractNodeText(node);

      return {
        index,
        role,
        text,
        fingerprint: buildMessageFingerprint(node, role, text),
        node
      };
    })
    .filter((message) => message.text.length > 0);

  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant') || null;

  return {
    root,
    messages,
    messageCount: messages.length,
    lastAssistant,
    lastAssistantNode: lastAssistant ? lastAssistant.node : null,
    lastAssistantIndex: lastAssistant ? lastAssistant.index : -1,
    lastAssistantSignature: lastAssistant ? normalizeForComparison(lastAssistant.text) : '',
    sessionName: getConversationSessionName()
  };
}

function ensureConversationSnapshot() {
  const snapshot = snapshotConversation();

  if (!snapshot.messages.length) {
    throw new Error('未找到可导出的 DeepSeek 对话内容。请确认已经进入聊天页并且页面中已有问答记录。');
  }

  return snapshot;
}

function createConversationAccumulator() {
  return {
    entries: new Map()
  };
}

function addSnapshotToAccumulator(accumulator, snapshot, scrollPosition) {
  const basePosition = Math.max(0, Number(scrollPosition) || 0);

  snapshot.messages.forEach((message, index) => {
    const fingerprint = message.fingerprint || `${message.role}|text|${normalizeForComparison(message.text).slice(0, 2400)}|${message.text.length}`;
    const sortKey = basePosition + index / 1000;
    const existing = accumulator.entries.get(fingerprint);

    if (!existing) {
      accumulator.entries.set(fingerprint, {
        ...message,
        fingerprint,
        sortKey,
        firstSeenIndex: index
      });
      return;
    }

    if (sortKey < existing.sortKey) {
      existing.sortKey = sortKey;
    }
  });
}

function getAccumulatedMessages(accumulator) {
  return Array.from(accumulator.entries.values()).sort((left, right) => {
    if (left.sortKey !== right.sortKey) {
      return left.sortKey - right.sortKey;
    }

    return left.firstSeenIndex - right.firstSeenIndex;
  });
}

function createConversationSnapshotFromMessages(messages, root) {
  const lastAssistant = [...messages].reverse().find((message) => message.role === 'assistant') || null;

  return {
    root,
    messages,
    messageCount: messages.length,
    lastAssistant,
    lastAssistantNode: lastAssistant ? lastAssistant.node : null,
    lastAssistantIndex: lastAssistant ? lastAssistant.index : -1,
    lastAssistantSignature: lastAssistant ? normalizeForComparison(lastAssistant.text) : '',
    sessionName: getConversationSessionName()
  };
}

function isDocumentScrollRoot(element) {
  return element === document.scrollingElement || element === document.documentElement || element === document.body;
}

function getElementScrollTop(element) {
  if (isDocumentScrollRoot(element)) {
    return window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0;
  }

  return element.scrollTop;
}

function getElementMaxScrollTop(element) {
  if (isDocumentScrollRoot(element)) {
    const scrollHeight = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight || document.body.clientHeight || 0;
    return Math.max(0, scrollHeight - viewportHeight);
  }

  return Math.max(0, element.scrollHeight - element.clientHeight);
}

function setElementScrollTop(element, top) {
  const nextTop = Math.max(0, Number(top) || 0);

  if (isDocumentScrollRoot(element)) {
    window.scrollTo(0, nextTop);
    if (document.documentElement) {
      document.documentElement.scrollTop = nextTop;
    }
    if (document.body) {
      document.body.scrollTop = nextTop;
    }
    return;
  }

  element.scrollTop = nextTop;
}

function getScrollStep(element) {
  const viewportHeight = isDocumentScrollRoot(element)
    ? window.innerHeight || document.documentElement.clientHeight || document.body.clientHeight || 800
    : element.clientHeight || window.innerHeight || 800;

  return Math.max(220, Math.floor(viewportHeight * 0.7));
}

function isScrollableElement(element) {
  if (!(element instanceof HTMLElement)) {
    return false;
  }

  const style = window.getComputedStyle(element);
  const overflowY = style.overflowY || style.overflow;
  const canScroll = /(auto|scroll|overlay)/.test(overflowY);
  const hasOverflow = element.scrollHeight - element.clientHeight > 120;

  return canScroll && hasOverflow && isVisibleElement(element);
}

function findConversationScrollRoot() {
  const rootCandidates = [findConversationRoot(), ...findConversationRoots()];

  for (const candidate of rootCandidates) {
    let current = candidate;

    while (current && current instanceof HTMLElement) {
      if (isScrollableElement(current)) {
        return current;
      }

      current = current.parentElement;
    }
  }

  const fallbackCandidates = Array.from(document.querySelectorAll('main, [role="main"], section, article, div')).filter(isScrollableElement);

  if (fallbackCandidates.length > 0) {
    return fallbackCandidates.sort((left, right) => {
      const leftScore = (left.scrollHeight - left.clientHeight) + countMessageSignals(left) * 100;
      const rightScore = (right.scrollHeight - right.clientHeight) + countMessageSignals(right) * 100;
      return rightScore - leftScore;
    })[0];
  }

  return document.scrollingElement || document.documentElement || document.body;
}

function scrollConversationToTop(element) {
  setElementScrollTop(element, 0);
}

function scrollConversationToBottom(element) {
  setElementScrollTop(element, getElementMaxScrollTop(element));
}

async function settleConversationAtTop(scrollRoot, accumulator) {
  let previousSignature = '';
  let stableRounds = 0;

  for (let attempt = 0; attempt < 12; attempt += 1) {
    scrollConversationToTop(scrollRoot);
    await sleep(attempt === 0 ? 450 : 300);

    const snapshot = snapshotConversation();
    addSnapshotToAccumulator(accumulator, snapshot, 0);

    const currentSignature = `${getElementScrollTop(scrollRoot)}|${getElementMaxScrollTop(scrollRoot)}|${accumulator.entries.size}`;

    if (currentSignature === previousSignature) {
      stableRounds += 1;
    } else {
      stableRounds = 0;
      previousSignature = currentSignature;
    }

    if (getElementScrollTop(scrollRoot) <= 1 && stableRounds >= 2) {
      break;
    }
  }
}

async function sweepConversationDown(scrollRoot, accumulator) {
  const step = getScrollStep(scrollRoot);
  let position = 0;
  let previousMaxScrollTop = -1;
  let stagnantRounds = 0;

  while (position <= getElementMaxScrollTop(scrollRoot) + 1 && stagnantRounds < 3) {
    setElementScrollTop(scrollRoot, position);
    await sleep(320);

    addSnapshotToAccumulator(accumulator, snapshotConversation(), position);

    const currentMaxScrollTop = getElementMaxScrollTop(scrollRoot);

    if (currentMaxScrollTop === previousMaxScrollTop && position >= currentMaxScrollTop - 1) {
      stagnantRounds += 1;
    } else {
      stagnantRounds = 0;
    }

    previousMaxScrollTop = currentMaxScrollTop;
    position += step;
  }

  const bottomScrollTop = getElementMaxScrollTop(scrollRoot);
  setElementScrollTop(scrollRoot, bottomScrollTop);
  await sleep(400);
  addSnapshotToAccumulator(accumulator, snapshotConversation(), bottomScrollTop);
}

async function collectConversationSnapshotWithScrollSweep() {
  const scrollRoot = findConversationScrollRoot();
  const originalScrollTop = getElementScrollTop(scrollRoot);
  const accumulator = createConversationAccumulator();

  try {
    addSnapshotToAccumulator(accumulator, snapshotConversation(), originalScrollTop);
    await settleConversationAtTop(scrollRoot, accumulator);
    await sweepConversationDown(scrollRoot, accumulator);
  } finally {
    setElementScrollTop(scrollRoot, originalScrollTop);
    await sleep(120);
  }

  const messages = getAccumulatedMessages(accumulator);

  if (!messages.length) {
    throw new Error('未找到可导出的 DeepSeek 对话内容。请确认已经进入聊天页并且页面中已有问答记录。');
  }

  return createConversationSnapshotFromMessages(messages, scrollRoot);
}

function buildTimestampStamp(date = new Date()) {
  const parts = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0')
  ];

  return `${parts[0]}-${parts[1]}-${parts[2]}_${parts[3]}-${parts[4]}-${parts[5]}`;
}

function buildFileNames() {
  return buildExportFileNames();
}

function buildRawTranscriptMarkdown(snapshot) {
  const lines = [];
  let userIndex = 0;
  let assistantIndex = 0;
  const sessionName = snapshot?.sessionName || getConversationSessionName();

  lines.push('# DeepSeek 会话原文');
  lines.push('');
  lines.push(`- Source URL: ${location.href}`);
  lines.push(`- Session Name: ${sessionName}`);
  lines.push(`- Page Title: ${document.title || 'DeepSeek Chat'}`);
  lines.push(`- Exported At: ${new Date().toLocaleString('zh-CN')}`);
  lines.push(`- Message Count: ${snapshot.messageCount}`);
  lines.push('');
  lines.push('## 对话');
  lines.push('');

  snapshot.messages.forEach((message, index) => {
    let label;

    if (message.role === 'user') {
      userIndex += 1;
      label = `用户 ${userIndex}`;
    } else if (message.role === 'assistant') {
      assistantIndex += 1;
      label = `DeepSeek ${assistantIndex}`;
    } else {
      label = `消息 ${index + 1}`;
    }

    lines.push(`### ${label}`);
    lines.push('');
    lines.push(extractMessageMarkdown(message));
    lines.push('');
  });

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

function buildPromptConversationText(messages) {
  return messages
    .map((message, index) => {
      const roleLabel = message.role === 'assistant' ? 'DeepSeek' : message.role === 'user' ? '用户' : '消息';
      const heading = `${index + 1}. ${roleLabel}`;
      return `${heading}\n${message.text}`;
    })
    .join('\n\n');
}

function buildTranscriptSummaryPrompt(promptPresetKey, transcriptMarkdown) {
  return globalThis.DeepSeekPromptPresets.buildPromptText(promptPresetKey, 'transcript', transcriptMarkdown);
}

function buildContextSummaryPrompt(promptPresetKey) {
  return globalThis.DeepSeekPromptPresets.buildPromptText(promptPresetKey, 'context');
}

function buildDeepSeekReplyMarkdown(reply, snapshot, options = {}) {
  const extraMetaLines = Array.isArray(options.extraMetaLines) ? options.extraMetaLines : [];
  const replyMarkdown = stripLeadingThoughtPrefix(extractReplyMarkdown(reply)) || normalizeLineBreaks(reply && typeof reply === 'object' ? reply.text : reply);
  const sessionName = snapshot?.sessionName || getConversationSessionName();

  return [
    `# ${options.title || 'DeepSeek 结构化重述'}`,
    '',
    `- Source URL: ${location.href}`,
    `- Session Name: ${sessionName}`,
    `- Page Title: ${document.title || 'DeepSeek Chat'}`,
    `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
    `- Source: ${options.sourceLabel || 'DeepSeek web reply'}`,
    `- Message Count: ${snapshot?.messageCount ?? 0}`,
    ...extraMetaLines,
    '',
    '## 重述结果',
    '',
    replyMarkdown,
    ''
  ].join('\n');
}

function buildLastReplyMarkdown(reply, snapshot) {
  const replyMarkdown = extractReplyMarkdown(reply);
  const sessionName = snapshot?.sessionName || getConversationSessionName();

  return [
    '# DeepSeek 最后一条回复',
    '',
    `- Source URL: ${location.href}`,
    `- Session Name: ${sessionName}`,
    `- Page Title: ${document.title || 'DeepSeek Chat'}`,
    `- Exported At: ${new Date().toLocaleString('zh-CN')}`,
    `- Message Count: ${snapshot?.messageCount ?? 0}`,
    '',
    '## 回复内容',
    '',
    replyMarkdown,
    ''
  ].join('\n');
}

function fillPromptIntoComposer(prompt) {
  const composer = findComposer();

  if (!composer) {
    throw new Error('未找到 DeepSeek 输入框，无法填充提示词');
  }

  if (!setComposerValue(composer, prompt)) {
    throw new Error('未能写入 DeepSeek 输入框');
  }

  return composer;
}

function findComposer() {
  const candidates = Array.from(document.querySelectorAll(COMPOSER_SELECTORS.join(','))).filter(isVisibleElement);

  if (!candidates.length) {
    return null;
  }

  return candidates
    .map((element) => {
      const rect = element.getBoundingClientRect();
      const label = [
        element.getAttribute('aria-label'),
        element.getAttribute('placeholder'),
        element.getAttribute('name'),
        element.id,
        element.className
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      let score = 0;

      if (rect.bottom > window.innerHeight * 0.5) {
        score += 5;
      }

      if (rect.top > window.innerHeight * 0.25) {
        score += 3;
      }

      if (rect.width > 300) {
        score += 2;
      }

      if (element.tagName === 'TEXTAREA') {
        score += 4;
      }

      if (element.isContentEditable) {
        score += 3;
      }

      if (/(message|send|chat|prompt|输入|提问|发送|对话)/.test(label)) {
        score += 10;
      }

      return { element, score };
    })
    .sort((left, right) => right.score - left.score)[0]?.element || null;
}

function setComposerValue(composer, value) {
  if (!composer) {
    return false;
  }

  if ('value' in composer) {
    const prototype = Object.getPrototypeOf(composer);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value') || Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');

    if (descriptor && typeof descriptor.set === 'function') {
      descriptor.set.call(composer, value);
    } else {
      composer.value = value;
    }

    composer.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    composer.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    return true;
  }

  if (composer.isContentEditable) {
    composer.focus();
    composer.textContent = value;
    composer.dispatchEvent(new InputEvent('input', { bubbles: true, cancelable: true, inputType: 'insertText', data: value }));
    return true;
  }

  return false;
}

function matchesSendHint(element) {
  const label = [
    element.getAttribute('aria-label'),
    element.getAttribute('title'),
    element.getAttribute('name'),
    element.textContent,
    element.className
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  return SEND_BUTTON_HINTS.some((pattern) => pattern.test(label));
}

function findSendButton(composer) {
  const roots = [];

  if (composer) {
    roots.push(composer.closest('form, section, div') || composer.parentElement || document.body);
  }

  roots.push(document.body);

  for (const root of roots) {
    const buttons = Array.from(root.querySelectorAll('button, [role="button"]')).filter(isVisibleElement);
    const match = buttons.find(matchesSendHint);

    if (match) {
      return match;
    }
  }

  return null;
}

function dispatchSendShortcut(composer) {
  if (!composer) {
    return false;
  }

  const form = composer.closest('form');

  if (form && typeof form.requestSubmit === 'function') {
    form.requestSubmit();
    return true;
  }

  composer.focus();

  const shortcut = { key: 'Enter', code: 'Enter', ctrlKey: false, metaKey: false, shiftKey: false };
  const down = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...shortcut });
  const up = new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...shortcut });

  composer.dispatchEvent(down);
  composer.dispatchEvent(up);

  return true;
}

function triggerPromptSend(prompt) {
  const composer = fillPromptIntoComposer(prompt);
  return { composer };
}

async function sendFilledPrompt(composer) {
  await sleep(150);

  const sendButton = findSendButton(composer);

  if (sendButton) {
    sendButton.click();
    return true;
  }

  return dispatchSendShortcut(composer);
}

function firstMeaningfulSentence(text) {
  const normalized = normalizeLineBreaks(text).replace(/\s+/g, ' ').trim();

  if (!normalized) {
    return '';
  }

  const sentence = normalized.split(/[。！？!?；;]/)[0].trim();
  const clipped = sentence || normalized;

  if (clipped.length > 160) {
    return `${clipped.slice(0, 160)}…`;
  }

  return clipped;
}

function uniqueList(values) {
  const seen = new Set();
  const items = [];

  for (const value of values) {
    const key = normalizeForComparison(value);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    items.push(value);
  }

  return items;
}

function bulletList(values) {
  if (!values.length) {
    return '- 无';
  }

  return values.map((value) => `- ${value}`).join('\n');
}

function buildFallbackStructuredMarkdown(snapshot, promptPresetKey = DEFAULT_PROMPT_PRESET_KEY) {
  const questions = [];
  const answers = [];

  snapshot.messages.forEach((message) => {
    const sentence = firstMeaningfulSentence(message.text);

    if (!sentence) {
      return;
    }

    if (message.role === 'user') {
      questions.push(sentence);
    } else if (message.role === 'assistant') {
      answers.push(sentence);
    }
  });

  const dedupedQuestions = uniqueList(questions);
  const dedupedAnswers = uniqueList(answers);

  if (promptPresetKey === 'knowledge') {
    return [
      '# 知识要点总结',
      '',
      `- Source URL: ${location.href}`,
      `- Page Title: ${document.title || 'DeepSeek Chat'}`,
      `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
      '- Source: 本地回退整理（未捕获 DeepSeek 结构化回复）',
      '',
      '## 结论先行',
      '',
      dedupedAnswers[0] ? `- ${dedupedAnswers[0]}` : '- 未能自动识别',
      '',
      '## 核心知识点',
      '',
      bulletList(dedupedAnswers.slice(0, 12)),
      '',
      '## 概念与定义',
      '',
      bulletList(dedupedQuestions.slice(0, 12)),
      '',
      '## 示例 / 代码 / 命令',
      '',
      '- 无',
      '',
      '## 注意事项',
      '',
      '- 以上内容是基于对话原文做的去重结构化整理。',
      '',
      '## 待补充',
      '',
      bulletList(dedupedQuestions.slice(0, 6))
    ].join('\n') + '\n';
  }

  if (promptPresetKey === 'troubleshooting') {
    return [
      '# 问题排查笔记',
      '',
      `- Source URL: ${location.href}`,
      `- Page Title: ${document.title || 'DeepSeek Chat'}`,
      `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
      '- Source: 本地回退整理（未捕获 DeepSeek 结构化回复）',
      '',
      '## 问题现象',
      '',
      dedupedQuestions[0] ? `- ${dedupedQuestions[0]}` : '- 未能自动识别',
      '',
      '## 环境与前提',
      '',
      '- 待从原文补充',
      '',
      '## 可能原因',
      '',
      bulletList(dedupedAnswers.slice(0, 6)),
      '',
      '## 排查步骤',
      '',
      bulletList(dedupedQuestions.slice(0, 8)),
      '',
      '## 验证结果',
      '',
      bulletList(dedupedAnswers.slice(0, 8)),
      '',
      '## 最终解决方案',
      '',
      dedupedAnswers[dedupedAnswers.length - 1] ? `- ${dedupedAnswers[dedupedAnswers.length - 1]}` : '- 未能自动识别',
      '',
      '## 后续预防',
      '',
      '- 以上内容是基于对话原文做的去重结构化整理。'
    ].join('\n') + '\n';
  }

  if (promptPresetKey === 'brainstorm') {
    return [
      '# Brainstorm 重述',
      '',
      `- Source URL: ${location.href}`,
      `- Page Title: ${document.title || 'DeepSeek Chat'}`,
      `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
      '- Source: 本地回退整理（未捕获 DeepSeek 结构化回复）',
      '',
      '## 目标',
      '',
      dedupedQuestions[0] ? `- ${dedupedQuestions[0]}` : '- 未能自动识别',
      '',
      '## 已有约束',
      '',
      bulletList(dedupedQuestions.slice(0, 6)),
      '',
      '## 候选方向',
      '',
      bulletList(dedupedAnswers.slice(0, 8)),
      '',
      '## 方案对比',
      '',
      '- 回退整理仅能提供粗略分类，建议以 DeepSeek 生成版本为准。',
      '',
      '## 潜在风险',
      '',
      '- 本地回退无法真正推断完整发散过程。',
      '',
      '## 下一轮实验',
      '',
      bulletList(dedupedQuestions.slice(0, 6))
    ].join('\n') + '\n';
  }

  if (promptPresetKey === 'todo') {
    return [
      '# 行动方案与 TODO 重述',
      '',
      `- Source URL: ${location.href}`,
      `- Page Title: ${document.title || 'DeepSeek Chat'}`,
      `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
      '- Source: 本地回退整理（未捕获 DeepSeek 结构化回复）',
      '',
      '## 目标',
      '',
      dedupedQuestions[0] ? `- ${dedupedQuestions[0]}` : '- 未能自动识别',
      '',
      '## 已确认事项',
      '',
      bulletList(dedupedAnswers.slice(0, 8)),
      '',
      '## 行动方案',
      '',
      bulletList(dedupedQuestions.slice(0, 8)),
      '',
      '## TODO项',
      '',
      bulletList(uniqueList([...dedupedQuestions.slice(0, 6), ...dedupedAnswers.slice(0, 6)])),
      '',
      '## 负责人 / 时间点',
      '',
      '- 待从原文补充',
      '',
      '## 依赖与风险',
      '',
      '- 以上内容是基于对话原文做的去重结构化整理。',
      '',
      '## 下一步',
      '',
      '- 请结合 DeepSeek 生成版本进一步确认优先级和截止时间。'
    ].join('\n') + '\n';
  }

  return [
    '# DeepSeek 结构化重述',
    '',
    `- Source URL: ${location.href}`,
    `- Session Name: ${snapshot?.sessionName || getConversationSessionName()}`,
    `- Page Title: ${document.title || 'DeepSeek Chat'}`,
    `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
    '- Source: 本地回退整理（未捕获 DeepSeek 结构化回复）',
    '',
    '## 会话目标',
    '',
    dedupedQuestions[0] ? `- ${dedupedQuestions[0]}` : '- 未能自动识别',
    '',
    '## 关键问题',
    '',
    bulletList(dedupedQuestions.slice(0, 12)),
    '',
    '## 关键结论',
    '',
    bulletList(dedupedAnswers.slice(0, 12)),
    '',
    '## 说明',
    '',
    '- 以上内容是基于对话原文做的去重结构化整理。',
    '- 如果你已经在 DeepSeek 页面完成了整理，可以用它生成的结果覆盖此文件。'
  ].join('\n') + '\n';
}

function buildDeepSeekStructuredMarkdown(replyText, snapshot) {
  return [
    '# DeepSeek 结构化重述',
    '',
    `- Source URL: ${location.href}`,
    `- Session Name: ${snapshot?.sessionName || getConversationSessionName()}`,
    `- Page Title: ${document.title || 'DeepSeek Chat'}`,
    `- Generated At: ${new Date().toLocaleString('zh-CN')}`,
    '- Source: DeepSeek web reply',
    `- Message Count: ${snapshot.messageCount}`,
    '',
    '## 重述结果',
    '',
    normalizeLineBreaks(replyText),
    ''
  ].join('\n');
}

async function waitForFreshAssistantReply(baseline, timeoutMs, options = {}) {
  const scrollRoot = options.scrollRoot || null;
  const disableScrollNudges = options.disableScrollNudges === true;
  const scrollNudgeIntervalMs = options.scrollNudgeIntervalMs || 5000;
  const stabilityWindowMs = options.stabilityWindowMs || 2500;
  const startedAt = Date.now();
  let lastMutationAt = 0;
  let lastAssistantSignature = '';
  let lastAssistantSignatureAt = 0;
  let freshAssistantDetectedAt = 0;
  let lastScrollNudgeAt = 0;
  const mutationTarget = scrollRoot instanceof HTMLElement ? scrollRoot : document.body;

  const observer = new MutationObserver(() => {
    lastMutationAt = Date.now();
  });

  try {
    observer.observe(mutationTarget, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true
    });
  } catch {
    // If the preferred target cannot be observed, fall back to polling only.
  }

  while (Date.now() - startedAt < timeoutMs) {
    if (!disableScrollNudges && scrollRoot && !freshAssistantDetectedAt && Date.now() - lastScrollNudgeAt >= scrollNudgeIntervalMs) {
      scrollConversationToBottom(scrollRoot);
      lastScrollNudgeAt = Date.now();
      await sleep(250);
    }

    const snapshot = snapshotConversation();
    const latestAssistant = [...snapshot.messages].reverse().find((message) => message.role === 'assistant' && message.text.length > 0) || null;

    if (latestAssistant) {
      const signature = normalizeForComparison(latestAssistant.text);
      const nodeChanged = Boolean(latestAssistant.node && baseline.lastAssistantNode && latestAssistant.node !== baseline.lastAssistantNode);
      const countIncreased = snapshot.messageCount > (baseline.messageCount || 0);
      const indexIncreased = latestAssistant.index > (baseline.lastAssistantIndex || -1);
      const signatureChanged = baseline.lastAssistantSignature
        ? signature !== baseline.lastAssistantSignature
        : countIncreased;

      const isFresh = nodeChanged || countIncreased || indexIncreased || signatureChanged;

      if (isFresh) {
        if (!freshAssistantDetectedAt) {
          freshAssistantDetectedAt = Date.now();
        }

        if (signature !== lastAssistantSignature) {
          lastAssistantSignature = signature;
          lastAssistantSignatureAt = Date.now();
        }

        const stableForMs = Date.now() - Math.max(freshAssistantDetectedAt, lastAssistantSignatureAt, lastMutationAt);

        if (stableForMs >= stabilityWindowMs) {
          observer.disconnect();
          return latestAssistant;
        }
      }
    }

    await sleep(1000);
  }

  observer.disconnect();
  throw new Error('等待 DeepSeek 回复超时。你可以手动让 DeepSeek 完成结构化整理后，再重试导出整理版。');
}

async function collectTranscript() {
  const snapshot = await collectConversationSnapshotWithScrollSweep();
  const transcriptMarkdown = buildRawTranscriptMarkdown(snapshot);
  const { rawFileName } = buildFileNames();

  return {
    rawFileName,
    transcriptMarkdown,
    messageCount: snapshot.messageCount
  };
}

async function collectLastReply() {
  const scrollRoot = findConversationScrollRoot();
  const originalScrollTop = getElementScrollTop(scrollRoot);

  try {
    scrollConversationToBottom(scrollRoot);
    await sleep(400);

    const snapshot = snapshotConversation();
    const lastAssistant = snapshot.lastAssistant;

    if (!lastAssistant) {
      throw new Error('未找到可导出的 AI 回复。请先让 DeepSeek 生成一条回复后再试。');
    }

    const { lastReplyFileName } = buildFileNames();

    return {
      lastReplyFileName,
      lastReplyMarkdown: buildLastReplyMarkdown(lastAssistant, snapshot),
      messageCount: snapshot.messageCount
    };
  } finally {
    setElementScrollTop(scrollRoot, originalScrollTop);
    await sleep(120);
  }
}

async function fillSummaryPrompt(message) {
  const promptPresetKey = getPromptPresetKey(message.promptPresetKey);
  const snapshot = await collectConversationSnapshotWithScrollSweep();
  const transcriptMarkdown = buildRawTranscriptMarkdown(snapshot);
  const prompt = buildTranscriptSummaryPrompt(promptPresetKey, transcriptMarkdown);
  const composer = fillPromptIntoComposer(prompt);

  if (message.sendPrompt === true) {
    await sendFilledPrompt(composer);
  }

  return {
    prompt,
    promptPresetKey,
    promptPresetLabel: getPromptPresetLabel(promptPresetKey),
    rawFileName: buildFileNames().rawFileName,
    transcriptMarkdown,
    promptFileName: `deepseek-summary-prompt-${buildTimestampStamp()}.md`
  };
}

async function fillContextSummaryPrompt(message) {
  const promptPresetKey = getPromptPresetKey(message.promptPresetKey);
  const prompt = buildContextSummaryPrompt(promptPresetKey);
  fillPromptIntoComposer(prompt);

  return {
    prompt,
    promptPresetKey,
    promptPresetLabel: getPromptPresetLabel(promptPresetKey)
  };
}

async function autoExport(message) {
  const promptPresetKey = getPromptPresetKey(message.promptPresetKey);
  const snapshot = await collectConversationSnapshotWithScrollSweep();
  const transcriptMarkdown = buildRawTranscriptMarkdown(snapshot);
  const prompt = buildTranscriptSummaryPrompt(promptPresetKey, transcriptMarkdown);
  const { composer } = triggerPromptSend(prompt);
  const baseline = snapshotConversation();
  const scrollRoot = snapshot.root || findConversationScrollRoot();

  await sendFilledPrompt(composer);

  let summaryMarkdown;
  let usedDeepSeek = true;
  let replyText = '';

  try {
    const reply = await waitForFreshAssistantReply(baseline, message.waitTimeoutMs || 240000, { scrollRoot, disableScrollNudges: true });
    replyText = reply.text;
    summaryMarkdown = buildDeepSeekReplyMarkdown(reply, snapshot, {
      title: 'DeepSeek 结构化重述',
      sourceLabel: 'DeepSeek web reply',
      extraMetaLines: [`- Prompt Preset: ${getPromptPresetLabel(promptPresetKey)}`]
    });
  } catch (error) {
    usedDeepSeek = false;
    summaryMarkdown = buildFallbackStructuredMarkdown(snapshot, promptPresetKey);
  }

  const fileNames = buildFileNames();

  return {
    transcriptMarkdown,
    summaryMarkdown,
    prompt,
    rawFileName: fileNames.rawFileName,
    summaryFileName: fileNames.summaryFileName,
    usedDeepSeek,
    replyText
  };
}

async function contextSummaryExport(message) {
  const promptPresetKey = getPromptPresetKey(message.promptPresetKey);
  const baseline = snapshotConversation();
  const scrollRoot = findConversationScrollRoot();
  const prompt = buildContextSummaryPrompt(promptPresetKey);
  const composer = fillPromptIntoComposer(prompt);

  await sendFilledPrompt(composer);

  const reply = await waitForFreshAssistantReply(baseline, message.waitTimeoutMs || 240000, { scrollRoot, disableScrollNudges: true });
  const fileNames = buildFileNames();

  return {
    prompt,
    promptPresetKey,
    promptPresetLabel: getPromptPresetLabel(promptPresetKey),
    summaryMarkdown: buildDeepSeekReplyMarkdown(reply, baseline, {
      title: 'DeepSeek 结构化重述',
      sourceLabel: 'DeepSeek web reply（仅提示词）',
      extraMetaLines: [
        '- Mode: prompt-only',
        `- Prompt Preset: ${getPromptPresetLabel(promptPresetKey)}`
      ]
    }),
    summaryFileName: fileNames.contextSummaryFileName,
    usedDeepSeek: true,
    replyText: reply.text
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  const handlers = {
    'deepseek:collect-transcript': () => collectTranscript(),
    'deepseek:collect-last-reply': () => collectLastReply(),
    'deepseek:fill-summary-prompt': () => fillSummaryPrompt(message),
    'deepseek:fill-context-summary-prompt': () => fillContextSummaryPrompt(message),
    'deepseek:auto-export': () => autoExport(message),
    'deepseek:context-summary-export': () => contextSummaryExport(message)
  };

  const handler = handlers[message.type];

  if (!handler) {
    return false;
  }

  handler()
    .then((result) => {
      sendResponse({ ok: true, ...result });
    })
    .catch((error) => {
      sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) });
    });

  return true;
});