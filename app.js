(() => {
  'use strict';

  const GROQ_BASE = 'https://api.groq.com/openai/v1';
  const STORAGE = {
    key: 'groq_humanizer_api_key',
    keyMode: 'groq_humanizer_key_storage',
    model: 'groq_humanizer_model',
    models: 'groq_humanizer_models_cache',
    tone: 'groq_humanizer_tone',
    strength: 'groq_humanizer_strength',
    theme: 'groq_humanizer_theme',
    history: 'groq_humanizer_history',
  };
  const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

  const DEFAULT_MODELS = [
    { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B (Best quality)' },
    { id: 'qwen/qwen3.8-27b', label: 'Qwen 3.8 27B (Nuanced & multilingual)' },
    { id: 'openai/gpt-oss-20b', label: 'GPT-OSS 20B (Fastest)' },
  ];

  const PREFERRED_ORDER = [
    'openai/gpt-oss-120b',
    'qwen/qwen3.8-27b',
    'openai/gpt-oss-20b',
  ];

  const NON_CHAT_PATTERNS = [
    /whisper/i,
    /guard/i,
    /safeguard/i,
    /orpheus/i,
    /tts/i,
    /playai/i,
    /embed/i,
    /moderation/i,
  ];

  const TONE_GUIDES = {
    plain: 'Write in ordinary, literal, unpretentious English. Slightly plain and matter-of-fact beats clever, poetic, or punchy. Simple verbs, everyday nouns, no dramatic flair.',
    natural: 'Write like a real person explaining something plainly. Clear, grounded, and easy to read. Contractions are fine where they feel normal.',
    casual: 'Use a relaxed, conversational everyday voice. Simple words, normal contractions, light phrasing.',
    professional: 'Write plainly and directly like a colleague sending a real memo or brief. Crisp and ordinary, zero corporate buzzwords.',
    academic: 'Stay accurate and analytical, using clear everyday academic phrasing instead of inflated textbook jargon.',
    concise: 'Trim filler and redundant clauses while keeping every fact accurate in plain direct sentences.',
  };

  const STRENGTH_CONFIG = {
    1: {
      label: 'Light',
      temp: 0.55,
      freq: 0.15,
      pres: 0.1,
      guide: 'Paraphrase each sentence lightly in plain words while keeping sentence order close to the original.',
    },
    2: {
      label: 'Balanced',
      temp: 0.72,
      freq: 0.25,
      pres: 0.2,
      guide: 'Paraphrase each sentence with fresh ordinary wording and reshuffle clauses naturally without adding drama or poetic imagery.',
    },
    3: {
      label: 'Deep',
      temp: 0.88,
      freq: 0.35,
      pres: 0.25,
      guide: 'Reword sentences thoroughly using plain, grounded vocabulary, passive or "with X doing Y" phrasing where it fits, and zero literary flourish.',
    },
  };

  const AI_CLICHES = [
    'delve', 'delving', 'tapestry', 'multifaceted', 'underscore', 'underscores',
    'furthermore', 'moreover', 'nevertheless', 'consequently', 'in conclusion',
    'it is important to note', 'it is worth noting', 'plays a crucial role',
    'pivotal', 'realm', 'embark', 'foster', 'leverage', 'leveraging',
    'seamless', 'seamlessly', 'harness', 'harnessing', 'intricate',
    'testament', 'ever-evolving', 'landscape', 'holistic', 'comprehensive',
    'unlock', 'elevate', 'robust', 'cutting-edge', 'game-changer',
    'bear truth to power', 'truth to power', 'half-told', 'essential pillars',
    'impunity prevails', 'institutional safety net', 'fragile protection',
    'lethal environments', 'the path forward', 'moving forward', 'stark reminder',
    'shed light on', 'pave the way', 'serves as a', 'in a world where',
    'at the end of the day', 'ultimately', 'navigating', 'navigate',
    'breaking barriers', 'single lens', 'largely thanks to', 'modern invention',
    'a legacy of', 'repeatedly risked', 'in the shadows', "in harm's way",
    'erupted', 'slipped into', 'captured images', 'breaking that pattern',
  ];

  const CONTRAST_PATTERNS = [
    { re: /\bnot\s+just\b[^.!?]{2,90}\bbut\b/gi, label: '"not just… but"' },
    { re: /\bnot\s+only\b[^.!?]{2,90}\bbut(\s+also)?\b/gi, label: '"not only… but"' },
    { re: /\b(requires?|is|are|means?|demands?|needs?)\s+more\s+than\b/gi, label: '"more than…" frame' },
    { re: /\bgoes?\s+beyond\b/gi, label: '"goes beyond"' },
    { re: /\b(is|are)\s+not\s+merely\b|\bisn't\s+merely\b/gi, label: '"not merely"' },
    { re: /(?:^|[.!?]\s+)for\s+(decades|centuries|generations)\b/gi, label: '"For decades…" opener' },
    { re: /\bfrom\s+[^.!?]{2,45}\s+to\s+today['’]s\b/gi, label: '"From X to today\'s Y"' },
    { re: /\b(is|are|was|were)\s+not\s+a\s+(modern|new)\s+(invention|phenomenon|concept|trend|idea)\b/gi, label: '"not a modern/new…" opener' },
  ];

  const CLICHE_HEADING_RE = /^#{1,6}\s+.*(path forward|conclusion|final thoughts|moving forward|key takeaways|road ahead|looking ahead|in summary|wrapping up|why it matters|the bottom line|legacy|breaking barriers|future of|power of|shaping|beyond).*$/gim;
  const COLON_GERUND_LIST_RE = /:\s+(?:[a-z]+\s+){0,2}[a-z]+ing\b[^.!?;\n]{2,100},\s+(?:[a-z]+\s+){0,2}[a-z]+ing\b/gi;
  const COLON_THREE_LIST_RE = /:\s+[^.!?\n]{2,40},\s+[^.!?\n]{2,40},?\s+and\s+[^.!?\n]{2,45}[.!?]/gi;

  const SAMPLE_TEXT =
    "Furthermore, it is important to note that remote work plays a crucial role in today's ever-evolving professional landscape. By leveraging modern digital tools, organizations can seamlessly foster collaboration and unlock robust productivity gains across multifaceted teams. Moreover, employees are able to embark on a holistic approach to work-life balance, which serves as a testament to the pivotal transformation of contemporary workplace culture. In conclusion, adopting flexible working arrangements is a comprehensive strategy that underscores the intricate relationship between autonomy and organizational success.";

  const $ = (id) => document.getElementById(id);

  const els = {
    keyBtn: $('keyBtn'),
    keyDot: $('keyDot'),
    keyBtnLabel: $('keyBtnLabel'),
    themeBtn: $('themeBtn'),
    historyBtn: $('historyBtn'),
    historyCount: $('historyCount'),
    toneGroup: $('toneGroup'),
    strengthRange: $('strengthRange'),
    strengthLabel: $('strengthLabel'),
    modelQuickSelect: $('modelQuickSelect'),
    twoPass: $('twoPass'),
    keepFacts: $('keepFacts'),
    keepFormatting: $('keepFormatting'),
    matchLength: $('matchLength'),
    customPrompt: $('customPrompt'),
    tempRange: $('tempRange'),
    tempLabel: $('tempLabel'),
    freqPenaltyRange: $('freqPenaltyRange'),
    freqPenaltyLabel: $('freqPenaltyLabel'),
    presPenaltyRange: $('presPenaltyRange'),
    presPenaltyLabel: $('presPenaltyLabel'),
    alertBanner: $('alertBanner'),
    alertText: $('alertText'),
    alertAction: $('alertAction'),
    alertDismiss: $('alertDismiss'),
    inputText: $('inputText'),
    inputStats: $('inputStats'),
    inputInsights: $('inputInsights'),
    inputTellsBar: $('inputTellsBar'),
    sampleBtn: $('sampleBtn'),
    pasteBtn: $('pasteBtn'),
    clearBtn: $('clearBtn'),
    outputStats: $('outputStats'),
    wordDelta: $('wordDelta'),
    outputInsights: $('outputInsights'),
    outputTellsBar: $('outputTellsBar'),
    passIndicator: $('passIndicator'),
    genTime: $('genTime'),
    outputPlaceholder: $('outputPlaceholder'),
    pipelineCard: $('pipelineCard'),
    pipelineIcon: $('pipelineIcon'),
    pipelineTitle: $('pipelineTitle'),
    pipelineSub: $('pipelineSub'),
    pipelineTimer: $('pipelineTimer'),
    pipelineToggleBtn: $('pipelineToggleBtn'),
    pipelineFill: $('pipelineFill'),
    pipelineSteps: $('pipelineSteps'),
    meaningStepText: $('meaningStepText'),
    outputText: $('outputText'),
    diffView: $('diffView'),
    copyBtn: $('copyBtn'),
    downloadBtn: $('downloadBtn'),
    humanizeBtn: $('humanizeBtn'),
    humanizeLabel: $('humanizeLabel'),
    stopBtn: $('stopBtn'),
    retryBtn: $('retryBtn'),
    settingsModal: $('settingsModal'),
    settingsForm: $('settingsForm'),
    closeSettingsBtn: $('closeSettingsBtn'),
    apiKeyInput: $('apiKeyInput'),
    toggleKeyVisBtn: $('toggleKeyVisBtn'),
    keyStorageSelect: $('keyStorageSelect'),
    storageHelp: $('storageHelp'),
    modelSelect: $('modelSelect'),
    customModelInput: $('customModelInput'),
    refreshModelsBtn: $('refreshModelsBtn'),
    modelStatus: $('modelStatus'),
    settingsFeedback: $('settingsFeedback'),
    clearKeyBtn: $('clearKeyBtn'),
    testKeyBtn: $('testKeyBtn'),
    historyDrawer: $('historyDrawer'),
    closeHistoryBtn: $('closeHistoryBtn'),
    clearHistoryBtn: $('clearHistoryBtn'),
    historyList: $('historyList'),
    toast: $('toast'),
  };

  let state = {
    apiKey: '',
    keyStorage: 'cookie',
    model: DEFAULT_MODELS[0].id,
    models: loadCachedModels(),
    tone: safeStorageGet(STORAGE.tone) || 'plain',
    strength: Number(safeStorageGet(STORAGE.strength)) || 2,
    view: 'clean',
    lastInput: '',
    lastNotes: '',
    lastOutput: '',
    controller: null,
    timerInterval: null,
    history: loadHistory(),
    toastTimer: null,
  };

  function getCookiePath() {
    if (!window.location || !window.location.pathname) return '/';
    const dir = window.location.pathname.replace(/[^/]*$/, '');
    return dir || '/';
  }

  function getCookie(name) {
    try {
      const target = `${encodeURIComponent(name)}=`;
      const parts = document.cookie ? document.cookie.split(';') : [];
      for (const raw of parts) {
        const part = raw.trim();
        if (part.startsWith(target)) {
          return decodeURIComponent(part.slice(target.length));
        }
      }
    } catch {
      // ignore cookie read errors
    }
    return '';
  }

  function setCookie(name, value, maxAgeSeconds = COOKIE_MAX_AGE) {
    try {
      const attrs = [
        `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
        `Max-Age=${maxAgeSeconds}`,
        `Path=${getCookiePath()}`,
        'SameSite=Strict',
      ];
      if (window.location && window.location.protocol === 'https:') {
        attrs.push('Secure');
      }
      document.cookie = attrs.join('; ');
      return maxAgeSeconds <= 0 || getCookie(name) === value;
    } catch {
      return false;
    }
  }

  function deleteCookie(name) {
    setCookie(name, '', 0);
  }

  function safeRemoveStorage(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }

  function loadApiKey() {
    const fromCookie = getCookie(STORAGE.key).trim();
    if (fromCookie) return { key: fromCookie, mode: 'cookie' };
    const fromLocal = safeStorageGet(STORAGE.key).trim();
    if (fromLocal) return { key: fromLocal, mode: 'localStorage' };
    const preferred = safeStorageGet(STORAGE.keyMode, 'cookie');
    return { key: '', mode: preferred === 'localStorage' ? 'localStorage' : 'cookie' };
  }

  function saveApiKey(key, mode) {
    const chosen = mode === 'localStorage' ? 'localStorage' : 'cookie';
    state.apiKey = key;
    if (!key) {
      deleteCookie(STORAGE.key);
      safeRemoveStorage(STORAGE.key);
      state.keyStorage = chosen;
      safeStorageSet(STORAGE.keyMode, chosen);
      return { savedTo: chosen, fellBack: false };
    }

    if (chosen === 'cookie') {
      const ok = setCookie(STORAGE.key, key);
      if (ok) {
        safeRemoveStorage(STORAGE.key);
        state.keyStorage = 'cookie';
        safeStorageSet(STORAGE.keyMode, 'cookie');
        return { savedTo: 'cookie', fellBack: false };
      }
      // Fallback for file:// or browsers blocking cookies
      safeStorageSet(STORAGE.key, key);
      state.keyStorage = 'localStorage';
      safeStorageSet(STORAGE.keyMode, 'localStorage');
      return { savedTo: 'localStorage', fellBack: true };
    }

    deleteCookie(STORAGE.key);
    safeStorageSet(STORAGE.key, key);
    state.keyStorage = 'localStorage';
    safeStorageSet(STORAGE.keyMode, 'localStorage');
    return { savedTo: 'localStorage', fellBack: false };
  }

  function clearApiKey() {
    state.apiKey = '';
    deleteCookie(STORAGE.key);
    safeRemoveStorage(STORAGE.key);
  }

  function updateStorageHelp() {
    if (!els.storageHelp || !els.keyStorageSelect) return;
    if (els.keyStorageSelect.value === 'cookie') {
      els.storageHelp.innerHTML = 'Scoped to this site path, expires in 30 days, uses <code>SameSite=Strict</code> and <code>Secure</code> on HTTPS.';
    } else {
      els.storageHelp.innerHTML = 'Stored persistently in this browser\'s <code>localStorage</code> until you remove it or clear site data.';
    }
  }

  function safeStorageGet(k, fallback = '') {
    try {
      return localStorage.getItem(k) ?? fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      // Ignore storage quota errors in restricted modes
    }
  }

  function loadCachedModels() {
    try {
      const raw = localStorage.getItem(STORAGE.models);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_MODELS.slice();
  }

  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE.history);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  }

  function saveHistory() {
    safeStorageSet(STORAGE.history, JSON.stringify(state.history.slice(0, 15)));
    updateHistoryBadge();
  }

  function init() {
    const loaded = loadApiKey();
    state.apiKey = loaded.key;
    state.keyStorage = loaded.mode;
    state.model = safeStorageGet(STORAGE.model, DEFAULT_MODELS[0].id);

    const savedTheme = safeStorageGet(STORAGE.theme);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = savedTheme || (prefersDark ? 'dark' : 'light');

    if (!TONE_GUIDES[state.tone]) state.tone = 'plain';
    applyToneUI(state.tone);
    if (![1, 2, 3].includes(state.strength)) state.strength = 2;
    els.strengthRange.value = String(state.strength);
    const initialStrength = STRENGTH_CONFIG[state.strength];
    els.strengthLabel.textContent = initialStrength.label;
    els.tempLabel.textContent = `Auto (${initialStrength.temp.toFixed(2)})`;
    els.freqPenaltyRange.value = String(initialStrength.freq);
    els.freqPenaltyLabel.textContent = initialStrength.freq.toFixed(2);
    els.presPenaltyRange.value = String(initialStrength.pres);
    els.presPenaltyLabel.textContent = initialStrength.pres.toFixed(2);

    renderModelOptions();
    updateKeyStatus();
    updateInputMetrics();
    updateHistoryBadge();
    bindEvents();
  }

  function bindEvents() {
    els.themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      safeStorageSet(STORAGE.theme, next);
    });

    els.toneGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tone]');
      if (!btn) return;
      state.tone = btn.dataset.tone;
      safeStorageSet(STORAGE.tone, state.tone);
      if (!TONE_GUIDES[state.tone]) state.tone = 'plain';
    applyToneUI(state.tone);
    });

    els.strengthRange.addEventListener('input', () => {
      state.strength = Number(els.strengthRange.value);
      const cfg = STRENGTH_CONFIG[state.strength];
      els.strengthLabel.textContent = cfg.label;
      safeStorageSet(STORAGE.strength, String(state.strength));
      if (Number(els.tempRange.value) === 0) {
        els.tempLabel.textContent = `Auto (${cfg.temp.toFixed(2)})`;
      }
      els.freqPenaltyRange.value = String(cfg.freq);
      els.freqPenaltyLabel.textContent = cfg.freq.toFixed(2);
      els.presPenaltyRange.value = String(cfg.pres);
      els.presPenaltyLabel.textContent = cfg.pres.toFixed(2);
    });

    els.tempRange.addEventListener('input', () => {
      const val = Number(els.tempRange.value);
      const cfg = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
      els.tempLabel.textContent = val === 0 ? `Auto (${cfg.temp.toFixed(2)})` : val.toFixed(2);
    });

    els.freqPenaltyRange.addEventListener('input', () => {
      els.freqPenaltyLabel.textContent = Number(els.freqPenaltyRange.value).toFixed(2);
    });

    els.presPenaltyRange.addEventListener('input', () => {
      els.presPenaltyLabel.textContent = Number(els.presPenaltyRange.value).toFixed(2);
    });

    els.modelQuickSelect.addEventListener('change', () => {
      const val = els.modelQuickSelect.value;
      if (val === '__custom__') {
        openSettings();
        return;
      }
      state.model = val;
      safeStorageSet(STORAGE.model, state.model);
      syncModelSelects();
    });

    els.modelSelect.addEventListener('change', () => {
      const isCustom = els.modelSelect.value === '__custom__';
      els.customModelInput.classList.toggle('hidden', !isCustom);
      if (isCustom) els.customModelInput.focus();
    });

    els.inputText.addEventListener('input', updateInputMetrics);
    els.inputText.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runHumanize(false);
      }
    });

    els.sampleBtn.addEventListener('click', () => {
      els.inputText.value = SAMPLE_TEXT;
      updateInputMetrics();
      els.inputText.focus();
    });

    els.pasteBtn.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) {
          els.inputText.value = text;
          updateInputMetrics();
          showToast('Pasted from clipboard');
        }
      } catch {
        showAlert('Clipboard access was blocked. Use Ctrl/Cmd + V inside the text box.', 'info');
      }
    });

    els.clearBtn.addEventListener('click', () => {
      els.inputText.value = '';
      updateInputMetrics();
      clearOutput();
      els.inputText.focus();
    });

    els.outputText.addEventListener('input', () => {
      state.lastOutput = els.outputText.textContent || '';
      updateOutputMetrics();
    });

    els.pipelineToggleBtn.addEventListener('click', () => {
      const collapsed = els.pipelineCard.classList.toggle('collapsed');
      els.pipelineToggleBtn.textContent = collapsed ? 'Steps' : 'Hide';
    });

    document.querySelectorAll('.mini-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.view = tab.dataset.view;
        document.querySelectorAll('.mini-tab').forEach((t) => {
          const active = t.dataset.view === state.view;
          t.classList.toggle('active', active);
          t.setAttribute('aria-selected', String(active));
        });
        renderOutputView();
      });
    });

    els.copyBtn.addEventListener('click', async () => {
      if (!state.lastOutput) return;
      try {
        await navigator.clipboard.writeText(state.lastOutput);
        showToast('Copied humanized text');
      } catch {
        showAlert('Could not access clipboard automatically. Select and copy manually.', 'info');
      }
    });

    els.downloadBtn.addEventListener('click', () => {
      if (!state.lastOutput) return;
      const blob = new Blob([state.lastOutput], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `humanized-${Date.now()}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Saved .txt file');
    });

    els.humanizeBtn.addEventListener('click', () => runHumanize(false));
    els.retryBtn.addEventListener('click', () => runHumanize(true));
    els.stopBtn.addEventListener('click', () => {
      if (state.controller) state.controller.abort();
    });

    els.alertDismiss.addEventListener('click', hideAlert);

    // Settings modal
    els.keyBtn.addEventListener('click', openSettings);
    els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.close());
    els.settingsModal.addEventListener('click', (e) => {
      if (e.target === els.settingsModal) els.settingsModal.close();
    });

    els.toggleKeyVisBtn.addEventListener('click', () => {
      const hidden = els.apiKeyInput.type === 'password';
      els.apiKeyInput.type = hidden ? 'text' : 'password';
      els.toggleKeyVisBtn.textContent = hidden ? 'Hide' : 'Show';
    });

    els.clearKeyBtn.addEventListener('click', () => {
      clearApiKey();
      els.apiKeyInput.value = '';
      updateKeyStatus();
      setSettingsFeedback('API key removed from cookie and localStorage.', 'ok');
    });

    els.keyStorageSelect.addEventListener('change', updateStorageHelp);

    els.refreshModelsBtn.addEventListener('click', async () => {
      const candidateKey = els.apiKeyInput.value.trim() || state.apiKey;
      if (!candidateKey) {
        setSettingsFeedback('Enter a Groq API key first to load models.', 'err');
        return;
      }
      await fetchAndCacheModels(candidateKey, true);
    });

    els.testKeyBtn.addEventListener('click', async () => {
      const candidateKey = els.apiKeyInput.value.trim();
      if (!candidateKey) {
        setSettingsFeedback('Please paste your Groq API key (starts with gsk_).', 'err');
        return;
      }
      els.testKeyBtn.disabled = true;
      els.testKeyBtn.textContent = 'Checking…';
      try {
        await fetchAndCacheModels(candidateKey, false);
        const result = saveApiKey(candidateKey, els.keyStorageSelect.value);
        els.keyStorageSelect.value = result.savedTo;
        updateStorageHelp();
        commitSelectedModelFromModal();
        updateKeyStatus();
        hideAlert();
        const where = result.savedTo === 'cookie' ? 'browser cookie (30 days)' : 'localStorage';
        const note = result.fellBack ? ' (cookies were blocked here, so localStorage was used)' : '';
        setSettingsFeedback(`Connected! Saved in ${where}${note}.`, 'ok');
      } catch (err) {
        setSettingsFeedback(err.message || 'Could not validate key.', 'err');
      } finally {
        els.testKeyBtn.disabled = false;
        els.testKeyBtn.textContent = 'Test & Save';
      }
    });

    els.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const candidateKey = els.apiKeyInput.value.trim();
      const selectedMode = els.keyStorageSelect.value;
      if (candidateKey) {
        const result = saveApiKey(candidateKey, selectedMode);
        els.keyStorageSelect.value = result.savedTo;
        updateStorageHelp();
        if (result.fellBack) {
          showToast('Saved to localStorage (cookies unavailable here)');
        } else {
          showToast(`Saved key in ${result.savedTo === 'cookie' ? 'cookie' : 'localStorage'}`);
        }
      } else {
        state.keyStorage = selectedMode === 'localStorage' ? 'localStorage' : 'cookie';
        safeStorageSet(STORAGE.keyMode, state.keyStorage);
        showToast('Settings saved');
      }
      commitSelectedModelFromModal();
      updateKeyStatus();
      hideAlert();
      els.settingsModal.close();
    });

    // History drawer
    els.historyBtn.addEventListener('click', () => {
      renderHistory();
      els.historyDrawer.showModal();
    });
    els.closeHistoryBtn.addEventListener('click', () => els.historyDrawer.close());
    els.historyDrawer.addEventListener('click', (e) => {
      if (e.target === els.historyDrawer) els.historyDrawer.close();
    });
    els.clearHistoryBtn.addEventListener('click', () => {
      state.history = [];
      saveHistory();
      renderHistory();
      showToast('History cleared');
    });
  }

  function applyToneUI(tone) {
    els.toneGroup.querySelectorAll('[data-tone]').forEach((btn) => {
      const active = btn.dataset.tone === tone;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function updateKeyStatus() {
    const hasKey = Boolean(state.apiKey);
    els.keyDot.classList.toggle('connected', hasKey);
    els.keyBtnLabel.textContent = hasKey ? 'API Key Saved' : 'Add API Key';
  }

  function openSettings() {
    els.apiKeyInput.value = state.apiKey;
    els.apiKeyInput.type = 'password';
    els.toggleKeyVisBtn.textContent = 'Show';
    els.keyStorageSelect.value = state.keyStorage;
    updateStorageHelp();
    els.settingsFeedback.classList.add('hidden');
    syncModelSelects();
    els.settingsModal.showModal();
  }

  function setSettingsFeedback(msg, kind) {
    els.settingsFeedback.textContent = msg;
    els.settingsFeedback.className = `feedback ${kind}`;
  }

  function commitSelectedModelFromModal() {
    if (els.modelSelect.value === '__custom__') {
      const custom = els.customModelInput.value.trim();
      if (custom) {
        state.model = custom;
        if (!state.models.some((m) => m.id === custom)) {
          state.models.unshift({ id: custom, label: `${custom} (Custom)` });
          safeStorageSet(STORAGE.models, JSON.stringify(state.models));
        }
      }
    } else if (els.modelSelect.value) {
      state.model = els.modelSelect.value;
    }
    safeStorageSet(STORAGE.model, state.model);
    renderModelOptions();
  }

  function renderModelOptions() {
    const fill = (selectEl) => {
      selectEl.innerHTML = '';
      state.models.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label || m.id;
        selectEl.appendChild(opt);
      });
      if (state.model && !state.models.some((m) => m.id === state.model)) {
        const opt = document.createElement('option');
        opt.value = state.model;
        opt.textContent = state.model;
        selectEl.prepend(opt);
      }
      const customOpt = document.createElement('option');
      customOpt.value = '__custom__';
      customOpt.textContent = 'Custom model ID…';
      selectEl.appendChild(customOpt);
    };

    fill(els.modelQuickSelect);
    fill(els.modelSelect);
    syncModelSelects();
  }

  function syncModelSelects() {
    if (state.model) {
      els.modelQuickSelect.value = state.model;
      els.modelSelect.value = state.model;
    }
    els.customModelInput.classList.add('hidden');
  }

  async function fetchAndCacheModels(apiKey, showFeedback) {
    els.modelStatus.textContent = 'Loading models from Groq…';
    const res = await fetch(`${GROQ_BASE}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });

    if (!res.ok) {
      const detail = await readErrorMessage(res);
      els.modelStatus.textContent = 'Could not load model list.';
      if (showFeedback) setSettingsFeedback(detail, 'err');
      throw new Error(detail);
    }

    const data = await res.json();
    const rawList = Array.isArray(data.data) ? data.data : [];
    const filtered = rawList
      .map((m) => m.id)
      .filter((id) => typeof id === 'string' && !NON_CHAT_PATTERNS.some((re) => re.test(id)));

    if (!filtered.length) {
      throw new Error('No chat models returned for this API key.');
    }

    filtered.sort((a, b) => {
      const ia = PREFERRED_ORDER.indexOf(a);
      const ib = PREFERRED_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    state.models = filtered.map((id) => {
      const known = DEFAULT_MODELS.find((d) => d.id === id);
      return known ? known : { id, label: id };
    });

    if (!state.models.some((m) => m.id === state.model)) {
      state.model = state.models[0].id;
      safeStorageSet(STORAGE.model, state.model);
    }

    safeStorageSet(STORAGE.models, JSON.stringify(state.models));
    renderModelOptions();
    els.modelStatus.textContent = `Loaded ${state.models.length} active models from your Groq account.`;
    if (showFeedback) setSettingsFeedback(`Loaded ${state.models.length} models.`, 'ok');
  }

  function formatTimer(seconds) {
    const m = Math.floor(seconds / 60);
    const s = Math.floor(seconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  function startPipelineTimer(startTime) {
    stopPipelineTimer();
    els.pipelineTimer.textContent = '0:00';
    state.timerInterval = setInterval(() => {
      els.pipelineTimer.textContent = formatTimer((performance.now() - startTime) / 1000);
    }, 500);
  }

  function stopPipelineTimer(finalSeconds) {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    if (typeof finalSeconds === 'number') {
      els.pipelineTimer.textContent = formatTimer(finalSeconds);
    }
  }

  function resetPipelineUI() {
    els.pipelineCard.classList.remove('hidden', 'collapsed');
    els.pipelineIcon.className = 'pipeline-icon';
    els.pipelineTitle.textContent = 'Working on your text…';
    els.pipelineSub.textContent = 'Starting 6-step pipeline';
    els.pipelineFill.style.width = '6%';
    els.pipelineToggleBtn.classList.add('hidden');
    els.meaningStepText.textContent = 'Keeping your meaning';
    els.pipelineSteps.querySelectorAll('.p-step').forEach((el) => {
      el.classList.remove('active', 'done', 'warn');
    });
  }

  function setPipelineStep(stepKey, status, subText, fillPct) {
    const el = els.pipelineSteps.querySelector(`[data-step="${stepKey}"]`);
    if (el) {
      el.classList.remove('active', 'done', 'warn');
      if (status) el.classList.add(status);
    }
    if (subText) els.pipelineSub.textContent = subText;
    if (typeof fillPct === 'number') els.pipelineFill.style.width = `${Math.max(0, Math.min(100, fillPct))}%`;
  }

  function splitParagraphsAndSentences(text) {
    const lines = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const keepMd = Boolean(els.keepFormatting && els.keepFormatting.checked);
    const paragraphs = [];

    for (const block of lines) {
      const cleanBlock = keepMd ? block : block.replace(/^#{1,6}\s+.*$/gm, (line) => line.replace(/^#{1,6}\s+/, '')).trim();
      if (!cleanBlock) continue;
      if (!keepMd && CLICHE_HEADING_RE.test(`## ${cleanBlock}`)) {
        CLICHE_HEADING_RE.lastIndex = 0;
        if (countWords(cleanBlock) <= 6) continue;
      }
      CLICHE_HEADING_RE.lastIndex = 0;

      let sentences = [];
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const seg = new Intl.Segmenter('en', { granularity: 'sentence' });
        sentences = Array.from(seg.segment(cleanBlock), (x) => x.segment.trim()).filter(Boolean);
      } else {
        sentences = cleanBlock.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) || [cleanBlock];
      }
      if (sentences.length) paragraphs.push(sentences);
    }
    return paragraphs;
  }

  function parseNumberedSentences(output, fallbackSentences) {
    const lines = output
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed = [];
    for (const line of lines) {
      const match = line.match(/^(?:\[\d+\][.):\-]?|\d+[.):\-])\s+(.+)$/);
      if (match) parsed.push(match[1].trim());
    }
    if (parsed.length >= Math.max(1, fallbackSentences.length - 1)) {
      return parsed;
    }
    const plain = output.replace(/\n+/g, ' ').trim();
    return plain ? [plain] : fallbackSentences;
  }

  function checkMeaningPreserved(original, rewritten) {
    const origNums = Array.from(new Set(original.match(/\b\d{2,4}(?:,\d{3})*\b/g) || []));
    const missing = origNums.filter((n) => !rewritten.includes(n));
    return { ok: missing.length === 0, missing, totalNums: origNums.length };
  }

  async function callGroqComplete({ system, user, temperature, frequency_penalty = 0.2, presence_penalty = 0.15, signal }) {
    const res = await fetch(`${GROQ_BASE}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.apiKey}`,
      },
      body: JSON.stringify({
        model: state.model,
        stream: false,
        temperature,
        frequency_penalty,
        presence_penalty,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });

    if (!res.ok) {
      const msg = await readErrorMessage(res);
      throw Object.assign(new Error(msg), { status: res.status });
    }
    const data = await res.json();
    return cleanModelOutput(data.choices?.[0]?.message?.content || '').trim();
  }

  function buildSentenceRewritePrompt() {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.plain;
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    return [
      'Paraphrase each numbered sentence individually into ordinary, plain, literal English.',
      `Tone: ${toneGuide}`,
      `Intensity: ${strength.guide}`,
      'Important style rules:',
      '- Keep the exact same meaning, facts, names, dates, and numbers.',
      '- Do NOT make it poetic, dramatic, or punchy. Avoid metaphors and dramatic verbs like "in the shadows", "in harm\'s way", "erupted", "slipped into", "captured images", "single lens", "breaking barriers", "legacy", "navigate", "pivotal", "delve", "underscore", "testament".',
      '- Use ordinary everyday phrasing and verbs: "began", "remained", "went to", "focused on", "taking photographs", "not granted official press passes", "official newspaper dispatches", "the civilian side to a war", "almost 100 years".',
      '- Natural passive voice ("were not granted X by Y") and slightly plain, matter-of-fact wording are GOOD. Do NOT over-polish into snappy copywriting.',
      '- Do NOT add em-dashes, colons before lists, "not only… but", "not just… but", or extra sentences that were not in the input.',
      '- Output ONLY the numbered lines matching the input format: [1] ..., [2] ..., etc.',
    ].join('\n');
  }

  function buildMergeReshapePrompt() {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.plain;
    return [
      'Lightly merge and reshape these rewritten sentences into one smooth, natural plain-English paragraph.',
      `Tone: ${toneGuide}`,
      'Rules:',
      '- Where two adjacent sentences naturally belong together, join them with ordinary connectors like "with [noun] [verb]-ing", "while", "where", "and", or "so".',
      '- Slightly shift word order or swap stiff phrases for everyday wording (keep passive or plain clauses when they sound unforced, e.g., "with their words not usually published in...").',
      '- Use simple list phrasing naturally ("as nurses or undercover writers or as correspondents") instead of overly slick poetic triplets.',
      '- Keep EVERY fact, name, organization, year, and number accurately. Do NOT add new claims or poetic closing lines.',
      '- No em-dashes, no "not just/only… but", no markdown headings, no metaphors like "in the shadows" or "harm\'s way".',
      '- Output ONLY the finished paragraph with no numbering, quotes, or commentary.',
    ].join('\n');
  }

  function buildDirectPrompt(isVariation) {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.plain;
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const rules = [
      'Paraphrase the text below into plain, ordinary, literal English.',
      `Tone: ${toneGuide}`,
      `Intensity: ${strength.guide}`,
      'Avoid poetic/dramatic AI phrasing, em-dashes, "not only/just… but", and cliché headings.',
      'Prefer ordinary wording, plain verbs, and natural clause flow ("with X doing Y", passive voice where natural).',
    ];
    if (els.keepFacts.checked) rules.push('Keep every fact, name, number, and date intact.');
    if (!els.keepFormatting.checked) rules.push('Output plain prose with paragraph breaks only (no ## markdown headings).');
    if (els.matchLength.checked) rules.push('Keep total length close to the original.');
    const custom = els.customPrompt.value.trim();
    if (custom) rules.push(`Extra instruction: ${custom}`);
    if (isVariation) rules.push('Use noticeably different wording and clause phrasing than a standard attempt.');
    rules.push('Output ONLY the rewritten text.');
    return rules.join('\n');
  }

  function getSamplingParams(isVariation) {
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const manualTemp = Number(els.tempRange.value);
    const baseTemp = manualTemp > 0 ? manualTemp : strength.temp;
    const temperature = Math.min(1.3, Math.max(0.25, Number((baseTemp + (isVariation ? 0.1 : 0)).toFixed(2))));
    const frequency_penalty = Math.min(0.9, Number((Number(els.freqPenaltyRange.value) + (isVariation ? 0.05 : 0)).toFixed(2)));
    const presence_penalty = Math.min(0.9, Number((Number(els.presPenaltyRange.value) + (isVariation ? 0.05 : 0)).toFixed(2)));
    return { temperature, frequency_penalty, presence_penalty };
  }

  async function runHumanize(isVariation) {
    hideAlert();
    const input = els.inputText.value.trim();

    if (!input) {
      showAlert('Paste or type some text on the left first.', 'info');
      els.inputText.focus();
      return;
    }

    if (!state.apiKey) {
      showAlert('Add your free Groq API key to start humanizing.', 'error', 'Add key', openSettings);
      openSettings();
      return;
    }

    const usePipeline = Boolean(els.twoPass && els.twoPass.checked);
    const sampling = getSamplingParams(isVariation);

    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    state.lastInput = input;
    state.lastOutput = '';

    setGenerating(true);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.diffView.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputTellsBar.classList.add('hidden');

    const startTime = performance.now();
    startPipelineTimer(startTime);

    try {
      if (usePipeline) {
        await runSixStepPipeline(input, sampling, isVariation, startTime);
      } else {
        els.pipelineCard.classList.add('hidden');
        await runDirectStream(input, sampling, isVariation, startTime);
      }
    } catch (err) {
      stopPipelineTimer();
      if (err.name === 'AbortError') {
        showToast('Generation stopped');
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Stopped';
        els.pipelineSub.textContent = 'Cancelled before finishing';
        if (state.lastOutput) {
          els.outputText.classList.remove('hidden');
          els.copyBtn.disabled = false;
          els.downloadBtn.disabled = false;
          els.retryBtn.classList.remove('hidden');
        } else {
          clearOutputIfEmpty();
        }
      } else if (err.status === 401) {
        showAlert(`Invalid API key: ${err.message}`, 'error', 'Update key', openSettings);
        clearOutputIfEmpty();
      } else if (err.status === 404 || /model/i.test(err.message || '')) {
        showAlert(`${err.message} Try picking another model in Settings.`, 'error', 'Open settings', openSettings);
        clearOutputIfEmpty();
      } else {
        showAlert(`Error: ${err.message || 'Check your internet connection.'}`, 'error');
        clearOutputIfEmpty();
      }
    } finally {
      els.outputText.classList.remove('streaming');
      setGenerating(false);
      state.controller = null;
    }
  }

  async function runSixStepPipeline(input, sampling, isVariation, startTime) {
    const signal = state.controller.signal;
    const custom = els.customPrompt.value.trim();
    resetPipelineUI();
    els.passIndicator.textContent = '6-step pipeline → Groq API';

    // Step 1: Reading your text
    setPipelineStep('1', 'active', 'Splitting into paragraphs and sentences…', 10);
    const paragraphs = splitParagraphsAndSentences(input);
    const totalSentences = paragraphs.reduce((acc, p) => acc + p.length, 0);
    await new Promise((r) => setTimeout(r, 120));
    setPipelineStep('1', 'done', `Found ${paragraphs.length} paragraph${paragraphs.length === 1 ? '' : 's'}, ${totalSentences} sentence${totalSentences === 1 ? '' : 's'}`, 18);

    // Step 2: Rewriting sentence by sentence
    setPipelineStep('2', 'active', `Rewriting paragraph 1 of ${paragraphs.length}…`, 25);
    const rewrittenParagraphs = [];
    const s2Prompt = buildSentenceRewritePrompt() + (custom ? `\nExtra instruction: ${custom}` : '') + (isVariation ? '\nChoose different everyday phrasing than a typical rewrite.' : '');

    for (let i = 0; i < paragraphs.length; i++) {
      const sents = paragraphs[i];
      const numbered = sents.map((s, idx) => `[${idx + 1}] ${s}`).join('\n');
      setPipelineStep('2', 'active', `Rewriting paragraph ${i + 1} of ${paragraphs.length}…`, 20 + Math.round(((i + 0.5) / paragraphs.length) * 30));
      const resp = await callGroqComplete({
        system: s2Prompt,
        user: numbered,
        temperature: sampling.temperature,
        frequency_penalty: sampling.frequency_penalty,
        presence_penalty: sampling.presence_penalty,
        signal,
      });
      const parsed = parseNumberedSentences(resp, sents);
      rewrittenParagraphs.push(parsed);
    }
    setPipelineStep('2', 'done', 'Sentences rewritten in plain wording', 52);

    // Step 3: Merging and reshaping sentences
    setPipelineStep('3', 'active', 'Merging and reshaping clauses…', 58);
    const reshapedParagraphs = [];
    const s3Prompt = buildMergeReshapePrompt() + (custom ? `\nExtra instruction: ${custom}` : '');
    for (let i = 0; i < rewrittenParagraphs.length; i++) {
      const sents = rewrittenParagraphs[i];
      if (sents.length <= 1 && countWords(sents[0] || '') <= 16) {
        reshapedParagraphs.push(sents.join(' '));
        continue;
      }
      setPipelineStep('3', 'active', `Reshaping paragraph ${i + 1} of ${rewrittenParagraphs.length}…`, 56 + Math.round(((i + 0.5) / rewrittenParagraphs.length) * 18));
      const resp = await callGroqComplete({
        system: s3Prompt,
        user: sents.join(' '),
        temperature: Math.min(0.95, sampling.temperature + 0.05),
        frequency_penalty: sampling.frequency_penalty,
        presence_penalty: sampling.presence_penalty,
        signal,
      });
      reshapedParagraphs.push(postProcessOutput(resp || sents.join(' ')));
    }
    let assembled = reshapedParagraphs.filter(Boolean).join('\n\n');
    setPipelineStep('3', 'done', 'Sentences merged and reshaped', 76);

    // Step 4: Keeping your meaning (local verification)
    setPipelineStep('meaning', 'active', 'Checking numbers, dates, and meaning…', 82);
    const meaning = checkMeaningPreserved(input, assembled);
    if (meaning.ok) {
      els.meaningStepText.textContent = meaning.totalNums ? `Keeping your meaning (${meaning.totalNums} numbers kept)` : 'Keeping your meaning';
      setPipelineStep('meaning', 'done', 'Meaning and facts verified', 84);
    } else {
      els.meaningStepText.textContent = `Check missing: ${meaning.missing.join(', ')}`;
      setPipelineStep('meaning', 'warn', `Check missing numbers: ${meaning.missing.join(', ')}`, 84);
    }

    // Step 5: Checking it reads human
    setPipelineStep('4', 'active', 'Scanning for remaining AI patterns…', 88);
    const check = detectAITells(assembled);
    if (check.total > 0) {
      setPipelineStep('4', 'active', `Flattening ${check.total} flagged tell${check.total === 1 ? '' : 's'}…`, 91);
      const fixed = await runRepairPass(assembled, check.breakdown, sampling, signal);
      if (fixed && detectAITells(fixed).total <= check.total) {
        assembled = fixed;
      }
    }
    setPipelineStep('4', 'done', 'Checked phrasing and rhythm', 94);

    // Step 6: Polishing the final version
    setPipelineStep('5', 'active', 'Polishing final spacing and text…', 97);
    assembled = postProcessOutput(assembled);
    await new Promise((r) => setTimeout(r, 80));
    setPipelineStep('5', 'done', 'Polished', 99);
    setPipelineStep('6', 'done', 'Your humanized text is ready', 100);

    const elapsedSec = (performance.now() - startTime) / 1000;
    stopPipelineTimer(elapsedSec);
    els.pipelineIcon.className = 'pipeline-icon done';
    els.pipelineTitle.textContent = 'Ready';
    els.pipelineSub.textContent = 'Your humanized text is ready (click any sentence to edit)';
    els.pipelineToggleBtn.classList.remove('hidden');
    els.pipelineToggleBtn.textContent = 'Hide';

    state.lastOutput = assembled;
    els.outputText.textContent = assembled;
    els.outputText.classList.remove('hidden');
    els.genTime.textContent = `${elapsedSec.toFixed(1)}s`;
    els.genTime.classList.remove('hidden');

    updateOutputMetrics();
    renderOutputView();
    addHistoryEntry(input, state.lastOutput);
    els.retryBtn.classList.remove('hidden');
    els.copyBtn.disabled = false;
    els.downloadBtn.disabled = false;
  }

  async function runDirectStream(input, sampling, isVariation, startTime) {
    const signal = state.controller.signal;
    els.passIndicator.textContent = 'Direct stream → Groq API';
    els.outputText.classList.remove('hidden');
    els.outputText.classList.add('streaming');

    const response = await fetch(`${GROQ_BASE}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.apiKey}`,
      },
      body: JSON.stringify({
        model: state.model,
        stream: true,
        temperature: sampling.temperature,
        frequency_penalty: sampling.frequency_penalty,
        presence_penalty: sampling.presence_penalty,
        messages: [
          { role: 'system', content: buildDirectPrompt(isVariation) },
          { role: 'user', content: input },
        ],
      }),
    });

    if (!response.ok) {
      const msg = await readErrorMessage(response);
      throw Object.assign(new Error(msg), { status: response.status });
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let rawOutput = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || !line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') continue;
        try {
          const json = JSON.parse(payload);
          const delta = json.choices?.[0]?.delta?.content;
          if (delta) {
            rawOutput += delta;
            state.lastOutput = cleanModelOutput(rawOutput);
            els.outputText.textContent = state.lastOutput;
            updateOutputMetrics();
          }
        } catch {
          // skip partial chunk
        }
      }
    }

    stopPipelineTimer((performance.now() - startTime) / 1000);
    state.lastOutput = postProcessOutput(rawOutput);
    els.outputText.textContent = state.lastOutput;
    els.genTime.textContent = `${((performance.now() - startTime) / 1000).toFixed(1)}s`;
    els.genTime.classList.remove('hidden');

    if (!state.lastOutput) {
      showAlert('Groq returned an empty response. Try another model.', 'error');
      clearOutputIfEmpty();
      return;
    }

    updateOutputMetrics();
    renderOutputView();
    addHistoryEntry(input, state.lastOutput);
    els.retryBtn.classList.remove('hidden');
    els.copyBtn.disabled = false;
    els.downloadBtn.disabled = false;
  }

  function postProcessOutput(text) {
    let cleaned = cleanModelOutput(text).trim();
    if (!els.keepFormatting.checked) {
      // Remove standalone cliché markdown headings and strip stray leading # markers
      cleaned = cleaned
        .replace(CLICHE_HEADING_RE, '')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    return cleaned;
  }

  async function runRepairPass(draft, tellsBreakdown, sampling, signal) {
    const res = await fetch(`${GROQ_BASE}/chat/completions`, {
      method: 'POST',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.apiKey}`,
      },
      body: JSON.stringify({
        model: state.model,
        stream: false,
        temperature: Math.min(1.25, sampling.temperature + 0.08),
        frequency_penalty: Math.min(0.9, sampling.frequency_penalty + 0.05),
        presence_penalty: Math.min(0.9, sampling.presence_penalty + 0.05),
        messages: [
          {
            role: 'system',
            content: [
              'You are a blunt human copy editor doing a final cleanup pass.',
              `The draft still has these AI-writing patterns: ${tellsBreakdown.join(', ')}.`,
              'Rewrite ONLY the affected sentences so every single one of those patterns is gone and the prose sounds ordinary, direct, and uneven like real speech or journalism.',
              'Keep all facts, numbers, names, and dates accurate. Do NOT add markdown headings, em-dashes, colons before lists, "For decades", "From X to today\'s Y", "not only/just... but", or dramatic closers.',
              'Output ONLY the cleaned text with no notes or explanations.',
            ].join('\n'),
          },
          { role: 'user', content: draft },
        ],
      }),
    });

    if (!res.ok) return '';
    const data = await res.json();
    const content = data.choices?.[0]?.message?.content || '';
    return postProcessOutput(content);
  }

  function cleanModelOutput(text) {
    // Strip any stray reasoning tags emitted inline by reasoning models
    return text.replace(/<think>[\s\S]*?<\/think>\s*/gi, '').replace(/^<think>[\s\S]*$/i, '');
  }

  function setGenerating(busy) {
    els.humanizeBtn.disabled = busy;
    els.humanizeLabel.textContent = busy ? 'Humanizing…' : 'Humanize Text';
    els.stopBtn.classList.toggle('hidden', !busy);
    if (busy) els.retryBtn.classList.add('hidden');
  }

  function clearOutput() {
    stopPipelineTimer();
    state.lastOutput = '';
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.pipelineCard.classList.add('hidden');
    els.diffView.innerHTML = '';
    els.diffView.classList.add('hidden');
    els.outputPlaceholder.innerHTML = 'Your rewritten text will appear here. Click <strong>Humanize Text</strong> to run the 6-step pipeline.';
    els.outputPlaceholder.classList.remove('hidden');
    els.copyBtn.disabled = true;
    els.downloadBtn.disabled = true;
    els.retryBtn.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputStats.textContent = '0 words';
    els.passIndicator.textContent = els.twoPass?.checked ? '6-step pipeline → Groq API' : 'Direct stream → Groq API';
    renderInsights(els.outputInsights, els.outputTellsBar, '');
  }

  function clearOutputIfEmpty() {
    if (!state.lastOutput) clearOutput();
  }

  function renderOutputView() {
    if (!state.lastOutput) return;
    if (state.view === 'diff') {
      els.outputText.classList.add('hidden');
      els.diffView.classList.remove('hidden');
      renderDiff(state.lastInput || els.inputText.value.trim(), state.lastOutput);
    } else {
      els.diffView.classList.add('hidden');
      els.outputText.classList.remove('hidden');
    }
  }

  function renderDiff(oldText, newText) {
    const a = tokenize(oldText);
    const b = tokenize(newText);

    // Guard against huge inputs locking up the browser tab
    if (a.length * b.length > 90000) {
      els.diffView.textContent = newText;
      return;
    }

    const m = a.length;
    const n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
        else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }

    const frag = document.createDocumentFragment();
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) {
        frag.appendChild(document.createTextNode(a[i]));
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        const span = document.createElement('span');
        span.className = 'diff-del';
        span.textContent = a[i];
        frag.appendChild(span);
        i++;
      } else {
        const span = document.createElement('span');
        span.className = 'diff-add';
        span.textContent = b[j];
        frag.appendChild(span);
        j++;
      }
    }
    while (i < m) {
      const span = document.createElement('span');
      span.className = 'diff-del';
      span.textContent = a[i++];
      frag.appendChild(span);
    }
    while (j < n) {
      const span = document.createElement('span');
      span.className = 'diff-add';
      span.textContent = b[j++];
      frag.appendChild(span);
    }

    els.diffView.innerHTML = '';
    els.diffView.appendChild(frag);
  }

  function tokenize(text) {
    return text.match(/\s+|\S+/g) || [];
  }

  function countWords(text) {
    const trimmed = text.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }

  function detectAITells(text) {
    const words = countWords(text);
    if (!words) return { words: 0, rhythm: '—', total: 0, breakdown: [] };

    const sentences = text
      .split(/[.!?]+/)
      .map((s) => countWords(s))
      .filter((n) => n > 0);

    let rhythm = '—';
    let flatRhythm = false;
    if (sentences.length >= 2) {
      const mean = sentences.reduce((a, b) => a + b, 0) / sentences.length;
      const variance = sentences.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sentences.length;
      const std = Math.sqrt(variance);
      const cv = mean ? std / mean : 0;
      if (cv >= 0.45) rhythm = 'Varied';
      else if (cv >= 0.25) rhythm = 'Moderate';
      else {
        rhythm = 'Flat';
        flatRhythm = sentences.length >= 3;
      }
    }

    const breakdown = [];
    let total = 0;

    const emDashes = (text.match(/—/g) || []).length;
    if (emDashes > 0) {
      breakdown.push(`${emDashes} em-dash${emDashes === 1 ? '' : 'es'}`);
      total += emDashes;
    }

    const headings = (text.match(CLICHE_HEADING_RE) || []).length;
    if (headings > 0) {
      breakdown.push(`${headings} cliché heading${headings === 1 ? '' : 's'}`);
      total += headings;
    }

    const gerundLists = (text.match(COLON_GERUND_LIST_RE) || []).length;
    if (gerundLists > 0) {
      breakdown.push(`${gerundLists} colon -ing list${gerundLists === 1 ? '' : 's'}`);
      total += gerundLists;
    }

    const threeLists = (text.match(COLON_THREE_LIST_RE) || []).length;
    if (threeLists > 0) {
      breakdown.push(`${threeLists} colon 3-item list${threeLists === 1 ? '' : 's'}`);
      total += threeLists;
    }

    for (const pat of CONTRAST_PATTERNS) {
      const count = (text.match(pat.re) || []).length;
      if (count > 0) {
        breakdown.push(`${count} ${pat.label}`);
        total += count;
      }
    }

    const lower = text.toLowerCase();
    let cliches = 0;
    for (const phrase of AI_CLICHES) {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'g');
      const matches = lower.match(re);
      if (matches) cliches += matches.length;
    }
    if (cliches > 0) {
      breakdown.push(`${cliches} AI phrase${cliches === 1 ? '' : 's'}`);
      total += cliches;
    }

    if (flatRhythm) {
      breakdown.push('uniform rhythm');
      total += 1;
    }

    return { words, rhythm, total, breakdown };
  }

  function renderInsights(container, tellsBar, text) {
    const { words, rhythm, total, breakdown } = detectAITells(text);
    const spans = container.querySelectorAll('strong');
    if (spans[0]) spans[0].textContent = rhythm;
    if (spans[1]) {
      spans[1].textContent = String(total);
      spans[1].className = words ? (total === 0 ? 'tell-good' : 'tell-bad') : '';
    }

    if (!tellsBar) return;
    tellsBar.innerHTML = '';
    if (!words) {
      tellsBar.classList.add('hidden');
      return;
    }

    tellsBar.classList.remove('hidden');
    if (total === 0) {
      const chip = document.createElement('span');
      chip.className = 'tell-tag clean';
      chip.textContent = 'No structural AI tells flagged';
      tellsBar.appendChild(chip);
      return;
    }

    breakdown.forEach((label) => {
      const chip = document.createElement('span');
      chip.className = 'tell-tag';
      chip.textContent = label;
      tellsBar.appendChild(chip);
    });
  }

  function updateInputMetrics() {
    const text = els.inputText.value;
    const words = countWords(text);
    els.inputStats.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    renderInsights(els.inputInsights, els.inputTellsBar, text);
  }

  function updateOutputMetrics() {
    const outWords = countWords(state.lastOutput);
    const inWords = countWords(state.lastInput || els.inputText.value);
    els.outputStats.textContent = `${outWords} ${outWords === 1 ? 'word' : 'words'}`;
    renderInsights(els.outputInsights, els.outputTellsBar, state.lastOutput);

    if (outWords > 0 && inWords > 0) {
      const diff = outWords - inWords;
      const pct = Math.round((diff / inWords) * 100);
      els.wordDelta.textContent = `${diff >= 0 ? '+' : ''}${pct}%`;
      els.wordDelta.className = `meta-pill delta ${diff > 0 ? 'positive' : diff < 0 ? 'negative' : ''}`;
      els.wordDelta.classList.remove('hidden');
    } else {
      els.wordDelta.classList.add('hidden');
    }
  }

  function addHistoryEntry(input, output) {
    state.history.unshift({
      id: Date.now(),
      timestamp: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      tone: state.tone,
      strength: STRENGTH_CONFIG[state.strength]?.label || 'Balanced',
      model: state.model,
      input,
      output,
    });
    state.history = state.history.slice(0, 15);
    saveHistory();
  }

  function updateHistoryBadge() {
    const n = state.history.length;
    els.historyCount.textContent = String(n);
    els.historyCount.classList.toggle('hidden', n === 0);
  }

  function renderHistory() {
    els.historyList.innerHTML = '';
    if (!state.history.length) {
      const empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = 'No rewrites saved yet. Your last 15 runs will appear here locally.';
      els.historyList.appendChild(empty);
      return;
    }

    state.history.forEach((item) => {
      const card = document.createElement('div');
      card.className = 'history-item';

      const meta = document.createElement('div');
      meta.className = 'history-meta';
      meta.innerHTML = `<span></span><span></span>`;
      meta.children[0].textContent = `${capitalize(item.tone)} · ${item.strength}`;
      meta.children[1].textContent = item.timestamp;

      const preview = document.createElement('div');
      preview.className = 'history-preview';
      preview.textContent = item.output;

      const actions = document.createElement('div');
      actions.className = 'history-actions';

      const restoreBtn = document.createElement('button');
      restoreBtn.type = 'button';
      restoreBtn.className = 'btn btn-outline btn-sm';
      restoreBtn.textContent = 'Load';
      restoreBtn.addEventListener('click', () => {
        els.inputText.value = item.input;
        state.lastInput = item.input;
        state.lastOutput = item.output;
        els.outputPlaceholder.classList.add('hidden');
        els.outputText.textContent = item.output;
        els.copyBtn.disabled = false;
        els.downloadBtn.disabled = false;
        els.retryBtn.classList.remove('hidden');
        updateInputMetrics();
        updateOutputMetrics();
        renderOutputView();
        els.historyDrawer.close();
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost btn-sm danger-text';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => {
        state.history = state.history.filter((h) => h.id !== item.id);
        saveHistory();
        renderHistory();
      });

      actions.append(restoreBtn, delBtn);
      card.append(meta, preview, actions);
      els.historyList.appendChild(card);
    });
  }

  async function readErrorMessage(response) {
    try {
      const data = await response.json();
      return data?.error?.message || `HTTP ${response.status} ${response.statusText}`;
    } catch {
      return `HTTP ${response.status} ${response.statusText}`;
    }
  }

  function showAlert(msg, kind = 'error', actionLabel, actionFn) {
    els.alertText.textContent = msg;
    els.alertBanner.className = `alert ${kind === 'info' ? 'info' : ''}`;
    if (actionLabel && actionFn) {
      els.alertAction.textContent = actionLabel;
      els.alertAction.classList.remove('hidden');
      els.alertAction.onclick = () => {
        hideAlert();
        actionFn();
      };
    } else {
      els.alertAction.classList.add('hidden');
      els.alertAction.onclick = null;
    }
  }

  function hideAlert() {
    els.alertBanner.classList.add('hidden');
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 2200);
  }

  function capitalize(str) {
    return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
  }

  init();
})();
