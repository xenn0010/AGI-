import './style.css';
import { createOrb, OrbState } from './orb';

type BackendMessage =
  | { type: 'status'; message: string; animation?: string }
  | { type: 'browser_action'; action: string; narration: string; animation?: string; url?: string }
  | {
      type: 'browser_complete';
      narration: string;
      animation?: string;
      screenshot?: string;
      results?: unknown[];
      summary?: string;
    }
  | { type: 'browser_snapshot'; screenshot: string }
  | { type: 'browser_progress'; narration: string }
  | { type: 'captcha_detected'; narration: string }
  | { type: 'captcha_solving'; narration: string; captchaType?: string; confidence?: number }
  | { type: 'captcha_action'; narration: string; angle?: number }
  | { type: 'captcha_solved'; narration: string }
  | { type: 'speak'; text: string }
  | { type: 'error'; message: string };

const app = document.querySelector<HTMLDivElement>('#app');

if (!app) throw new Error('Root element not found');

app.innerHTML = `
  <div class="app-shell">
    <div class="connection-pill" id="connectionPill" data-state="connecting">
      <span class="connection-dot"></span>
      <span id="connectionText">Connecting...</span>
    </div>

    <div class="stage">
      <div class="orb-wrapper">
        <div class="orb-shell state-idle" id="orbAnimation"></div>
        <button class="voice-trigger" id="voiceBtn" aria-label="Toggle voice recognition">
          <span>🎤</span>
        </button>
      </div>
      <p id="statusText">Tap the orb to start</p>
      <div class="command-hints">
        <span>"What's trending on TikTok?"</span>
        <span>"Weather in San Francisco"</span>
        <span>"What should I wear today?"</span>
      </div>
    </div>

    <section class="results-canvas" id="resultsCanvas">
      <div class="canvas-header">
        <h3>OUTPUT CANVAS</h3>
        <span id="canvasCaption">Awaiting a command...</span>
      </div>
      <div class="results-main" id="resultsMain">
        <p class="canvas-placeholder">
          Ask for the latest TikTok trends or the weather in San Francisco and I’ll respond here while speaking.
        </p>
      </div>
      <div class="results-timeline" id="resultsTimeline"></div>
    </section>
  </div>

  <audio id="ttsAudio" hidden></audio>

  <div class="captcha-overlay" id="captchaOverlay">
    <div class="captcha-box">
      <h2>CAPTCHA RESOLUTION</h2>
      <div class="captcha-image" id="captchaImage">◎</div>
      <p id="captchaStatus">Analyzing pattern...</p>
      <div class="confidence-meter">
        <div class="confidence-fill" id="confidenceFill"></div>
      </div>
      <p id="confidenceText" style="font-size:0.82rem;color:rgba(189,198,232,0.72);">Confidence: 0%</p>
    </div>
  </div>
`;

const voiceBtn = document.getElementById('voiceBtn') as HTMLButtonElement | null;
const statusText = document.getElementById('statusText') as HTMLParagraphElement | null;
const connectionPill = document.getElementById('connectionPill') as HTMLDivElement | null;
const connectionText = document.getElementById('connectionText') as HTMLSpanElement | null;
const orbContainer = document.getElementById('orbAnimation') as HTMLDivElement | null;
const resultsMain = document.getElementById('resultsMain') as HTMLDivElement | null;
const resultsTimeline = document.getElementById('resultsTimeline') as HTMLDivElement | null;
const canvasCaption = document.getElementById('canvasCaption') as HTMLSpanElement | null;
const captchaOverlay = document.getElementById('captchaOverlay') as HTMLDivElement | null;
const captchaImage = document.getElementById('captchaImage') as HTMLDivElement | null;
const captchaStatus = document.getElementById('captchaStatus') as HTMLParagraphElement | null;
const confidenceFill = document.getElementById('confidenceFill') as HTMLDivElement | null;
const confidenceText = document.getElementById('confidenceText') as HTMLParagraphElement | null;
const ttsAudio = document.getElementById('ttsAudio') as HTMLAudioElement | null;

let recognition: SpeechRecognition | null = null;
let isListening = false;
let orbController: ReturnType<typeof createOrb> | null = null;
let lastCommand = '';

const ORB_STATE_CLASSES: Record<OrbState, string> = {
  idle: 'state-idle',
  listening: 'state-listening',
  processing: 'state-processing',
  analyzing: 'state-analyzing',
  success: 'state-success'
};

function setConnectionState(state: 'connecting' | 'connected' | 'error' | 'disconnected') {
  if (!connectionPill || !connectionText) return;
  connectionPill.dataset.state = state;
  const label =
    state === 'connected' ? 'Connected' :
    state === 'error' ? 'Connection error' :
    state === 'disconnected' ? 'Disconnected' :
    'Connecting...';
  connectionText.textContent = label;
}

function setOrbState(state: OrbState) {
  if (!orbContainer) return;
  Object.values(ORB_STATE_CLASSES).forEach(cls => orbContainer.classList.remove(cls));
  orbContainer.classList.add(ORB_STATE_CLASSES[state] ?? ORB_STATE_CLASSES.idle);
  orbController?.setState(state);
}

function updateCaption(message: string) {
  if (canvasCaption) canvasCaption.textContent = message;
}

function renderResults(summary: string, items?: unknown[] | null, screenshot?: string, chatMessage?: string) {
  if (!resultsMain) return;
  resultsMain.innerHTML = '';

  const summaryNode = document.createElement('p');
  summaryNode.className = 'result-summary';
  summaryNode.textContent = chatMessage ?? summary;
  resultsMain.appendChild(summaryNode);

  if (Array.isArray(items) && items.length) {
    const list = document.createElement('div');
    list.className = 'result-list';
    items.slice(0, 10).forEach((item: any, index) => {
      const card = document.createElement('article');
      card.className = 'result-card';

      // Try to render structured data intelligently
      const heading = document.createElement('h4');
      heading.textContent = item.title || item.name || item.text?.slice(0, 50) || `Result ${index + 1}`;
      card.appendChild(heading);

      // Render key fields in a readable format
      const details = document.createElement('div');
      details.className = 'result-details';

      // Extract and display important fields
      const fields = [
        { key: 'url', label: 'URL', type: 'link' },
        { key: 'markdown', label: 'Content', type: 'markdown' },
        { key: 'text', label: 'Content', type: 'text' },
        { key: 'description', label: 'Description', type: 'text' },
        { key: 'crawl', label: 'Crawl Info', type: 'object' },
        { key: 'metadata', label: 'Metadata', type: 'object' }
      ];

      let hasFields = false;
      fields.forEach(({ key, label, type }) => {
        if (item[key]) {
          hasFields = true;
          const field = document.createElement('div');
          field.className = 'result-field';

          const fieldLabel = document.createElement('strong');
          fieldLabel.textContent = `${label}: `;
          field.appendChild(fieldLabel);

          if (type === 'link') {
            const link = document.createElement('a');
            link.href = item[key];
            link.target = '_blank';
            link.textContent = item[key];
            field.appendChild(link);
          } else if (type === 'markdown' || type === 'text') {
            const content = document.createElement('div');
            content.className = 'result-content';
            content.textContent = String(item[key]).slice(0, 500) + (String(item[key]).length > 500 ? '...' : '');
            field.appendChild(content);
          } else if (type === 'object') {
            const objContent = document.createElement('pre');
            objContent.style.fontSize = '0.85rem';
            objContent.textContent = JSON.stringify(item[key], null, 2).slice(0, 300);
            field.appendChild(objContent);
          }

          details.appendChild(field);
        }
      });

      // Fallback to JSON if no structured fields found
      if (!hasFields) {
        const pre = document.createElement('pre');
        pre.textContent = JSON.stringify(item, null, 2).slice(0, 500);
        details.appendChild(pre);
      }

      card.appendChild(details);
      list.appendChild(card);
    });
    resultsMain.appendChild(list);
  }

  if (screenshot) {
    const card = document.createElement('article');
    card.className = 'result-card';
    const heading = document.createElement('h4');
    heading.textContent = 'Screenshot';
    const img = document.createElement('img');
    img.src = screenshot;
    img.alt = 'Browser screenshot';
    card.appendChild(heading);
    card.appendChild(img);
    resultsMain.appendChild(card);
  }
}

function addTimelineEntry(message: string) {
  if (!resultsTimeline) return;
  const entry = document.createElement('div');
  entry.className = 'timeline-entry';
  const time = document.createElement('span');
  time.className = 'time';
  time.textContent = new Date().toLocaleTimeString();
  const text = document.createElement('span');
  text.className = 'text';
  text.textContent = message;
  entry.appendChild(time);
  entry.appendChild(text);
  resultsTimeline.appendChild(entry);
  resultsTimeline.scrollTop = resultsTimeline.scrollHeight;
}

function showCaptchaOverlay() {
  if (!captchaOverlay || !captchaImage || !confidenceFill || !confidenceText) return;
  captchaOverlay.classList.add('show');
  captchaImage.style.transform = 'rotate(0deg)';
  confidenceFill.style.width = '0%';
  confidenceText.textContent = 'Confidence: 0%';
}

function hideCaptchaOverlay() {
  captchaOverlay?.classList.remove('show');
}

function speakText(text: string) {
  // Use Web Speech API for text-to-speech
  if ('speechSynthesis' in window) {
    // Cancel any ongoing speech
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    // Try to use a natural-sounding voice
    const voices = window.speechSynthesis.getVoices();
    const preferredVoice = voices.find(v =>
      v.lang.startsWith('en') && (v.name.includes('Google') || v.name.includes('Natural'))
    ) || voices.find(v => v.lang.startsWith('en'));

    if (preferredVoice) {
      utterance.voice = preferredVoice;
    }

    window.speechSynthesis.speak(utterance);
    console.log('🔊 Speaking:', text);
  } else {
    console.warn('Speech synthesis not supported');
  }
}

async function requestElevenLabsNarration(text: string) {
  if (!ttsAudio) return;
  try {
    const response = await fetch('/api/voice/narrate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const arrayBuffer = await response.arrayBuffer();
    const blob = new Blob([arrayBuffer], { type: 'audio/mpeg' });
    const url = URL.createObjectURL(blob);
    ttsAudio.src = url;
    await ttsAudio.play().catch(() => {});
  } catch (error) {
    console.warn('ElevenLabs narration failed:', error);
  }
}

async function requestChatSummary(payload: { command: string; narration: string; results?: unknown[] | null }) {
  try {
    const response = await fetch('/api/chat/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    return typeof data.message === 'string' ? data.message : payload.narration;
  } catch (error) {
    console.warn('Chat summary failed:', error);
    return payload.narration;
  }
}

function initVoiceRecognition() {
  if (recognition) return;
  const SpeechRecognitionImpl =
    (window as typeof window & { SpeechRecognition?: typeof SpeechRecognition }).SpeechRecognition ||
    (window as typeof window & { webkitSpeechRecognition?: typeof SpeechRecognition }).webkitSpeechRecognition;

  if (!SpeechRecognitionImpl) {
    alert('Speech recognition is not supported in this browser. Please use Chrome or Edge.');
    return;
  }

  recognition = new SpeechRecognitionImpl();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-US';

  recognition.onstart = () => {
    isListening = true;
    voiceBtn?.classList.add('listening');
    if (statusText) statusText.textContent = 'Listening...';
    setOrbState('listening');
  };

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    lastCommand = transcript;
    if (statusText) statusText.textContent = `You said: "${transcript}"`;
    addTimelineEntry(`🎙️ ${transcript}`);
    ws.send(JSON.stringify({ type: 'voice_command', command: transcript }));
    requestElevenLabsNarration(`Processing: ${transcript}`).catch(() => {});
  };

  recognition.onerror = (event) => {
    console.error('Speech recognition error:', event.error);
    if (statusText) statusText.textContent = `Error: ${event.error}`;
    isListening = false;
    voiceBtn?.classList.remove('listening');
    setOrbState('idle');
  };

  recognition.onend = () => {
    isListening = false;
    voiceBtn?.classList.remove('listening');
    setOrbState('idle');
  };
}

setConnectionState('connecting');
addTimelineEntry('Voice browser initialized. Tap the orb to begin.');

if (orbContainer) {
  orbController = createOrb(orbContainer);
  setOrbState('idle');
}

const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl =
  import.meta.env.VITE_WS_URL ??
  `${protocol}//${window.location.hostname}:${import.meta.env.VITE_WS_PORT ?? '3000'}`;

const ws = new WebSocket(wsUrl);

ws.onopen = () => {
  addTimelineEntry('Connected to voice browser server');
  setConnectionState('connected');
};

ws.onmessage = async (event) => {
  const data = JSON.parse(event.data) as BackendMessage;

  switch (data.type) {
    case 'status':
      if (statusText) statusText.textContent = data.message;
      setOrbState((data.animation as OrbState) ?? 'idle');
      updateCaption('Processing status...');
      break;
    case 'browser_action':
      if (statusText) statusText.textContent = data.narration;
      setOrbState((data.animation as OrbState) ?? 'processing');
      addTimelineEntry(`🧭 ${data.narration}`);
      updateCaption('Executing action...');
      break;
    case 'browser_progress':
      if (statusText) statusText.textContent = data.narration;
      addTimelineEntry(`🔄 ${data.narration}`);
      break;
    case 'browser_snapshot':
      renderResults('Live snapshot updated.', undefined, data.screenshot);
      addTimelineEntry('📸 Screenshot updated');
      break;
    case 'browser_complete': {
      if (statusText) statusText.textContent = data.narration;
      setOrbState((data.animation as OrbState) ?? 'success');
      updateCaption(`Updated ${new Date().toLocaleTimeString()}`);
      const chatMessage = await requestChatSummary({
        command: lastCommand,
        narration: data.narration,
        results: data.results
      });
      renderResults(data.narration, data.results, data.screenshot, chatMessage);
      addTimelineEntry(`✅ ${data.narration}`);
      requestElevenLabsNarration(chatMessage).catch(() => {});
      setOrbState('idle');
      break;
    }
    case 'captcha_detected':
      showCaptchaOverlay();
      if (captchaStatus) captchaStatus.textContent = data.narration;
      if (statusText) statusText.textContent = data.narration;
      setOrbState('analyzing');
      addTimelineEntry('🧩 CAPTCHA detected');
      updateCaption('Solving CAPTCHA...');
      break;
    case 'captcha_solving': {
      if (captchaStatus) captchaStatus.textContent = data.narration;
      const confidence = Math.round((data.confidence ?? 0) * 100);
      if (confidenceFill) confidenceFill.style.width = `${confidence}%`;
      if (confidenceText) confidenceText.textContent = `Confidence: ${confidence}%`;
      addTimelineEntry(`🧠 Solving CAPTCHA (${confidence}% confident)`);
      break;
    }
    case 'captcha_action':
      if (captchaStatus) captchaStatus.textContent = data.narration;
      if (typeof data.angle === 'number' && captchaImage) {
        captchaImage.style.transform = `rotate(${data.angle}deg)`;
      }
      addTimelineEntry(`🎯 ${data.narration}`);
      break;
    case 'captcha_solved':
      if (captchaStatus) captchaStatus.textContent = data.narration;
      if (confidenceFill) confidenceFill.style.width = '100%';
      if (confidenceText) confidenceText.textContent = 'Confidence: 100%';
      setOrbState('success');
      addTimelineEntry('✅ CAPTCHA solved');
      setTimeout(() => {
        hideCaptchaOverlay();
        setOrbState('idle');
      }, 2000);
      break;

    case 'speak':
      speakText(data.text);
      break;

    case 'error':
      if (statusText) statusText.textContent = `⚠️ ${data.message}`;
      addTimelineEntry(`⚠️ ${data.message}`);
      setOrbState('idle');
      updateCaption('Encountered an error');
      break;

    default:
      console.log('Unhandled message', data);
  }
};

ws.onerror = () => {
  setConnectionState('error');
  addTimelineEntry('⚠️ WebSocket error');
};

ws.onclose = () => {
  setConnectionState('disconnected');
  addTimelineEntry('🔌 Connection closed');
};

voiceBtn?.addEventListener('click', () => {
  initVoiceRecognition();
  if (!recognition) return;
  if (isListening) {
    recognition.stop();
  } else {
    recognition.start();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.code === 'Space' && event.target === document.body) {
    event.preventDefault();
    voiceBtn?.click();
  }
});
