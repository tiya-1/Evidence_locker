// ═════════════════════════════════════════════════════════════
// frontend/lawyer-dashboard.js
// Handles all lawyer dashboard functionality
// ═════════════════════════════════════════════════════════════

const API_BASE = 'http://localhost:5000/api';
let caseDescriptionSuggestions = [];
let activeCaseDescriptionSuggestion = '';
let aiStrategyCitationsCache = [];
let aiStrategyEvidenceVerdictCache = [];
let aiStrategyNewsbookCache = [];
let newsbookFeedCache = [];
let aiStrategyChatHistory = [];
let aiTypingIndicatorNode = null;

// ─────────────────────────────────────────────────────────────
// INITIALIZATION
// ─────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  loadDashboard();
  loadCases();
  loadEvidenceOptions();
  loadEvidence();
  initCaseDescriptionAssistant();
  initAIStrategyChatPlaceholder();
});

function initCaseDescriptionAssistant() {
  const descriptionEl = document.getElementById('case-description');
  const optionsEl = document.getElementById('case-description-options');
  const hintEl = document.getElementById('case-description-hint');

  if (!descriptionEl || !optionsEl || !hintEl) return;

  const renderOptions = (suggestions) => {
    optionsEl.innerHTML = '';
    suggestions.forEach((text) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = text.length > 95 ? `${text.slice(0, 95)}...` : text;
      btn.style.border = '1px solid #cbd5e1';
      btn.style.background = '#f8fafc';
      btn.style.color = '#1e293b';
      btn.style.borderRadius = '999px';
      btn.style.padding = '6px 10px';
      btn.style.fontSize = '0.8rem';
      btn.style.cursor = 'pointer';
      btn.title = 'Click to use this suggestion';
      btn.addEventListener('click', () => {
        descriptionEl.value = text;
        activeCaseDescriptionSuggestion = text;
        hintEl.textContent = 'Suggestion inserted. You can edit it before submitting.';
        descriptionEl.focus();
      });
      optionsEl.appendChild(btn);
    });
  };

  const buildSuggestions = () => {
    const title = (document.getElementById('case-title')?.value || 'Untitled matter').trim();
    const client = (document.getElementById('case-client-name')?.value || 'the client').trim();
    const city = (document.getElementById('case-city')?.value || 'the jurisdiction').trim();
    const type = (document.getElementById('case-type')?.value || 'General').trim();
    const urgency = (document.getElementById('case-urgency')?.value || 'moderate').trim();

    const urgencyLabel = urgency === 'emergency' ? 'immediate interim relief required' :
      urgency === 'urgent' ? 'time-sensitive action required' : 'standard case preparation timeline';

    return [
      `${title}: ${client} reports key facts in ${city}. Matter classified under ${type}. Primary legal issue identified and first-step filing strategy is being prepared.`,
      `Case brief: In ${city}, ${client} seeks remedy in a ${type} dispute. Current urgency is ${urgency}. Core events, evidence status, and proposed sections are being compiled for case study review.`,
      `Scenario summary: ${client} has raised a ${type} matter (${title}) with ${urgencyLabel}. Preliminary record includes timeline of events, potential applicable sections, and probable precedent-style scenario matches.`
    ];
  };

  const updateHint = () => {
    const current = descriptionEl.value.trim();
    const match = caseDescriptionSuggestions.find((s) =>
      current.length > 0 && s.toLowerCase().startsWith(current.toLowerCase()) && s.length > current.length
    );

    activeCaseDescriptionSuggestion = match || '';
    hintEl.textContent = match
      ? `Press Tab to autocomplete suggestion: ${match.slice(current.length, current.length + 90)}${match.length - current.length > 90 ? '...' : ''}`
      : 'Tip: click a suggestion chip or start typing and press Tab to autocomplete.';
  };

  descriptionEl.addEventListener('focus', () => {
    caseDescriptionSuggestions = buildSuggestions();
    renderOptions(caseDescriptionSuggestions);
    updateHint();
  });

  descriptionEl.addEventListener('input', updateHint);

  descriptionEl.addEventListener('keydown', (event) => {
    if (event.key === 'Tab' && activeCaseDescriptionSuggestion) {
      event.preventDefault();
      descriptionEl.value = activeCaseDescriptionSuggestion;
      hintEl.textContent = 'Suggestion autocompleted. Continue editing as needed.';
    }
  });
}

function checkAuth() {
  const token = localStorage.getItem('token');
  if (!token) {
    window.location.href = '../auth/lawyer-login.html';
  }
}

function getHeaders() {
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${localStorage.getItem('token')}`
  };
}

// ─────────────────────────────────────────────────────────────
// TAB SWITCHING
// ─────────────────────────────────────────────────────────────

function switchTab(tab) {
  // Hide all tabs
  document.querySelectorAll('.tab-content').forEach(el => {
    el.classList.remove('active');
  });
  
  // Remove active from all tab buttons
  document.querySelectorAll('.tab-btn').forEach(el => {
    el.classList.remove('active');
  });
  
  // Remove active from all nav links
  document.querySelectorAll('.nav-link').forEach(el => {
    el.classList.remove('active');
  });

  // Show selected tab
  const tabElement = document.getElementById(tab + '-tab');
  if (tabElement) {
    tabElement.classList.add('active');
  }
  
  // Add active to corresponding tab button
  const tabBtn = document.querySelector(`.tab-btn[data-tab="${tab}"]`);
  if (tabBtn) {
    tabBtn.classList.add('active');
  }
  
  // Add active to corresponding nav link
  const navLink = document.querySelector(`.nav-link[data-tab="${tab}"]`);
  if (navLink) {
    navLink.classList.add('active');
  }

}

function populateAIStrategyCases(cases) {
  const select = document.getElementById('ai-case-select');
  if (!select) return;

  const prev = select.value;
  select.innerHTML = '<option value="">Select a case...</option>' +
    cases.map((c) => `<option value="${c._id}">${c.caseTitle || c.name} | ${c.caseType || 'General'} | ${c.city || 'N/A'}</option>`).join('');

  if (prev) {
    select.value = prev;
  }
}

function populateNewsbookCaseTypes(cases = []) {
  const select = document.getElementById('newsbook-case-type');
  if (!select) return;

  const types = [...new Set((cases || []).map((c) => c.caseType).filter(Boolean))].sort();
  const current = select.value;

  select.innerHTML = '<option value="">All Case Types</option>' +
    types.map((type) => `<option value="${type}">${type}</option>`).join('');

  if (current && types.includes(current)) {
    select.value = current;
  }
}

function renderNewsbookFeed(items = []) {
  const container = document.getElementById('newsbook-feed');
  if (!container) return;

  newsbookFeedCache = Array.isArray(items) ? items : [];

  if (!items.length) {
    container.innerHTML = '<p style="margin:0;color:#64748b;">No legal news found for selected filters.</p>';
    return;
  }

  container.innerHTML = items.map((item, idx) => `
    <article style="border:1px solid #dbe3f2;border-radius:10px;padding:12px;background:#fffef8;">
      <div style="font-weight:700;">${idx + 1}. ${item.title || 'Untitled legal update'}</div>
      <div style="font-size:0.82rem;color:#4b5563;margin-top:3px;">
        ${item.source || 'Unknown source'}
        ${item.publishedAt ? ` | ${new Date(item.publishedAt).toLocaleString()}` : ''}
        ${item.caseType ? ` | ${item.caseType}` : ''}
        ${item.jurisdiction ? ` | ${item.jurisdiction}` : ''}
      </div>
      ${item.summary ? `<p style="margin:8px 0 0;line-height:1.45;color:#1f2937;">${item.summary}</p>` : ''}
      ${item.url ? `<a href="${item.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:7px;font-size:0.84rem;">Open source article</a>` : ''}
    </article>
  `).join('');
}

async function refreshNewsbook() {
  const caseType = document.getElementById('newsbook-case-type')?.value || '';
  const jurisdiction = document.getElementById('newsbook-jurisdiction')?.value?.trim() || '';
  const query = document.getElementById('newsbook-query')?.value?.trim() || '';
  const latest = document.getElementById('newsbook-latest')?.checked !== false;
  const errorEl = document.getElementById('newsbook-error');
  const metaEl = document.getElementById('newsbook-meta');

  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }

  renderNewsbookFeed([]);
  if (metaEl) {
    metaEl.textContent = 'Refreshing...';
  }

  try {
    const params = new URLSearchParams();
    if (caseType) params.set('caseType', caseType);
    if (jurisdiction) params.set('jurisdiction', jurisdiction);
    if (query) params.set('query', query);
    params.set('latest', latest ? 'true' : 'false');

    const res = await fetch(`${API_BASE}/legal/newsbook?${params.toString()}`, {
      headers: getHeaders()
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to load Newsbook');
    }

    renderNewsbookFeed(data.newsbook || []);
    if (metaEl) {
      metaEl.textContent = `Total: ${data.total || 0} | Filters: ${data.filters?.caseType || 'Any'} / ${data.filters?.jurisdiction || 'Any'}`;
    }
  } catch (err) {
    if (metaEl) {
      metaEl.textContent = 'Refresh failed';
    }
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
    }
  }
}

function clearNewsbookFilters() {
  const caseType = document.getElementById('newsbook-case-type');
  const jurisdiction = document.getElementById('newsbook-jurisdiction');
  const query = document.getElementById('newsbook-query');
  const latest = document.getElementById('newsbook-latest');

  if (caseType) caseType.value = '';
  if (jurisdiction) jurisdiction.value = '';
  if (query) query.value = '';
  if (latest) latest.checked = true;

  refreshNewsbook();
}

function renderAIStrategyCitations(citations = []) {
  const container = document.getElementById('ai-strategy-citations');
  if (!container) return;

  aiStrategyCitationsCache = Array.isArray(citations) ? citations : [];

  if (!Array.isArray(citations) || citations.length === 0) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <div style="font-weight:700;margin-bottom:8px;">Retrieved Similar References</div>
    <div style="display:grid;gap:8px;">
      ${citations.map((c, idx) => `
        <button type="button" onclick="openCitationDetail(${idx})" style="text-align:left;border:1px solid #dbe3f2;border-radius:10px;padding:10px;background:#f8fbff;cursor:pointer;">
          <div style="font-weight:600;">${idx + 1}. ${c.title} (Sec ${c.section})</div>
          <div style="font-size:0.86rem;color:#4b5563;">${c.country}/${c.law_type}${typeof c.relevance === 'number' ? ` | relevance ${(c.relevance * 100).toFixed(1)}%` : ''}</div>
          ${c.case_example ? `<div style="font-size:0.84rem;color:#1f2937;margin-top:4px;">Scenario: ${c.case_example}</div>` : ''}
          <div style="font-size:0.78rem;color:#64748b;margin-top:6px;">Click to open full detail</div>
        </button>
      `).join('')}
    </div>
  `;
}

function renderEvidenceVerdictMap(items = []) {
  const container = document.getElementById('ai-evidence-verdict-map');
  if (!container) return;

  aiStrategyEvidenceVerdictCache = Array.isArray(items) ? items : [];

  const outcomeLabelMap = {
    supports_claimant: 'Supports Claimant',
    supports_defense: 'Supports Defense',
    neutral_context: 'Contextual/Neutral',
    inconclusive: 'Inconclusive'
  };

  const outcomeColorMap = {
    supports_claimant: '#166534',
    supports_defense: '#1d4ed8',
    neutral_context: '#475569',
    inconclusive: '#a16207'
  };

  if (!Array.isArray(items) || items.length === 0) {
    container.innerHTML = '<p style="margin:0;color:#64748b;">No evidence verdict mapping available yet.</p>';
    return;
  }

  container.innerHTML = `
    <div style="font-weight:700;margin-bottom:8px;">Evidence Verdict Map</div>
    <div style="display:grid;gap:8px;">
      ${items.map((item, idx) => `
        <div style="border:1px solid #dbe3f2;border-radius:10px;padding:10px;background:${item.usedForVerdict ? '#effaf4' : '#f8fbff'};">
          <div style="display:flex;justify-content:space-between;gap:8px;">
            <div style="font-weight:600;">${idx + 1}. ${item.title} (${item.evidenceType})</div>
            <div style="font-size:0.8rem;color:${item.usedForVerdict ? '#166534' : '#64748b'};font-weight:700;">${item.usedForVerdict ? 'USED' : 'NOT USED'}</div>
          </div>
          <div style="margin-top:4px;font-size:0.82rem;color:${outcomeColorMap[item.verdictOutcome] || '#475569'};"><strong>Verdict Outcome:</strong> ${outcomeLabelMap[item.verdictOutcome] || 'Contextual/Neutral'}</div>
          <div style="margin-top:4px;font-size:0.84rem;color:#334155;"><strong>Verdict Link:</strong> ${item.relatedVerdict || 'General contextual relevance'}</div>
          <div style="margin-top:6px;font-size:0.86rem;color:#1f2937;"><strong>Conclusion:</strong> ${item.conclusion || 'N/A'}</div>
          <div style="margin-top:4px;font-size:0.84rem;color:#374151;"><strong>Why:</strong> ${item.reasoning || 'N/A'}</div>
          <div style="margin-top:4px;font-size:0.82rem;color:#4b5563;"><strong>Confidence:</strong> ${typeof item.confidence === 'number' ? `${(item.confidence * 100).toFixed(1)}%` : 'N/A'}</div>
          ${item.sourceExcerpt ? `<div style="margin-top:4px;font-size:0.8rem;color:#6b7280;"><strong>Excerpt:</strong> ${item.sourceExcerpt}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

function renderNewsbook(items = []) {
  const container = document.getElementById('ai-newsbook');
  if (!container) return;

  aiStrategyNewsbookCache = Array.isArray(items) ? items : [];

  if (!Array.isArray(items) || items.length === 0) {
    container.innerHTML = '<p style="margin:0;color:#64748b;">No live legal news found. Configure NEWS_API_KEY to enable this.</p>';
    return;
  }

  container.innerHTML = `
    <div style="font-weight:700;margin-bottom:8px;">Live Legal Newsbook</div>
    <div style="display:grid;gap:8px;">
      ${items.map((item, idx) => `
        <div style="border:1px solid #dbe3f2;border-radius:10px;padding:10px;background:#fffdf3;">
          <div style="font-weight:600;">${idx + 1}. ${item.title || 'Untitled legal update'}</div>
          <div style="font-size:0.82rem;color:#4b5563;margin-top:3px;">${item.source || 'Unknown source'}${item.publishedAt ? ` | ${new Date(item.publishedAt).toLocaleString()}` : ''}</div>
          ${item.summary ? `<div style="margin-top:4px;font-size:0.84rem;color:#1f2937;">${item.summary}</div>` : ''}
          ${item.url ? `<a href="${item.url}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:6px;font-size:0.82rem;">Open Source</a>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

function openCitationDetail(index) {
  const citation = aiStrategyCitationsCache[index];
  if (!citation) return;

  const detailEl = document.getElementById('citation-detail-content');
  const modal = document.getElementById('citation-detail-modal');
  if (!detailEl || !modal) return;

  const legalActions = Array.isArray(citation.legal_action) && citation.legal_action.length > 0
    ? `<ul style="margin:6px 0 0 18px;">${citation.legal_action.map((a) => `<li>${a}</li>`).join('')}</ul>`
    : '<p style="margin:4px 0 0;">Not available in current dataset.</p>';

  detailEl.innerHTML = `
    <div style="display:grid;gap:12px;">
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Reference</label>
        <div style="font-weight:700;">${citation.title || 'Untitled'}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;">
        <div><label style="font-size:0.78rem;color:#64748b;">Section</label><div>${citation.section || 'N/A'}</div></div>
        <div><label style="font-size:0.78rem;color:#64748b;">Law Type</label><div>${citation.law_type || 'N/A'}</div></div>
        <div><label style="font-size:0.78rem;color:#64748b;">Country</label><div>${citation.country || 'N/A'}</div></div>
        <div><label style="font-size:0.78rem;color:#64748b;">Relevance</label><div>${typeof citation.relevance === 'number' ? `${(citation.relevance * 100).toFixed(1)}%` : 'N/A'}</div></div>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Court</label>
        <div>${citation.court || 'Not available in current dataset.'}</div>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Judgment Date</label>
        <div>${citation.judgment_date || 'Not available in current dataset.'}</div>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Verdict</label>
        <div>${citation.verdict || 'Not available in current dataset.'}</div>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Law Summary</label>
        <p style="margin:4px 0 0;">${citation.description || 'Not available in current dataset.'}</p>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Past Scenario</label>
        <p style="margin:4px 0 0;">${citation.case_example || 'Not available in current dataset.'}</p>
      </div>
      <div>
        <label style="font-size:0.78rem;color:#64748b;">Suggested Legal Actions</label>
        ${legalActions}
      </div>
    </div>
  `;

  modal.classList.add('active');
}

function formatStrategyOutput(text) {
  if (!text) return '';

  const escapeHtml = (value) => value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const lines = String(text).split(/\r?\n/);
  const html = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();

    if (!line) {
      closeList();
      continue;
    }

    const safeLine = escapeHtml(line).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) {
        html.push('<ul style="margin:8px 0 12px 18px;">');
        inList = true;
      }
      html.push(`<li style="margin-bottom:6px;">${safeLine.slice(2)}</li>`);
      continue;
    }

    closeList();

    if (/^\*\*.+\*\*$/.test(line)) {
      html.push(`<h4 style="margin:14px 0 6px; font-size:1rem;">${safeLine.replace(/^\*\*/, '').replace(/\*\*$/, '')}</h4>`);
    } else {
      html.push(`<p style="margin:6px 0;">${safeLine}</p>`);
    }
  }

  closeList();
  return html.join('');
}

function appendAIStrategyChat(role, text) {
  const outputEl = document.getElementById('ai-strategy-output');
  if (!outputEl) return;

  if (!outputEl.dataset.chatInit) {
    outputEl.innerHTML = '';
    outputEl.dataset.chatInit = '1';
  }

  const row = document.createElement('div');
  row.style.marginBottom = '10px';
  row.style.display = 'flex';
  row.style.justifyContent = role === 'user' ? 'flex-end' : 'flex-start';

  const bubble = document.createElement('div');
  bubble.style.maxWidth = '85%';
  bubble.style.padding = '10px 12px';
  bubble.style.borderRadius = '10px';
  bubble.style.whiteSpace = 'pre-wrap';
  bubble.style.lineHeight = '1.45';

  if (role === 'user') {
    bubble.style.background = '#1f4acc';
    bubble.style.color = '#ffffff';
  } else {
    bubble.style.background = '#edf2ff';
    bubble.style.color = '#1b2440';
  }

  if (role === 'assistant') {
    const escapeHtml = (value) => String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    const cleaned = String(text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map((line) => line
        .replace(/^\s*#{1,6}\s*/, '')
        .replace(/^\s*[-*]\s+/, '• ')
      )
      .join('\n')
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/__(.*?)__/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/_(.*?)_/g, '$1')
      .replace(/`([^`]+)`/g, '$1');

    bubble.innerHTML = escapeHtml(cleaned).replace(/\n/g, '<br>');
  } else {
    bubble.textContent = text;
  }

  row.appendChild(bubble);
  outputEl.appendChild(row);
  outputEl.scrollTop = outputEl.scrollHeight;
}

function showAITypingIndicator(label = 'AI is analyzing') {
  const outputEl = document.getElementById('ai-strategy-output');
  if (!outputEl) return;

  hideAITypingIndicator();

  const row = document.createElement('div');
  row.id = 'ai-typing-indicator';
  row.style.marginBottom = '10px';
  row.style.display = 'flex';
  row.style.justifyContent = 'flex-start';

  const bubble = document.createElement('div');
  bubble.style.maxWidth = '85%';
  bubble.style.padding = '10px 12px';
  bubble.style.borderRadius = '10px';
  bubble.style.background = '#edf2ff';
  bubble.style.color = '#1b2440';
  bubble.style.lineHeight = '1.45';
  bubble.style.fontStyle = 'italic';
  bubble.textContent = `${label}...`;

  row.appendChild(bubble);
  outputEl.appendChild(row);
  outputEl.scrollTop = outputEl.scrollHeight;
  aiTypingIndicatorNode = row;
}

function hideAITypingIndicator() {
  if (aiTypingIndicatorNode && aiTypingIndicatorNode.parentNode) {
    aiTypingIndicatorNode.parentNode.removeChild(aiTypingIndicatorNode);
  }
  aiTypingIndicatorNode = null;
}

function initAIStrategyChatPlaceholder() {
  const outputEl = document.getElementById('ai-strategy-output');
  if (!outputEl) return;
  if (outputEl.dataset.chatInit) return;

  outputEl.innerHTML = '';
  const note = document.createElement('div');
  note.style.color = '#64748b';
  note.style.fontSize = '0.9rem';
  note.textContent = 'Ask a question to start. Previous chat messages stay visible for follow-ups.';
  outputEl.appendChild(note);
  outputEl.dataset.chatInit = '1';
}

async function runAIStrategy(mode) {
  const caseId = document.getElementById('ai-case-select')?.value;
  const question = document.getElementById('ai-strategy-question')?.value?.trim() || '';
  const outputEl = document.getElementById('ai-strategy-output');
  const errorEl = document.getElementById('ai-strategy-error');
  const metaEl = document.getElementById('ai-strategy-meta');
  const alertEl = document.getElementById('ai-strategy-alert');

  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }
  if (alertEl) {
    alertEl.style.display = 'none';
    alertEl.textContent = '';
  }

  if (!caseId) {
    if (!question) {
      if (errorEl) {
        errorEl.textContent = 'Please enter a question.';
        errorEl.style.display = 'block';
      }
      return;
    }
  }

  initAIStrategyChatPlaceholder();

  const userText = question || (caseId ? 'Analyze the selected case and provide strategy insights.' : '');
  if (userText) {
    appendAIStrategyChat('user', userText);
  }

  showAITypingIndicator(caseId ? 'AI is analyzing case strategy' : 'AI is typing');

  if (metaEl) metaEl.textContent = '';

  try {
    const historyPayload = aiStrategyChatHistory.slice(-20);

    let res;
    if (caseId) {
      res = await fetch(`${API_BASE}/legal/ai-case-strategy`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ caseId, mode, question, history: historyPayload })
      });
    } else {
      res = await fetch(`${API_BASE}/legal/ai-chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: question, history: historyPayload })
      });
    }

    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to run AI strategy');
    }

    hideAITypingIndicator();

    if (metaEl) {
      metaEl.textContent = caseId
        ? `${data.case?.caseTitle || 'Selected case'} | ${data.case?.caseType || 'N/A'} | Evidence items: ${data.evidenceCount ?? 0} | Mode: ${data.mode}`
        : `General legal chat mode | Newsbook pre-check: ${data.newsbookChecked ? 'ON' : 'OFF'}`;
    }
    if (alertEl && data.legalAlert?.active) {
      alertEl.textContent = data.legalAlert.message || 'Legal update alert: latest rule/ruling may affect verdict.';
      alertEl.style.display = 'block';
    }
    const responseText = data.reply || data.analysis || 'No response generated.';
    appendAIStrategyChat('assistant', responseText);

    aiStrategyChatHistory.push({ role: 'user', content: userText || 'Analyze selected case' });
    aiStrategyChatHistory.push({ role: 'assistant', content: responseText });

    if (aiStrategyChatHistory.length > 20) {
      aiStrategyChatHistory.splice(0, aiStrategyChatHistory.length - 20);
    }

    renderAIStrategyCitations(data.citations || []);
    renderEvidenceVerdictMap(data.evidenceVerdictMap || []);

    const qEl = document.getElementById('ai-strategy-question');
    if (qEl) qEl.value = '';
  } catch (err) {
    hideAITypingIndicator();
    appendAIStrategyChat('assistant', `Could not generate AI strategy: ${err.message}`);
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
    }
  }
}

// ─────────────────────────────────────────────────────────────
// DASHBOARD STATS
// ─────────────────────────────────────────────────────────────

async function loadDashboard() {
  try {
    const res = await fetch(`${API_BASE}/legal/cases`, {
      headers: getHeaders()
    });

    if (!res.ok) return;
    const data = await res.json();
    const cases = data.cases || data;

    // Update stats
    document.getElementById('total-cases').textContent = cases.length;
    document.getElementById('active-cases').textContent = cases.filter(c => c.status !== 'resolved').length;

    // Calculate total evidence count
    let totalEvidence = 0;
    for (const caseItem of cases) {
      const evidenceRes = await fetch(`${API_BASE}/legal/evidence?caseId=${caseItem._id}`, {
        headers: getHeaders()
      });
      if (evidenceRes.ok) {
        const evidenceData = await evidenceRes.json();
        totalEvidence += (evidenceData.data || []).length;
      }
    }
    const totalEvidenceEl = document.getElementById('total-evidence');
    if (totalEvidenceEl) {
      totalEvidenceEl.textContent = totalEvidence;
    }

    // Load recent cases
    const recent = cases.slice(-3).reverse();
    displayRecentCases(recent);
  } catch (err) {
    console.error('Dashboard load error:', err);
  }
}

function displayRecentCases(cases) {
  const container = document.getElementById('recent-cases');
  
  if (cases.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">📁</div>
        <h3>No Cases Yet</h3>
        <p>Create your first case to get started managing client matters</p>
        <button class="btn-primary" onclick="document.getElementById('case-title').focus()">Create Case</button>
      </div>
    `;
    return;
  }

  container.innerHTML = cases.map(c => `
    <div class="case-card">
      <div class="case-header">
        <div style="flex: 1;">
          <div class="case-title">${c.caseTitle || c.name}</div>
          <small style="color: #64748b; display: block; margin-top: 0.3rem;">${c.caseType}</small>
        </div>
        <span class="case-status ${c.status === 'pending' ? 'pending' : c.urgency === 'urgent' || c.urgency === 'emergency' ? 'urgent' : 'active'}">
          ${c.urgency.charAt(0).toUpperCase() + c.urgency.slice(1)}
        </span>
      </div>
      <div class="case-details">
        <div class="case-detail">
          <div class="case-detail-label">👤 Client</div>
          <div>${c.name}</div>
        </div>
        <div class="case-detail">
          <div class="case-detail-label">📞 Phone</div>
          <div>${c.phone}</div>
        </div>
        <div class="case-detail">
          <div class="case-detail-label">📅 Created</div>
          <div>${new Date(c.createdAt).toLocaleDateString()}</div>
        </div>
        <div class="case-detail">
          <div class="case-detail-label">🕒 Last Updated</div>
          <div>${new Date(c.updatedAt || c.createdAt).toLocaleString()}</div>
        </div>
      </div>
      <div style="display: flex; gap: 0.75rem; margin-top: 1rem;">
        <button class="btn-small btn-verify" onclick="viewCaseDetailWithEvidence('${c._id}')">📋 View Details</button>
      </div>
    </div>
  `).join('');
}

// ─────────────────────────────────────────────────────────────
// CASE MANAGEMENT
// ─────────────────────────────────────────────────────────────

async function createCase() {
  const title = document.getElementById('case-title').value;
  const name = document.getElementById('case-client-name').value;
  const phone = document.getElementById('case-phone').value;
  const city = document.getElementById('case-city').value;
  const type = document.getElementById('case-type').value;
  const urgency = document.getElementById('case-urgency').value;
  const incidentDateTime = document.getElementById('case-incident-datetime').value;
  const description = document.getElementById('case-description').value;

  const successEl = document.getElementById('case-success');
  const errorEl = document.getElementById('case-error');
  successEl.style.display = 'none';
  errorEl.style.display = 'none';

  if (!title || !name || !phone || !city || !type || !description) {
    errorEl.textContent = 'Please fill all required fields';
    errorEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/legal/cases`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({
        caseTitle: title,
        name,
        phone,
        city,
        caseType: type,
        incidentDate: incidentDateTime || null,
        urgency,
        description
      })
    });

    const data = await res.json();

    if (res.ok) {
      successEl.style.display = 'block';
      // Clear form
      document.getElementById('case-title').value = '';
      document.getElementById('case-client-name').value = '';
      document.getElementById('case-phone').value = '';
      document.getElementById('case-city').value = '';
      document.getElementById('case-type').value = '';
      document.getElementById('case-urgency').value = 'moderate';
      document.getElementById('case-incident-datetime').value = '';
      document.getElementById('case-description').value = '';
      const optionsEl = document.getElementById('case-description-options');
      const hintEl = document.getElementById('case-description-hint');
      if (optionsEl) optionsEl.innerHTML = '';
      if (hintEl) hintEl.textContent = '';

      // Reload
      setTimeout(() => {
        loadCases();
        loadEvidenceOptions();
        successEl.style.display = 'none';
      }, 1500);
    } else {
      errorEl.textContent = data.message || 'Failed to create case';
      errorEl.style.display = 'block';
    }
  } catch (err) {
    errorEl.textContent = 'Error: ' + err.message;
    errorEl.style.display = 'block';
  }
}

async function loadCases() {
  try {
    const res = await fetch(`${API_BASE}/legal/cases`, {
      headers: getHeaders()
    });

    if (!res.ok) return;
    const data = await res.json();
    const cases = data.cases || data;
    populateAIStrategyCases(cases);

    const container = document.getElementById('cases-list');
    const emptyEl = document.getElementById('empty-cases');
    
    if (cases.length === 0) {
      container.style.display = 'none';
      emptyEl.style.display = 'block';
      return;
    }

    container.style.display = 'block';
    emptyEl.style.display = 'none';

    container.innerHTML = cases.map(c => `
      <div class="case-card">
        <div class="case-header">
          <div style="flex: 1;">
            <div class="case-title">${c.caseTitle || c.name}</div>
            <small style="color: #64748b; display: block; margin-top: 0.3rem;">${c.caseType}</small>
          </div>
          <span class="case-status ${c.status === 'pending' ? 'pending' : c.urgency === 'urgent' || c.urgency === 'emergency' ? 'urgent' : 'active'}">
            ${c.urgency ? c.urgency.charAt(0).toUpperCase() + c.urgency.slice(1) : 'Active'}
          </span>
        </div>
        <div class="case-details">
          <div class="case-detail">
            <div class="case-detail-label">👤 Client</div>
            <div>${c.name}</div>
          </div>
          <div class="case-detail">
            <div class="case-detail-label">📞 Phone</div>
            <div>${c.phone}</div>
          </div>
          <div class="case-detail">
            <div class="case-detail-label">📅 Created</div>
            <div>${new Date(c.createdAt).toLocaleDateString()}</div>
          </div>
          <div class="case-detail">
            <div class="case-detail-label">🕒 Last Updated</div>
            <div>${new Date(c.updatedAt || c.createdAt).toLocaleString()}</div>
          </div>
        </div>
        <div style="display: flex; gap: 0.75rem; margin-top: 1rem;">
          <button class="btn-small btn-verify" onclick="viewCaseDetailWithEvidence('${c._id}')">📋 View Details</button>
          <button class="btn-small btn-edit" onclick="openModifyCaseModal('${c._id}')">✏️ Modify</button>
          <button class="btn-small btn-delete" onclick="deleteCase('${c._id}')">🗑️ Delete</button>
        </div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Load cases error:', err);
  }
}

async function deleteCase(caseId) {
  if (!confirm('Are you sure you want to delete this case?')) return;

  try {
    const res = await fetch(`${API_BASE}/legal/cases/${caseId}`, {
      method: 'DELETE',
      headers: getHeaders()
    });

    if (res.ok) {
      loadCases();
      loadDashboard();
    } else {
      alert('Failed to delete case');
    }
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

function formatDateTimeLocal(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

async function openModifyCaseModal(caseId) {
  const modal = document.getElementById('modify-case-modal');
  const errorEl = document.getElementById('modify-case-error');
  const successEl = document.getElementById('modify-case-success');

  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }
  if (successEl) {
    successEl.style.display = 'none';
  }

  try {
    const res = await fetch(`${API_BASE}/legal/cases/${caseId}`, {
      headers: getHeaders()
    });
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to load case');
    }

    const c = data.case;
    modal.dataset.caseId = caseId;
    document.getElementById('modify-case-title').value = c.caseTitle || '';
    document.getElementById('modify-case-name').value = c.name || '';
    document.getElementById('modify-case-phone').value = c.phone || '';
    document.getElementById('modify-case-city').value = c.city || '';
    document.getElementById('modify-case-type').value = c.caseType || '';
    document.getElementById('modify-case-description').value = c.description || '';
    document.getElementById('modify-case-urgency').value = c.urgency || 'moderate';
    document.getElementById('modify-case-status').value = c.status || 'pending';
    document.getElementById('modify-case-incident-datetime').value = formatDateTimeLocal(c.incidentDate);

    modal.classList.add('active');
  } catch (err) {
    alert('Error loading case: ' + err.message);
  }
}

async function submitModifyCase() {
  const modal = document.getElementById('modify-case-modal');
  const caseId = modal.dataset.caseId;
  const successEl = document.getElementById('modify-case-success');
  const errorEl = document.getElementById('modify-case-error');

  if (errorEl) {
    errorEl.style.display = 'none';
    errorEl.textContent = '';
  }
  if (successEl) {
    successEl.style.display = 'none';
  }

  const payload = {
    caseTitle: document.getElementById('modify-case-title').value,
    name: document.getElementById('modify-case-name').value,
    phone: document.getElementById('modify-case-phone').value,
    city: document.getElementById('modify-case-city').value,
    caseType: document.getElementById('modify-case-type').value,
    description: document.getElementById('modify-case-description').value,
    urgency: document.getElementById('modify-case-urgency').value,
    status: document.getElementById('modify-case-status').value,
    incidentDate: document.getElementById('modify-case-incident-datetime').value || null
  };

  if (!payload.caseTitle || !payload.name || !payload.phone || !payload.city || !payload.caseType || !payload.description) {
    if (errorEl) {
      errorEl.textContent = 'Please fill all required fields.';
      errorEl.style.display = 'block';
    }
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/legal/cases/${caseId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json();

    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Failed to update case');
    }

    if (successEl) {
      successEl.style.display = 'block';
    }

    setTimeout(() => {
      closeModifyCaseModal();
      loadCases();
      loadDashboard();
    }, 900);
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.style.display = 'block';
    }
  }
}

function closeModifyCaseModal() {
  const modal = document.getElementById('modify-case-modal');
  modal.classList.remove('active');
}

function viewCaseDetail(caseId) {
  // Open modal with case details (without evidence)
  const modal = document.getElementById('case-detail-modal');
  modal.classList.add('active');
  
  // Load case details
  fetch(`${API_BASE}/legal/cases/${caseId}`, {
    headers: getHeaders()
  })
    .then(res => res.json())
    .then(response => {
      const caseData = response.case || response;
      document.getElementById('case-detail-content').innerHTML = `
        <div style="display: grid; gap: 1rem;">
          <div>
            <label style="font-weight: 600; color: #1f2937;">Case Title</label>
            <p>${caseData.caseTitle || caseData.name || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Client Name</label>
            <p>${caseData.name || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Phone</label>
            <p>${caseData.phone || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Case Type</label>
            <p>${caseData.caseType || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Urgency</label>
            <p>${caseData.urgency || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Status</label>
            <p>${caseData.status || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Description</label>
            <p>${caseData.description || 'N/A'}</p>
          </div>
          <div>
            <label style="font-weight: 600; color: #1f2937;">Created</label>
            <p>${caseData.createdAt ? new Date(caseData.createdAt).toLocaleDateString() : 'Invalid Date'}</p>
          </div>
        </div>
      `;
    });
}

async function viewCaseDetailWithEvidence(caseId) {
  // Open modal with case details AND evidence
  const modal = document.getElementById('case-detail-modal');
  modal.classList.add('active');
  
  try {
    // Load case details
    const caseRes = await fetch(`${API_BASE}/legal/cases/${caseId}`, {
      headers: getHeaders()
    });
    
    if (!caseRes.ok) {
      document.getElementById('case-detail-content').innerHTML = '<p>Error loading case details</p>';
      return;
    }
    
    const caseResponse = await caseRes.json();
    const caseData = caseResponse.case || caseResponse;
    
    // Load evidence for this case
    const evidenceRes = await fetch(`${API_BASE}/legal/evidence?caseId=${caseId}`, {
      headers: getHeaders()
    });
    
    let evidenceList = [];
    if (evidenceRes.ok) {
      const evidenceData = await evidenceRes.json();
      evidenceList = evidenceData.data || [];
    }
    
    // Build comprehensive case details with evidence
    const evidenceHTML = evidenceList.length === 0 ? `
      <div style="background: #f9fafb; border: 1px dashed #d1d5db; border-radius: 6px; padding: 1.5rem; text-align: center; color: #6b7280;">
        <div style="font-size: 2rem; margin-bottom: 0.5rem;">📂</div>
        <p style="margin: 0; font-weight: 500;">No evidence uploaded yet</p>
        <p style="margin: 0.5rem 0 0 0; font-size: 0.9rem;">Upload evidence to the Evidence Locker to associate it with this case</p>
      </div>
    ` : `
      <div style="display: grid; gap: 1rem;">
        ${evidenceList.map(e => `
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 1rem; background: #f8fafc;">
            <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.75rem;">
              <div>
                <div style="font-weight: 600; color: #1f2937;">${e.title}</div>
                <div style="font-size: 0.85rem; color: #64748b;">${e.evidenceType}</div>
              </div>
              <span style="background: ${e.status === 'sealed' ? '#dcfce7' : '#dbeafe'}; color: ${e.status === 'sealed' ? '#166534' : '#1e40af'}; padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">
                ${e.status === 'sealed' ? '🔒 SEALED' : e.status === 'verified' ? '✅ VERIFIED' : '⏳ PENDING'}
              </span>
            </div>
            <div style="font-size: 0.8rem; color: #64748b; word-break: break-all; background: #f1f5f9; padding: 0.5rem; border-radius: 4px; margin-bottom: 0.75rem;">
              <strong>Hash:</strong> ${e.contentHash}
            </div>
            <div style="font-size: 0.85rem; color: #94a3b8;">
              📅 ${new Date(e.uploadDateTime || e.createdAt).toLocaleDateString()} · 🔗 Block ${e.blockNumber || '—'}
            </div>
          </div>
        `).join('')}
      </div>
    `;
    
    document.getElementById('case-detail-content').innerHTML = `
      <div style="display: grid; gap: 1.5rem;">
        <div>
          <div style="font-size: 0.85rem; color: #64748b; font-weight: 600; margin-bottom: 0.5rem; text-transform: uppercase;">Case Information</div>
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 1rem;">
            <div style="display: grid; gap: 0.75rem;">
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Title</label>
                <p style="margin: 0; font-weight: 600;">${caseData.caseTitle || caseData.name || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Client Name</label>
                <p style="margin: 0;">${caseData.name || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Phone</label>
                <p style="margin: 0;">${caseData.phone || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Case Type</label>
                <p style="margin: 0;">${caseData.caseType || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Urgency</label>
                <p style="margin: 0;">${caseData.urgency || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Status</label>
                <p style="margin: 0;">${caseData.status || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Description</label>
                <p style="margin: 0;">${caseData.description || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Created</label>
                <p style="margin: 0;">${caseData.createdAt ? new Date(caseData.createdAt).toLocaleDateString() : 'Invalid Date'}</p>
              </div>
            </div>
          </div>
        </div>
        
        <div>
          <div style="font-size: 0.85rem; color: #64748b; font-weight: 600; margin-bottom: 0.5rem; text-transform: uppercase;">Associated Evidence (${evidenceList.length})</div>
          ${evidenceHTML}
        </div>
      </div>
    `;
  } catch (err) {
    console.error('Error loading case details:', err);
    document.getElementById('case-detail-content').innerHTML = '<p>Error loading case details</p>';
  }
}

// ─────────────────────────────────────────────────────────────
// EVIDENCE MANAGEMENT
// ─────────────────────────────────────────────────────────────

async function loadEvidenceOptions() {
  try {
    const res = await fetch(`${API_BASE}/legal/cases`, {
      headers: getHeaders()
    });

    if (!res.ok) {
      console.error('Load cases failed:', res.status, res.statusText);
      return;
    }
    
    const text = await res.text();
    console.log('Response:', text.substring(0, 200));
    
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      console.error('JSON parse error. Response type:', res.headers.get('content-type'));
      console.error('Raw response:', text.substring(0, 500));
      return;
    }
    
    const cases = data.cases || data;

    const select = document.getElementById('evidence-case-id');
    select.innerHTML = '<option value="">Choose a case...</option>' +
      cases.map(c => `<option value="${c._id}">${c.caseTitle || c.name}</option>`).join('');
  } catch (err) {
    console.error('Load cases error:', err);
  }
}

async function uploadEvidence() {
  const caseId = document.getElementById('evidence-case-id').value;
  const title = document.getElementById('evidence-title').value;
  const type = document.getElementById('evidence-type').value;
  const file = document.getElementById('evidence-file').files[0];
  const tags = document.getElementById('evidence-tags').value;

  const successEl = document.getElementById('evidence-success');
  const errorEl = document.getElementById('evidence-error');
  successEl.style.display = 'none';
  errorEl.style.display = 'none';

  if (!caseId || !title || !type || !file) {
    errorEl.textContent = 'Please fill all required fields';
    errorEl.style.display = 'block';
    return;
  }

  // Convert file to base64
  const reader = new FileReader();
  reader.onload = async (e) => {
    try {
      // Extract base64 content (remove data URL prefix if present)
      let fileContent = e.target.result;
      if (fileContent.includes(',')) {
        fileContent = fileContent.split(',')[1];
      }
      
      const res = await fetch(`${API_BASE}/legal/evidence`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          caseId,
          title,
          evidenceType: type,
          fileContent: fileContent,
          fileName: file.name,
          mimeType: file.type,
          tags: tags.split(',').map(t => t.trim()).filter(t => t)
        })
      });

      const data = await res.json();

      if (res.ok) {
        successEl.style.display = 'block';
        // Clear form
        document.getElementById('evidence-case-id').value = '';
        document.getElementById('evidence-title').value = '';
        document.getElementById('evidence-type').value = '';
        document.getElementById('evidence-file').value = '';
        document.getElementById('evidence-tags').value = '';

        // Reload
        setTimeout(() => {
          loadEvidence();
          successEl.style.display = 'none';
        }, 1500);
      } else {
        errorEl.textContent = data.message || 'Failed to upload evidence';
        errorEl.style.display = 'block';
      }
    } catch (err) {
      errorEl.textContent = 'Error: ' + err.message;
      errorEl.style.display = 'block';
    }
  };
  reader.readAsDataURL(file);
}

async function loadEvidence() {
  try {
    // First load cases to get their IDs
    const casesRes = await fetch(`${API_BASE}/legal/cases`, {
      headers: getHeaders()
    });
    
    if (!casesRes.ok) return;
    const casesData = await casesRes.json();
    const cases = casesData.cases || casesData;
    
    if (!cases || cases.length === 0) {
      document.getElementById('total-evidence').textContent = '0';
      return;
    }
    
    // Load evidence for each case
    let allEvidence = [];
    for (const caseItem of cases) {
      const evidenceRes = await fetch(`${API_BASE}/legal/evidence?caseId=${caseItem._id}`, {
        headers: getHeaders()
      });
      if (evidenceRes.ok) {
        const evidenceData = await evidenceRes.json();
        allEvidence = allEvidence.concat(evidenceData.data || []);
      }
    }
    
    const evidence = allEvidence;

    // Update stats
    document.getElementById('total-evidence').textContent = evidence.length;

    const container = document.getElementById('evidence-list');
    const emptyEl = document.getElementById('empty-evidence');
    
    if (evidence.length === 0) {
      container.style.display = 'none';
      emptyEl.style.display = 'block';
      return;
    }

    container.style.display = 'block';
    emptyEl.style.display = 'none';

    container.innerHTML = `<div class="evidence-grid">` + evidence.map(e => `
      <div class="evidence-card">
        <div class="evidence-header">
          <div style="flex: 1;">
            <div class="evidence-title">${e.title}</div>
            <div class="evidence-type">${e.evidenceType}</div>
          </div>
          <span style="font-size: 1.5rem;">${
            e.evidenceType === 'document' ? '📄' :
            e.evidenceType === 'photo' ? '📸' :
            e.evidenceType === 'video' ? '🎥' :
            e.evidenceType === 'voice' || e.evidenceType === 'audio' ? '🎙️' :
            e.evidenceType === 'text' ? '📝' :
            e.evidenceType === 'email' ? '📧' :
            e.evidenceType === 'contract' ? '📋' : '📎'
          }</span>
        </div>
        
        <div style="margin: 1rem 0; font-size: 0.85rem; color: #64748b;">
          <strong>SHA-256 Hash:</strong><br>
          <code style="word-break: break-all; padding: 0.5rem; background: #f1f5f9; border-radius: 4px; display: block; margin-top: 0.3rem;">
            ${e.contentHash}
          </code>
        </div>

        <div style="margin-bottom: 1rem; display: flex; flex-wrap: wrap; gap: 0.5rem;">
          ${e.status ? `<span style="background: ${e.status === 'sealed' ? '#dcfce7' : '#dbeafe'}; color: ${e.status === 'sealed' ? '#166534' : '#1e40af'}; padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.75rem; font-weight: 600;">
            ${e.status === 'sealed' ? '🔒 SEALED' : e.status === 'verified' ? '✅ VERIFIED' : '⏳ PENDING'}
          </span>` : ''}
          ${e.tags && e.tags.length > 0 ? e.tags.map(tag => `<span style="background: #f1f5f9; color: #1e293b; padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.75rem;">#${tag}</span>`).join('') : ''}
        </div>

        <div style="font-size: 0.85rem; color: #94a3b8; margin-bottom: 1rem;">
          📅 ${new Date(e.uploadDateTime || e.createdAt).toLocaleDateString()} · 🔗 Block ${e.blockNumber || '—'}
        </div>

        <div class="evidence-actions">
          <button class="btn-small btn-verify" onclick="viewEvidenceDetails('${e._id}')">👁️ Details</button>
          <button class="btn-small btn-verify" onclick="verifyEvidence('${e._id}')">✅ Verify</button>
          ${e.status === 'sealed' ? `
            <span style="background: #dcfce7; color: #166534; padding: 0.4rem 0.7rem; border-radius: 4px; font-size: 0.8rem; font-weight: 600;">🔒 Sealed</span>
          ` : `
            <button class="btn-small btn-seal" onclick="showSealConfirmation('${e._id}')">🔒 Seal</button>
            <button class="btn-small btn-edit" onclick="modifyEvidence('${e._id}', '${e.title}', '${e.description || ''}', '${e.tags ? e.tags.join(', ') : ''}')">✏️ Modify</button>
          `}
          <button class="btn-small btn-delete" onclick="deleteEvidence('${e._id}')">🗑️ Delete</button>
        </div>
      </div>
    `).join('') + `</div>`;
  } catch (err) {
    console.error('Load evidence error:', err);
  }
}

async function verifyEvidence(evidenceId) {
  try {
    const res = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/verify`, {
      method: 'POST',
      headers: getHeaders()
    });

    const data = await res.json();

    if (res.ok) {
      alert(`✅ Verification Result: ${data.data.isValid ? 'AUTHENTIC' : 'TAMPERED'}\n\nHash Match: ${data.data.contentHash === data.data.storedHash ? '✓' : '✗'}`);
    } else {
      alert('Verification failed: ' + data.message);
    }
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

function showSealConfirmation(evidenceId) {
  const modal = document.getElementById('seal-confirmation-modal');
  modal.dataset.evidenceId = evidenceId;
  modal.classList.add('active');
}

function confirmSealEvidence() {
  const modal = document.getElementById('seal-confirmation-modal');
  const evidenceId = modal.dataset.evidenceId;
  modal.classList.remove('active');
  
  sealEvidence(evidenceId);
}

function cancelSeal() {
  const modal = document.getElementById('seal-confirmation-modal');
  modal.classList.remove('active');
}

async function sealEvidence(evidenceId) {
  try {
    const res = await fetch(`${API_BASE}/legal/evidence/${evidenceId}/seal`, {
      method: 'POST',
      headers: getHeaders()
    });

    if (res.ok) {
      showSuccessModal('✅ Evidence Sealed', '🔒 This evidence is now immutable and cannot be modified or deleted.');
      setTimeout(() => {
        loadEvidence();
      }, 1500);
    } else {
      alert('Failed to seal evidence');
    }
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

function showSuccessModal(title, message) {
  const modal = document.getElementById('success-modal');
  document.getElementById('success-modal-title').textContent = title;
  document.getElementById('success-modal-message').textContent = message;
  modal.classList.add('active');
  
  setTimeout(() => {
    modal.classList.remove('active');
  }, 2000);
}

async function deleteEvidence(evidenceId) {
  if (!confirm('Delete this evidence record?')) return;

  try {
    const res = await fetch(`${API_BASE}/legal/evidence/${evidenceId}`, {
      method: 'DELETE',
      headers: getHeaders()
    });

    if (res.ok) {
      loadEvidence();
    } else {
      alert('Failed to delete evidence');
    }
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

function modifyEvidence(evidenceId, title, description, tags) {
  // Open modify modal
  const modal = document.getElementById('modify-evidence-modal');
  modal.classList.add('active');
  
  // Store evidence ID for later use
  modal.dataset.evidenceId = evidenceId;
  
  // Populate form
  document.getElementById('modify-evidence-title').value = title;
  document.getElementById('modify-evidence-description').value = description;
  document.getElementById('modify-evidence-tags').value = tags;
}

async function submitModifyEvidence() {
  const modal = document.getElementById('modify-evidence-modal');
  const evidenceId = modal.dataset.evidenceId;
  const title = document.getElementById('modify-evidence-title').value;
  const description = document.getElementById('modify-evidence-description').value;
  const tags = document.getElementById('modify-evidence-tags').value;

  const successEl = document.getElementById('modify-success');
  const errorEl = document.getElementById('modify-error');
  successEl.style.display = 'none';
  errorEl.style.display = 'none';

  if (!title) {
    errorEl.textContent = 'Title is required';
    errorEl.style.display = 'block';
    return;
  }

  try {
    const res = await fetch(`${API_BASE}/legal/evidence/${evidenceId}`, {
      method: 'PUT',
      headers: getHeaders(),
      body: JSON.stringify({
        title,
        description,
        tags: tags.split(',').map(t => t.trim()).filter(t => t)
      })
    });

    const data = await res.json();

    if (res.ok) {
      successEl.style.display = 'block';
      setTimeout(() => {
        closeModifyModal();
        loadEvidence();
      }, 1000);
    } else {
      errorEl.textContent = data.message || 'Failed to update evidence';
      errorEl.style.display = 'block';
    }
  } catch (err) {
    errorEl.textContent = 'Error: ' + err.message;
    errorEl.style.display = 'block';
  }
}

function closeModifyModal() {
  const modal = document.getElementById('modify-evidence-modal');
  modal.classList.remove('active');
}

async function viewEvidenceDetails(evidenceId) {
  try {
    const evidenceRes = await fetch(`${API_BASE}/legal/evidence/${evidenceId}`, {
      headers: getHeaders()
    });
    
    if (!evidenceRes.ok) {
      alert('Error loading evidence details');
      return;
    }
    
    const evidenceData = await evidenceRes.json();
    const evidence = evidenceData.data || evidenceData;
    
    // Get case details
    let caseInfo = {};
    if (evidence.caseId?._id) {
      const caseRes = await fetch(`${API_BASE}/legal/cases/${evidence.caseId._id}`, {
        headers: getHeaders()
      });
      if (caseRes.ok) {
        const caseData = await caseRes.json();
        caseInfo = caseData.case || caseData;
      }
    }
    
    // Open modal with details
    const modal = document.getElementById('evidence-detail-modal');
    document.getElementById('evidence-detail-content').innerHTML = `
      <div style="display: grid; gap: 1.5rem;">
        <div>
          <div style="font-size: 0.85rem; color: #64748b; font-weight: 600; margin-bottom: 0.5rem; text-transform: uppercase;">Evidence Information</div>
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 1rem;">
            <div style="display: grid; gap: 0.75rem;">
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Title</label>
                <p style="margin: 0; font-weight: 600;">${evidence.title || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Type</label>
                <p style="margin: 0;">${evidence.evidenceType || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Description</label>
                <p style="margin: 0;">${evidence.description || 'No description'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">File Name</label>
                <p style="margin: 0;">${evidence.fileName || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">File Size</label>
                <p style="margin: 0;">${(evidence.fileSize / 1024).toFixed(2)} KB</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Status</label>
                <p style="margin: 0;">
                  <span style="background: ${evidence.status === 'sealed' ? '#dcfce7' : '#dbeafe'}; color: ${evidence.status === 'sealed' ? '#166534' : '#1e40af'}; padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.8rem; font-weight: 600;">
                    ${evidence.status === 'sealed' ? '🔒 SEALED (Immutable)' : evidence.status === 'verified' ? '✅ VERIFIED' : '⏳ PENDING'}
                  </span>
                </p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Content Hash (SHA-256)</label>
                <p style="margin: 0; font-family: monospace; font-size: 0.75rem; word-break: break-all; background: #f1f5f9; padding: 0.5rem; border-radius: 4px;">${evidence.contentHash || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Block Number</label>
                <p style="margin: 0;">#${evidence.blockNumber || '—'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Uploaded</label>
                <p style="margin: 0;">${new Date(evidence.uploadDateTime || evidence.createdAt).toLocaleString()}</p>
              </div>
              ${evidence.tags && evidence.tags.length > 0 ? `
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Tags</label>
                <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                  ${evidence.tags.map(tag => `<span style="background: #e0e7ff; color: #3730a3; padding: 0.3rem 0.7rem; border-radius: 6px; font-size: 0.8rem;">#${tag}</span>`).join('')}
                </div>
              </div>
              ` : ''}
            </div>
          </div>
        </div>
        
        ${caseInfo._id ? `
        <div>
          <div style="font-size: 0.85rem; color: #64748b; font-weight: 600; margin-bottom: 0.5rem; text-transform: uppercase;">Associated Case</div>
          <div style="border: 1px solid #e2e8f0; border-radius: 6px; padding: 1rem; background: #f8fafc;">
            <div style="display: grid; gap: 0.75rem;">
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Case Title</label>
                <p style="margin: 0; font-weight: 600;">${caseInfo.caseTitle || caseInfo.name || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Case Type</label>
                <p style="margin: 0;">${caseInfo.caseType || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Client Name</label>
                <p style="margin: 0;">${caseInfo.name || 'N/A'}</p>
              </div>
              <div>
                <label style="color: #64748b; font-size: 0.8rem;">Status</label>
                <p style="margin: 0;">${caseInfo.status || 'N/A'}</p>
              </div>
            </div>
          </div>
        </div>
        ` : ''}
      </div>
    `;
    
    modal.classList.add('active');
  } catch (err) {
    console.error('Error loading evidence details:', err);
    alert('Error loading evidence details: ' + err.message);
  }
}

// ─────────────────────────────────────────────────────────────
// MODAL FUNCTIONS
// ─────────────────────────────────────────────────────────────

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

// ─────────────────────────────────────────────────────────────
// LOGOUT
// ─────────────────────────────────────────────────────────────

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '../auth/lawyer-login.html';
}
