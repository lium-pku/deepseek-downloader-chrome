function ensureMarkdownFilename(filename) {
  const value = String(filename || '').trim();

  if (!value) {
    return 'deepseek-export.md';
  }

  return value.toLowerCase().endsWith('.md') ? value : `${value}.md`;
}

const OFFSCREEN_DOCUMENT_URL = chrome.runtime.getURL('offscreen.html');

async function ensureOffscreenDocument() {
  if (chrome.offscreen?.hasDocument) {
    const hasDocument = await chrome.offscreen.hasDocument();

    if (hasDocument) {
      return;
    }
  }

  await chrome.offscreen.createDocument({
    url: OFFSCREEN_DOCUMENT_URL,
    reasons: ['CLIPBOARD'],
    justification: 'Copy exported markdown to the clipboard so Obsidian can create a note from it'
  });
}

function sendMessageToRuntime(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(response || null);
    });
  });
}

function buildObsidianNewNoteUri(noteName) {
  return `obsidian://new?name=${encodeURIComponent(noteName)}&clipboard=true`;
}

async function copyMarkdownToClipboard(content) {
  await ensureOffscreenDocument();

  const response = await sendMessageToRuntime({
    type: 'deepseek:clipboard-write',
    text: String(content || '')
  });

  if (!response) {
    throw new Error('剪贴板服务没有返回结果');
  }

  if (response.ok === false) {
    throw new Error(response.error || '无法写入剪贴板');
  }
}

function openObsidianUri(url) {
  return new Promise((resolve, reject) => {
    chrome.tabs.create({ url, active: false }, (tab) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(tab);
    });
  });
}

async function importMarkdownToObsidian(fileName, content) {
  const noteName = ensureMarkdownFilename(fileName).replace(/\.md$/i, '');

  await copyMarkdownToClipboard(content);
  await openObsidianUri(buildObsidianNewNoteUri(noteName));

  return { noteName };
}

async function importMarkdownItemsToObsidian(destination, items) {
  if (destination !== 'obsidian' && destination !== 'both') {
    return [];
  }

  const importedItems = [];

  for (const item of items) {
    importedItems.push(await importMarkdownToObsidian(item.fileName, item.content));
  }

  return importedItems;
}

function getDeliveryDestination(message) {
  if (message.destination === 'obsidian' || message.destination === 'both') {
    return message.destination;
  }

  return 'download';
}

function encodeMarkdownForDownload(content) {
  const text = `\ufeff${String(content || '')}`;
  return `data:text/markdown;charset=utf-8,${encodeURIComponent(text)}`;
}

function downloadMarkdown(message) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      {
        url: encodeMarkdownForDownload(message.content),
        filename: ensureMarkdownFilename(message.filename),
        saveAs: message.saveAs === true,
        conflictAction: 'uniquify'
      },
      (downloadId) => {
        const error = chrome.runtime.lastError;

        if (error) {
          reject(new Error(error.message));
          return;
        }

        resolve({ downloadId });
      }
    );
  });
}

function getActiveTab() {
  return new Promise((resolve, reject) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(tabs[0] || null);
    });
  });
}

function isDeepSeekUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'chat.deepseek.com';
  } catch {
    return false;
  }
}

async function getActiveDeepSeekTab() {
  const tab = await getActiveTab();

  if (!tab) {
    throw new Error('未找到活动标签页，请先打开 DeepSeek 会话页');
  }

  if (!tab.url || !isDeepSeekUrl(tab.url)) {
    throw new Error('当前活动标签页不是 DeepSeek 会话页');
  }

  return tab;
}

function sendMessageToTab(tabId, message) {
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      resolve(response || null);
    });
  });
}

async function forwardToActiveDeepSeekTab(message) {
  const tab = await getActiveDeepSeekTab();
  const response = await sendMessageToTab(tab.id, message);

  if (!response) {
    throw new Error('DeepSeek 页面没有返回结果，可能尚未加载完成');
  }

  if (response.ok === false) {
    throw new Error(response.error || 'DeepSeek 页面处理失败');
  }

  return response;
}

async function handleExportRaw(message) {
  const response = await forwardToActiveDeepSeekTab({
    type: 'deepseek:collect-transcript',
    promptPresetKey: message.promptPresetKey
  });

  const destination = getDeliveryDestination(message);

  if (destination === 'obsidian') {
    return {
      ...response,
      destination,
      downloaded: 'none'
    };
  }

  const downloadResult = await downloadMarkdown({
    filename: response.rawFileName,
    content: response.transcriptMarkdown,
    saveAs: message.saveAs === true
  });

  return {
    ...response,
    destination,
    rawDownloadId: downloadResult.downloadId,
    downloaded: 'raw'
  };
}

async function handleExportLastReply(message) {
  const response = await forwardToActiveDeepSeekTab({
    type: 'deepseek:collect-last-reply'
  });

  const destination = getDeliveryDestination(message);

  if (destination === 'obsidian') {
    return {
      ...response,
      destination,
      downloaded: 'none'
    };
  }

  const downloadResult = await downloadMarkdown({
    filename: response.lastReplyFileName,
    content: response.lastReplyMarkdown,
    saveAs: message.saveAs === true
  });

  return {
    ...response,
    destination,
    lastReplyDownloadId: downloadResult.downloadId,
    downloaded: 'last-reply'
  };
}

async function handleFillSummaryPrompt(message) {
  return forwardToActiveDeepSeekTab({
    type: 'deepseek:fill-summary-prompt',
    promptPresetKey: message.promptPresetKey,
    sendPrompt: message.sendPrompt === true
  });
}

async function handleFillContextSummaryPrompt(message) {
  return forwardToActiveDeepSeekTab({
    type: 'deepseek:fill-context-summary-prompt',
    promptPresetKey: message.promptPresetKey
  });
}

async function handleAutoExport(message) {
  const response = await forwardToActiveDeepSeekTab({
    type: 'deepseek:auto-export',
    promptPresetKey: message.promptPresetKey,
    waitTimeoutMs: message.waitTimeoutMs,
    sendPrompt: true
  });

  const destination = getDeliveryDestination(message);

  if (destination === 'obsidian') {
    return {
      ...response,
      destination,
      downloaded: 'none'
    };
  }

  const rawDownload = await downloadMarkdown({
    filename: response.rawFileName,
    content: response.transcriptMarkdown,
    saveAs: message.saveAs === true
  });

  const summaryDownload = await downloadMarkdown({
    filename: response.summaryFileName,
    content: response.summaryMarkdown,
    saveAs: message.saveAs === true
  });

  return {
    ...response,
    destination,
    rawDownloadId: rawDownload.downloadId,
    summaryDownloadId: summaryDownload.downloadId,
    downloaded: 'raw+summary'
  };
}

async function handleContextSummaryExport(message) {
  const response = await forwardToActiveDeepSeekTab({
    type: 'deepseek:context-summary-export',
    promptPresetKey: message.promptPresetKey,
    waitTimeoutMs: message.waitTimeoutMs,
    sendPrompt: true
  });

  const destination = getDeliveryDestination(message);

  if (destination === 'obsidian') {
    return {
      ...response,
      destination,
      downloaded: 'none'
    };
  }

  const summaryDownload = await downloadMarkdown({
    filename: response.summaryFileName,
    content: response.summaryMarkdown,
    saveAs: message.saveAs === true
  });

  return {
    ...response,
    destination,
    summaryDownloadId: summaryDownload.downloadId,
    downloaded: 'summary'
  };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') {
    return false;
  }

  const handlers = {
    'deepseek:download-markdown': () => downloadMarkdown(message),
    'deepseek:export-raw': () => handleExportRaw(message),
    'deepseek:export-last-reply': () => handleExportLastReply(message),
    'deepseek:fill-summary-prompt': () => handleFillSummaryPrompt(message),
    'deepseek:fill-context-summary-prompt': () => handleFillContextSummaryPrompt(message),
    'deepseek:auto-export': () => handleAutoExport(message),
    'deepseek:context-summary-export': () => handleContextSummaryExport(message)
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