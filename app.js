/**
 * ShiftPulse — Autonomous Maintenance & Incident Log-Triage Agent
 * Dual-Mode Engine: Gemini 2.5 Flash + Zero-Key Instant Demo Mode Fallback
 */

(() => {
  'use strict';

  const STORAGE_KEY_API = 'shiftpulse_gemini_api_key';
  const GEMINI_MODEL = 'gemini-2.5-flash';

  const SAMPLE_SHIFT_LOG = `[21:05] Shift B Handover - Line 1 Packaging: Routine belt tension check passed, all guards intact, floor swept.
[21:18] +1 555-0142 (Carlos): Hey team, Compressor #2 in Utility Bay is making a loud knocking noise and oil pressure dropped to 18 PSI. Needs inspection before next run.
[21:24] Line 3 Conveyor Drive Motor: Bearing temp spiked to 114C, smelling burnt grease and smoke near coupling — shutting down for immediate LOTO!
[21:32] Warehouse Zone C: Forklift #4 battery charger tripping GFCI breaker intermittently, swapped to backup bay.
[21:41] Boiler Room: Main steam header flange has a visible high-pressure steam leak near Valve V-14, area cordoned off — urgent maintenance required!
[21:49] CNC Mill #7: Coolant level topped up, tool magazine calibrated, running normal production.
[21:55] Safety / PPE Alert: Emergency eyewash station in Chemical Mixing Bay blocked by palletized drums, plus missing face shield at acid tote.
[22:03] HVAC Chiller 1: Filter differential pressure slightly elevated (1.4 inWC), schedule filter swap during weekend PM.
[22:10] Shift A -> Shift B: All daily production targets met (1,420 units). Handing over keys and radio #3.`;

  const state = {
    incidents: [],
    checklist: [],
    handoverSummary: '',
    filter: 'ALL',
    sortBy: 'severity',
    apiKey: localStorage.getItem(STORAGE_KEY_API) || '',
    isProcessing: false
  };

  let severityChart = null;
  let toastTimer = null;

  const el = {
    modeStatusBtn: document.getElementById('modeStatusBtn'),
    modeDot: document.getElementById('modeDot'),
    modeLabel: document.getElementById('modeLabel'),
    openSettingsBtn: document.getElementById('openSettingsBtn'),
    loadSampleBtn: document.getElementById('loadSampleBtn'),
    clearAllBtn: document.getElementById('clearAllBtn'),

    kpiTotal: document.getElementById('kpiTotal'),
    kpiCritical: document.getElementById('kpiCritical'),
    kpiWarning: document.getElementById('kpiWarning'),
    kpiChecklist: document.getElementById('kpiChecklist'),

    dropZone: document.getElementById('dropZone'),
    fileInput: document.getElementById('fileInput'),
    fileBadge: document.getElementById('fileBadge'),
    rawLogInput: document.getElementById('rawLogInput'),
    inputLineCount: document.getElementById('inputLineCount'),
    runTriageBtn: document.getElementById('runTriageBtn'),
    runTriageText: document.getElementById('runTriageText'),

    sortSelect: document.getElementById('sortSelect'),
    incidentList: document.getElementById('incidentList'),
    checklistContainer: document.getElementById('checklistContainer'),
    resetChecklistBtn: document.getElementById('resetChecklistBtn'),

    handoverSummaryBox: document.getElementById('handoverSummaryBox'),
    copySummaryBtn: document.getElementById('copySummaryBtn'),
    copyBtnText: document.getElementById('copyBtnText'),
    downloadTxtBtn: document.getElementById('downloadTxtBtn'),

    settingsModal: document.getElementById('settingsModal'),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    apiKeyInput: document.getElementById('apiKeyInput'),
    apiTestStatus: document.getElementById('apiTestStatus'),
    clearKeyBtn: document.getElementById('clearKeyBtn'),
    testKeyBtn: document.getElementById('testKeyBtn'),
    saveKeyBtn: document.getElementById('saveKeyBtn'),

    toast: document.getElementById('toast'),
    toastMessage: document.getElementById('toastMessage')
  };

  // ---------- Helpers ----------

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    el.toastMessage.textContent = msg;
    el.toast.classList.remove('hidden');
    el.toast.classList.add('flex');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
      el.toast.classList.remove('flex');
    }, 3200);
  }

  function hasLiveKey() {
    return Boolean(state.apiKey && state.apiKey.trim().length > 0);
  }

  function updateLineCount() {
    const lines = el.rawLogInput.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    el.inputLineCount.textContent = `${lines.length} line${lines.length === 1 ? '' : 's'} ready`;
  }

  // ---------- CSV & Text Parsing ----------

  function parseCsvLine(line) {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells.filter(Boolean).join(' | ');
  }

  function parseUploadedFile(file) {
    if (!file) return;
    const isCsv = file.name.toLowerCase().endsWith('.csv');
    const isTxt = file.name.toLowerCase().endsWith('.txt');
    if (!isCsv && !isTxt) {
      showToast('Unsupported file type. Please upload a .csv or .txt file.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = String(e.target?.result || '');
      const lines = content
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      if (isCsv && lines.length > 1) {
        // Skip header row if it looks like column names
        const firstLower = lines[0].toLowerCase();
        const dataLines = /(timestamp|date|machine|equipment|status|note|log|severity)/.test(firstLower)
          ? lines.slice(1)
          : lines;
        el.rawLogInput.value = dataLines.map(parseCsvLine).join('\n');
      } else {
        el.rawLogInput.value = lines.join('\n');
      }

      el.fileBadge.textContent = `${file.name} (${lines.length} lines)`;
      el.fileBadge.classList.remove('hidden');
      updateLineCount();
      showToast(`Loaded ${file.name}. Click "Run Autonomous Triage".`);
    };
    reader.onerror = () => {
      showToast('Failed to read file. Please try again.');
    };
    reader.readAsText(file);
  }

  // ---------- Instant Demo Mode Deterministic Extractor ----------

  function classifyLineDemo(rawLine, idx) {
    const lower = rawLine.toLowerCase();

    // Severity rules
    const criticalPatterns = /(114c|overheat|smoke|burnt|loto|lockout|high-pressure|steam leak|eyewash|blocked|missing face shield|fire|explosion|trip|emergency|shutdown|critical|oil pressure dropped|knocking)/;
    const warningPatterns = /(tripping|gfci|intermittent|elevated|leak|vibration|warning|abnormal|schedule|swap|noise|drop|fault|alarm)/;

    let severity = 'Routine';
    if (criticalPatterns.test(lower)) {
      severity = 'Critical';
    } else if (warningPatterns.test(lower)) {
      severity = 'Warning';
    }

    // Component / Department tagging
    let component = 'General Operations';
    if (/(conveyor|motor|bearing|coupling|line 3)/.test(lower)) component = 'Conveyor & Drive Motors';
    else if (/(compressor|utility|oil pressure)/.test(lower)) component = 'Utilities / Compressors';
    else if (/(boiler|steam|valve|flange)/.test(lower)) component = 'Boiler & Steam Piping';
    else if (/(eyewash|ppe|safety|chemical|face shield)/.test(lower)) component = 'EHS / Safety & PPE';
    else if (/(forklift|warehouse|charger|gfci|breaker)/.test(lower)) component = 'Warehouse & Electrical';
    else if (/(hvac|chiller|filter)/.test(lower)) component = 'HVAC & Facilities';
    else if (/(cnc|mill|coolant|tool)/.test(lower)) component = 'CNC Machining';
    else if (/(packaging|line 1|belt)/.test(lower)) component = 'Packaging Line 1';

    // Clean summary
    const summary = rawLine.replace(/^\[[^\]]+\]\s*/, '').trim();

    // Actionable checklist item
    let action = `Verify and log status for ${component}`;
    if (severity === 'Critical') {
      if (/loto|bearing|smoke|motor/.test(lower)) {
        action = `Execute immediate LOTO on ${component} and inspect bearing/coupling`;
      } else if (/steam|boiler|valve/.test(lower)) {
        action = `Isolate steam header Valve V-14 and dispatch pipefitter team`;
      } else if (/eyewash|ppe|safety/.test(lower)) {
        action = `Clear chemical eyewash obstruction and enforce PPE compliance immediately`;
      } else if (/compressor|oil pressure/.test(lower)) {
        action = `Lock out Compressor #2 and check oil pump / pressure relief`;
      } else {
        action = `Immediate supervisor inspection required: ${component}`;
      }
    } else if (severity === 'Warning') {
      action = `Create priority work order for ${component} before next shift`;
    } else {
      action = `Acknowledge routine check for ${component}`;
    }

    return {
      id: `inc_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      summary,
      severity,
      component,
      action
    };
  }

  function runDemoTriage(lines) {
    const incidents = lines.map((line, idx) => classifyLineDemo(line, idx));
    const checklist = incidents
      .filter((inc) => inc.severity !== 'Routine')
      .map((inc, idx) => ({
        id: `chk_${idx + 1}`,
        text: inc.action,
        severity: inc.severity,
        component: inc.component,
        checked: false
      }));

    // If all lines were Routine, still provide 1 checklist item
    if (checklist.length === 0 && incidents.length > 0) {
      checklist.push({
        id: 'chk_1',
        text: 'Confirm all routine shift handover checks acknowledged',
        severity: 'Routine',
        component: 'General Operations',
        checked: false
      });
    }

    return {
      incidents,
      checklist,
      handoverSummary: buildHandoverSummary(incidents, 'Instant Demo Mode')
    };
  }

  // ---------- Live Gemini 2.5 Flash Engine ----------

  async function runGeminiTriage(lines) {
    const prompt = `You are ShiftPulse, an autonomous industrial maintenance and incident log-triage agent.
Parse the following raw shift handover lines into distinct incidents.
Return a JSON object with:
- "incidents": array of objects, each with:
  - "summary": concise 1-sentence incident description
  - "severity": "Critical" | "Warning" | "Routine"
  - "component": short affected root component or department name
  - "action": specific, actionable maintenance/safety next step
- "handoverNote": 2-3 sentence executive note for the incoming supervisor.

Raw Shift Lines:
${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`;

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(state.apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty Gemini response');

    const parsed = JSON.parse(rawText);
    const rawIncidents = Array.isArray(parsed.incidents) ? parsed.incidents : [];

    const incidents = rawIncidents.map((item, idx) => ({
      id: `inc_${idx + 1}_${Math.random().toString(36).slice(2, 6)}`,
      summary: String(item.summary || 'Incident logged'),
      severity: ['Critical', 'Warning', 'Routine'].includes(item.severity) ? item.severity : 'Warning',
      component: String(item.component || 'General Operations'),
      action: String(item.action || 'Inspect component')
    }));

    const checklist = incidents
      .filter((inc) => inc.severity !== 'Routine')
      .map((inc, idx) => ({
        id: `chk_${idx + 1}`,
        text: inc.action,
        severity: inc.severity,
        component: inc.component,
        checked: false
      }));

    return {
      incidents,
      checklist,
      handoverSummary: buildHandoverSummary(incidents, 'Gemini 2.5 Flash (Live)', parsed.handoverNote)
    };
  }

  function buildHandoverSummary(incidents, engineLabel, aiNote = '') {
    const critical = incidents.filter((i) => i.severity === 'Critical');
    const warning = incidents.filter((i) => i.severity === 'Warning');
    const routine = incidents.filter((i) => i.severity === 'Routine');

    let out = `SHIFTPULSE — SUPERVISOR HANDOVER BRIEF\n`;
    out += `Generated: ${new Date().toLocaleString()} | Engine: ${engineLabel}\n`;
    out += `============================================================\n\n`;
    out += `OVERVIEW: ${incidents.length} total items | ${critical.length} CRITICAL | ${warning.length} WARNING | ${routine.length} ROUTINE\n`;
    if (aiNote) out += `AI EXECUTIVE NOTE: ${aiNote}\n`;
    out += `\n`;

    out += `1. CRITICAL HAZARDS (IMMEDIATE ACTION REQUIRED)\n`;
    if (critical.length === 0) {
      out += `- None reported.\n\n`;
    } else {
      critical.forEach((c, i) => {
        out += `  [CRITICAL #${i + 1}] (${c.component}) ${c.summary}\n`;
        out += `     -> Action: ${c.action}\n`;
      });
      out += `\n`;
    }

    out += `2. WARNINGS & PREVENTIVE FOLLOW-UPS\n`;
    if (warning.length === 0) {
      out += `- None reported.\n\n`;
    } else {
      warning.forEach((w, i) => {
        out += `  [WARNING #${i + 1}] (${w.component}) ${w.summary}\n`;
        out += `     -> Action: ${w.action}\n`;
      });
      out += `\n`;
    }

    out += `3. ROUTINE UPDATES\n`;
    out += `- ${routine.length} routine operational/handover item(s) logged with no anomalies.\n`;
    return out;
  }

  // ---------- Actions ----------

  async function handleRunTriage() {
    if (state.isProcessing) return;
    const lines = el.rawLogInput.value
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      showToast('Paste shift notes or upload a .csv/.txt file first.');
      return;
    }

    state.isProcessing = true;
    el.runTriageBtn.disabled = true;
    el.runTriageText.textContent = hasLiveKey() ? 'Gemini 2.5 Flash Triaging...' : 'Triaging Shift Logs...';

    let result;
    try {
      if (hasLiveKey()) {
        result = await runGeminiTriage(lines);
      } else {
        await new Promise((r) => setTimeout(r, 260));
        result = runDemoTriage(lines);
      }
    } catch (err) {
      console.warn('Gemini fallback:', err);
      showToast(`Gemini API error (${err.message}). Switched to Instant Demo Mode.`);
      result = runDemoTriage(lines);
    }

    state.incidents = result.incidents;
    state.checklist = result.checklist;
    state.handoverSummary = result.handoverSummary;

    state.isProcessing = false;
    el.runTriageBtn.disabled = false;
    el.runTriageText.textContent = 'Run Autonomous Triage';

    renderAll();
    const critCount = state.incidents.filter((i) => i.severity === 'Critical').length;
    showToast(`Triaged ${state.incidents.length} incidents (${critCount} Critical surfaced).`);
  }

  function loadSampleLog() {
    el.rawLogInput.value = SAMPLE_SHIFT_LOG;
    el.fileBadge.textContent = 'sample_shift_handover.txt (9 lines)';
    el.fileBadge.classList.remove('hidden');
    updateLineCount();
    showToast('Loaded 9 messy shift notes. Click "Run Autonomous Triage"!');
  }

  function clearAll() {
    el.rawLogInput.value = '';
    el.fileBadge.classList.add('hidden');
    state.incidents = [];
    state.checklist = [];
    state.handoverSummary = '';
    state.filter = 'ALL';
    updateLineCount();
    renderAll();
    showToast('Workspace cleared.');
  }

  // ---------- Rendering ----------

  function renderModePill() {
    if (hasLiveKey()) {
      el.modeStatusBtn.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 cursor-pointer';
      el.modeDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
      el.modeLabel.textContent = 'Live Gemini 2.5 Flash';
    } else {
      el.modeStatusBtn.className = 'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 cursor-pointer';
      el.modeDot.className = 'w-2 h-2 rounded-full bg-amber-500';
      el.modeLabel.textContent = 'Instant Demo Mode';
    }
  }

  function renderKPIs() {
    const crit = state.incidents.filter((i) => i.severity === 'Critical').length;
    const warn = state.incidents.filter((i) => i.severity === 'Warning').length;
    const done = state.checklist.filter((c) => c.checked).length;

    el.kpiTotal.textContent = state.incidents.length;
    el.kpiCritical.textContent = crit;
    el.kpiWarning.textContent = warn;
    el.kpiChecklist.textContent = `${done}/${state.checklist.length}`;
  }

  function renderIncidents() {
    document.querySelectorAll('.filter-btn').forEach((btn) => {
      const f = btn.getAttribute('data-filter');
      if (f === state.filter) btn.classList.add('ring-2', 'ring-offset-1', 'ring-slate-400');
      else btn.classList.remove('ring-2', 'ring-offset-1', 'ring-slate-400');
    });

    const weight = { Critical: 3, Warning: 2, Routine: 1 };
    let list = [...state.incidents];
    if (state.filter !== 'ALL') {
      list = list.filter((i) => i.severity === state.filter);
    }

    if (state.sortBy === 'severity') {
      list.sort((a, b) => (weight[b.severity] || 0) - (weight[a.severity] || 0));
    } else {
      list.sort((a, b) => a.component.localeCompare(b.component));
    }

    if (list.length === 0) {
      el.incidentList.innerHTML = `
        <div class="p-10 text-center space-y-2">
          <div class="w-12 h-12 rounded-full bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
            <i data-lucide="inbox" class="w-6 h-6"></i>
          </div>
          <p class="text-sm font-semibold text-slate-700">${
            state.incidents.length === 0 ? 'No Triaged Incidents Yet' : `No ${state.filter} incidents`
          }</p>
          <p class="text-xs text-slate-500 max-w-sm mx-auto">
            ${
              state.incidents.length === 0
                ? 'Click <strong>"Load Messy Shift Log Sample"</strong> above and run triage to see Critical hazards surface automatically.'
                : 'Select another severity filter above.'
            }
          </p>
        </div>`;
      return;
    }

    const badgeMap = {
      Critical: 'bg-red-100 text-red-800 border-red-200',
      Warning: 'bg-amber-100 text-amber-800 border-amber-200',
      Routine: 'bg-emerald-100 text-emerald-800 border-emerald-200'
    };

    const borderMap = {
      Critical: 'border-l-4 border-l-red-600 bg-red-50/20',
      Warning: 'border-l-4 border-l-amber-500',
      Routine: 'border-l-4 border-l-emerald-500'
    };

    el.incidentList.innerHTML = list
      .map(
        (inc) => `
      <div class="p-4 ${borderMap[inc.severity] || ''} hover:bg-slate-50/70 transition-colors">
        <div class="flex flex-wrap items-center gap-2 mb-1.5">
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border ${badgeMap[inc.severity]}">
            ${escapeHtml(inc.severity)}
          </span>
          <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700">
            ${escapeHtml(inc.component)}
          </span>
        </div>
        <p class="text-sm font-medium text-slate-900 leading-snug">${escapeHtml(inc.summary)}</p>
        <p class="text-xs text-slate-600 mt-1.5 flex items-center gap-1.5">
          <i data-lucide="arrow-right-circle" class="w-3.5 h-3.5 text-amber-600 shrink-0"></i>
          <span><strong>Action:</strong> ${escapeHtml(inc.action)}</span>
        </p>
      </div>`
      )
      .join('');
  }

  function renderChecklist() {
    if (state.checklist.length === 0) {
      el.checklistContainer.innerHTML = `<p class="text-xs text-slate-400 italic text-center py-8">Prioritized action items will appear here after running triage.</p>`;
      return;
    }

    const pillMap = {
      Critical: 'bg-red-100 text-red-800',
      Warning: 'bg-amber-100 text-amber-800',
      Routine: 'bg-emerald-100 text-emerald-800'
    };

    el.checklistContainer.innerHTML = state.checklist
      .map(
        (item) => `
      <label class="flex items-start gap-3 p-3 rounded-xl border ${
          item.checked ? 'bg-slate-50 border-slate-200 opacity-65' : 'bg-white border-slate-200 hover:border-slate-300'
        } cursor-pointer transition-all">
        <input
          type="checkbox"
          data-check-id="${item.id}"
          ${item.checked ? 'checked' : ''}
          class="mt-0.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
        />
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-1.5 mb-0.5">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold ${pillMap[item.severity]}">${escapeHtml(item.severity)}</span>
            <span class="text-[11px] font-semibold text-slate-500">${escapeHtml(item.component)}</span>
          </div>
          <p class="text-xs font-medium ${item.checked ? 'line-through text-slate-500' : 'text-slate-800'}">
            ${escapeHtml(item.text)}
          </p>
        </div>
      </label>`
      )
      .join('');
  }

  function renderChart() {
    const crit = state.incidents.filter((i) => i.severity === 'Critical').length;
    const warn = state.incidents.filter((i) => i.severity === 'Warning').length;
    const rout = state.incidents.filter((i) => i.severity === 'Routine').length;

    if (!severityChart) {
      const ctx = document.getElementById('severityChart').getContext('2d');
      severityChart = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: ['Critical', 'Warning', 'Routine'],
          datasets: [
            {
              label: 'Incidents',
              data: [crit, warn, rout],
              backgroundColor: ['#dc2626', '#f59e0b', '#10b981'],
              borderRadius: 8,
              barThickness: 42
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          scales: {
            y: {
              beginAtZero: true,
              ticks: { stepSize: 1, precision: 0, font: { size: 11 } },
              grid: { color: '#f1f5f9' }
            },
            x: {
              ticks: { font: { size: 12, weight: 'bold' } },
              grid: { display: false }
            }
          },
          plugins: {
            legend: { display: false }
          }
        }
      });
    } else {
      severityChart.data.datasets[0].data = [crit, warn, rout];
      severityChart.update();
    }
  }

  function renderHandover() {
    el.handoverSummaryBox.textContent =
      state.handoverSummary || 'Run triage on a shift log to generate the Supervisor Handover Summary.';
  }

  function renderAll() {
    renderModePill();
    renderKPIs();
    renderIncidents();
    renderChecklist();
    renderChart();
    renderHandover();
    if (window.lucide) window.lucide.createIcons();
  }

  // ---------- Modal & Export ----------

  function openSettings() {
    el.apiKeyInput.value = state.apiKey;
    el.apiTestStatus.classList.add('hidden');
    el.settingsModal.classList.remove('hidden');
    el.settingsModal.classList.add('flex');
  }

  function closeSettings() {
    el.settingsModal.classList.add('hidden');
    el.settingsModal.classList.remove('flex');
  }

  async function testKey() {
    const key = el.apiKeyInput.value.trim();
    if (!key) {
      el.apiTestStatus.textContent = 'Enter a Gemini API key first.';
      el.apiTestStatus.className = 'text-xs p-2.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200';
      return;
    }
    el.testKeyBtn.disabled = true;
    el.testKeyBtn.textContent = 'Testing...';
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'OK' }] }] })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      el.apiTestStatus.textContent = 'Key verified! Gemini 2.5 Flash is ready.';
      el.apiTestStatus.className = 'text-xs p-2.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200';
    } catch (err) {
      el.apiTestStatus.textContent = `Verification failed (${err.message}).`;
      el.apiTestStatus.className = 'text-xs p-2.5 rounded-lg bg-red-50 text-red-800 border border-red-200';
    } finally {
      el.testKeyBtn.disabled = false;
      el.testKeyBtn.textContent = 'Test Key';
    }
  }

  function saveKey() {
    state.apiKey = el.apiKeyInput.value.trim();
    if (state.apiKey) localStorage.setItem(STORAGE_KEY_API, state.apiKey);
    else localStorage.removeItem(STORAGE_KEY_API);
    closeSettings();
    renderModePill();
    showToast(hasLiveKey() ? 'Live Gemini 2.5 Flash enabled.' : 'Instant Demo Mode active.');
  }

  function clearKey() {
    state.apiKey = '';
    el.apiKeyInput.value = '';
    localStorage.removeItem(STORAGE_KEY_API);
    el.apiTestStatus.classList.add('hidden');
    renderModePill();
    showToast('API key removed. Instant Demo Mode active.');
  }

  async function copySummary() {
    if (!state.handoverSummary) {
      showToast('Run triage first to generate a summary.');
      return;
    }
    try {
      await navigator.clipboard.writeText(state.handoverSummary);
      el.copyBtnText.textContent = 'Copied!';
      showToast('Supervisor Handover Summary copied to clipboard.');
      setTimeout(() => {
        el.copyBtnText.textContent = 'Copy Summary';
      }, 2000);
    } catch {
      showToast('Clipboard permission denied — copy text manually.');
    }
  }

  function downloadTxt() {
    if (!state.handoverSummary) {
      showToast('Run triage first to generate a summary.');
      return;
    }
    const blob = new Blob([state.handoverSummary], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shiftpulse-handover-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded .txt handover summary.');
  }

  // ---------- Event Listeners ----------

  function bindEvents() {
    el.loadSampleBtn.addEventListener('click', loadSampleLog);
    el.clearAllBtn.addEventListener('click', clearAll);
    el.runTriageBtn.addEventListener('click', handleRunTriage);
    el.rawLogInput.addEventListener('input', updateLineCount);

    // File upload & Drag-and-Drop
    el.dropZone.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', (e) => {
      if (e.target.files?.[0]) parseUploadedFile(e.target.files[0]);
      el.fileInput.value = '';
    });
    el.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.dropZone.classList.add('drop-active');
    });
    el.dropZone.addEventListener('dragleave', () => {
      el.dropZone.classList.remove('drop-active');
    });
    el.dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('drop-active');
      if (e.dataTransfer?.files?.[0]) parseUploadedFile(e.dataTransfer.files[0]);
    });

    // Filters & Sort
    el.sortSelect.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderIncidents();
      if (window.lucide) window.lucide.createIcons();
    });
    document.querySelectorAll('.filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filter = btn.getAttribute('data-filter');
        renderIncidents();
        if (window.lucide) window.lucide.createIcons();
      });
    });

    // Checklist
    el.checklistContainer.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-check-id]');
      if (!cb) return;
      const item = state.checklist.find((c) => c.id === cb.getAttribute('data-check-id'));
      if (item) {
        item.checked = cb.checked;
        renderKPIs();
        renderChecklist();
      }
    });
    el.resetChecklistBtn.addEventListener('click', () => {
      state.checklist.forEach((c) => { c.checked = false; });
      renderKPIs();
      renderChecklist();
    });

    // Export
    el.copySummaryBtn.addEventListener('click', copySummary);
    el.downloadTxtBtn.addEventListener('click', downloadTxt);

    // Settings Modal
    el.modeStatusBtn.addEventListener('click', openSettings);
    el.openSettingsBtn.addEventListener('click', openSettings);
    el.closeSettingsBtn.addEventListener('click', closeSettings);
    el.testKeyBtn.addEventListener('click', testKey);
    el.saveKeyBtn.addEventListener('click', saveKey);
    el.clearKeyBtn.addEventListener('click', clearKey);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeSettings();
    });
  }

  bindEvents();
  updateLineCount();
  renderAll();
})();
