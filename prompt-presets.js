(function (global) {
  function normalizeLineBreaks(value) {
    return String(value || '')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function formatNumberedRules(rules) {
    return rules.map((rule, index) => `${index + 1}. ${rule}`).join('\n');
  }

  function formatStructureLines(structure) {
    return structure.map((line) => `  - ${line}`).join('\n');
  }

  function buildPromptBase(config) {
    return [
      normalizeLineBreaks(config.intro),
      '',
      '要求：',
      formatNumberedRules(config.rules),
      '',
      '使用以下结构输出：',
      formatStructureLines(config.structure),
      '',
      normalizeLineBreaks(config.sourceNote)
    ].join('\n').trim();
  }

  function createPreset(config) {
    return {
      label: config.label,
      description: config.description,
      transcriptPrompt: buildPromptBase({
        intro: config.transcriptIntro,
        rules: config.rules,
        structure: config.structure,
        sourceNote: config.transcriptSourceNote
      }),
      contextPrompt: buildPromptBase({
        intro: config.contextIntro,
        rules: config.rules,
        structure: config.structure,
        sourceNote: config.contextSourceNote
      })
    };
  }

  const PRESETS = {
    default: createPreset({
      label: '现有的提示词（默认）',
      description: '通用重述，强调去重、保留结论和步骤。',
      transcriptIntro: '你是一个信息整理助手。\n\n请严格基于下面的对话记录，先去重、合并同义表达，再输出一份结构化 Markdown 重述。',
      contextIntro: '你是一个信息整理助手。\n\n请严格基于当前会话的全部上下文，先去重、合并同义表达，再输出一份结构化 Markdown 重述。',
      transcriptSourceNote: '下面是完整对话原文。请只基于原文整理，不要引入外部信息：',
      contextSourceNote: '你已经能看到完整会话上下文。请直接整理，不要要求我再次粘贴原文：',
      rules: [
        '不要遗漏早期对话中的关键信息。',
        '保留问题、约束、结论、步骤、代码、命令、链接、数字和专有名词。',
        '如果多轮问答讨论的是同一主题，请合并成同一小节，不要逐句重复。',
        '只输出 Markdown，不要解释你的处理过程，不要补充原文里没有的新信息。'
      ],
      structure: [
        '# DeepSeek 结构化重述',
        '## 一句话结论',
        '## 背景与目标',
        '## 关键问题',
        '## 关键讨论与推理',
        '## 最终结论',
        '## 可执行步骤',
        '## 待确认事项'
      ]
    }),
    knowledge: createPreset({
      label: '适合知识要点总结的',
      description: '适合沉淀概念、结论、注意事项和可复用知识。',
      transcriptIntro: '你是一个知识整理助手。\n\n请把下面的对话整理成适合复盘与长期保存的知识要点笔记。',
      contextIntro: '你是一个知识整理助手。\n\n请把当前会话的全部上下文整理成适合复盘与长期保存的知识要点笔记。',
      transcriptSourceNote: '下面是完整对话原文。请只基于原文整理，不要引入外部信息：',
      contextSourceNote: '你已经能看到完整会话上下文。请直接整理，不要要求我再次粘贴原文：',
      rules: [
        '聚焦概念、结论、方法、经验和注意事项。',
        '合并重复观点，保留有价值的原始表述。',
        '如果例子、代码、命令或链接出现过，请单独摘出并保留。',
        '只输出 Markdown，不要解释过程，不要补充原文里没有的新信息。'
      ],
      structure: [
        '# 知识要点总结',
        '## 结论先行',
        '## 核心知识点',
        '## 概念与定义',
        '## 示例 / 代码 / 命令',
        '## 注意事项',
        '## 待补充'
      ]
    }),
    troubleshooting: createPreset({
      label: '适合按步骤解决问题的',
      description: '适合排障、复现、验证和记录最终修复方案。',
      transcriptIntro: '你是一个排障助手。\n\n请把下面的对话整理成适合 troubleshooting 的 Markdown 笔记。',
      contextIntro: '你是一个排障助手。\n\n请把当前会话的全部上下文整理成适合 troubleshooting 的 Markdown 笔记。',
      transcriptSourceNote: '下面是完整对话原文。请只基于原文整理，不要引入外部信息：',
      contextSourceNote: '你已经能看到完整会话上下文。请直接整理，不要要求我再次粘贴原文：',
      rules: [
        '先写问题现象，再写可能原因，再写排查步骤和验证结果。',
        '如果对话中已经出现解决方案，请明确标注最终有效方案。',
        '保留环境、前提、错误信息、命令和关键验证结果。',
        '只输出 Markdown，不要解释过程，不要补充原文里没有的新信息。'
      ],
      structure: [
        '# 问题排查笔记',
        '## 问题现象',
        '## 环境与前提',
        '## 可能原因',
        '## 排查步骤',
        '## 验证结果',
        '## 最终解决方案',
        '## 后续预防'
      ]
    }),
    todo: createPreset({
      label: '适合讨论行动方案、TODO项的',
      description: '适合整理行动计划、待办事项、负责人、时间点和依赖关系。',
      transcriptIntro: '你是一个行动方案整理助手。\n\n请把下面的对话整理成适合行动计划和 TODO 跟踪的 Markdown 笔记。',
      contextIntro: '你是一个行动方案整理助手。\n\n请把当前会话的全部上下文整理成适合行动计划和 TODO 跟踪的 Markdown 笔记。',
      transcriptSourceNote: '下面是完整对话原文。请只基于原文整理，不要引入外部信息：',
      contextSourceNote: '你已经能看到完整会话上下文。请直接整理，不要要求我再次粘贴原文：',
      rules: [
        '优先提炼行动方案、待办事项、负责人、时间点和交付物。',
        '合并重复 TODO，保留讨论中的约束、依赖和决策背景。',
        '如果对话里有多个候选方案，请标出推荐方案和原因。',
        '只输出 Markdown，不要解释过程，不要补充原文里没有的新信息。'
      ],
      structure: [
        '# 行动方案与 TODO 重述',
        '## 目标',
        '## 已确认事项',
        '## 行动方案',
        '## TODO项',
        '## 负责人 / 时间点',
        '## 依赖与风险',
        '## 下一步'
      ]
    }),
    brainstorm: createPreset({
      label: '适合 brain storm 的',
      description: '适合发散思考、方案比较和下一轮实验。',
      transcriptIntro: '你是一个发散式 brainstorming 助手。\n\n请把下面的对话整理成适合头脑风暴的 Markdown 笔记。',
      contextIntro: '你是一个发散式 brainstorming 助手。\n\n请把当前会话的全部上下文整理成适合头脑风暴的 Markdown 笔记。',
      transcriptSourceNote: '下面是完整对话原文。请只基于原文整理，不要引入外部信息：',
      contextSourceNote: '你已经能看到完整会话上下文。请直接整理，不要要求我再次粘贴原文：',
      rules: [
        '保留所有想法、方向和备选方案。',
        '合并重复点，避免赘述。',
        '为每个方向补充潜在优点、风险与适用场景。',
        '只输出 Markdown，不要解释过程，不要补充原文里没有的新信息。'
      ],
      structure: [
        '# Brainstorm 重述',
        '## 目标',
        '## 已有约束',
        '## 候选方向',
        '## 方案对比',
        '## 潜在风险',
        '## 下一轮实验'
      ]
    })
  };

  function getPromptPreset(key) {
    return PRESETS[key] || PRESETS.default;
  }

  function getPromptPresetOptions() {
    return Object.entries(PRESETS).map(([key, preset]) => ({
      key,
      label: preset.label,
      description: preset.description
    }));
  }

  function buildPromptText(key, mode, transcriptMarkdown) {
    const preset = getPromptPreset(key);
    const base = mode === 'context' ? preset.contextPrompt : preset.transcriptPrompt;

    if (mode !== 'transcript') {
      return base;
    }

    const transcriptBlock = normalizeLineBreaks(transcriptMarkdown);

    return [
      base,
      '',
      '[BEGIN_TRANSCRIPT]',
      transcriptBlock,
      '[END_TRANSCRIPT]'
    ].join('\n').trim();
  }

  global.DeepSeekPromptPresets = {
    defaultKey: 'default',
    getPromptPreset,
    getPromptPresetOptions,
    buildPromptText
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);