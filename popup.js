const DEFAULT_PROMPT_PRESET_KEY = DeepSeekPromptPresets.defaultKey || 'default';
const PROMPT_PRESET_STORAGE_KEY = 'summaryPromptPresetKey';
const DEFAULT_EXPORT_DESTINATION = 'download';
const EXPORT_DESTINATION_STORAGE_KEY = 'summaryExportDestination';

function getPromptPresetOptions() {
  return DeepSeekPromptPresets.getPromptPresetOptions();
}

function getStoredPromptPresetKey() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ [PROMPT_PRESET_STORAGE_KEY]: DEFAULT_PROMPT_PRESET_KEY }, (items) => {
      resolve(items[PROMPT_PRESET_STORAGE_KEY] || DEFAULT_PROMPT_PRESET_KEY);
    });
  });
}

function setStoredPromptPresetKey(value) {
  return new Promise((resolve) => {
    chrome.storage.sync.set({ [PROMPT_PRESET_STORAGE_KEY]: value }, () => resolve());
  });
}

function getPromptPresetLabel(promptPresetKey) {
  const preset = DeepSeekPromptPresets.getPromptPreset(promptPresetKey);
  return preset.label;
}

function getPromptPresetDescription(promptPresetKey) {
  const preset = DeepSeekPromptPresets.getPromptPreset(promptPresetKey);
  return preset.description;
}

function getExportDestinationOptions() {
  return [
    {
      key: 'download',
      label: '本地下载',
      description: '只保存到浏览器下载目录。'
    },
    {
      key: 'obsidian',
      label: '导入 Obsidian',
      description: '先复制到剪贴板，再用 obsidian://new 创建笔记。'
    },
    {
      key: 'both',
      label: '下载并导入 Obsidian',
      description: '同时保留本地文件，并在 Obsidian 中创建笔记。'
    }
  ];
}

function getStoredExportDestination() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ [EXPORT_DESTINATION_STORAGE_KEY]: DEFAULT_EXPORT_DESTINATION }, (items) => {
      resolve(items[EXPORT_DESTINATION_STORAGE_KEY] || DEFAULT_EXPORT_DESTINATION);
    });
  });
}

function setStoredExportDestination(value) {
  return new Promise((resolve) => {
    chrome.storage.sync.set({ [EXPORT_DESTINATION_STORAGE_KEY]: value }, () => resolve());
  });
}

function populateExportDestinationSelect(selectElement, selectedKey) {
  const options = getExportDestinationOptions();

  selectElement.innerHTML = '';

  options.forEach((optionConfig) => {
    const option = document.createElement('option');
    option.value = optionConfig.key;
    option.textContent = optionConfig.label;
    option.title = optionConfig.description;
    selectElement.appendChild(option);
  });

  const validKeys = new Set(options.map((optionConfig) => optionConfig.key));
  selectElement.value = validKeys.has(selectedKey) ? selectedKey : DEFAULT_EXPORT_DESTINATION;
}

function getExportDestinationDescription(exportDestinationKey) {
  const option = getExportDestinationOptions().find((item) => item.key === exportDestinationKey) || getExportDestinationOptions()[0];

  if (option.key === 'obsidian') {
    return `${option.description} Obsidian 会用当前或最后聚焦的 vault 创建笔记，适合直接把文档送进本机 Obsidian。`;
  }

  if (option.key === 'both') {
    return `${option.description} 对于双文件导出，会分别创建原文和整理结果两条笔记。`;
  }

  return option.description;
}

function updateExportDestinationDescription(descriptionElement, exportDestinationKey) {
  descriptionElement.textContent = getExportDestinationDescription(exportDestinationKey);
}

function stripMarkdownExtension(filename) {
  return String(filename || '').replace(/\.md$/i, '');
}

function encodeObsidianUriComponent(value) {
  return encodeURIComponent(String(value || ''));
}

function buildObsidianNewNoteUri(noteName) {
  return `obsidian://new?name=${encodeObsidianUriComponent(noteName)}&clipboard=true`;
}

function buildObsidianContentUri(noteName, markdown) {
  return `obsidian://new?name=${encodeObsidianUriComponent(noteName)}&content=${encodeObsidianUriComponent(markdown)}`;
}

async function writeTextToClipboard(text) {
  const value = String(text || '');

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', 'true');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();

  const copied = document.execCommand('copy');
  document.body.removeChild(textarea);

  if (!copied) {
    throw new Error('无法复制 Markdown 到剪贴板');
  }
}

function openUrl(url) {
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

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function importMarkdownToObsidian(fileName, markdown) {
  const noteName = stripMarkdownExtension(fileName);
  const content = String(markdown || '');

  try {
    await writeTextToClipboard(content);
    await openUrl(buildObsidianNewNoteUri(noteName));
    await sleep(800);
    return { noteName, method: 'clipboard' };
  } catch (error) {
    if (content.length > 8000) {
      throw new Error(`导入 Obsidian 失败：${error instanceof Error ? error.message : String(error)}。当前文档太长，请重试或改为本地下载。`);
    }

    await openUrl(buildObsidianContentUri(noteName, content));
    await sleep(300);
    return { noteName, method: 'content' };
  }
}

async function importMarkdownItemsToObsidian(exportDestination, items) {
  if (exportDestination !== 'obsidian' && exportDestination !== 'both') {
    return [];
  }

  const importedItems = [];

  for (const item of items) {
    importedItems.push(await importMarkdownToObsidian(item.fileName, item.content));
  }

  return importedItems;
}

function populatePromptPresetSelect(selectElement, selectedKey) {
  const options = getPromptPresetOptions();

  selectElement.innerHTML = '';

  options.forEach((preset) => {
    const option = document.createElement('option');
    option.value = preset.key;
    option.textContent = preset.label;
    option.title = preset.description;
    selectElement.appendChild(option);
  });

  const validKeys = new Set(options.map((preset) => preset.key));
  selectElement.value = validKeys.has(selectedKey) ? selectedKey : DEFAULT_PROMPT_PRESET_KEY;
}

function updatePromptPresetDescription(descriptionElement, promptPresetKey) {
  descriptionElement.textContent = `${getPromptPresetDescription(promptPresetKey)} 这套模板会同时用于“填充AI提示词(含原文)”和“填充AI提示词(不含原文)”。`;
}

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response) => {
      const error = chrome.runtime.lastError;

      if (error) {
        reject(new Error(error.message));
        return;
      }

      if (!response) {
        reject(new Error('后台没有返回结果'));
        return;
      }

      if (response.ok === false) {
        reject(new Error(response.error || '操作失败'));
        return;
      }

      resolve(response);
    });
  });
}

function setStatus(statusElement, text, tone = '') {
  statusElement.textContent = text;
  statusElement.dataset.tone = tone;
}

function setBusy(buttons, isBusy) {
  buttons.forEach((button) => {
    button.disabled = isBusy;
  });
}

async function runAction(statusElement, buttons, action) {
  setBusy(buttons, true);
  setStatus(statusElement, '正在处理 DeepSeek 会话，请稍候...');

  try {
    const result = await action();
    setStatus(statusElement, result.message || '已完成。', 'success');
    return result;
  } catch (error) {
    setStatus(statusElement, error instanceof Error ? error.message : String(error), 'error');
    throw error;
  } finally {
    setBusy(buttons, false);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const promptPresetSelect = document.getElementById('promptPreset');
  const presetDescriptionElement = document.getElementById('presetDescription');
  const exportDestinationSelect = document.getElementById('exportDestination');
  const exportDestinationDescriptionElement = document.getElementById('exportDestinationDescription');
  const statusElement = document.getElementById('status');
  const exportRawButton = document.getElementById('exportRaw');
  const exportLastReplyButton = document.getElementById('exportLastReply');
  const fillPromptButton = document.getElementById('fillPrompt');
  const fillContextPromptButton = document.getElementById('fillContextPrompt');
  const autoExportButton = document.getElementById('autoExport');
  const contextExportButton = document.getElementById('contextExport');
  const actionButtons = [exportRawButton, exportLastReplyButton, fillPromptButton, fillContextPromptButton, autoExportButton, contextExportButton];

  const storedPromptPresetKey = await getStoredPromptPresetKey();
  const storedExportDestination = await getStoredExportDestination();
  populatePromptPresetSelect(promptPresetSelect, storedPromptPresetKey);
  populateExportDestinationSelect(exportDestinationSelect, storedExportDestination);
  updatePromptPresetDescription(presetDescriptionElement, promptPresetSelect.value);
  updateExportDestinationDescription(exportDestinationDescriptionElement, exportDestinationSelect.value);

  promptPresetSelect.addEventListener('change', () => {
    const promptPresetKey = promptPresetSelect.value;
    setStoredPromptPresetKey(promptPresetKey);
    updatePromptPresetDescription(presetDescriptionElement, promptPresetKey);
  });

  exportDestinationSelect.addEventListener('change', () => {
    const exportDestinationKey = exportDestinationSelect.value;
    setStoredExportDestination(exportDestinationKey);
    updateExportDestinationDescription(exportDestinationDescriptionElement, exportDestinationKey);
  });

  setStatus(statusElement, '已就绪。选择提示词模板和导出目标后再执行导出。');

  exportRawButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const exportDestinationKey = exportDestinationSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:export-raw',
        promptPresetKey: promptPresetSelect.value,
        saveAs: false,
        destination: exportDestinationKey
      });

      await importMarkdownItemsToObsidian(exportDestinationKey, [
        {
          fileName: response.rawFileName,
          content: response.transcriptMarkdown
        }
      ]);

      if (exportDestinationKey === 'obsidian' || exportDestinationKey === 'both') {
        const deliveryLabel = exportDestinationKey === 'both' ? '已下载并导入 Obsidian' : '已导入 Obsidian';

        return {
          message: `原文：${response.rawFileName}（${deliveryLabel}）`
        };
      }

      return {
        message: `原文已导出：${response.rawFileName}`
      };
    });
  });

  exportLastReplyButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const exportDestinationKey = exportDestinationSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:export-last-reply',
        saveAs: false,
        destination: exportDestinationKey
      });

      await importMarkdownItemsToObsidian(exportDestinationKey, [
        {
          fileName: response.lastReplyFileName,
          content: response.lastReplyMarkdown
        }
      ]);

      if (exportDestinationKey === 'obsidian' || exportDestinationKey === 'both') {
        const deliveryLabel = exportDestinationKey === 'both' ? '已下载并导入 Obsidian' : '已导入 Obsidian';

        return {
          message: `最后一条回复：${response.lastReplyFileName}（${deliveryLabel}）`
        };
      }

      return {
        message: `最后一条回复已导出：${response.lastReplyFileName}`
      };
    });
  });

  fillPromptButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const promptPresetKey = promptPresetSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:fill-summary-prompt',
        promptPresetKey,
        sendPrompt: false
      });

      return {
        message: response.prompt
          ? `已填入「${getPromptPresetLabel(promptPresetKey)}」AI提示词(含原文)。你可以在 DeepSeek 页面手动发送，然后再导出整理版。`
          : 'AI提示词(含原文)已填入输入框。'
      };
    });
  });

  fillContextPromptButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const promptPresetKey = promptPresetSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:fill-context-summary-prompt',
        promptPresetKey
      });

      return {
        message: response.prompt
          ? `已填入「${getPromptPresetLabel(promptPresetKey)}」AI提示词(不含原文)。你可以直接在 DeepSeek 页面发送。`
          : 'AI提示词(不含原文)已填入输入框。'
      };
    });
  });

  autoExportButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const exportDestinationKey = exportDestinationSelect.value;
      const promptPresetKey = promptPresetSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:auto-export',
        promptPresetKey,
        waitTimeoutMs: 300000,
        saveAs: false,
        destination: exportDestinationKey
      });

      await importMarkdownItemsToObsidian(exportDestinationKey, [
        {
          fileName: response.rawFileName,
          content: response.transcriptMarkdown
        },
        {
          fileName: response.summaryFileName,
          content: response.summaryMarkdown
        }
      ]);

      const modeLabel = response.usedDeepSeek ? 'DeepSeek 结构化回复' : '本地回退整理';

      if (exportDestinationKey === 'obsidian' || exportDestinationKey === 'both') {
        const deliveryLabel = exportDestinationKey === 'both' ? '已下载并导入 Obsidian' : '已导入 Obsidian';

        return {
          message: `原文粘贴AI重述：${response.rawFileName} 和 ${response.summaryFileName}（${deliveryLabel}，${modeLabel}）。`
        };
      }

      return {
        message: `原文粘贴AI重述并导出两份MD：${response.rawFileName} 和 ${response.summaryFileName}（${modeLabel}）。`
      };
    });
  });

  contextExportButton.addEventListener('click', async () => {
    await runAction(statusElement, actionButtons, async () => {
      const exportDestinationKey = exportDestinationSelect.value;
      const promptPresetKey = promptPresetSelect.value;
      const response = await sendRuntimeMessage({
        type: 'deepseek:context-summary-export',
        promptPresetKey,
        waitTimeoutMs: 300000,
        saveAs: false,
        destination: exportDestinationKey
      });

      await importMarkdownItemsToObsidian(exportDestinationKey, [
        {
          fileName: response.summaryFileName,
          content: response.summaryMarkdown
        }
      ]);

      if (exportDestinationKey === 'obsidian' || exportDestinationKey === 'both') {
        const deliveryLabel = exportDestinationKey === 'both' ? '已下载并导入 Obsidian' : '已导入 Obsidian';

        return {
          message: `AI重述：${response.summaryFileName}（${deliveryLabel}）。`
        };
      }

      return {
        message: `AI重述并导出MD：${response.summaryFileName}。`
      };
    });
  });
});