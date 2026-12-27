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
    natural: 'Write like a real person talking plainly to a smart friend. Clear, grounded, direct, and slightly uneven in rhythm. Contractions are fine when they sound normal.',
    casual: 'Use a relaxed, conversational everyday voice. Short plain sentences, normal contractions, simple words, zero formality.',
    professional: 'Write plainly and directly like an experienced colleague sending a real memo or article. Confident and crisp, with zero corporate buzzwords or stiff framing.',
    academic: 'Stay accurate and analytical, but write like a clear human researcher instead of a polished textbook generator. Direct verbs, no bloated transitions.',
    concise: 'Cut filler, buildup, and throat-clearing. Keep every key point in blunt, tight sentences.',
    storytelling: 'Use concrete details, simple verbs, and natural spoken cadence. Keep every fact accurate without theatrical phrasing.',
  };

  const STRENGTH_CONFIG = {
    1: {
      label: 'Light',
      temp: 0.65,
      freq: 0.15,
      pres: 0.1,
      guide: 'Fix robotic wording, remove AI contrast templates and em-dashes, and loosen stiff sentences without straying far from the original flow.',
    },
    2: {
      label: 'Balanced',
      temp: 0.88,
      freq: 0.3,
      pres: 0.25,
      guide: 'Rewrite solidly in a plain human voice. Break symmetrical sentence structures, vary length naturally, and drop every polished essay cliché.',
    },
    3: {
      label: 'Deep',
      temp: 1.05,
      freq: 0.45,
      pres: 0.35,
      guide: 'Rebuild from scratch with blunt, concrete wording and strongly varied sentence lengths (mix 4-9 word sentences with longer casual ones). Zero template symmetry or dramatic essay endings.',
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
    'a legacy of', 'repeatedly risked',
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
    tone: safeStorageGet(STORAGE.tone) || 'natural',
    strength: Number(safeStorageGet(STORAGE.strength)) || 2,
    view: 'clean',
    lastInput: '',
    lastNotes: '',
    lastOutput: '',
    controller: null,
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

  function buildDeconstructPrompt() {
    const rules = [
      'Convert the text below into plain, bare-bones factual notes in bullet form.',
      'Strip ALL rhetorical framing, metaphors, headings (like "The Path Forward" or "Conclusion"), em-dashes, contrast lines ("not just X, but Y"), dramatic closers, and polished wording.',
      'Keep every concrete fact, name, organization, statistic, date, place, and core argument accurately in simple everyday words.',
      'Do not add new facts or commentary. Output ONLY the plain bullet notes.',
    ];
    if (!els.keepFormatting.checked) {
      rules.push('Flatten markdown heading markers (like ##) into plain topic labels only if needed for grouping.');
    }
    return rules.join('\n- ');
  }

  function buildSystemPrompt(isVariation, fromNotes) {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.natural;
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];

    const rules = [
      fromNotes
        ? 'You are writing a fresh, plain-English draft based solely on the rough notes below. Write like a real person sitting down to explain the topic clearly.'
        : 'You are a sharp human editor rewriting AI-sounding text so it reads like a real person wrote it directly.',
      `Voice and tone: ${toneGuide}`,
      `Rewrite intensity: ${strength.guide}`,
      'Hard rules against AI writing patterns (follow strictly):',
      '1. Do NOT use em-dashes or parenthetical dash asides. Use commas, parentheses, or split into two normal sentences.',
      '2. Do NOT use contrast templates such as "not just X, but Y", "not only X, but also Y", "requires more than X", "goes beyond X", or "isn\'t merely X". State the point directly instead.',
      '3. Do NOT use textbook AI openers or sweeps like "For decades,", "For centuries,", "From [past] to today\'s [present]", or "X is not a modern invention / new phenomenon". Just start with the actual point in plain words.',
      '4. Do NOT write a colon followed by a neat 3- or 4-item list (either nouns like "lens: A, B, and C" or "-ing" verbs like "change: providing A, integrating B, and securing C"). Turn those into regular, uneven sentences.',
      '5. Do NOT use dramatic or grandiose essay phrases (such as "bear truth to power", "record of history remains half-told", "essential pillars", "impunity prevails", "institutional safety net", "fragile protection", "lethal environments", "navigate", "a stark reminder", "a testament to", "shed light on", "pave the way", "single lens", "breaking barriers", "a legacy of").',
      '6. Do NOT use stiff transition words or buzzwords (delve, tapestry, multifaceted, underscore, realm, embark, foster, leverage, seamless, harness, pivotal, ever-evolving, holistic, landscape, moreover, furthermore, nevertheless, consequently, in conclusion, ultimately, moving forward, "it is important to note").',
      '7. Vary sentence length noticeably. Mix short, blunt sentences (4 to 9 words) with longer, relaxed ones (18 to 28 words). Skip neat inspirational paragraph closers.',
      '8. Use ordinary, concrete verbs and everyday phrasing ("stick to", "pushed into", "got covered", "turned up", "still happens", "dragged on"). Slightly plain and direct beats polished and symmetrical.',
      '',
      'Style anchor (copy this plain human energy, not its topic):',
      'BAD (AI): "For decades, war reporting looked through a single lens: military strategy, troop movements, and the clash of weapons. From the Spanish Civil War to today\'s crises in Ukraine and Gaza, female correspondents have risked their lives. They document not only how wars are fought, but how they are endured."',
      'GOOD (Human): "Most war reporting used to stick to troop movements, weapons, and generals. Women pushed into those zones and changed what got covered. That goes back to the Spanish Civil War and keeps happening in Ukraine and Gaza today. Plenty of them risked their lives just to show how ordinary people get through the fighting."',
    ];

    if (els.keepFacts.checked) {
      rules.push('Keep every factual claim, statistic, name, date, and core argument accurate. Never invent facts.');
    }
    if (els.keepFormatting.checked) {
      rules.push('Keep paragraph breaks and structure, but rewrite cliché headings like "The Path Forward", "Conclusion", or "Final Thoughts" into plain grounded headings.');
    } else {
      rules.push('Output clean plain prose with natural paragraph breaks only. Do NOT include markdown headings (like ##), bold labels, or bullet symbols unless the content itself strictly needs a list.');
    }
    if (els.matchLength.checked) {
      rules.push('Keep the total length roughly close to the original (within about 15 percent).');
    }

    const custom = els.customPrompt.value.trim();
    if (custom) {
      rules.push(`Extra user instructions: ${custom}`);
    }

    if (isVariation) {
      rules.push('Write a genuinely different version: change sentence openings, phrasing, and paragraph pacing compared to a standard draft.');
    }

    rules.push('Output ONLY the final text. No preamble, no quotes around the output, no explanations, no commentary.');
    return rules.join('\n');
  }

  function getSamplingParams(isVariation) {
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const manualTemp = Number(els.tempRange.value);
    const baseTemp = manualTemp > 0 ? manualTemp : strength.temp;
    const temperature = Math.min(1.4, Math.max(0.2, Number((baseTemp + (isVariation ? 0.12 : 0)).toFixed(2))));
    const frequency_penalty = Math.min(1.0, Number((Number(els.freqPenaltyRange.value) + (isVariation ? 0.08 : 0)).toFixed(2)));
    const presence_penalty = Math.min(1.0, Number((Number(els.presPenaltyRange.value) + (isVariation ? 0.08 : 0)).toFixed(2)));
    return { temperature, frequency_penalty, presence_penalty };
  }

  async function extractPlainNotes(input, signal) {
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
        temperature: 0.25,
        messages: [
          { role: 'system', content: buildDeconstructPrompt() },
          { role: 'user', content: input },
        ],
      }),
    });

    if (!res.ok) {
      const msg = await readErrorMessage(res);
      throw Object.assign(new Error(msg), { status: res.status });
    }

    const data = await res.json();
    const content = cleanModelOutput(data.choices?.[0]?.message?.content || '').trim();
    if (!content) {
      throw new Error('Could not extract notes in step 1.');
    }
    return content;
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

    const useTwoPass = Boolean(els.twoPass && els.twoPass.checked);
    const sampling = getSamplingParams(isVariation);

    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    state.lastInput = input;
    state.lastOutput = '';

    setGenerating(true);
    els.outputPlaceholder.classList.remove('hidden');
    els.outputPlaceholder.textContent = useTwoPass
      ? 'Step 1/2: Stripping original phrasing down to bare notes…'
      : 'Rewriting…';
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.outputText.classList.remove('streaming');
    els.diffView.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputTellsBar.classList.add('hidden');
    els.passIndicator.textContent = useTwoPass ? 'Two-pass → Groq API' : 'Direct browser → Groq API';

    const startTime = performance.now();
    let rawOutput = '';

    try {
      let sourceForDraft = input;
      let fromNotes = false;

      if (useTwoPass) {
        if (isVariation && state.lastNotes && state.lastInput === input) {
          sourceForDraft = state.lastNotes;
        } else {
          sourceForDraft = await extractPlainNotes(input, state.controller.signal);
          state.lastNotes = sourceForDraft;
        }
        fromNotes = true;
        els.outputPlaceholder.textContent = 'Step 2/2: Drafting fresh human prose from notes…';
      } else {
        state.lastNotes = '';
      }

      els.outputPlaceholder.classList.add('hidden');
      els.outputText.classList.remove('hidden');
      els.outputText.classList.add('streaming');

      const userMessage = fromNotes
        ? `Write a natural, plain-English version using ONLY these notes (target around ${countWords(input)} words):\n\n${sourceForDraft}`
        : `Rewrite the following text so it reads naturally like a real human wrote it:\n\n${input}`;

      const response = await fetch(`${GROQ_BASE}/chat/completions`, {
        method: 'POST',
        signal: state.controller.signal,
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
            { role: 'system', content: buildSystemPrompt(isVariation, fromNotes) },
            { role: 'user', content: userMessage },
          ],
        }),
      });

      if (!response.ok) {
        const msg = await readErrorMessage(response);
        if (response.status === 401) {
          showAlert(`Invalid API key: ${msg}`, 'error', 'Update key', openSettings);
        } else if (response.status === 404 || /model/i.test(msg)) {
          showAlert(`${msg} Try picking another model in Settings.`, 'error', 'Open settings', openSettings);
        } else {
          showAlert(msg, 'error');
        }
        clearOutputIfEmpty();
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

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
            // Skip partial chunk lines
          }
        }
      }

      state.lastOutput = postProcessOutput(rawOutput);
      els.outputText.textContent = state.lastOutput;

      if (!state.lastOutput) {
        showAlert('Groq returned an empty response. Try another model or slightly shorter text.', 'error');
        clearOutputIfEmpty();
        return;
      }

      // Auto-repair pass when Two-pass is on and structural AI tells still slipped through
      let repaired = false;
      const initialCheck = detectAITells(state.lastOutput);
      if (useTwoPass && initialCheck.total > 0) {
        els.passIndicator.textContent = `Step 3/3: Fixing ${initialCheck.total} AI tell${initialCheck.total === 1 ? '' : 's'}…`;
        els.outputText.classList.add('streaming');
        try {
          const fixed = await runRepairPass(state.lastOutput, initialCheck.breakdown, sampling, state.controller.signal);
          if (fixed) {
            const fixedCheck = detectAITells(fixed);
            if (fixedCheck.total <= initialCheck.total) {
              state.lastOutput = fixed;
              els.outputText.textContent = state.lastOutput;
              repaired = true;
            }
          }
        } catch (repairErr) {
          if (repairErr.name === 'AbortError') throw repairErr;
          // Keep the good Pass 2 draft if repair call fails
        } finally {
          els.outputText.classList.remove('streaming');
        }
      }

      const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
      const passLabel = useTwoPass ? (repaired ? ' (3-pass)' : ' (2-pass)') : '';
      els.genTime.textContent = `${elapsed}s${passLabel}`;
      els.genTime.classList.remove('hidden');
      els.passIndicator.textContent = useTwoPass
        ? (repaired ? 'Auto-cleaned → Groq API' : 'Two-pass → Groq API')
        : 'Direct browser → Groq API';

      updateOutputMetrics();
      renderOutputView();
      addHistoryEntry(input, state.lastOutput);
      els.retryBtn.classList.remove('hidden');
      els.copyBtn.disabled = false;
      els.downloadBtn.disabled = false;
    } catch (err) {
      if (err.name === 'AbortError') {
        showToast('Generation stopped');
        state.lastOutput = cleanModelOutput(rawOutput).trim();
        els.outputText.textContent = state.lastOutput;
        updateOutputMetrics();
        if (state.lastOutput) {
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
    state.lastOutput = '';
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.diffView.innerHTML = '';
    els.diffView.classList.add('hidden');
    els.outputPlaceholder.textContent = 'Your rewritten text will stream here in real time.';
    els.outputPlaceholder.classList.remove('hidden');
    els.copyBtn.disabled = true;
    els.downloadBtn.disabled = true;
    els.retryBtn.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputStats.textContent = '0 words';
    els.passIndicator.textContent = els.twoPass?.checked ? 'Two-pass → Groq API' : 'Direct browser → Groq API';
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
