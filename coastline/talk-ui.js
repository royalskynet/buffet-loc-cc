import { currentStoryId } from './story-pack.js';

const fallbackAt = Object.create(null);
let fallbackPromise = null;
let remoteBroken = false;

function loadFallbacks() {
  if (!fallbackPromise) {
    fallbackPromise = fetch('talk-fallback.json')
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);
  }
  return fallbackPromise;
}

function fallbackReply(data, story, who) {
  const lines = Array.isArray(data?.[story]?.[who]) ? data[story][who] : [];
  if (!lines.length) return '……';
  const key = `${story}:${who}`;
  const index = fallbackAt[key] || 0;
  fallbackAt[key] = index + 1;
  return lines[index % lines.length];
}

export function createTalkUI({ getWho, onLog }) {
  const input = document.getElementById('talk-input');
  const button = document.getElementById('talk-send');
  const form = document.getElementById('talkbar');
  const thread = document.getElementById('talkthread');
  const histories = Object.create(null);
  let busy = false;

  function historyFor(who) {
    if (!Array.isArray(histories[who])) histories[who] = [];
    return histories[who];
  }

  function line(className, text) {
    const el = document.createElement('div');
    el.className = className;
    el.textContent = text;
    thread.append(el);
    thread.scrollTop = thread.scrollHeight;
    return el;
  }

  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    const who = getWho();
    const text = input.value.trim();
    if (!who || busy || !text) return;
    busy = true;
    button.disabled = true;
    form.classList.add('busy');
    document.getElementById('talk-end').textContent = '不等了';
    input.value = '';
    line('talkline player', text);
    onLog({ kind: 'chosen', text });
    const waiting = line('talkline npc', '……');
    const history = historyFor(who).slice(-8);
    const story = currentStoryId();
    let reply = '……';
    let source = 'fallback';
    let answered = false;
    if (!remoteBroken) {
      try {
        const res = await fetch('api/talk', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ who, text, history, story }),
        });
        if (res.status === 200) {
          const data = await res.json();
          if (typeof data.reply === 'string') {
            reply = data.reply.slice(0, 300);
            if (typeof data.source === 'string') source = data.source;
            answered = true;
          } else {
            remoteBroken = true;
          }
        } else {
          remoteBroken = true;
        }
      } catch {
        remoteBroken = true;
      }
    }
    if (!answered) reply = fallbackReply(await loadFallbacks(), story, who);
    waiting.remove();
    const answer = line('talkline npc talk-reply', reply);
    answer.dataset.source = source;
    historyFor(who).push({ role: 'player', text }, { role: 'npc', text: reply });
    histories[who] = historyFor(who).slice(-8);
    onLog({ kind: 'npc', text: reply });
    busy = false;
    button.disabled = false;
    form.classList.remove('busy');
    document.getElementById('talk-end').textContent = '不問了';
    input.focus({ preventScroll: true });
  }

  form.addEventListener('submit', submit);
  input.addEventListener('click', (event) => event.stopPropagation());
  input.addEventListener('keydown', (event) => event.stopPropagation());
  button.addEventListener('click', (event) => event.stopPropagation());
  return {
    clear() {
      thread.replaceChildren();
      input.value = '';
    },
  };
}
