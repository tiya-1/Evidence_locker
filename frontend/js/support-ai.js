const API_BASE = 'http://localhost:5000/api';

const form = document.getElementById('ai-chat-form');
const input = document.getElementById('ai-chat-input');
const chatBox = document.getElementById('ai-chat-box');

const history = [];

function renderCitations(citations = []) {
  if (!Array.isArray(citations) || citations.length === 0) return null;

  const sourceWrap = document.createElement('div');
  sourceWrap.style.marginTop = '8px';
  sourceWrap.style.paddingTop = '8px';
  sourceWrap.style.borderTop = '1px solid #d6def5';

  const heading = document.createElement('div');
  heading.textContent = 'Sources';
  heading.style.fontWeight = '700';
  heading.style.fontSize = '0.82rem';
  heading.style.marginBottom = '6px';
  sourceWrap.appendChild(heading);

  citations.forEach((item, idx) => {
    const line = document.createElement('div');
    line.style.fontSize = '0.82rem';
    line.style.marginBottom = '4px';

    const relevance = typeof item.relevance === 'number'
      ? ` | relevance ${(item.relevance * 100).toFixed(1)}%`
      : '';

    line.textContent = `${idx + 1}. ${item.title} (Sec ${item.section}) - ${item.country}/${item.law_type}${relevance}`;
    sourceWrap.appendChild(line);
  });

  return sourceWrap;
}

function renderMessage(role, text, options = {}) {
  const row = document.createElement('div');
  row.style.marginBottom = '10px';
  row.style.display = 'flex';
  row.style.justifyContent = role === 'user' ? 'flex-end' : 'flex-start';

  const bubble = document.createElement('div');
  bubble.style.maxWidth = '84%';
  bubble.style.padding = '10px 12px';
  bubble.style.borderRadius = '10px';
  bubble.style.whiteSpace = 'pre-wrap';
  bubble.style.fontSize = '0.95rem';
  bubble.style.lineHeight = '1.45';

  if (role === 'user') {
    bubble.style.background = '#1f4acc';
    bubble.style.color = '#fff';
  } else {
    bubble.style.background = '#edf2ff';
    bubble.style.color = '#1b2440';
  }

  bubble.textContent = text;

  if (role === 'assistant') {
    const sourceNode = renderCitations(options.citations || []);
    if (sourceNode) {
      bubble.appendChild(sourceNode);
    }
  }

  row.appendChild(bubble);
  chatBox.appendChild(row);
  chatBox.scrollTop = chatBox.scrollHeight;
}

async function sendToAI(message) {
  const response = await fetch(`${API_BASE}/legal/ai-chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history })
  });

  if (!response.ok) {
    throw new Error(`AI request failed (${response.status})`);
  }

  return response.json();
}

function initWelcome() {
  renderMessage(
    'assistant',
    'AI support is ready. Ask about legal workflow, case filing, employment disputes, or evidence handling.'
  );
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const message = (input?.value || '').trim();
  if (!message) return;

  renderMessage('user', message);
  history.push({ role: 'user', content: message });
  input.value = '';

  try {
    const result = await sendToAI(message);
    const reply = result.reply || 'No response from AI.';
    renderMessage('assistant', reply, {
      citations: result.citations
    });
    history.push({ role: 'assistant', content: reply });

    if (history.length > 12) {
      history.splice(0, history.length - 12);
    }
  } catch (error) {
    renderMessage('assistant', `Unable to reach AI support: ${error.message}`);
  }
});

if (chatBox) {
  initWelcome();
}
