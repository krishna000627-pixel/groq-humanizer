(() => {
  'use strict';

  function detectDefaultRepo() {
    const host = window.location?.hostname || '';
    if (host.endsWith('.github.io')) {
      const owner = host.slice(0, -'.github.io'.length);
      const repo = (window.location?.pathname || '').split('/').filter(Boolean)[0];
      if (owner && repo) return `${owner}/${repo}`;
    }
    return 'krishna000627-pixel/groq-humanizer';
  }

  const GITHUB_API = 'https://api.github.com';
  const DEFAULT_REPO = detectDefaultRepo();
  const DEFAULT_BRANCH = 'main';
  const WORKFLOW_FILE = 'humanize.yml';
  const INPUT_PATH = 'input/web-job.txt';
  const OUTPUT_PATH = 'output/web-job.humanized.txt';
  const META_PATH = 'output/web-job.meta.json';
  const COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
  const MAX_CACHE_ENTRIES = 60;

  const STORAGE = {
    ghToken: 'humanizer_gh_token',
    ghRepo: 'humanizer_gh_repo',
    ghBranch: 'humanizer_gh_branch',
    keyMode: 'humanizer_token_storage',
    model: 'humanizer_t5_model',
    passes: 'humanizer_passes',
    translate: 'humanizer_translate',
    strength: 'humanizer_strength',
    stripHeadings: 'humanizer_strip_headings',
    useCache: 'humanizer_use_cache',
    theme: 'humanizer_theme',
    cache: 'humanizer_exact_cache_v1',
    activeRun: 'humanizer_active_run_v1',
  };

  const STRENGTH_MAP = { 1: 'light', 2: 'balanced', 3: 'deep' };
  const STRENGTH_LABELS = { 1: 'Light', 2: 'Balanced', 3: 'Deep' };

  const $ = (id) => document.getElementById(id);
  const els = {
    cacheBtn: $('cacheBtn'),
    cacheCount: $('cacheCount'),
    keyBtn: $('keyBtn'),
    keyDot: $('keyDot'),
    keyBtnLabel: $('keyBtnLabel'),
    themeBtn: $('themeBtn'),
    t5ModelSelect: null,
    passesSelect: $('passesSelect'),
    translateSelect: $('translateSelect'),
    strengthRange: $('strengthRange'),
    strengthLabel: $('strengthLabel'),
    stripHeadings: $('stripHeadings'),
    useCache: $('useCache'),
    alertBanner: $('alertBanner'),
    alertText: $('alertText'),
    alertAction: $('alertAction'),
    alertDismiss: $('alertDismiss'),
    inputText: $('inputText'),
    inputStats: $('inputStats'),
    inputKeyPreview: $('inputKeyPreview'),
    pasteBtn: $('pasteBtn'),
    clearBtn: $('clearBtn'),
    outputStats: $('outputStats'),
    wordDelta: $('wordDelta'),
    cacheStatusPill: $('cacheStatusPill'),
    copyBtn: $('copyBtn'),
    downloadBtn: $('downloadBtn'),
    outputPlaceholder: $('outputPlaceholder'),
    pipelineCard: $('pipelineCard'),
    pipelineIcon: $('pipelineIcon'),
    pipelineTitle: $('pipelineTitle'),
    pipelineSub: $('pipelineSub'),
    actionRunLink: $('actionRunLink'),
    pipelineTimer: $('pipelineTimer'),
    pipelineToggleBtn: $('pipelineToggleBtn'),
    pipelineFill: $('pipelineFill'),
    pipelineSteps: $('pipelineSteps'),
    outputText: $('outputText'),
    chunksView: $('chunksView'),
    diffView: $('diffView'),
    metaSummary: $('metaSummary'),
    genTime: $('genTime'),
    humanizeBtn: $('humanizeBtn'),
    humanizeLabel: $('humanizeLabel'),
    stopBtn: $('stopBtn'),
    rerunBtn: $('rerunBtn'),
    pullLatestBtn: $('pullLatestBtn'),
    settingsModal: $('settingsModal'),
    settingsForm: $('settingsForm'),
    closeSettingsBtn: $('closeSettingsBtn'),
    ghTokenInput: $('ghTokenInput'),
    toggleGhVisBtn: $('toggleGhVisBtn'),
    ghRepoInput: $('ghRepoInput'),
    ghBranchInput: $('ghBranchInput'),
    keyStorageSelect: $('keyStorageSelect'),
    storageHelp: $('storageHelp'),
    settingsFeedback: $('settingsFeedback'),
    clearKeyBtn: $('clearKeyBtn'),
    testKeyBtn: $('testKeyBtn'),
    cacheDrawer: $('cacheDrawer'),
    closeCacheBtn: $('closeCacheBtn'),
    clearCacheBtn: $('clearCacheBtn'),
    cacheList: $('cacheList'),
    toast: $('toast'),
  };

  let state = {
    ghToken: '',
    ghRepo: DEFAULT_REPO,
    ghBranch: DEFAULT_BRANCH,
    keyStorage: 'cookie',
    model: 'hybrid:bart+humarin+opus',
    passes: '2',
    translatePath: 'de',
    strength: 2,
    stripHeadings: true,
    useCache: true,
    view: 'clean',
    lastInput: '',
    lastOutput: '',
    lastChunks: [],
    activeRunId: null,
    controller: null,
    timerInterval: null,
    cache: {},
    toastTimer: null,
  };

  // ---------- Storage & Cookie ----------

  function getCookiePath() {
    const dir = (window.location?.pathname || '/').replace(/[^/]*$/, '');
    return dir || '/';
  }

  function getCookie(name) {
    try {
      const target = `${encodeURIComponent(name)}=`;
      for (const raw of (document.cookie ? document.cookie.split(';') : [])) {
        const part = raw.trim();
        if (part.startsWith(target)) return decodeURIComponent(part.slice(target.length));
      }
    } catch { /* ignore */ }
    return '';
  }

  function setCookie(name, value, maxAge = COOKIE_MAX_AGE) {
    try {
      const attrs = [
        `${encodeURIComponent(name)}=${encodeURIComponent(value)}`,
        `Max-Age=${maxAge}`,
        `Path=${getCookiePath()}`,
        'SameSite=Strict',
      ];
      if (window.location?.protocol === 'https:') attrs.push('Secure');
      document.cookie = attrs.join('; ');
      return maxAge <= 0 || getCookie(name) === value;
    } catch {
      return false;
    }
  }

  function lsGet(k, fallback = '') {
    try { return localStorage.getItem(k) ?? fallback; } catch { return fallback; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, v); } catch { /* ignore */ }
  }
  function lsRemove(k) {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
  }

  function loadToken() {
    const c = getCookie(STORAGE.ghToken).trim();
    if (c) return { token: c, mode: 'cookie' };
    const l = lsGet(STORAGE.ghToken).trim();
    if (l) return { token: l, mode: 'localStorage' };
    return { token: '', mode: lsGet(STORAGE.keyMode, 'cookie') === 'localStorage' ? 'localStorage' : 'cookie' };
  }

  function saveToken(token, mode) {
    const chosen = mode === 'localStorage' ? 'localStorage' : 'cookie';
    state.ghToken = token;
    if (!token) {
      setCookie(STORAGE.ghToken, '', 0);
      lsRemove(STORAGE.ghToken);
      state.keyStorage = chosen;
      lsSet(STORAGE.keyMode, chosen);
      return chosen;
    }
    if (chosen === 'cookie' && setCookie(STORAGE.ghToken, token)) {
      lsRemove(STORAGE.ghToken);
      state.keyStorage = 'cookie';
      lsSet(STORAGE.keyMode, 'cookie');
      return 'cookie';
    }
    lsSet(STORAGE.ghToken, token);
    state.keyStorage = 'localStorage';
    lsSet(STORAGE.keyMode, 'localStorage');
    return 'localStorage';
  }

  function updateStorageHelp() {
    els.storageHelp.textContent = els.keyStorageSelect.value === 'cookie'
      ? 'Path-scoped cookie, 30 days, SameSite=Strict, Secure on HTTPS.'
      : 'Stored persistently in localStorage on this browser.';
  }

  // ---------- Exact Cache Store ----------

  function loadCacheStore() {
    try {
      const parsed = JSON.parse(lsGet(STORAGE.cache, '{}'));
      if (parsed && typeof parsed === 'object') return parsed;
    } catch { /* ignore */ }
    return {};
  }

  function saveCacheStore() {
    const entries = Object.entries(state.cache);
    if (entries.length > MAX_CACHE_ENTRIES) {
      entries.sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
      state.cache = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
    }
    lsSet(STORAGE.cache, JSON.stringify(state.cache));
    updateCacheBadge();
  }

  function updateCacheBadge() {
    els.cacheCount.textContent = String(Object.keys(state.cache).length);
  }

  async function computeExactKey(text) {
    const payload = [
      state.model,
      state.passes,
      STRENGTH_MAP[state.strength] || 'balanced',
      state.translatePath,
      String(state.stripHeadings),
      text.trim(),
    ].join('\0');
    if (crypto?.subtle?.digest) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
      return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    }
    // Lightweight fallback hash
    let h = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  async function refreshKeyPreview() {
    const text = els.inputText.value.trim();
    const words = countWords(text);
    els.inputStats.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
    if (!text) {
      els.inputKeyPreview.textContent = 'key: —';
      return;
    }
    const key = await computeExactKey(text);
    const hit = Boolean(state.cache[key]);
    els.inputKeyPreview.textContent = `key: ${key}${hit ? ' (cached)' : ''}`;
  }

  function renderCacheDrawer() {
    els.cacheList.innerHTML = '';
    const entries = Object.entries(state.cache).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
    if (!entries.length) {
      const p = document.createElement('p');
      p.className = 'cache-empty';
      p.textContent = 'Cache Store is empty. Completed T5-base runs are tracked here by exact SHA-256 key.';
      els.cacheList.appendChild(p);
      return;
    }
    for (const [key, item] of entries) {
      const card = document.createElement('div');
      card.className = 'cache-item';
      const meta = document.createElement('div');
      meta.className = 'cache-meta';
      const kSpan = document.createElement('span');
      kSpan.className = 'cache-key';
      kSpan.textContent = `#${key}`;
      const infoSpan = document.createElement('span');
      const runTag = item.runNumber ? ` · run #${item.runNumber}` : '';
      const passTag = item.passes ? ` · ${item.passes}x` : '';
      infoSpan.textContent = `${item.strength}${passTag} · MT:${item.translatePath}${runTag} · ${item.date || ''}`;
      meta.append(kSpan, infoSpan);

      const preview = document.createElement('div');
      preview.className = 'cache-preview';
      preview.textContent = item.output;

      const actions = document.createElement('div');
      actions.className = 'cache-actions';
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn btn-outline btn-sm';
      loadBtn.textContent = 'Load';
      loadBtn.addEventListener('click', () => {
        els.inputText.value = item.input;
        state.lastInput = item.input;
        showResult(item.output, {
          fromCache: true,
          cacheKey: key,
          meta: item.meta || null,
          elapsedText: '0.0s (cache)',
        });
        refreshKeyPreview();
        els.cacheDrawer.close();
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost btn-sm danger-text';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', () => {
        delete state.cache[key];
        saveCacheStore();
        refreshKeyPreview();
        renderCacheDrawer();
      });
      actions.append(loadBtn, delBtn);
      card.append(meta, preview, actions);
      els.cacheList.appendChild(card);
    }
  }

  // ---------- GitHub API ----------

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
    return fetch(`${GITHUB_API}${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${state.ghToken}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {}),
      },
    });
  }

  async function ghGetFile(filePath, signal) {
    const res = await ghFetch(`/repos/${state.ghRepo}/contents/${filePath}?ref=${encodeURIComponent(state.ghBranch)}&t=${Date.now()}`, { signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(await readError(res));
    const data = await res.json();
    return { sha: data.sha, content: base64ToUtf8(data.content || '') };
  }

  async function ghPutFile(filePath, content, message, signal) {
    const existing = await ghGetFile(filePath, signal);
    const res = await ghFetch(`/repos/${state.ghRepo}/contents/${filePath}`, {
      method: 'PUT',
      signal,
      body: JSON.stringify({
        message,
        content: utf8ToBase64(content),
        branch: state.ghBranch,
        ...(existing?.sha ? { sha: existing.sha } : {}),
      }),
    });
    if (!res.ok) throw new Error(await readError(res));
    return res.json();
  }

  function sleepAbortable(ms, signal) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal?.addEventListener('abort', () => {
        clearTimeout(t);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }, { once: true });
    });
  }

  // ---------- Pipeline ----------

  function formatTimer(sec) {
    return `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  }

  // ---------- Active Workflow Persistence ----------

  function loadActiveRun() {
    try {
      const raw = lsGet(STORAGE.activeRun, '');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveActiveRun(runInfo) {
    lsSet(STORAGE.activeRun, JSON.stringify(runInfo));
  }

  function clearActiveRun() {
    lsRemove(STORAGE.activeRun);
    state.activeRunId = null;
  }

  function startTimer(startedAtMs) {
    stopTimer();
    const tick = () => {
      els.pipelineTimer.textContent = formatTimer(Math.max(0, (Date.now() - startedAtMs) / 1000));
    };
    tick();
    state.timerInterval = setInterval(tick, 500);
  }

  function stopTimer(finalSec) {
    if (state.timerInterval) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
    if (typeof finalSec === 'number') els.pipelineTimer.textContent = formatTimer(Math.max(0, finalSec));
  }

  function resetPipeline(title = 'Running full-phase pipeline…', sub = 'Checking cache') {
    els.pipelineCard.classList.remove('hidden', 'collapsed');
    els.pipelineIcon.className = 'pipeline-icon';
    els.pipelineTitle.textContent = title;
    els.pipelineSub.textContent = sub;
    els.pipelineFill.style.width = '8%';
    els.pipelineToggleBtn.classList.add('hidden');
    els.actionRunLink.classList.add('hidden');
    els.pipelineSteps.querySelectorAll('.p-step').forEach((s) => s.classList.remove('active', 'done', 'warn'));
  }

  function setStep(num, status, sub, pct) {
    const el = els.pipelineSteps.querySelector(`[data-step="${num}"]`);
    if (el) {
      el.classList.remove('active', 'done', 'warn');
      if (status) el.classList.add(status);
    }
    if (sub) els.pipelineSub.textContent = sub;
    if (typeof pct === 'number') els.pipelineFill.style.width = `${pct}%`;
  }

  async function findDispatchedRun(dispatchTime, signal) {
    for (let i = 0; i < 15; i++) {
      const rRes = await ghFetch(`/repos/${state.ghRepo}/actions/workflows/${WORKFLOW_FILE}/runs?event=workflow_dispatch&per_page=10&t=${Date.now()}`, { signal });
      if (rRes.ok) {
        const rData = await rRes.json();
        const found = (rData.workflow_runs || []).find((r) => new Date(r.created_at).getTime() >= dispatchTime);
        if (found) return found;
      }
      await sleepAbortable(2500, signal);
    }
    return null;
  }

  async function checkRunOnce(activeRun, signal) {
    const sRes = await ghFetch(`/repos/${state.ghRepo}/actions/runs/${activeRun.runId}?t=${Date.now()}`, { signal });
    if (!sRes.ok) return { done: false, retry: true };
    const sData = await sRes.json();
    if (sData.html_url) {
      els.actionRunLink.href = sData.html_url;
      els.actionRunLink.classList.remove('hidden');
    }

    if (sData.status === 'completed') {
      if (sData.conclusion !== 'success') {
        return { done: true, ok: false, conclusion: sData.conclusion || 'failed', runUrl: sData.html_url };
      }
      return { done: true, ok: true, runUrl: sData.html_url };
    }

    els.pipelineTitle.textContent = sData.status === 'queued'
      ? `Queued — run #${activeRun.runNumber}`
      : `Running — run #${activeRun.runNumber}`;

    const jRes = await ghFetch(`/repos/${state.ghRepo}/actions/runs/${activeRun.runId}/jobs?t=${Date.now()}`, { signal });
    if (jRes.ok) {
      const jData = await jRes.json();
      const activeStep = (jData.jobs?.[0]?.steps || []).find((s) => s.status === 'in_progress');
      if (activeStep) {
        const name = activeStep.name.toLowerCase();
        if (name.includes('run bart')) {
          setStep(4, 'active', 'Running BART + Humarin + OPUS-MT…', 74);
        } else if (name.includes('commit')) {
          setStep(4, 'done', 'Pipeline finished', 86);
          setStep(5, 'active', 'Committing output & metadata…', 92);
        } else {
          setStep(4, 'active', `${activeStep.name}…`, 58);
        }
      }
    }
    return { done: false };
  }

  async function finalizeCompletedRun(activeRun, signal) {
    setStep(4, 'done', 'Pipeline completed', 88);
    setStep(5, 'active', 'Fetching output & cache report…', 94);

    const [outFile, metaFile] = await Promise.all([
      ghGetFile(OUTPUT_PATH, signal),
      ghGetFile(META_PATH, signal).catch(() => null),
    ]);
    if (!outFile?.content?.trim()) throw new Error('Output file is empty or missing.');
    const output = outFile.content.trim();
    let meta = null;
    if (metaFile?.content) {
      try { meta = JSON.parse(metaFile.content); } catch { /* ignore */ }
    }

    const saveKey = activeRun.exactKey || meta?.cacheKey || `run-${activeRun.runNumber}`;
    state.cache[saveKey] = {
      input: activeRun.input || state.lastInput,
      output,
      model: activeRun.model || state.model,
      passes: activeRun.passes || state.passes,
      strength: activeRun.strength || STRENGTH_MAP[state.strength] || 'balanced',
      translatePath: activeRun.translatePath || state.translatePath,
      stripHeadings: activeRun.stripHeadings !== false,
      runId: activeRun.runId,
      runNumber: activeRun.runNumber,
      runUrl: activeRun.runUrl,
      meta,
      ts: Date.now(),
      date: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
    };
    saveCacheStore();
    refreshKeyPreview();

    const elapsedSec = Math.max(0, (Date.now() - activeRun.startedAt) / 1000);
    stopTimer(elapsedSec);
    setStep(5, 'done', meta ? `Saved (${meta.cacheHits}/${meta.totalSentences} sentence cache hits)` : 'Saved to cache store', 98);
    setStep(6, 'done', 'Ready', 100);
    els.pipelineIcon.className = 'pipeline-icon done';
    els.pipelineTitle.textContent = activeRun.runNumber ? `Ready — run #${activeRun.runNumber}` : 'Ready';
    els.pipelineSub.textContent = `Cached as #${saveKey}`;
    els.pipelineToggleBtn.classList.remove('hidden');

    clearActiveRun();
    showResult(output, {
      fromCache: false,
      cacheKey: saveKey,
      meta,
      elapsedText: `${elapsedSec.toFixed(0)}s`,
    });
  }

  async function pollAndCompleteRun(activeRun, signal) {
    state.activeRunId = activeRun.runId;
    if (activeRun.runUrl) {
      els.actionRunLink.href = activeRun.runUrl;
      els.actionRunLink.classList.remove('hidden');
    }
    setStep(1, 'done', 'Cache checked', 18);
    setStep(2, 'done', 'Input saved to repo', 30);
    setStep(3, 'done', `Run #${activeRun.runNumber} active`, 46);
    setStep(4, 'active', 'Checking live status…', 54);

    // Check immediately first (crucial when resuming after reopening/tab switch!)
    for (let poll = 0; poll < 180; poll++) {
      const status = await checkRunOnce(activeRun, signal);
      if (status.done) {
        if (!status.ok) {
          clearActiveRun();
          throw new Error(`Action #${activeRun.runNumber} ended with "${status.conclusion}". Check Logs ↗.`);
        }
        await finalizeCompletedRun(activeRun, signal);
        return;
      }
      await sleepAbortable(4000, signal);
    }
    throw new Error(`Still waiting on run #${activeRun.runNumber}. Reopen anytime or tap "Fetch latest output".`);
  }

  async function resumeActiveRunIfAny() {
    const saved = loadActiveRun();
    if (!saved || !state.ghToken) return;
    if (state.controller) return; // already actively polling

    // Restore original input if box is empty
    if (saved.input && !els.inputText.value.trim()) {
      els.inputText.value = saved.input;
      state.lastInput = saved.input;
      refreshKeyPreview();
    } else if (saved.input) {
      state.lastInput = saved.input;
    }

    state.controller = new AbortController();
    const signal = state.controller.signal;
    setBusy(true);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.classList.add('hidden');
    els.diffView.classList.add('hidden');
    resetPipeline(
      saved.runNumber ? `Resuming run #${saved.runNumber}…` : 'Resuming last run…',
      'Checking GitHub Actions status',
    );
    startTimer(saved.startedAt || Date.now());

    try {
      let activeRun = saved;
      if (!activeRun.runId && activeRun.dispatchTime) {
        setStep(1, 'done', 'Recovered queued run', 18);
        setStep(2, 'done', 'Input saved to repo', 30);
        setStep(3, 'active', 'Looking up workflow run number…', 38);
        const found = await findDispatchedRun(activeRun.dispatchTime, signal);
        if (!found) {
          clearActiveRun();
          stopTimer();
          els.pipelineCard.classList.add('hidden');
          showAlert('Could not find the previous queued run. Tap "Fetch latest output" if it finished.', 'info');
          return;
        }
        activeRun = {
          ...activeRun,
          runId: found.id,
          runNumber: found.run_number,
          runUrl: found.html_url,
          startedAt: activeRun.startedAt || new Date(found.created_at).getTime(),
        };
        saveActiveRun(activeRun);
      }

      await pollAndCompleteRun(activeRun, signal);
    } catch (err) {
      stopTimer();
      if (err.name === 'AbortError') {
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Stopped';
        els.pipelineSub.textContent = 'Cancelled';
        showToast('Stopped');
      } else {
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Run failed';
        els.pipelineSub.textContent = err.message || 'Check Logs ↗';
        showAlert(err.message || 'Could not resume run.', 'error');
      }
    } finally {
      setBusy(false);
      state.controller = null;
    }
  }

  async function runHumanize(bypassCache) {
    hideAlert();
    const input = els.inputText.value.trim();
    if (!input) {
      showAlert('Paste some text first.', 'info');
      els.inputText.focus();
      return;
    }

    const useCacheNow = state.useCache && !bypassCache;
    const exactKey = await computeExactKey(input);
    state.lastInput = input;

    // Exact cache hit — instant return!
    if (useCacheNow && state.cache[exactKey]) {
      const hit = state.cache[exactKey];
      els.pipelineCard.classList.add('hidden');
      showResult(hit.output, {
        fromCache: true,
        cacheKey: exactKey,
        meta: hit.meta || null,
        elapsedText: '0.0s (cache hit)',
      });
      showToast(`Cache hit #${exactKey}`);
      return;
    }

    if (!state.ghToken) {
      showAlert('Add your GitHub fine-grained token to run T5-base.', 'info', 'Open token setup', openSettings);
      openSettings();
      return;
    }

    if (state.controller) state.controller.abort();
    state.controller = new AbortController();
    const signal = state.controller.signal;
    state.activeRunId = null;

    setBusy(true);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.classList.add('hidden');
    els.diffView.classList.add('hidden');
    els.cacheStatusPill.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.genTime.textContent = '';
    resetPipeline();

    const startedAt = Date.now();
    startTimer(startedAt);

    try {
      setStep(1, 'done', bypassCache ? 'Bypassing cache for fresh run' : `Miss (#${exactKey}) — queuing run`, 12);

      // Step 2: Upload input/web-job.txt with [skip ci]
      setStep(2, 'active', `Uploading ${countWords(input)} words…`, 22);
      await ghPutFile(INPUT_PATH, `${input}\n`, 'chore: queue web-job [skip ci]', signal);
      setStep(2, 'done', 'Input saved to repo', 30);

      // Step 3: Trigger workflow_dispatch
      const dispatchTime = Date.now() - 4000;
      const strengthName = STRENGTH_MAP[state.strength] || 'balanced';
      setStep(3, 'active', `Dispatching ${WORKFLOW_FILE} (${strengthName})…`, 38);
      const disp = await ghFetch(`/repos/${state.ghRepo}/actions/workflows/${WORKFLOW_FILE}/dispatches`, {
        method: 'POST',
        signal,
        body: JSON.stringify({
          ref: state.ghBranch,
          inputs: {
            input_file: INPUT_PATH,
            passes: state.passes,
            translate_hops: state.translatePath,
            strength: strengthName,
            strip_headings: state.stripHeadings,
            bypass_cache: Boolean(bypassCache),
          },
        }),
      });
      if (!disp.ok) throw new Error(await readError(disp));

      // Persist pending marker immediately in case tab/app closes before runId returns
      const pendingInfo = {
        runId: null,
        runNumber: null,
        runUrl: null,
        dispatchTime,
        startedAt,
        exactKey,
        input,
        model: state.model,
        passes: state.passes,
        strength: strengthName,
        translatePath: state.translatePath,
        stripHeadings: state.stripHeadings,
      };
      saveActiveRun(pendingInfo);

      const run = await findDispatchedRun(dispatchTime, signal);
      if (!run) throw new Error('Run started but ID not visible yet. Reopen or click "Fetch latest output" shortly.');

      const activeRun = {
        ...pendingInfo,
        runId: run.id,
        runNumber: run.run_number,
        runUrl: run.html_url,
      };
      saveActiveRun(activeRun);

      await pollAndCompleteRun(activeRun, signal);
    } catch (err) {
      stopTimer();
      if (err.name === 'AbortError') {
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Stopped';
        els.pipelineSub.textContent = 'Cancelled';
        showToast('Stopped');
      } else {
        els.pipelineIcon.className = 'pipeline-icon stopped';
        els.pipelineTitle.textContent = 'Failed';
        els.pipelineSub.textContent = err.message || 'Check Logs ↗';
        showAlert(err.message || 'Request failed.', 'error');
        if (!state.lastOutput) clearOutput();
      }
    } finally {
      setBusy(false);
      state.controller = null;
    }
  }

  async function fetchLatestOutput() {
    if (!state.ghToken) {
      showAlert('Add your GitHub token first.', 'info', 'Open setup', openSettings);
      return;
    }
    try {
      const [outFile, metaFile] = await Promise.all([
        ghGetFile(OUTPUT_PATH),
        ghGetFile(META_PATH).catch(() => null),
      ]);
      if (!outFile?.content?.trim()) {
        showAlert('No output found in output/web-job.humanized.txt yet.', 'info');
        return;
      }
      let meta = null;
      if (metaFile?.content) {
        try { meta = JSON.parse(metaFile.content); } catch { /* ignore */ }
      }
      showResult(outFile.content.trim(), {
        fromCache: false,
        cacheKey: meta?.cacheKey || '',
        meta,
        elapsedText: meta ? `${meta.elapsedSeconds}s (remote)` : '',
      });
      showToast('Fetched latest output');
    } catch (err) {
      showAlert(err.message || 'Failed to fetch output.', 'error');
    }
  }

  function splitTextIntoChunks(text, targetWords = 380) {
    const paras = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    const chunks = [];
    let cur = [];
    let curW = 0;

    for (const para of paras) {
      const pw = countWords(para);
      if (pw > targetWords * 1.25) {
        const sents = para.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((s) => s.trim()).filter(Boolean) || [para];
        for (const s of sents) {
          const sw = countWords(s);
          if (cur.length && curW + sw > targetWords) {
            const joined = cur.join(' ');
            chunks.push({ index: chunks.length + 1, words: countWords(joined), text: joined });
            cur = [s]; curW = sw;
          } else {
            cur.push(s); curW += sw;
          }
        }
        if (cur.length) {
          const joined = cur.join(' ');
          chunks.push({ index: chunks.length + 1, words: countWords(joined), text: joined });
          cur = []; curW = 0;
        }
        continue;
      }
      if (cur.length && curW + pw > targetWords) {
        const joined = cur.join('\n\n');
        chunks.push({ index: chunks.length + 1, words: countWords(joined), text: joined });
        cur = [para]; curW = pw;
      } else {
        cur.push(para); curW += pw;
      }
    }
    if (cur.length) {
      const joined = cur.join('\n\n');
      chunks.push({ index: chunks.length + 1, words: countWords(joined), text: joined });
    }
    return chunks;
  }

  function renderChunks() {
    els.chunksView.innerHTML = '';
    const chunks = state.lastChunks?.length ? state.lastChunks : splitTextIntoChunks(state.lastOutput, 380);
    if (!chunks.length) return;
    for (const c of chunks) {
      const card = document.createElement('div');
      card.className = 'chunk-card';
      const head = document.createElement('div');
      head.className = 'chunk-head';
      const title = document.createElement('span');
      title.className = 'chunk-title';
      title.textContent = `Chunk ${c.index} · ${c.words} words`;
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'btn btn-outline btn-sm';
      copyBtn.textContent = `Copy #${c.index}`;
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(c.text);
          showToast(`Copied Chunk ${c.index}`);
        } catch {
          showAlert('Clipboard blocked. Select and copy manually.', 'info');
        }
      });
      head.append(title, copyBtn);
      const body = document.createElement('div');
      body.className = 'chunk-body';
      body.textContent = c.text;
      card.append(head, body);
      els.chunksView.appendChild(card);
    }
  }

  function showResult(text, { fromCache, cacheKey, meta, elapsedText }) {
    state.lastOutput = text;
    state.lastChunks = Array.isArray(meta?.chunks) && meta.chunks.length
      ? meta.chunks
      : splitTextIntoChunks(text, 380);
    els.outputPlaceholder.classList.add('hidden');
    els.outputText.textContent = text;
    els.copyBtn.disabled = false;
    els.downloadBtn.disabled = false;
    els.rerunBtn.classList.remove('hidden');

    if (fromCache) {
      els.cacheStatusPill.textContent = `cache hit #${cacheKey.slice(0, 8)}`;
      els.cacheStatusPill.classList.remove('hidden');
    } else if (cacheKey) {
      els.cacheStatusPill.textContent = `cached #${cacheKey.slice(0, 8)}`;
      els.cacheStatusPill.classList.remove('hidden');
    } else {
      els.cacheStatusPill.classList.add('hidden');
    }

    if (meta) {
      const parts = [
        `${state.lastChunks.length} chunk${state.lastChunks.length === 1 ? '' : 's'}`,
        `cached: ${meta.cacheHits}/${meta.totalSentences}`,
      ];
      if (meta.missingNumbers?.length) parts.push(`missing #: ${meta.missingNumbers.join(',')}`);
      if (meta.inventedNames?.length) parts.push(`check names: ${meta.inventedNames.slice(0, 4).join(', ')}`);
      els.metaSummary.textContent = parts.join(' · ');
    } else {
      els.metaSummary.textContent = cacheKey ? `${state.lastChunks.length} chunks · #${cacheKey}` : 'cache hits: —';
    }
    els.genTime.textContent = elapsedText || '';

    updateOutputStats();
    renderView();
  }

  function setBusy(busy) {
    els.humanizeBtn.disabled = busy;
    els.humanizeLabel.textContent = busy ? 'Running…' : 'Humanize Text';
    els.stopBtn.classList.toggle('hidden', !busy);
    if (busy) els.rerunBtn.classList.add('hidden');
  }

  function clearOutput() {
    stopTimer();
    state.lastOutput = '';
    state.lastChunks = [];
    els.outputText.textContent = '';
    els.outputText.classList.add('hidden');
    els.chunksView.innerHTML = '';
    els.chunksView.classList.add('hidden');
    els.diffView.classList.add('hidden');
    els.pipelineCard.classList.add('hidden');
    els.outputPlaceholder.classList.remove('hidden');
    els.copyBtn.disabled = true;
    els.downloadBtn.disabled = true;
    els.rerunBtn.classList.add('hidden');
    els.cacheStatusPill.classList.add('hidden');
    els.wordDelta.classList.add('hidden');
    els.outputStats.textContent = '0 words';
    els.metaSummary.textContent = 'cache hits: —';
    els.genTime.textContent = '';
  }

  // ---------- View, Diff & Stats ----------

  function renderView() {
    if (!state.lastOutput) return;
    els.outputText.classList.add('hidden');
    els.chunksView.classList.add('hidden');
    els.diffView.classList.add('hidden');
    if (state.view === 'diff') {
      els.diffView.classList.remove('hidden');
      renderDiff(state.lastInput || els.inputText.value.trim(), state.lastOutput);
    } else if (state.view === 'chunks') {
      els.chunksView.classList.remove('hidden');
      renderChunks();
    } else {
      els.outputText.classList.remove('hidden');
    }
  }

  function renderDiff(oldText, newText) {
    const a = oldText.match(/\s+|\S+/g) || [];
    const b = newText.match(/\s+|\S+/g) || [];
    if (a.length * b.length > 90000) {
      els.diffView.textContent = newText;
      return;
    }
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    const frag = document.createDocumentFragment();
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (a[i] === b[j]) { frag.appendChild(document.createTextNode(a[i++])); j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) {
        const s = document.createElement('span'); s.className = 'diff-del'; s.textContent = a[i++]; frag.appendChild(s);
      } else {
        const s = document.createElement('span'); s.className = 'diff-add'; s.textContent = b[j++]; frag.appendChild(s);
      }
    }
    while (i < m) { const s = document.createElement('span'); s.className = 'diff-del'; s.textContent = a[i++]; frag.appendChild(s); }
    while (j < n) { const s = document.createElement('span'); s.className = 'diff-add'; s.textContent = b[j++]; frag.appendChild(s); }
    els.diffView.innerHTML = '';
    els.diffView.appendChild(frag);
  }

  function countWords(text) {
    const t = text.trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function updateOutputStats() {
    const outW = countWords(state.lastOutput);
    const inW = countWords(state.lastInput || els.inputText.value);
    els.outputStats.textContent = `${outW} ${outW === 1 ? 'word' : 'words'}`;
    if (outW > 0 && inW > 0) {
      const pct = Math.round(((outW - inW) / inW) * 100);
      els.wordDelta.textContent = `${pct >= 0 ? '+' : ''}${pct}%`;
      els.wordDelta.className = `meta-pill delta ${pct > 0 ? 'positive' : pct < 0 ? 'negative' : ''}`;
      els.wordDelta.classList.remove('hidden');
    } else {
      els.wordDelta.classList.add('hidden');
    }
  }

  // ---------- Helpers ----------

  async function readError(res) {
    try {
      const d = await res.json();
      return d.message || `HTTP ${res.status}`;
    } catch {
      return `HTTP ${res.status} ${res.statusText}`;
    }
  }

  function updateKeyStatus() {
    const has = Boolean(state.ghToken);
    els.keyDot.classList.toggle('connected', has);
    els.keyBtnLabel.textContent = has ? 'GitHub Connected' : 'GitHub Token';
    els.pullLatestBtn.classList.toggle('hidden', !has);
  }

  function openSettings() {
    els.ghTokenInput.value = state.ghToken;
    els.ghTokenInput.type = 'password';
    els.toggleGhVisBtn.textContent = 'Show';
    els.ghRepoInput.value = state.ghRepo;
    els.ghBranchInput.value = state.ghBranch;
    els.keyStorageSelect.value = state.keyStorage;
    updateStorageHelp();
    els.settingsFeedback.classList.add('hidden');
    els.settingsModal.showModal();
  }

  function setFeedback(msg, kind) {
    els.settingsFeedback.textContent = msg;
    els.settingsFeedback.className = `feedback ${kind}`;
  }

  function showAlert(msg, kind = 'error', actionLabel, actionFn) {
    els.alertText.textContent = msg;
    els.alertBanner.className = `alert ${kind === 'info' ? 'info' : ''}`;
    if (actionLabel && actionFn) {
      els.alertAction.textContent = actionLabel;
      els.alertAction.classList.remove('hidden');
      els.alertAction.onclick = () => { hideAlert(); actionFn(); };
    } else {
      els.alertAction.classList.add('hidden');
      els.alertAction.onclick = null;
    }
  }

  function hideAlert() { els.alertBanner.classList.add('hidden'); }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2200);
  }

  // ---------- Init & Bind ----------

  function init() {
    const tok = loadToken();
    state.ghToken = tok.token;
    state.keyStorage = tok.mode;
    state.ghRepo = lsGet(STORAGE.ghRepo, DEFAULT_REPO).trim() || DEFAULT_REPO;
    state.ghBranch = lsGet(STORAGE.ghBranch, DEFAULT_BRANCH).trim() || DEFAULT_BRANCH;
    state.model = 'hybrid:bart+humarin+opus';
    state.passes = lsGet(STORAGE.passes, '2');
    if (!['1', '2'].includes(state.passes)) state.passes = '2';
    state.translatePath = lsGet(STORAGE.translate, 'de');
    if (!['none', 'de', 'fr', 'es', 'de,fr'].includes(state.translatePath)) state.translatePath = 'de';
    state.strength = Number(lsGet(STORAGE.strength)) || 2;
    if (![1, 2, 3].includes(state.strength)) state.strength = 2;
    state.stripHeadings = lsGet(STORAGE.stripHeadings, 'true') !== 'false';
    state.useCache = lsGet(STORAGE.useCache, 'true') !== 'false';
    state.cache = loadCacheStore();

    const savedTheme = lsGet(STORAGE.theme);
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = savedTheme || (prefersDark ? 'dark' : 'light');

    els.passesSelect.value = state.passes;
    els.translateSelect.value = state.translatePath;
    els.strengthRange.value = String(state.strength);
    els.strengthLabel.textContent = STRENGTH_LABELS[state.strength];
    els.stripHeadings.checked = state.stripHeadings;
    els.useCache.checked = state.useCache;

    updateCacheBadge();
    updateKeyStatus();
    refreshKeyPreview();

    els.themeBtn.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      lsSet(STORAGE.theme, next);
    });

    els.passesSelect.addEventListener('change', () => {
      state.passes = els.passesSelect.value; lsSet(STORAGE.passes, state.passes); refreshKeyPreview();
    });
    els.translateSelect.addEventListener('change', () => {
      state.translatePath = els.translateSelect.value; lsSet(STORAGE.translate, state.translatePath); refreshKeyPreview();
    });
    els.strengthRange.addEventListener('input', () => {
      state.strength = Number(els.strengthRange.value);
      els.strengthLabel.textContent = STRENGTH_LABELS[state.strength];
      lsSet(STORAGE.strength, String(state.strength));
      refreshKeyPreview();
    });
    els.stripHeadings.addEventListener('change', () => {
      state.stripHeadings = els.stripHeadings.checked; lsSet(STORAGE.stripHeadings, String(state.stripHeadings)); refreshKeyPreview();
    });
    els.useCache.addEventListener('change', () => {
      state.useCache = els.useCache.checked; lsSet(STORAGE.useCache, String(state.useCache));
    });

    els.inputText.addEventListener('input', refreshKeyPreview);
    els.inputText.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); runHumanize(false); }
    });
    els.outputText.addEventListener('input', () => {
      state.lastOutput = els.outputText.textContent || '';
      state.lastChunks = [];
      updateOutputStats();
    });

    els.pasteBtn.addEventListener('click', async () => {
      try {
        const text = await navigator.clipboard.readText();
        if (text) { els.inputText.value = text; refreshKeyPreview(); showToast('Pasted'); }
      } catch { showAlert('Clipboard blocked. Paste manually.', 'info'); }
    });
    els.clearBtn.addEventListener('click', () => { els.inputText.value = ''; refreshKeyPreview(); clearOutput(); });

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
        renderView();
      });
    });

    els.copyBtn.addEventListener('click', async () => {
      if (!state.lastOutput) return;
      try { await navigator.clipboard.writeText(state.lastOutput); showToast('Copied'); }
      catch { showAlert('Select and copy manually.', 'info'); }
    });
    els.downloadBtn.addEventListener('click', () => {
      if (!state.lastOutput) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([state.lastOutput], { type: 'text/plain;charset=utf-8' }));
      a.download = `humanized-${Date.now()}.txt`;
      document.body.appendChild(a); a.click(); a.remove();
    });

    els.humanizeBtn.addEventListener('click', () => runHumanize(false));
    els.rerunBtn.addEventListener('click', () => runHumanize(true));
    els.pullLatestBtn.addEventListener('click', fetchLatestOutput);
    els.stopBtn.addEventListener('click', async () => {
      const cancelId = state.activeRunId || loadActiveRun()?.runId;
      state.controller?.abort();
      clearActiveRun();
      if (cancelId && state.ghToken) {
        try { await ghFetch(`/repos/${state.ghRepo}/actions/runs/${cancelId}/cancel`, { method: 'POST' }); } catch { /* ignore */ }
      }
    });
    els.alertDismiss.addEventListener('click', hideAlert);

    // Settings
    els.keyBtn.addEventListener('click', openSettings);
    els.closeSettingsBtn.addEventListener('click', () => els.settingsModal.close());
    els.settingsModal.addEventListener('click', (e) => { if (e.target === els.settingsModal) els.settingsModal.close(); });
    els.toggleGhVisBtn.addEventListener('click', () => {
      const hidden = els.ghTokenInput.type === 'password';
      els.ghTokenInput.type = hidden ? 'text' : 'password';
      els.toggleGhVisBtn.textContent = hidden ? 'Hide' : 'Show';
    });
    els.keyStorageSelect.addEventListener('change', updateStorageHelp);
    els.clearKeyBtn.addEventListener('click', () => {
      saveToken('', els.keyStorageSelect.value);
      els.ghTokenInput.value = '';
      updateKeyStatus();
      setFeedback('Token removed from cookie and localStorage.', 'ok');
    });
    els.testKeyBtn.addEventListener('click', async () => {
      const token = els.ghTokenInput.value.trim();
      const repo = els.ghRepoInput.value.trim() || DEFAULT_REPO;
      const branch = els.ghBranchInput.value.trim() || DEFAULT_BRANCH;
      if (!token) { setFeedback('Paste your fine-grained GitHub token.', 'err'); return; }
      els.testKeyBtn.disabled = true; els.testKeyBtn.textContent = 'Checking…';
      try {
        const res = await fetch(`${GITHUB_API}/repos/${repo}`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
        });
        if (!res.ok) throw new Error(await readError(res));
        const data = await res.json();
        if (!data.permissions?.push) throw new Error('Token lacks write access (Contents + Actions Read & write).');
        state.ghRepo = repo; state.ghBranch = branch;
        lsSet(STORAGE.ghRepo, repo); lsSet(STORAGE.ghBranch, branch);
        const where = saveToken(token, els.keyStorageSelect.value);
        updateKeyStatus();
        setFeedback(`Connected! Saved in ${where}.`, 'ok');
      } catch (err) {
        setFeedback(err.message || 'Check failed.', 'err');
      } finally {
        els.testKeyBtn.disabled = false; els.testKeyBtn.textContent = 'Test & Save';
      }
    });
    els.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.ghRepo = els.ghRepoInput.value.trim() || DEFAULT_REPO;
      state.ghBranch = els.ghBranchInput.value.trim() || DEFAULT_BRANCH;
      lsSet(STORAGE.ghRepo, state.ghRepo); lsSet(STORAGE.ghBranch, state.ghBranch);
      const token = els.ghTokenInput.value.trim();
      if (token) saveToken(token, els.keyStorageSelect.value);
      updateKeyStatus();
      els.settingsModal.close();
      showToast('Settings saved');
    });

    // Cache drawer
    els.cacheBtn.addEventListener('click', () => { renderCacheDrawer(); els.cacheDrawer.showModal(); });
    els.closeCacheBtn.addEventListener('click', () => els.cacheDrawer.close());
    els.cacheDrawer.addEventListener('click', (e) => { if (e.target === els.cacheDrawer) els.cacheDrawer.close(); });
    els.clearCacheBtn.addEventListener('click', () => {
      state.cache = {}; saveCacheStore(); refreshKeyPreview(); renderCacheDrawer(); showToast('Cache cleared');
    });
    // Refresh live workflow status immediately when switching back to this tab
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      const saved = loadActiveRun();
      if (!saved || !state.ghToken) return;
      if (saved.startedAt && state.timerInterval) {
        els.pipelineTimer.textContent = formatTimer(Math.max(0, (Date.now() - saved.startedAt) / 1000));
      }
      if (!state.controller) {
        resumeActiveRunIfAny();
      } else if (saved.runId) {
        checkRunOnce(saved, state.controller.signal).catch(() => {});
      }
    });

    // Catch browser-restored textarea values (fixes 0 words / key: — on reopen)
    setTimeout(refreshKeyPreview, 150);
    window.addEventListener('pageshow', refreshKeyPreview);

    // Auto-resume any in-flight or just-finished workflow run on reopen/reload
    resumeActiveRunIfAny();
  }

  init();
})();
