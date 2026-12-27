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
    natural: 'Write like a thoughtful, articulate human—warm, clear, and unforced. Use natural contractions where they fit.',
    casual: 'Use a relaxed, conversational everyday voice. Contractions, lighter phrasing, and approachable rhythm are great.',
    professional: 'Keep it crisp, confident, and workplace-ready without sounding corporate, stiff, or full of buzzwords.',
    academic: 'Maintain analytical clarity and scholarly credibility, but replace clunky filler and robotic phrasing with direct, lucid prose.',
    concise: 'Trim fluff, redundancy, and wordy lead-ins. Keep every essential point in tighter, punchier sentences.',
    storytelling: 'Give the prose natural flow, concrete phrasing, and engaging cadence while staying faithful to the original facts.',
  };

  const STRENGTH_CONFIG = {
    1: {
      label: 'Light',
      temp: 0.45,
      guide: 'Make subtle edits: smooth awkward phrasing, cut obvious clichés, and keep most of the original sentence structure intact.',
    },
    2: {
      label: 'Balanced',
      temp: 0.72,
      guide: 'Rewrite meaningfully for natural rhythm and human voice, varying sentence structure while staying closely aligned with the original flow.',
    },
    3: {
      label: 'Deep',
      temp: 0.9,
      guide: 'Re-express the ideas freshly from the ground up with genuinely varied sentence lengths, natural transitions, and zero template feel, without inventing facts.',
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
  ];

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
    keepFacts: $('keepFacts'),
    keepFormatting: $('keepFormatting'),
    matchLength: $('matchLength'),
    customPrompt: $('customPrompt'),
    alertBanner: $('alertBanner'),
    alertText: $('alertText'),
    alertAction: $('alertAction'),
    alertDismiss: $('alertDismiss'),
    inputText: $('inputText'),
    inputStats: $('inputStats'),
    inputInsights: $('inputInsights'),
    sampleBtn: $('sampleBtn'),
    pasteBtn: $('pasteBtn'),
    clearBtn: $('clearBtn'),
    outputStats: $('outputStats'),
    wordDelta: $('wordDelta'),
    outputInsights: $('outputInsights'),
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
    els.strengthLabel.textContent = STRENGTH_CONFIG[state.strength].label;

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
      els.strengthLabel.textContent = STRENGTH_CONFIG[state.strength].label;
      safeStorageSet(STORAGE.strength, String(state.strength));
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

  function buildSystemPrompt(isVariation) {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.natural;
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];

    const rules = [
      'You are an expert human editor who rewrites stiff, generic, or AI-sounding text so it reads naturally like a real person wrote it.',
      `Voice & tone: ${toneGuide}`,
      `Rewrite intensity: ${strength.guide}`,
      'Break predictable AI cadence: mix short, direct sentences with longer flowing ones so the rhythm feels genuinely human.',
      'Avoid overused AI clichés and filler transitions (such as: delve, tapestry, multifaceted, underscore, realm, embark, foster, leverage, seamless, harness, pivotal, testament, ever-evolving, holistic, moreover, furthermore, in conclusion, "it is important to note").',
      'Prefer plain, concrete wording and active voice over bloated abstractions.',
    ];

    if (els.keepFacts.checked) {
      rules.push('Preserve every factual claim, statistic, name, quote, date, and core argument accurately. Do not invent facts.');
    }
    if (els.keepFormatting.checked) {
      rules.push('Preserve paragraph breaks, bullet lists, headings, and markdown structure from the original.');
    }
    if (els.matchLength.checked) {
      rules.push('Keep the rewritten length roughly similar to the original (within about ±15%).');
    }

    const custom = els.customPrompt.value.trim();
    if (custom) {
      rules.push(`Extra user instructions: ${custom}`);
    }

    if (isVariation) {
      rules.push('Produce a fresh, noticeably different phrasing and sentence rhythm than a previous attempt.');
    }

    rules.push('Output ONLY the rewritten text. Do not include greetings, explanations, labels, quotes around the output, or reasoning notes.');
    return rules.join('\n- ');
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

    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const temperature = Math.min(1.05, strength.temp + (isVariation ? 0.12 : 0));

    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    state.lastInput = input;
    state.lastOutput = '';

    setGenerating(true);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.textContent = '';
    els.outputText.classList.remove('hidden');
    els.outputText.classList.add('streaming');
    els.diffView.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');

    const startTime = performance.now();
    let rawOutput = '';

    try {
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
          temperature,
          messages: [
            { role: 'system', content: buildSystemPrompt(isVariation) },
            { role: 'user', content: `Rewrite the following text:\n\n${input}` },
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

      state.lastOutput = cleanModelOutput(rawOutput).trim();
      els.outputText.textContent = state.lastOutput;

      if (!state.lastOutput) {
        showAlert('Groq returned an empty response. Try another model or slightly shorter text.', 'error');
        clearOutputIfEmpty();
        return;
      }

      const elapsed = ((performance.now() - startTime) / 1000).toFixed(2);
      els.genTime.textContent = `${elapsed}s`;
      els.genTime.classList.remove('hidden');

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
      } else {
        showAlert(`Network error: ${err.message || 'Check your internet connection.'}`, 'error');
        clearOutputIfEmpty();
      }
    } finally {
      els.outputText.classList.remove('streaming');
      setGenerating(false);
      state.controller = null;
    }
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
    els.outputPlaceholder.classList.remove('hidden');
    els.copyBtn.disabled = true;
    els.downloadBtn.disabled = true;
    els.retryBtn.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputStats.textContent = '0 words';
    renderInsights(els.outputInsights, '');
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

  function measureMetrics(text) {
    const words = countWords(text);
    if (!words) return { words: 0, rhythm: '—', cliches: 0 };

    const sentences = text
      .split(/[.!?]+/)
      .map((s) => countWords(s))
      .filter((n) => n > 0);

    let rhythm = '—';
    if (sentences.length >= 2) {
      const mean = sentences.reduce((a, b) => a + b, 0) / sentences.length;
      const variance = sentences.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sentences.length;
      const std = Math.sqrt(variance);
      const cv = mean ? std / mean : 0;
      if (cv >= 0.45) rhythm = 'Varied';
      else if (cv >= 0.25) rhythm = 'Moderate';
      else rhythm = 'Flat';
    }

    const lower = text.toLowerCase();
    let cliches = 0;
    for (const phrase of AI_CLICHES) {
      const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`\\b${escaped}\\b`, 'g');
      const matches = lower.match(re);
      if (matches) cliches += matches.length;
    }

    return { words, rhythm, cliches };
  }

  function renderInsights(container, text) {
    const { rhythm, cliches } = measureMetrics(text);
    const spans = container.querySelectorAll('strong');
    if (spans[0]) spans[0].textContent = rhythm;
    if (spans[1]) spans[1].textContent = String(cliches);
  }

  function updateInputMetrics() {
    const text = els.inputText.value;
    const words = countWords(text);
    els.inputStats.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    renderInsights(els.inputInsights, text);
  }

  function updateOutputMetrics() {
    const outWords = countWords(state.lastOutput);
    const inWords = countWords(state.lastInput || els.inputText.value);
    els.outputStats.textContent = `${outWords} ${outWords === 1 ? 'word' : 'words'}`;
    renderInsights(els.outputInsights, state.lastOutput);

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
