(() => {
  'use strict';

  const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
  const MYMEMORY_BASE = 'https://api.mymemory.translated.net/get';
  const GITHUB_API = 'https://api.github.com';
  const DEFAULT_GH_REPO = 'krishna000627-pixel/groq-humanizer';
  const DEFAULT_GH_BRANCH = 'main';
  const GH_WORKFLOW_FILE = 'humanize.yml';
  const GH_INPUT_PATH = 'input/web-job.txt';
  const GH_OUTPUT_PATH = 'output/web-job.humanized.txt';

  const STORAGE = {
    key: 'gemini_humanizer_api_key',
    ghToken: 'humanizer_gh_token',
    ghRepo: 'humanizer_gh_repo',
    ghBranch: 'humanizer_gh_branch',
    t5Model: 'humanizer_t5_model',
    keyMode: 'gemini_humanizer_key_storage',
    engine: 'gemini_humanizer_engine',
    translate: 'gemini_humanizer_translate',
    model: 'gemini_humanizer_model',
    models: 'gemini_humanizer_models_cache',
    tone: 'gemini_humanizer_tone',
    strength: 'gemini_humanizer_strength',
    theme: 'gemini_humanizer_theme',
    history: 'gemini_humanizer_history',
  };
  const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

  const DEFAULT_MODELS = [
    { id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash (Fast & balanced)' },
    { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (High free quota)' },
    { id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite (Legacy fast)' },
  ];

  const NON_TEXT_MODEL_RE = /(imagen|veo|tts|embed|aqa|audio|robotics|computer-use|vision-only|nano-banana)/i;

  const LANG_NAMES = {
    en: 'English',
    de: 'German',
    fr: 'French',
    es: 'Spanish',
    ja: 'Japanese',
  };

  const TONE_GUIDES = {
    plain: 'Write in ordinary, literal, unpretentious English. Simple verbs, everyday nouns, no dramatic flair.',
    natural: 'Write like a real person explaining something plainly. Clear, grounded, and easy to read.',
    casual: 'Use a relaxed, conversational everyday voice. Simple words and light phrasing.',
    professional: 'Write plainly and directly like a colleague sending a real memo. Crisp and ordinary, zero corporate buzzwords.',
    academic: 'Stay accurate and analytical, using clear everyday academic phrasing instead of inflated jargon.',
    concise: 'Trim filler and redundant clauses while keeping every fact accurate in plain direct sentences.',
  };

  const STRENGTH_CONFIG = {
    1: {
      label: 'Light',
      temp: 0.55,
      guide: 'Paraphrase each sentence lightly in plain words while keeping sentence order close to the original.',
    },
    2: {
      label: 'Balanced',
      temp: 0.72,
      guide: 'Paraphrase each sentence with fresh ordinary wording and reshuffle clauses naturally without adding drama.',
    },
    3: {
      label: 'Deep',
      temp: 0.9,
      guide: 'Reword sentences thoroughly using plain vocabulary, natural passive or "with X doing Y" phrasing where it fits, and zero literary flourish.',
    },
  };

  // Keyless client-side phrase replacements (ordered longest-first)
  const KEYLESS_PHRASES = [
    [/\bit is important to note that\s+/gi, ''],
    [/\bit is worth noting that\s+/gi, ''],
    [/\bplays a crucial role in\b/gi, 'matters a lot in'],
    [/\bplays a pivotal role in\b/gi, 'is important in'],
    [/\bin today['’]s ever-evolving\b/gi, 'in today’s changing'],
    [/\bserves as a testament to\b/gi, 'shows'],
    [/\ba testament to\b/gi, 'proof of'],
    [/\bin conclusion,?\s+/gi, 'In short, '],
    [/\bat the end of the day,?\s+/gi, 'In the end, '],
    [/\bfor the purpose of\b/gi, 'to'],
    [/\bin order to\b/gi, 'to'],
    [/\bdue to the fact that\b/gi, 'because'],
    [/\bwith regard to\b/gi, 'about'],
    [/\bin addition to\b/gi, 'besides'],
    [/\bon the other hand,?\s*/gi, 'Still, '],
    [/\bfurthermore,?\s*/gi, 'Also, '],
    [/\bmoreover,?\s*/gi, 'Also, '],
    [/\bnevertheless,?\s*/gi, 'Still, '],
    [/\bconsequently,?\s*/gi, 'So, '],
    [/\bsubsequently,?\s*/gi, 'Later, '],
    [/\bhowever,?\s*/gi, 'But '],
    [/\btherefore,?\s*/gi, 'So '],
    [/\bthus,?\s*/gi, 'So '],
    [/\badditionally,?\s*/gi, 'Also, '],
    [/\balmost a century\b/gi, 'almost 100 years'],
    [/\bnearly a century\b/gi, 'almost 100 years'],
    [/\bbear truth to power\b/gi, 'report the truth'],
    [/\bremains half-told\b/gi, 'is incomplete'],
    [/\bessential pillars of\b/gi, 'central parts of'],
    [/\binstitutional safety net\b/gi, 'workplace support'],
    [/\bfragile protection\b/gi, 'weak protection'],
    [/\blethal environments\b/gi, 'dangerous areas'],
    [/\bin harm['’]s way\b/gi, 'in danger'],
    [/\bin the shadows\b/gi, 'out of view'],
    [/\bsingle lens\b/gi, 'narrow angle'],
    [/\bbreaking barriers\b/gi, 'pushing past restrictions'],
    [/\bnot a modern invention\b/gi, 'not new'],
    [/\bnot a new phenomenon\b/gi, 'not new'],
    [/\brequires more than\b/gi, 'takes more than'],
    [/\bcaptured images\b/gi, 'took photographs'],
    [/\bslipped into\b/gi, 'entered'],
    [/\berupted\b/gi, 'began'],
    [/\blargely barred\b/gi, 'mostly kept'],
    [/\bofficial accreditation\b/gi, 'official press passes'],
    [/\bseamless(ly)?\b/gi, (_, ly) => (ly ? 'smoothly' : 'smooth')],
    [/\bmultifaceted\b/gi, 'complex'],
    [/\bcomprehensive\b/gi, 'full'],
    [/\bholistic\b/gi, 'broad'],
    [/\brobust\b/gi, 'strong'],
    [/\bpivotal\b/gi, 'key'],
    [/\bintricate\b/gi, 'detailed'],
    [/\bnumerous\b/gi, 'many'],
    [/\bapproximately\b/gi, 'about'],
    [/\butiliz(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'use', es: 'uses', ed: 'used', ing: 'using' }[s.toLowerCase()])],
    [/\bleverag(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'use', es: 'uses', ed: 'used', ing: 'using' }[s.toLowerCase()])],
    [/\bfacilitat(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'help', es: 'helps', ed: 'helped', ing: 'helping' }[s.toLowerCase()])],
    [/\bdemonstrat(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'show', es: 'shows', ed: 'shown', ing: 'showing' }[s.toLowerCase()])],
    [/\bemphasiz(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'stress', es: 'stresses', ed: 'stressed', ing: 'stressing' }[s.toLowerCase()])],
    [/\bindividuals\b/gi, 'people'],
    [/\bcommenc(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'start', es: 'starts', ed: 'started', ing: 'starting' }[s.toLowerCase()])],
    [/\bembark(ed|ing)? on\b/gi, (_, s) => (s === 'ed' ? 'started' : s === 'ing' ? 'starting' : 'start')],
    [/\bfoster(s|ed|ing)?\b/gi, (_, s) => ({ '': 'build', s: 'builds', ed: 'built', ing: 'building' }[(s || '').toLowerCase()])],
    [/\bharness(es|ed|ing)?\b/gi, (_, s) => ({ '': 'use', es: 'uses', ed: 'used', ing: 'using' }[(s || '').toLowerCase()])],
    [/\bdelv(e|es|ed|ing) into\b/gi, (_, s) => ({ e: 'look into', es: 'looks into', ed: 'looked into', ing: 'looking into' }[s.toLowerCase()])],
    [/\bunderscor(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'highlight', es: 'highlights', ed: 'highlighted', ing: 'highlighting' }[s.toLowerCase()])],
    [/\bobtain(s|ed|ing)?\b/gi, (_, s) => ({ '': 'get', s: 'gets', ed: 'got', ing: 'getting' }[(s || '').toLowerCase()])],
    [/\bacquir(e|es|ed|ing)\b/gi, (_, s) => ({ e: 'get', es: 'gets', ed: 'got', ing: 'getting' }[s.toLowerCase()])],
    [/\bprior to\b/gi, 'before'],
    [/\bsubsequent to\b/gi, 'after'],
    [/\bwithin\b/gi, 'in'],
    [/\bwhilst\b/gi, 'while'],
    [/\bamongst\b/gi, 'among'],
    [/\bultimately,?\s*/gi, 'In the end, '],
    [/\bmoving forward,?\s*/gi, 'From here, '],
  ];

  const KEYLESS_VARIATION_SWAPS = [
    [/\boften\b/gi, 'frequently'],
    [/\bimportant\b/gi, 'key'],
    [/\bchanged\b/gi, 'shifted'],
    [/\bfocused on\b/gi, 'centered on'],
    [/\bshow\b/gi, 'point out'],
    [/\bhelp\b/gi, 'support'],
    [/\bstart\b/gi, 'begin'],
    [/\bstarted\b/gi, 'began'],
    [/\bmany\b/gi, 'a lot of'],
  ];

  const CONTRACTIONS = [
    [/\bdo not\b/gi, "don't"],
    [/\bdoes not\b/gi, "doesn't"],
    [/\bdid not\b/gi, "didn't"],
    [/\bcannot\b/gi, "can't"],
    [/\bcan not\b/gi, "can't"],
    [/\bwill not\b/gi, "won't"],
    [/\bwould not\b/gi, "wouldn't"],
    [/\bcould not\b/gi, "couldn't"],
    [/\bshould not\b/gi, "shouldn't"],
    [/\bis not\b/gi, "isn't"],
    [/\bare not\b/gi, "aren't"],
    [/\bwas not\b/gi, "wasn't"],
    [/\bwere not\b/gi, "weren't"],
    [/\bhave not\b/gi, "haven't"],
    [/\bhas not\b/gi, "hasn't"],
    [/\bhad not\b/gi, "hadn't"],
    [/\bit is\b/gi, "it's"],
    [/\bthat is\b/gi, "that's"],
    [/\bthey are\b/gi, "they're"],
  ];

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
    engineGroup: $('engineGroup'),
    translateSelect: $('translateSelect'),
    toneGroup: $('toneGroup'),
    strengthRange: $('strengthRange'),
    strengthLabel: $('strengthLabel'),
    geminiModelGroup: $('geminiModelGroup'),
    modelQuickSelect: $('modelQuickSelect'),
    t5ModelGroup: $('t5ModelGroup'),
    t5ModelSelect: $('t5ModelSelect'),
    usePipeline: $('usePipeline'),
    keepFacts: $('keepFacts'),
    keepFormatting: $('keepFormatting'),
    useContractions: $('useContractions'),
    advancedDetails: $('advancedDetails'),
    customPrompt: $('customPrompt'),
    tempRange: $('tempRange'),
    tempLabel: $('tempLabel'),
    topPRange: $('topPRange'),
    topPLabel: $('topPLabel'),
    googleBridgeTopBtn: $('googleBridgeTopBtn'),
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
    actionRunLink: $('actionRunLink'),
    pipelineToggleBtn: $('pipelineToggleBtn'),
    pipelineFill: $('pipelineFill'),
    pipelineSteps: $('pipelineSteps'),
    step1Text: $('step1Text'),
    rewriteStepText: $('rewriteStepText'),
    step3Text: $('step3Text'),
    translateStepText: $('translateStepText'),
    step5Text: $('step5Text'),
    step6Text: $('step6Text'),
    outputText: $('outputText'),
    diffView: $('diffView'),
    googleBridgeBtn: $('googleBridgeBtn'),
    copyBtn: $('copyBtn'),
    downloadBtn: $('downloadBtn'),
    humanizeBtn: $('humanizeBtn'),
    humanizeLabel: $('humanizeLabel'),
    stopBtn: $('stopBtn'),
    retryBtn: $('retryBtn'),
    pullLatestBtn: $('pullLatestBtn'),
    settingsModal: $('settingsModal'),
    settingsForm: $('settingsForm'),
    closeSettingsBtn: $('closeSettingsBtn'),
    ghTokenInput: $('ghTokenInput'),
    toggleGhVisBtn: $('toggleGhVisBtn'),
    ghRepoInput: $('ghRepoInput'),
    ghBranchInput: $('ghBranchInput'),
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
    ghToken: '',
    ghRepo: DEFAULT_GH_REPO,
    ghBranch: DEFAULT_GH_BRANCH,
    t5Model: 'humarin/chatgpt_paraphraser_on_T5_base',
    activeRunId: null,
    keyStorage: 'cookie',
    engine: 'keyless',
    translatePath: 'de',
    model: DEFAULT_MODELS[0].id,
    models: loadCachedModels(),
    tone: 'plain',
    strength: 2,
    view: 'clean',
    lastInput: '',
    lastOutput: '',
    controller: null,
    timerInterval: null,
    history: loadHistory(),
    toastTimer: null,
  };

  // ---------- Storage & Cookie Helpers ----------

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
        if (part.startsWith(target)) return decodeURIComponent(part.slice(target.length));
      }
    } catch {
      // ignore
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
      if (window.location && window.location.protocol === 'https:') attrs.push('Secure');
      document.cookie = attrs.join('; ');
      return maxAgeSeconds <= 0 || getCookie(name) === value;
    } catch {
      return false;
    }
  }

  function deleteCookie(name) {
    setCookie(name, '', 0);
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
      // ignore
    }
  }

  function safeRemoveStorage(k) {
    try {
      localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }

  function loadSecret(storageName) {
    const fromCookie = getCookie(storageName).trim();
    if (fromCookie) return { key: fromCookie, mode: 'cookie' };
    const fromLocal = safeStorageGet(storageName).trim();
    if (fromLocal) return { key: fromLocal, mode: 'localStorage' };
    const preferred = safeStorageGet(STORAGE.keyMode, 'cookie');
    return { key: '', mode: preferred === 'localStorage' ? 'localStorage' : 'cookie' };
  }

  function saveSecret(storageName, key, mode) {
    const chosen = mode === 'localStorage' ? 'localStorage' : 'cookie';
    if (!key) {
      deleteCookie(storageName);
      safeRemoveStorage(storageName);
      return { savedTo: chosen, fellBack: false };
    }
    if (chosen === 'cookie') {
      if (setCookie(storageName, key)) {
        safeRemoveStorage(storageName);
        return { savedTo: 'cookie', fellBack: false };
      }
      safeStorageSet(storageName, key);
      return { savedTo: 'localStorage', fellBack: true };
    }
    deleteCookie(storageName);
    safeStorageSet(storageName, key);
    return { savedTo: 'localStorage', fellBack: false };
  }

  function loadApiKey() {
    return loadSecret(STORAGE.key);
  }

  function saveApiKey(key, mode) {
    state.apiKey = key;
    const res = saveSecret(STORAGE.key, key, mode);
    state.keyStorage = res.savedTo;
    safeStorageSet(STORAGE.keyMode, res.savedTo);
    return res;
  }

  function saveGhToken(token, mode) {
    state.ghToken = token;
    const res = saveSecret(STORAGE.ghToken, token, mode);
    state.keyStorage = res.savedTo;
    safeStorageSet(STORAGE.keyMode, res.savedTo);
    return res;
  }

  function clearAllKeys() {
    state.apiKey = '';
    state.ghToken = '';
    deleteCookie(STORAGE.key);
    safeRemoveStorage(STORAGE.key);
    deleteCookie(STORAGE.ghToken);
    safeRemoveStorage(STORAGE.ghToken);
  }

  function updateStorageHelp() {
    if (els.keyStorageSelect.value === 'cookie') {
      els.storageHelp.innerHTML = 'Scoped to this site path, expires in 30 days, uses <code>SameSite=Strict</code> and <code>Secure</code> on HTTPS.';
    } else {
      els.storageHelp.innerHTML = 'Stored persistently in this browser\'s <code>localStorage</code> until removed.';
    }
  }

  function loadCachedModels() {
    try {
      const raw = safeStorageGet(STORAGE.models);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      // ignore
    }
    return DEFAULT_MODELS.slice();
  }

  function loadHistory() {
    try {
      const raw = safeStorageGet(STORAGE.history);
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

  // ---------- Init & Events ----------

  function init() {
    const loaded = loadApiKey();
    const loadedGh = loadSecret(STORAGE.ghToken);
    state.apiKey = loaded.key;
    state.ghToken = loadedGh.key;
    state.ghRepo = safeStorageGet(STORAGE.ghRepo, DEFAULT_GH_REPO).trim() || DEFAULT_GH_REPO;
    state.ghBranch = safeStorageGet(STORAGE.ghBranch, DEFAULT_GH_BRANCH).trim() || DEFAULT_GH_BRANCH;
    state.t5Model = safeStorageGet(STORAGE.t5Model, 'humarin/chatgpt_paraphraser_on_T5_base');
    state.keyStorage = loadedGh.key ? loadedGh.mode : loaded.mode;
    state.model = safeStorageGet(STORAGE.model, DEFAULT_MODELS[0].id);
    const defaultEngine = state.ghToken ? 't5action' : (state.apiKey ? 'gemini' : 'keyless');
    state.engine = safeStorageGet(STORAGE.engine, defaultEngine);
    if (!['keyless', 'gemini', 't5action'].includes(state.engine)) state.engine = defaultEngine;
    state.translatePath = safeStorageGet(STORAGE.translate, 'de');
    state.tone = safeStorageGet(STORAGE.tone, 'plain');
    if (!TONE_GUIDES[state.tone]) state.tone = 'plain';
    state.strength = Number(safeStorageGet(STORAGE.strength)) || 2;
    if (![1, 2, 3].includes(state.strength)) state.strength = 2;

    const savedTheme = safeStorageGet(STORAGE.theme);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = savedTheme || (prefersDark ? 'dark' : 'light');

    els.translateSelect.value = state.translatePath;
    if (!els.translateSelect.value) {
      els.translateSelect.value = 'de';
      state.translatePath = 'de';
    }
    els.t5ModelSelect.value = state.t5Model;

    applyEngineUI(state.engine);
    applyToneUI(state.tone);
    els.strengthRange.value = String(state.strength);
    const cfg = STRENGTH_CONFIG[state.strength];
    els.strengthLabel.textContent = cfg.label;
    els.tempLabel.textContent = `Auto (${cfg.temp.toFixed(2)})`;

    renderModelOptions();
    updateKeyStatus();
    updatePassIndicator();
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

    els.engineGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-engine]');
      if (!btn) return;
      state.engine = btn.dataset.engine;
      safeStorageSet(STORAGE.engine, state.engine);
      applyEngineUI(state.engine);
      updatePassIndicator();
    });

    els.translateSelect.addEventListener('change', () => {
      state.translatePath = els.translateSelect.value;
      safeStorageSet(STORAGE.translate, state.translatePath);
      updatePassIndicator();
    });

    els.toneGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tone]');
      if (!btn) return;
      state.tone = btn.dataset.tone;
      if (!TONE_GUIDES[state.tone]) state.tone = 'plain';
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
    });

    els.tempRange.addEventListener('input', () => {
      const val = Number(els.tempRange.value);
      const cfg = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
      els.tempLabel.textContent = val === 0 ? `Auto (${cfg.temp.toFixed(2)})` : val.toFixed(2);
    });

    els.topPRange.addEventListener('input', () => {
      els.topPLabel.textContent = Number(els.topPRange.value).toFixed(2);
    });

    els.t5ModelSelect.addEventListener('change', () => {
      state.t5Model = els.t5ModelSelect.value;
      safeStorageSet(STORAGE.t5Model, state.t5Model);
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

    els.outputText.addEventListener('input', () => {
      state.lastOutput = els.outputText.textContent || '';
      updateOutputMetrics();
    });

    els.pipelineToggleBtn.addEventListener('click', () => {
      const collapsed = els.pipelineCard.classList.toggle('collapsed');
      els.pipelineToggleBtn.textContent = collapsed ? 'Steps' : 'Hide';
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

    els.googleBridgeBtn.addEventListener('click', () => openGoogleTranslate(state.lastOutput || els.inputText.value));
    els.googleBridgeTopBtn.addEventListener('click', () => openGoogleTranslate(state.lastOutput || els.inputText.value));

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
    els.pullLatestBtn.addEventListener('click', fetchLatestT5Output);
    els.stopBtn.addEventListener('click', async () => {
      if (state.controller) state.controller.abort();
      if (state.activeRunId && state.ghToken) {
        try {
          await ghFetch(`/repos/${state.ghRepo}/actions/runs/${state.activeRunId}/cancel`, { method: 'POST' });
        } catch {
          // ignore cancel errors
        }
        state.activeRunId = null;
      }
    });

    els.alertDismiss.addEventListener('click', hideAlert);

    // Settings modal
    els.keyBtn.addEventListener('click', openSettings);
    els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.close());
    els.settingsModal.addEventListener('click', (e) => {
      if (e.target === els.settingsModal) els.settingsModal.close();
    });

    els.toggleGhVisBtn.addEventListener('click', () => {
      const hidden = els.ghTokenInput.type === 'password';
      els.ghTokenInput.type = hidden ? 'text' : 'password';
      els.toggleGhVisBtn.textContent = hidden ? 'Hide' : 'Show';
    });

    els.toggleKeyVisBtn.addEventListener('click', () => {
      const hidden = els.apiKeyInput.type === 'password';
      els.apiKeyInput.type = hidden ? 'text' : 'password';
      els.toggleKeyVisBtn.textContent = hidden ? 'Hide' : 'Show';
    });

    els.keyStorageSelect.addEventListener('change', updateStorageHelp);

    els.clearKeyBtn.addEventListener('click', () => {
      clearAllKeys();
      els.apiKeyInput.value = '';
      els.ghTokenInput.value = '';
      updateKeyStatus();
      setSettingsFeedback('Removed saved GitHub token and Gemini key from this browser.', 'ok');
    });

    els.refreshModelsBtn.addEventListener('click', async () => {
      const candidateKey = els.apiKeyInput.value.trim() || state.apiKey;
      if (!candidateKey) {
        setSettingsFeedback('Enter a Gemini API key first to load models.', 'err');
        return;
      }
      await fetchAndCacheModels(candidateKey, true);
    });

    els.testKeyBtn.addEventListener('click', async () => {
      const candidateGemini = els.apiKeyInput.value.trim();
      const candidateGh = els.ghTokenInput.value.trim();
      const repo = els.ghRepoInput.value.trim() || DEFAULT_GH_REPO;
      const branch = els.ghBranchInput.value.trim() || DEFAULT_GH_BRANCH;
      if (!candidateGemini && !candidateGh) {
        setSettingsFeedback('Enter a GitHub token and/or a Gemini API key to test.', 'err');
        return;
      }
      els.testKeyBtn.disabled = true;
      els.testKeyBtn.textContent = 'Checking…';
      const notes = [];
      try {
        if (candidateGh) {
          const check = await fetch(`${GITHUB_API}/repos/${repo}`, {
            headers: {
              Authorization: `Bearer ${candidateGh}`,
              Accept: 'application/vnd.github+json',
            },
          });
          if (!check.ok) {
            const msg = await readErrorMessage(check);
            throw new Error(`GitHub check failed: ${msg}`);
          }
          const repoData = await check.json();
          if (!repoData.permissions?.push) {
            throw new Error('GitHub token connected, but lacks write permission (Contents + Actions Read & write).');
          }
          state.ghRepo = repo;
          state.ghBranch = branch;
          safeStorageSet(STORAGE.ghRepo, repo);
          safeStorageSet(STORAGE.ghBranch, branch);
          const r = saveGhToken(candidateGh, els.keyStorageSelect.value);
          notes.push(`GitHub ✓ (${r.savedTo})`);
        }
        if (candidateGemini) {
          await fetchAndCacheModels(candidateGemini, false);
          const r = saveApiKey(candidateGemini, els.keyStorageSelect.value);
          commitSelectedModelFromModal();
          notes.push(`Gemini ✓ (${r.savedTo})`);
        }
        updateStorageHelp();
        updateKeyStatus();
        hideAlert();
        setSettingsFeedback(`Connected: ${notes.join(' · ')}`, 'ok');
      } catch (err) {
        setSettingsFeedback(err.message || 'Could not validate credentials.', 'err');
      } finally {
        els.testKeyBtn.disabled = false;
        els.testKeyBtn.textContent = 'Test & Save';
      }
    });

    els.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const mode = els.keyStorageSelect.value;
      const candidateGemini = els.apiKeyInput.value.trim();
      const candidateGh = els.ghTokenInput.value.trim();
      state.ghRepo = els.ghRepoInput.value.trim() || DEFAULT_GH_REPO;
      state.ghBranch = els.ghBranchInput.value.trim() || DEFAULT_GH_BRANCH;
      safeStorageSet(STORAGE.ghRepo, state.ghRepo);
      safeStorageSet(STORAGE.ghBranch, state.ghBranch);
      if (candidateGh) saveGhToken(candidateGh, mode);
      if (candidateGemini) saveApiKey(candidateGemini, mode);
      state.keyStorage = mode === 'localStorage' ? 'localStorage' : 'cookie';
      safeStorageSet(STORAGE.keyMode, state.keyStorage);
      commitSelectedModelFromModal();
      updateKeyStatus();
      hideAlert();
      els.settingsModal.close();
      showToast('Settings saved');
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

  function applyEngineUI(engine) {
    els.engineGroup.querySelectorAll('[data-engine]').forEach((btn) => {
      const active = btn.dataset.engine === engine;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    const isGemini = engine === 'gemini';
    const isT5 = engine === 't5action';
    els.geminiModelGroup.classList.toggle('hidden', !isGemini);
    els.t5ModelGroup.classList.toggle('hidden', !isT5);
    els.pullLatestBtn.classList.toggle('hidden', !(isT5 && state.ghToken));
    if (isT5) {
      els.step1Text.textContent = 'Uploading text to GitHub';
      els.rewriteStepText.textContent = 'Starting T5-base workflow';
      els.step3Text.textContent = 'Loading model & environment';
      els.translateStepText.textContent = 'Running T5-base line by line';
      els.step5Text.textContent = 'Fetching humanized output';
      els.step6Text.textContent = 'Ready';
    } else {
      els.step1Text.textContent = 'Reading your text';
      els.rewriteStepText.textContent = isGemini ? 'Rewriting sentence by sentence' : 'Keyless rephrasing';
      els.step3Text.textContent = 'Reshaping & keeping meaning';
      els.translateStepText.textContent = state.translatePath === 'none'
        ? 'Translation skipped'
        : `Translating (${['EN', ...state.translatePath.split(',').map((l) => l.toUpperCase()), 'EN'].join('→')})`;
      els.step5Text.textContent = 'Checking it reads human';
      els.step6Text.textContent = 'Ready';
    }
  }

  function applyToneUI(tone) {
    els.toneGroup.querySelectorAll('[data-tone]').forEach((btn) => {
      const active = btn.dataset.tone === tone;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  function updatePassIndicator() {
    if (state.engine === 't5action') {
      els.passIndicator.textContent = 'T5-base → GitHub Actions';
      return;
    }
    const transLabel = state.translatePath === 'none'
      ? ''
      : ` + MT (${['EN', ...state.translatePath.split(',').map((l) => l.toUpperCase()), 'EN'].join('→')})`;
    els.passIndicator.textContent = `${state.engine === 'gemini' ? 'Gemini API' : 'Keyless'}${transLabel}`;
  }

  function updateKeyStatus() {
    const hasAny = Boolean(state.ghToken || state.apiKey);
    els.keyDot.classList.toggle('connected', hasAny);
    if (state.ghToken && state.apiKey) els.keyBtnLabel.textContent = 'GH + Gemini Saved';
    else if (state.ghToken) els.keyBtnLabel.textContent = 'GitHub Saved';
    else if (state.apiKey) els.keyBtnLabel.textContent = 'Gemini Saved';
    else els.keyBtnLabel.textContent = 'Keys & Setup';
    els.pullLatestBtn.classList.toggle('hidden', !(state.engine === 't5action' && state.ghToken));
  }

  function openSettings() {
    els.ghTokenInput.value = state.ghToken;
    els.ghTokenInput.type = 'password';
    els.toggleGhVisBtn.textContent = 'Show';
    els.ghRepoInput.value = state.ghRepo;
    els.ghBranchInput.value = state.ghBranch;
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
      const custom = els.customModelInput.value.trim().replace(/^models\//, '');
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

  // ---------- Gemini API ----------

  async function fetchAndCacheModels(apiKey, showFeedback) {
    els.modelStatus.textContent = 'Loading models from Gemini…';
    const res = await fetch(`${GEMINI_BASE}/models?key=${encodeURIComponent(apiKey)}`);
    if (!res.ok) {
      const detail = await readErrorMessage(res);
      els.modelStatus.textContent = 'Could not load model list.';
      if (showFeedback) setSettingsFeedback(detail, 'err');
      throw new Error(detail);
    }

    const data = await res.json();
    const rawList = Array.isArray(data.models) ? data.models : [];
    const filtered = rawList
      .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
      .map((m) => ({
        id: String(m.name || '').replace(/^models\//, ''),
        label: m.displayName ? `${m.displayName} (${String(m.name || '').replace(/^models\//, '')})` : String(m.name || '').replace(/^models\//, ''),
      }))
      .filter((m) => m.id && /^gemini/i.test(m.id) && !NON_TEXT_MODEL_RE.test(m.id));

    if (!filtered.length) throw new Error('No Gemini text models returned for this API key.');

    filtered.sort((a, b) => {
      const score = (id) => {
        if (/flash-lite/i.test(id)) return 1;
        if (/flash/i.test(id)) return 0;
        if (/pro/i.test(id)) return 2;
        return 3;
      };
      const sa = score(a.id);
      const sb = score(b.id);
      if (sa !== sb) return sa - sb;
      return b.id.localeCompare(a.id);
    });

    state.models = filtered;
    if (!state.models.some((m) => m.id === state.model)) {
      state.model = state.models[0].id;
      safeStorageSet(STORAGE.model, state.model);
    }
    safeStorageSet(STORAGE.models, JSON.stringify(state.models));
    renderModelOptions();
    els.modelStatus.textContent = `Loaded ${state.models.length} Gemini models from your account.`;
    if (showFeedback) setSettingsFeedback(`Loaded ${state.models.length} Gemini models.`, 'ok');
  }

  async function callGemini({ system, user, temperature, topP, signal }) {
    const modelId = encodeURIComponent(state.model.replace(/^models\//, ''));
    const url = `${GEMINI_BASE}/models/${modelId}:generateContent?key=${encodeURIComponent(state.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: {
          temperature,
          topP,
        },
      }),
    });

    if (!res.ok) {
      const msg = await readErrorMessage(res);
      throw Object.assign(new Error(msg), { status: res.status });
    }
    const data = await res.json();
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p) => p.text || '').join('').trim();
    return cleanModelOutput(text);
  }

  function cleanModelOutput(text) {
    return text.replace(/<think>[\s\S]*?<\/think>\s*/gi, '').replace(/^<think>[\s\S]*$/i, '');
  }

  // ---------- Keyless Rephraser ----------

  function preserveCase(match, replacement) {
    if (!replacement) return replacement;
    if (match === match.toUpperCase() && match.length > 1) return replacement.toUpperCase();
    if (match[0] === match[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
    return replacement;
  }

  function localRephraseText(text, strength, isVariation) {
    const keepMd = Boolean(els.keepFormatting.checked);
    const lines = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const outParas = [];

    for (const rawBlock of lines) {
      let block = rawBlock;
      if (!keepMd) {
        if (CLICHE_HEADING_RE.test(block)) {
          CLICHE_HEADING_RE.lastIndex = 0;
          continue;
        }
        CLICHE_HEADING_RE.lastIndex = 0;
        block = block.replace(/^#{1,6}\s+/gm, '');
      }

      // Flatten em-dashes and AI contrast markers cleanly
      block = block.replace(/\s*—\s*/g, ', ');
      block = block.replace(/\bnot only\s+([^,.;!?]+?),?\s+but(?:\s+also)?\s+/gi, '$1 and also ');
      block = block.replace(/\bnot just\s+([^,.;!?]+?),?\s+but\s+/gi, '$1 and ');

      for (const [re, rep] of KEYLESS_PHRASES) {
        block = block.replace(re, (...args) => {
          const matched = args[0];
          const val = typeof rep === 'function' ? rep(...args) : rep;
          return preserveCase(matched, val);
        });
      }

      if (strength >= 2 && els.useContractions.checked && state.tone !== 'academic') {
        for (const [re, rep] of CONTRACTIONS) {
          block = block.replace(re, (m) => preserveCase(m, rep));
        }
      }

      if (strength >= 3 || isVariation) {
        for (const [re, rep] of KEYLESS_VARIATION_SWAPS) {
          block = block.replace(re, (m) => preserveCase(m, rep));
        }
      }

      block = block
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([,.;!?])/g, '$1')
        .replace(/([.!?]\s+)([a-z])/g, (_, p, c) => p + c.toUpperCase())
        .replace(/,\s*,+/g, ',')
        .replace(/,\s*\./g, '.')
        .trim();

      if (block) block = block[0].toUpperCase() + block.slice(1);
      if (block) outParas.push(block);
    }

    return outParas.join('\n\n');
  }

  // ---------- Keyless Round-Trip Translation (MyMemory) ----------

  function decodeHtmlEntities(str) {
    const el = document.createElement('textarea');
    el.innerHTML = str;
    return el.value;
  }

  function chunkForMT(text, maxChars = 360) {
    const sentences = splitParagraphSentencesOnly(text);
    const chunks = [];
    let current = '';

    for (const s of sentences) {
      if (s.length > maxChars) {
        if (current) {
          chunks.push(current.trim());
          current = '';
        }
        const words = s.split(/\s+/);
        let piece = '';
        for (const w of words) {
          if ((piece + ' ' + w).trim().length > maxChars) {
            if (piece) chunks.push(piece.trim());
            piece = w;
          } else {
            piece = (piece + ' ' + w).trim();
          }
        }
        if (piece) chunks.push(piece.trim());
        continue;
      }

      if ((current + ' ' + s).trim().length > maxChars) {
        if (current) chunks.push(current.trim());
        current = s;
      } else {
        current = (current + ' ' + s).trim();
      }
    }
    if (current) chunks.push(current.trim());
    return chunks.length ? chunks : [text];
  }

  async function translateChunkMyMemory(text, from, to, signal) {
    const url = `${MYMEMORY_BASE}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(from)}|${encodeURIComponent(to)}`;
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Translation service returned HTTP ${res.status}. Try again or use the G-Translate button.`);
    }
    const data = await res.json();
    if (data.quotaFinished) {
      throw new Error('Free MyMemory daily quota reached. Use the G-Translate button to back-translate via Google Translate for free.');
    }
    if (Number(data.responseStatus) && Number(data.responseStatus) !== 200) {
      throw new Error(data.responseDetails || 'Translation failed. Try a shorter passage or G-Translate.');
    }
    const raw = data?.responseData?.translatedText;
    if (!raw) throw new Error('Translation service returned empty text.');
    return decodeHtmlEntities(raw).trim();
  }

  async function roundTripTranslate(text, pivotPath, signal, onProgress) {
    const pivots = pivotPath.split(',').map((s) => s.trim()).filter(Boolean);
    if (!pivots.length) return text;
    const chain = ['en', ...pivots, 'en'];
    const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    let currentParas = paragraphs.slice();

    for (let hop = 0; hop < chain.length - 1; hop++) {
      const from = chain[hop];
      const to = chain[hop + 1];
      const hopLabel = `${from.toUpperCase()} → ${to.toUpperCase()}`;
      const nextParas = [];

      for (let i = 0; i < currentParas.length; i++) {
        onProgress(hop, chain.length - 1, hopLabel, i + 1, currentParas.length);
        const chunks = chunkForMT(currentParas[i], 360);
        const translatedChunks = [];
        for (const chunk of chunks) {
          const t = await translateChunkMyMemory(chunk, from, to, signal);
          translatedChunks.push(t);
        }
        nextParas.push(translatedChunks.join(' ').replace(/\s{2,}/g, ' ').trim());
      }
      currentParas = nextParas;
    }

    return currentParas.join('\n\n');
  }

  function openGoogleTranslate(text) {
    const clean = (text || '').trim();
    if (!clean) {
      showAlert('Enter or generate some text first.', 'info');
      return;
    }
    const firstPivot = state.translatePath === 'none' ? 'de' : state.translatePath.split(',')[0];
    const encoded = encodeURIComponent(clean);
    if (encoded.length <= 1800) {
      window.open(`https://translate.google.com/?sl=en&tl=${encodeURIComponent(firstPivot)}&text=${encoded}&op=translate`, '_blank', 'noopener');
      showToast(`Opened Google Translate (EN → ${LANG_NAMES[firstPivot] || firstPivot.toUpperCase()})`);
    } else {
      navigator.clipboard?.writeText(clean).catch(() => {});
      window.open(`https://translate.google.com/?sl=en&tl=${encodeURIComponent(firstPivot)}&op=translate`, '_blank', 'noopener');
      showToast('Copied text — paste it into Google Translate');
    }
  }

  // ---------- Pipeline UI Helpers ----------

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
    els.pipelineSub.textContent = 'Starting pipeline';
    els.pipelineFill.style.width = '6%';
    els.pipelineToggleBtn.classList.add('hidden');
    els.actionRunLink.classList.add('hidden');
    applyEngineUI(state.engine);
    els.pipelineSteps.querySelectorAll('.p-step').forEach((el) => el.classList.remove('active', 'done', 'warn'));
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

  // ---------- Sentence Splitting & Verification ----------

  function splitParagraphSentencesOnly(block) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('en', { granularity: 'sentence' });
      return Array.from(seg.segment(block), (x) => x.segment.trim()).filter(Boolean);
    }
    return block.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) || [block];
  }

  function splitParagraphsAndSentences(text) {
    // Split on BOTH blank lines and single newlines so pasted multi-line articles never collapse into para 1/1
    const lines = text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    const keepMd = Boolean(els.keepFormatting && els.keepFormatting.checked);
    const paragraphs = [];

    for (const block of lines) {
      const cleanBlock = keepMd ? block : block.replace(/^#{1,6}\s+.*$/gm, (l) => l.replace(/^#{1,6}\s+/, '')).trim();
      if (!cleanBlock) continue;
      if (!keepMd && CLICHE_HEADING_RE.test(`## ${cleanBlock}`)) {
        CLICHE_HEADING_RE.lastIndex = 0;
        if (countWords(cleanBlock) <= 6) continue;
      }
      CLICHE_HEADING_RE.lastIndex = 0;
      const sentences = splitParagraphSentencesOnly(cleanBlock);
      if (sentences.length) paragraphs.push(sentences);
    }
    return paragraphs;
  }

  function parseNumberedSentences(output, fallbackSentences) {
    const lines = output.split('\n').map((l) => l.trim()).filter(Boolean);
    const parsed = [];
    for (const line of lines) {
      const match = line.match(/^(?:\[\d+\][.):\-]?|\d+[.):\-])\s+(.+)$/);
      if (match) parsed.push(match[1].trim());
    }
    if (parsed.length >= Math.max(1, fallbackSentences.length - 1)) return parsed;
    const plain = output.replace(/\n+/g, ' ').trim();
    return plain ? [plain] : fallbackSentences;
  }

  function checkMeaningPreserved(original, rewritten) {
    const origNums = Array.from(new Set(original.match(/\b\d{2,4}(?:,\d{3})*\b/g) || []));
    const missing = origNums.filter((n) => !rewritten.includes(n));
    return { ok: missing.length === 0, missing, totalNums: origNums.length };
  }

  function postProcessOutput(text) {
    let cleaned = cleanModelOutput(text).trim();
    if (!els.keepFormatting.checked) {
      cleaned = cleaned
        .replace(CLICHE_HEADING_RE, '')
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }
    return cleaned.replace(/\s+([,.;!?])/g, '$1');
  }

  // ---------- Gemini Prompts ----------

  function buildSentenceRewritePrompt() {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.plain;
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const custom = els.customPrompt.value.trim();
    return [
      'Paraphrase each numbered sentence individually into ordinary, plain, literal English.',
      `Tone: ${toneGuide}`,
      `Intensity: ${strength.guide}`,
      '- Keep the exact same meaning, facts, names, dates, and numbers.',
      '- Do NOT make it poetic, dramatic, or punchy. Avoid metaphors like "in the shadows", "in harm\'s way", "erupted", "slipped into", "captured images", "single lens", "breaking barriers", "legacy", "pivotal", "delve", "underscore", "testament".',
      '- Natural passive voice and simple everyday phrasing ("began", "remained", "went to", "taking photographs", "not granted official press passes", "almost 100 years") are good.',
      '- Do NOT use em-dashes, colons before lists, "not only… but", or "not just… but".',
      custom ? `- Extra instruction: ${custom}` : '',
      '- Output ONLY numbered lines matching the input: [1] ..., [2] ..., etc.',
    ].filter(Boolean).join('\n');
  }

  function buildMergeReshapePrompt() {
    const toneGuide = TONE_GUIDES[state.tone] || TONE_GUIDES.plain;
    return [
      'Lightly merge and reshape these rewritten sentences into one smooth plain-English paragraph.',
      `Tone: ${toneGuide}`,
      '- Join closely related adjacent sentences using ordinary connectors like "with [noun] [verb]-ing", "while", "where", "and", or "so".',
      '- Keep EVERY fact, name, organization, year, and number accurately.',
      '- No em-dashes, no "not just/only… but", no markdown headings, no poetic metaphors.',
      '- Output ONLY the finished paragraph with no numbering, quotes, or commentary.',
    ].join('\n');
  }

  function getSamplingParams(isVariation) {
    const strength = STRENGTH_CONFIG[state.strength] || STRENGTH_CONFIG[2];
    const manualTemp = Number(els.tempRange.value);
    const baseTemp = manualTemp > 0 ? manualTemp : strength.temp;
    const temperature = Math.min(1.4, Math.max(0.2, Number((baseTemp + (isVariation ? 0.1 : 0)).toFixed(2))));
    const topP = Number(els.topPRange.value) || 0.95;
    return { temperature, topP };
  }

  // ---------- GitHub Actions T5-base Bridge ----------

  function utf8ToBase64(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function base64ToUtf8(b64) {
    const bin = atob(b64.replace(/\s+/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  async function ghFetch(path, opts = {}) {
    const res = await fetch(`${GITHUB_API}${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${state.ghToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {}),
      },
    });
    if (!res.ok && res.status !== 404) {
      const msg = await readErrorMessage(res);
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return res;
  }

  async function ghGetFile(filePath, signal) {
    const res = await ghFetch(`/repos/${state.ghRepo}/contents/${filePath}?ref=${encodeURIComponent(state.ghBranch)}&t=${Date.now()}`, { signal });
    if (res.status === 404) return null;
    const data = await res.json();
    return { sha: data.sha, content: base64ToUtf8(data.content || '') };
  }

  async function ghPutFile(filePath, content, message, signal) {
    const existing = await ghGetFile(filePath, signal);
    const body = {
      message,
      content: utf8ToBase64(content),
      branch: state.ghBranch,
      ...(existing?.sha ? { sha: existing.sha } : {}),
    };
    const res = await ghFetch(`/repos/${state.ghRepo}/contents/${filePath}`, {
      method: 'PUT',
      signal,
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const msg = await readErrorMessage(res);
      throw Object.assign(new Error(msg), { status: res.status });
    }
    return res.json();
  }

  function sleepAbortable(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        }, { once: true });
      }
    });
  }

  async function fetchLatestT5Output() {
    if (!state.ghToken) {
      showAlert('Add your GitHub token in Keys & Setup first.', 'info', 'Open setup', openSettings);
      return;
    }
    try {
      const file = await ghGetFile(GH_OUTPUT_PATH);
      if (!file || !file.content.trim()) {
        showAlert('No web-job output found yet in output/web-job.humanized.txt.', 'info');
        return;
      }
      state.lastOutput = file.content.trim();
      els.outputPlaceholder.classList.add('hidden');
      els.outputText.textContent = state.lastOutput;
      els.outputText.classList.remove('hidden');
      els.copyBtn.disabled = false;
      els.downloadBtn.disabled = false;
      els.googleBridgeBtn.disabled = false;
      els.retryBtn.classList.remove('hidden');
      updateOutputMetrics();
      renderOutputView();
      showToast('Fetched latest T5-base output');
    } catch (err) {
      showAlert(`Could not fetch output: ${err.message}`, 'error');
    }
  }

  async function runT5Action(input, isVariation, startTime, signal) {
    const strengthMap = { 1: 'light', 2: 'balanced', 3: 'deep' };
    const strength = strengthMap[state.strength] || 'balanced';
    const translateHops = ['de', 'fr', 'es', 'ja', 'de,fr'].includes(state.translatePath)
      ? state.translatePath
      : 'none';
    const stripHeadings = !els.keepFormatting.checked;
    const dispatchTime = Date.now() - 4000;

    // Step 1: Upload input to input/web-job.txt with [skip ci]
    setPipelineStep('1', 'active', `Uploading ${countWords(input)} words to ${GH_INPUT_PATH}…`, 12);
    await ghPutFile(GH_INPUT_PATH, input + '\n', 'chore: queue web-job text for T5-base [skip ci]', signal);
    setPipelineStep('1', 'done', 'Uploaded input to GitHub', 22);

    // Step 2: Dispatch workflow with exact UI settings
    setPipelineStep('2', 'active', `Triggering ${GH_WORKFLOW_FILE} (${strength}${isVariation ? ', deep' : ''})…`, 28);
    const dispatchRes = await ghFetch(`/repos/${state.ghRepo}/actions/workflows/${GH_WORKFLOW_FILE}/dispatches`, {
      method: 'POST',
      signal,
      body: JSON.stringify({
        ref: state.ghBranch,
        inputs: {
          input_file: GH_INPUT_PATH,
          model: state.t5Model,
          translate_hops: translateHops,
          strength: isVariation && strength === 'balanced' ? 'deep' : strength,
          strip_headings: stripHeadings,
        },
      }),
    });
    if (!dispatchRes.ok) {
      const msg = await readErrorMessage(dispatchRes);
      throw new Error(`Could not start GitHub Action: ${msg}`);
    }

    // Find newly created run ID
    let run = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      await sleepAbortable(2500, signal);
      const runsRes = await ghFetch(`/repos/${state.ghRepo}/actions/workflows/${GH_WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=8`, { signal });
      if (!runsRes.ok) continue;
      const runsData = await runsRes.json();
      const found = (runsData.workflow_runs || []).find((r) => new Date(r.created_at).getTime() >= dispatchTime);
      if (found) {
        run = found;
        break;
      }
    }
    if (!run) throw new Error('Workflow triggered, but run ID did not appear yet. Tap "Fetch latest T5 output" in ~1 minute.');

    state.activeRunId = run.id;
    els.actionRunLink.href = run.html_url;
    els.actionRunLink.classList.remove('hidden');
    setPipelineStep('2', 'done', `Workflow started (#${run.run_number})`, 36);
    setPipelineStep('3', 'active', 'Waiting for GitHub runner…', 42);

    // Step 3 & 4: Poll run + jobs until completed
    let completed = false;
    for (let poll = 0; poll < 150; poll++) {
      await sleepAbortable(4000, signal);
      const statusRes = await ghFetch(`/repos/${state.ghRepo}/actions/runs/${run.id}?t=${Date.now()}`, { signal });
      if (!statusRes.ok) continue;
      const statusData = await statusRes.json();

      if (statusData.status === 'completed') {
        completed = true;
        if (statusData.conclusion !== 'success') {
          state.activeRunId = null;
          throw new Error(`GitHub Action ended with "${statusData.conclusion}". Tap "Logs ↗" to inspect.`);
        }
        break;
      }

      // Inspect job steps for accurate live progress
      const jobsRes = await ghFetch(`/repos/${state.ghRepo}/actions/runs/${run.id}/jobs?t=${Date.now()}`, { signal });
      if (jobsRes.ok) {
        const jobsData = await jobsRes.json();
        const steps = jobsData?.jobs?.[0]?.steps || [];
        const activeStep = steps.find((s) => s.status === 'in_progress');
        if (activeStep) {
          const n = activeStep.name.toLowerCase();
          if (n.includes('run t5-base')) {
            setPipelineStep('3', 'done', 'Environment & model cache ready', 56);
            setPipelineStep('4', 'active', 'Running T5-base line by line on GitHub CPU…', 72);
          } else if (n.includes('commit')) {
            setPipelineStep('3', 'done', 'Environment ready', 60);
            setPipelineStep('4', 'done', 'T5-base rewriting finished', 86);
            setPipelineStep('5', 'active', 'Saving output back to repo…', 92);
          } else {
            setPipelineStep('3', 'active', `${activeStep.name}…`, 48);
          }
        }
      }
    }

    state.activeRunId = null;
    if (!completed) throw new Error('Timed out waiting for GitHub Action. Tap "Fetch latest T5 output" once it finishes.');

    setPipelineStep('3', 'done', 'Environment ready', 60);
    setPipelineStep('4', 'done', 'T5-base finished rewriting', 88);
    setPipelineStep('5', 'active', `Fetching ${GH_OUTPUT_PATH}…`, 94);

    // Step 5: Read generated output directly from repo
    const outFile = await ghGetFile(GH_OUTPUT_PATH, signal);
    if (!outFile || !outFile.content.trim()) {
      throw new Error(`Action finished, but ${GH_OUTPUT_PATH} was empty or missing.`);
    }
    const result = outFile.content.trim();
    setPipelineStep('5', 'done', 'Loaded T5-base output', 97);
    setPipelineStep('6', 'done', 'Your humanized text is ready', 100);

    const elapsedSec = (performance.now() - startTime) / 1000;
    stopPipelineTimer(elapsedSec);
    els.pipelineIcon.className = 'pipeline-icon done';
    els.pipelineTitle.textContent = 'Ready (T5-base)';
    els.pipelineSub.textContent = 'Click any sentence below to edit before copying';
    els.pipelineToggleBtn.classList.remove('hidden');
    els.pipelineToggleBtn.textContent = 'Hide';

    state.lastOutput = result;
    els.outputText.textContent = result;
    els.outputText.classList.remove('hidden');
    els.genTime.textContent = `${elapsedSec.toFixed(0)}s (T5-base)`;
    els.genTime.classList.remove('hidden');

    updateOutputMetrics();
    renderOutputView();
    addHistoryEntry(input, state.lastOutput);
    els.retryBtn.classList.remove('hidden');
    els.copyBtn.disabled = false;
    els.downloadBtn.disabled = false;
    els.googleBridgeBtn.disabled = false;
  }

  // ---------- Main Execution ----------

  async function runHumanize(isVariation) {
    hideAlert();
    const input = els.inputText.value.trim();

    if (!input) {
      showAlert('Paste or type some text on the left first.', 'info');
      els.inputText.focus();
      return;
    }

    if (state.engine === 't5action' && !state.ghToken) {
      showAlert(
        'Add a fine-grained GitHub token to trigger T5-base directly from this page.',
        'info',
        'Open setup',
        openSettings,
      );
      openSettings();
      return;
    }

    if (state.engine === 'gemini' && !state.apiKey) {
      showAlert('Add your free Gemini API key, or switch Engine to "Keyless".', 'error', 'Add key', openSettings);
      openSettings();
      return;
    }

    const usePipeline = Boolean(els.usePipeline.checked);
    const doTranslate = state.translatePath !== 'none';
    const sampling = getSamplingParams(isVariation);

    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    const signal = state.controller.signal;
    state.lastInput = input;
    state.lastOutput = '';
    state.activeRunId = null;

    setGenerating(true);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.diffView.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputTellsBar.classList.add('hidden');
    resetPipelineUI();

    const startTime = performance.now();
    startPipelineTimer(startTime);

    try {
      if (state.engine === 't5action') {
        await runT5Action(input, isVariation, startTime, signal);
        return;
      }
      // Step 1: Read & parse
      setPipelineStep('1', 'active', 'Splitting into paragraphs and sentences…', 10);
      const paragraphs = splitParagraphsAndSentences(input);
      const totalSentences = paragraphs.reduce((acc, p) => acc + p.length, 0);
      await new Promise((r) => setTimeout(r, 90));
      setPipelineStep('1', 'done', `Found ${paragraphs.length} paragraph${paragraphs.length === 1 ? '' : 's'}, ${totalSentences} sentence${totalSentences === 1 ? '' : 's'}`, 16);

      // Step 2 & Step 3: Rephrase & reshape
      let draft = '';
      if (state.engine === 'gemini') {
        if (usePipeline) {
          setPipelineStep('2', 'active', `Rewriting paragraph 1 of ${paragraphs.length} with Gemini…`, 22);
          const rewrittenParas = [];
          const s2Prompt = buildSentenceRewritePrompt() + (isVariation ? '\nChoose different plain phrasing than a typical rewrite.' : '');
          for (let i = 0; i < paragraphs.length; i++) {
            const sents = paragraphs[i];
            const numbered = sents.map((s, idx) => `[${idx + 1}] ${s}`).join('\n');
            setPipelineStep('2', 'active', `Gemini rewriting paragraph ${i + 1} of ${paragraphs.length}…`, 20 + Math.round(((i + 0.5) / paragraphs.length) * 24));
            const resp = await callGemini({
              system: s2Prompt,
              user: numbered,
              temperature: sampling.temperature,
              topP: sampling.topP,
              signal,
            });
            rewrittenParas.push(parseNumberedSentences(resp, sents));
          }
          setPipelineStep('2', 'done', 'Sentences rewritten with Gemini', 45);

          setPipelineStep('3', 'active', 'Merging and reshaping sentences…', 48);
          const merged = [];
          const s3Prompt = buildMergeReshapePrompt();
          for (let i = 0; i < rewrittenParas.length; i++) {
            const sents = rewrittenParas[i];
            if (sents.length <= 1 && countWords(sents[0] || '') <= 16) {
              merged.push(sents.join(' '));
              continue;
            }
            const resp = await callGemini({
              system: s3Prompt,
              user: sents.join(' '),
              temperature: Math.min(1.0, sampling.temperature + 0.05),
              topP: sampling.topP,
              signal,
            });
            merged.push(postProcessOutput(resp || sents.join(' ')));
          }
          draft = merged.filter(Boolean).join('\n\n');
          setPipelineStep('3', 'done', 'Reshaped paragraphs', 58);
        } else {
          setPipelineStep('2', 'active', 'Rewriting with Gemini…', 30);
          draft = await callGemini({
            system: buildSentenceRewritePrompt().replace('numbered sentence individually', 'passage').replace(/Output ONLY numbered lines[\s\S]*$/, 'Output ONLY the final plain-English text.'),
            user: input,
            temperature: sampling.temperature,
            topP: sampling.topP,
            signal,
          });
          setPipelineStep('2', 'done', 'Rewritten with Gemini', 50);
          setPipelineStep('3', 'done', 'Kept clean paragraph flow', 58);
        }
      } else {
        setPipelineStep('2', 'active', 'Applying keyless phrase & structure rewrites…', 28);
        draft = localRephraseText(input, state.strength, isVariation);
        await new Promise((r) => setTimeout(r, 120));
        setPipelineStep('2', 'done', 'Keyless rephrase complete', 44);
        setPipelineStep('3', 'active', 'Checking flow and punctuation…', 52);
        draft = postProcessOutput(draft);
        await new Promise((r) => setTimeout(r, 80));
        setPipelineStep('3', 'done', 'Flow cleaned', 58);
      }

      // Step 4: Keyless Round-trip MT (MyMemory)
      let translatedOk = true;
      if (doTranslate) {
        try {
          draft = await roundTripTranslate(draft, state.translatePath, signal, (hop, totalHops, label, paraIdx, totalParas) => {
            const pct = 58 + Math.round(((hop + (paraIdx - 0.5) / totalParas) / totalHops) * 28);
            setPipelineStep('4', 'active', `Translating ${label} (para ${paraIdx}/${totalParas})…`, pct);
          });
          draft = postProcessOutput(draft);
          setPipelineStep('4', 'done', 'Round-trip translation finished', 88);
        } catch (mtErr) {
          if (mtErr.name === 'AbortError') throw mtErr;
          translatedOk = false;
          setPipelineStep('4', 'warn', mtErr.message, 88);
          showAlert(`${mtErr.message} Kept the rephrased text below.`, 'info', 'Open G-Translate', () => openGoogleTranslate(draft));
        }
      } else {
        setPipelineStep('4', 'done', 'Round-trip translation off', 88);
      }

      // Step 5: Verify meaning + AI tells
      setPipelineStep('5', 'active', 'Checking numbers, facts, and AI tells…', 94);
      const meaning = checkMeaningPreserved(input, draft);
      const tells = detectAITells(draft);
      if (meaning.ok && tells.total === 0) {
        setPipelineStep('5', 'done', 'Facts intact, 0 structural tells flagged', 96);
      } else if (!meaning.ok) {
        setPipelineStep('5', 'warn', `Check missing numbers: ${meaning.missing.join(', ')}`, 96);
      } else {
        setPipelineStep('5', 'done', `Checked (${tells.total} minor tell${tells.total === 1 ? '' : 's'} flagged)`, 96);
      }

      // Step 6: Finish
      draft = postProcessOutput(draft);
      setPipelineStep('6', 'done', 'Your humanized text is ready', 100);

      const elapsedSec = (performance.now() - startTime) / 1000;
      stopPipelineTimer(elapsedSec);
      els.pipelineIcon.className = 'pipeline-icon done';
      els.pipelineTitle.textContent = translatedOk ? 'Ready' : 'Ready (without MT)';
      els.pipelineSub.textContent = 'Click any sentence below to edit before copying';
      els.pipelineToggleBtn.classList.remove('hidden');
      els.pipelineToggleBtn.textContent = 'Hide';

      state.lastOutput = draft;
      els.outputText.textContent = draft;
      els.outputText.classList.remove('hidden');
      els.genTime.textContent = `${elapsedSec.toFixed(1)}s`;
      els.genTime.classList.remove('hidden');

      updateOutputMetrics();
      renderOutputView();
      addHistoryEntry(input, state.lastOutput);
      els.retryBtn.classList.remove('hidden');
      els.copyBtn.disabled = false;
      els.downloadBtn.disabled = false;
      els.googleBridgeBtn.disabled = false;
    } catch (err) {
      stopPipelineTimer();
      if (err.name === 'AbortError') {
        showToast('Stopped');
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Stopped';
        els.pipelineSub.textContent = 'Cancelled before finishing';
        if (!state.lastOutput) clearOutputIfEmpty();
      } else if (err.status === 400 || err.status === 403 || /api key/i.test(err.message || '')) {
        showAlert(`Gemini API error: ${err.message}`, 'error', 'Update key', openSettings);
        clearOutputIfEmpty();
      } else if (err.status === 404 || /model/i.test(err.message || '')) {
        showAlert(`${err.message} Click Refresh list in Settings to load your active Gemini models.`, 'error', 'Open settings', openSettings);
        clearOutputIfEmpty();
      } else {
        showAlert(`Error: ${err.message || 'Check your internet connection.'}`, 'error');
        clearOutputIfEmpty();
      }
    } finally {
      setGenerating(false);
      state.controller = null;
    }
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
    els.outputPlaceholder.innerHTML = 'Your humanized text will appear here. Ready to run in <strong>Keyless mode</strong> right now—no API key needed.';
    els.outputPlaceholder.classList.remove('hidden');
    els.copyBtn.disabled = true;
    els.downloadBtn.disabled = true;
    els.googleBridgeBtn.disabled = true;
    els.retryBtn.classList.add('hidden');
    els.genTime.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    updatePassIndicator();
    els.outputStats.textContent = '0 words';
    renderInsights(els.outputInsights, els.outputTellsBar, '');
  }

  function clearOutputIfEmpty() {
    if (!state.lastOutput) clearOutput();
  }

  // ---------- Diff & AI Tells ----------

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
        span.textContent = a[i++];
        frag.appendChild(span);
      } else {
        const span = document.createElement('span');
        span.className = 'diff-add';
        span.textContent = b[j++];
        frag.appendChild(span);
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

    const sentences = text.split(/[.!?]+/).map((s) => countWords(s)).filter((n) => n > 0);
    let rhythm = '—';
    let flatRhythm = false;
    if (sentences.length >= 2) {
      const mean = sentences.reduce((a, b) => a + b, 0) / sentences.length;
      const variance = sentences.reduce((acc, n) => acc + (n - mean) ** 2, 0) / sentences.length;
      const cv = mean ? Math.sqrt(variance) / mean : 0;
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
      const matches = lower.match(new RegExp(`\\b${escaped}\\b`, 'g'));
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

  // ---------- History ----------

  function addHistoryEntry(input, output) {
    state.history.unshift({
      id: Date.now(),
      timestamp: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      mode: state.engine === 't5action' ? 'T5-base' : (state.engine === 'gemini' ? 'Gemini' : 'Keyless'),
      translate: state.translatePath === 'none' ? '' : state.translatePath.toUpperCase(),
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
      meta.innerHTML = '<span></span><span></span>';
      meta.children[0].textContent = `${item.mode || 'Keyless'}${item.translate ? ` · MT ${item.translate}` : ''}`;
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
        els.outputText.classList.remove('hidden');
        els.copyBtn.disabled = false;
        els.downloadBtn.disabled = false;
        els.googleBridgeBtn.disabled = false;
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

  // ---------- Errors, Alerts & Toast ----------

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
    state.toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
  }

  init();
})();
