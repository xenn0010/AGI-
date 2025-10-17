import express from 'express';
import { WebSocketServer } from 'ws';
import { ApifyClient } from 'apify-client';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import OpenAI from 'openai';

dotenv.config();

const APIFY_API_TOKEN = process.env.APIFY_API_TOKEN;
const APIFY_ACTOR_ID = process.env.APIFY_ACTOR_ID;
const WORLD_MODEL_URL = process.env.WORLD_MODEL_URL;
const STACK_AI_WEBHOOK_URL = process.env.STACK_AI_WEBHOOK_URL;
const POLL_INTERVAL_MS = Number(process.env.APIFY_POLL_INTERVAL_MS ?? 2500);
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_MODEL ?? 'gpt-4o-mini';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.join(__dirname, 'frontend', 'dist');
const legacyPublicPath = path.join(__dirname, 'public');

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());

if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
} else if (fs.existsSync(legacyPublicPath)) {
    app.use(express.static(legacyPublicPath));
}

const apifyClient = APIFY_API_TOKEN ? new ApifyClient({ token: APIFY_API_TOKEN }) : null;
const apifyAvailable = Boolean(apifyClient && APIFY_ACTOR_ID);
const openaiClient = OPENAI_API_KEY ? new OpenAI({ apiKey: OPENAI_API_KEY }) : null;

const activeSessions = new Map();

wss.on('connection', (ws) => {
    const sessionId = `session-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    activeSessions.set(ws, { id: sessionId, lastUrl: null, currentRunId: null });
    console.log(`Client connected (${sessionId})`);

    ws.on('message', async (message) => {
        try {
            const data = JSON.parse(message);

            if (data.type === 'voice_command') {
                await handleVoiceCommand(ws, data.command ?? '');
            } else {
                console.warn(`Unsupported message type: ${data.type}`);
            }
        } catch (error) {
            console.error('Failed to process message', error);
            sendError(ws, 'Unable to process message from client.');
        }
    });

    ws.on('close', () => {
        activeSessions.delete(ws);
        console.log(`Client disconnected (${sessionId})`);
    });
});

async function handleVoiceCommand(ws, command) {
    if (!command || typeof command !== 'string') {
        sendError(ws, 'Voice command was empty.');
        return;
    }

    sendStatus(ws, `Processing: "${command}"`, 'listening');

    const intent = parseIntent(command);
    if (intent.action === 'unknown') {
        sendError(ws, `Could not understand: "${command}"`);
        return;
    }

    try {
        await executeBrowserAction(ws, intent, command);
    } catch (error) {
        console.error('Voice command failed', error);
        sendError(ws, error.message ?? 'Unexpected error while executing command.');
    }
}

function parseIntent(command) {
    const lower = command.toLowerCase();

    if (lower.includes('go to') || lower.includes('open')) {
        const url = extractUrl(command);
        return { action: 'navigate', url };
    }

    if (lower.includes('search for')) {
        const query = command.replace(/search for/i, '').trim();
        return { action: 'search', query };
    }

    if (lower.includes('fill out') || lower.includes('fill the form')) {
        return { action: 'fill_form', data: command };
    }

    if (lower.includes('click')) {
        const target = command.replace(/click/i, '').trim();
        return { action: 'click', target };
    }

    if (lower.includes('solve captcha')) {
        return { action: 'solve_captcha' };
    }

    return { action: 'unknown', raw: command };
}

function extractUrl(command) {
    const urlMatch = command.match(/(?:go to|open)\s+(.+)/i);
    if (urlMatch) {
        let url = urlMatch[1].trim();
        if (!url.startsWith('http')) {
            url = `https://${url}`;
        }
        return url;
    }
    return 'https://google.com';
}

async function executeBrowserAction(ws, intent, rawCommand) {
    const session = activeSessions.get(ws);

    if (!apifyAvailable) {
        await runMockBrowserAction(ws, intent);
        return;
    }

    const actorInput = buildActorInput(intent, rawCommand, session);
    if (!actorInput) {
        sendError(ws, 'Unable to prepare browser task.');
        return;
    }

    const narration = buildNarration(intent, actorInput);
    ws.send(JSON.stringify({
        type: 'browser_action',
        action: intent.action,
        url: actorInput.startUrl,
        query: actorInput.query,
        narration,
        animation: 'processing'
    }));

    const run = await apifyClient.actor(APIFY_ACTOR_ID).call(actorInput, { waitSecs: 0 });
    if (session) {
        session.currentRunId = run.id;
    }

    await monitorApifyRun(ws, run.id, session);
}

function buildActorInput(intent, rawCommand, session) {
    const startUrl = determineStartUrl(intent, session);

    return {
        task: intent.action,
        startUrl,
        query: intent.query,
        target: intent.target,
        formData: intent.data,
        worldModelUrl: WORLD_MODEL_URL,
        stackAIWebhook: STACK_AI_WEBHOOK_URL,
        rawCommand,
        intent,
        metadata: {
            receivedAt: new Date().toISOString(),
            sessionId: session?.id ?? null
        }
    };
}

function determineStartUrl(intent, session) {
    if (intent.url) {
        return intent.url;
    }

    switch (intent.action) {
        case 'search':
            return 'https://www.google.com/';
        case 'fill_form':
        case 'click':
        case 'solve_captcha':
            return session?.lastUrl ?? 'https://google.com';
        default:
            return 'https://google.com';
    }
}

function buildNarration(intent, actorInput) {
    switch (intent.action) {
        case 'navigate':
            return `Navigating to ${actorInput.startUrl}`;
        case 'search':
            return `Searching for "${actorInput.query}"`;
        case 'fill_form':
            return 'Looking for form fields to fill';
        case 'click':
            return `Looking for "${actorInput.target}" to click`;
        case 'solve_captcha':
            return 'Escalating CAPTCHA handling to the world model';
        default:
            return 'Executing browser task';
    }
}

async function monitorApifyRun(ws, runId, session) {
    let lastStatus = null;
    let lastLogCount = 0;

    while (true) {
        const run = await apifyClient.run(runId).get();
        if (!run) {
            sendError(ws, 'Apify run could not be found.');
            return;
        }

        if (run.status !== lastStatus) {
            sendStatus(ws, `Apify status: ${run.status}`, statusToAnimation(run.status));
            lastStatus = run.status;
        }

        lastLogCount = await streamRunLogs(ws, runId, lastLogCount);

        if (isTerminalStatus(run.status)) {
            if (run.status === 'SUCCEEDED') {
                await forwardRunResults(ws, run, session);
            } else {
                sendError(ws, `Apify run ${run.status.toLowerCase()}. Check logs for details.`);
            }
            break;
        }

        await delay(POLL_INTERVAL_MS);
    }
}

async function streamRunLogs(ws, runId, lastCount) {
    try {
        const logText = await apifyClient.run(runId).log().get();
        if (!logText) {
            return lastCount;
        }

        const lines = logText
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line.length > 0);

        if (lines.length <= lastCount) {
            return lastCount;
        }

        const newLines = lines.slice(lastCount);
        newLines.forEach((line) => handleRunLogLine(ws, line));

        return lines.length;
    } catch (error) {
        console.warn(`Failed to fetch run log for ${runId}: ${error.message}`);
        return lastCount;
    }
}

function handleRunLogLine(ws, line) {
    const marker = '[EVENT]';
    const markerIndex = line.indexOf(marker);
    if (markerIndex === -1) {
        return;
    }

    const payloadText = line.slice(markerIndex + marker.length).trim();
    if (!payloadText) {
        return;
    }

    try {
        const event = JSON.parse(payloadText);
        switch (event.event) {
            case 'status':
                if (event.message) {
                    sendStatus(ws, event.message, event.animation ?? 'processing');
                }
                break;
            case 'progress':
                if (event.message) {
                    ws.send(JSON.stringify({
                        type: 'browser_progress',
                        narration: event.message,
                        animation: event.animation ?? 'processing'
                    }));
                }
                break;
            case 'captcha_detected':
                ws.send(JSON.stringify({
                    type: 'captcha_detected',
                    narration: event.message ?? 'CAPTCHA detected.',
                    animation: 'analyzing'
                }));
                break;
            case 'captcha_progress':
                ws.send(JSON.stringify({
                    type: 'captcha_solving',
                    captchaType: event.captchaType,
                    narration: event.message ?? 'Solving CAPTCHA...',
                    confidence: event.confidence,
                    animation: 'solving'
                }));
                break;
            case 'captcha_action':
                ws.send(JSON.stringify({
                    type: 'captcha_action',
                    narration: event.message ?? 'Applying CAPTCHA solution...',
                    animation: 'processing',
                    angle: event.angle
                }));
                break;
            case 'captcha_solved':
                ws.send(JSON.stringify({
                    type: 'captcha_solved',
                    narration: event.message ?? 'CAPTCHA solved.',
                    success: event.success ?? true,
                    animation: 'success'
                }));
                break;
            case 'screenshot':
                if (event.screenshot) {
                    ws.send(JSON.stringify({
                        type: 'browser_snapshot',
                        screenshot: `data:image/png;base64,${event.screenshot}`,
                        url: event.url
                    }));
                }
                break;
            default:
                break;
        }
    } catch (error) {
        console.warn('Failed to parse run log event', error.message);
    }
}

async function forwardRunResults(ws, run, session) {
    let items = [];
    if (run.defaultDatasetId) {
        const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems({
            limit: 5,
            desc: true
        });
        items = dataset?.items ?? [];
    }

    const latest = items[0];
    if (session && latest?.url) {
        session.lastUrl = latest.url;
    } else if (session && latest?.startUrl) {
        session.lastUrl = latest.startUrl;
    }
    if (session) {
        session.currentRunId = null;
    }

    ws.send(JSON.stringify({
        type: 'browser_complete',
        narration: latest?.narration ?? 'Task completed successfully.',
        animation: 'success',
        url: latest?.url ?? latest?.startUrl,
        screenshot: latest?.screenshot ? `data:image/png;base64,${latest.screenshot}` : undefined,
        results: items
    }));
}

function statusToAnimation(status) {
    switch (status) {
        case 'READY':
        case 'RUNNING':
            return 'processing';
        case 'SUCCEEDED':
            return 'success';
        case 'FAILED':
        case 'ABORTED':
        case 'TIMED_OUT':
            return 'error';
        default:
            return 'processing';
    }
}

function isTerminalStatus(status) {
    return ['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED_OUT'].includes(status);
}

async function runMockBrowserAction(ws, intent) {
    switch (intent.action) {
        case 'navigate':
            await mockNavigateToUrl(ws, intent.url);
            break;
        case 'search':
            await mockPerformSearch(ws, intent.query);
            break;
        case 'fill_form':
            await mockFillForm(ws);
            break;
        case 'click':
            await mockClickElement(ws, intent.target);
            break;
        case 'solve_captcha':
            await mockSolveCaptcha(ws);
            break;
        default:
            sendError(ws, `Unsupported action in mock mode: ${intent.action}`);
    }
}

async function mockNavigateToUrl(ws, url) {
    ws.send(JSON.stringify({
        type: 'browser_action',
        action: 'navigate',
        url,
        narration: `Navigating to ${url}`,
        animation: 'loading'
    }));

    await delay(2000);

    ws.send(JSON.stringify({
        type: 'browser_complete',
        narration: `Successfully loaded ${url}`,
        animation: 'success'
    }));
}

async function mockPerformSearch(ws, query) {
    ws.send(JSON.stringify({
        type: 'browser_action',
        action: 'search',
        query,
        narration: `Searching for: ${query}`,
        animation: 'processing'
    }));

    await delay(1500);

    ws.send(JSON.stringify({
        type: 'browser_complete',
        narration: `Found results for ${query}`,
        animation: 'success'
    }));
}

async function mockFillForm(ws) {
    ws.send(JSON.stringify({
        type: 'browser_action',
        action: 'fill_form',
        narration: 'Analyzing form fields...',
        animation: 'processing'
    }));

    await delay(1000);

    const fields = ['Name', 'Email', 'Message'];
    for (const field of fields) {
        ws.send(JSON.stringify({
            type: 'browser_progress',
            narration: `Filling ${field} field...`,
            animation: 'typing'
        }));
        await delay(800);
    }

    ws.send(JSON.stringify({
        type: 'browser_complete',
        narration: 'Form completed successfully',
        animation: 'success'
    }));
}

async function mockSolveCaptcha(ws) {
    ws.send(JSON.stringify({
        type: 'captcha_detected',
        narration: 'CAPTCHA detected. Analyzing pattern...',
        animation: 'analyzing'
    }));

    await delay(1000);

    ws.send(JSON.stringify({
        type: 'captcha_solving',
        captchaType: 'rotation',
        narration: 'Calculating correct rotation angle...',
        animation: 'solving',
        confidence: 0.85
    }));

    await delay(1500);

    ws.send(JSON.stringify({
        type: 'captcha_action',
        narration: 'Rotating image...',
        animation: 'rotating',
        angle: 127
    }));

    await delay(1000);

    ws.send(JSON.stringify({
        type: 'captcha_solved',
        narration: 'CAPTCHA solved successfully!',
        animation: 'success',
        success: true
    }));
}

async function mockClickElement(ws, target) {
    ws.send(JSON.stringify({
        type: 'browser_action',
        action: 'click',
        target,
        narration: `Clicking on ${target}`,
        animation: 'clicking'
    }));

    await delay(500);

    ws.send(JSON.stringify({
        type: 'browser_complete',
        narration: `Clicked ${target}`,
        animation: 'success'
    }));
}

function sendStatus(ws, message, animation = 'processing') {
    ws.send(JSON.stringify({
        type: 'status',
        message,
        animation
    }));
}

function sendError(ws, message) {
    ws.send(JSON.stringify({
        type: 'error',
        message,
        animation: 'error'
    }));
}

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        sessions: activeSessions.size,
        apifyConfigured: apifyAvailable
    });
});

const fallbackIndex = fs.existsSync(distPath)
    ? path.join(distPath, 'index.html')
    : fs.existsSync(path.join(legacyPublicPath, 'index.html'))
        ? path.join(legacyPublicPath, 'index.html')
        : null;

app.post('/api/voice/narrate', (req, res) => {
    if (!ELEVENLABS_API_KEY || !ELEVENLABS_VOICE_ID) {
        res.status(400).json({ message: 'ElevenLabs API key or voice ID missing in environment.' });
        return;
    }

    const { text, returnJson } = req.body ?? {};
    if (!text || typeof text !== 'string') {
        res.status(400).json({ message: 'Request body must include "text".' });
        return;
    }

    const startTime = Date.now();

    fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}/stream`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'xi-api-key': ELEVENLABS_API_KEY,
            'Accept': 'audio/mpeg'
        },
        body: JSON.stringify({
            text,
            model_id: process.env.ELEVENLABS_MODEL_ID ?? 'eleven_monolingual_v1',
            voice_settings: {
                stability: 0.4,
                similarity_boost: 0.7,
                style: 0.3,
                use_speaker_boost: true
            }
        })
    }).then(async response => {
        if (!response.ok) {
            const detail = await response.text();
            res.status(502).json({ message: 'ElevenLabs request failed', detail });
            return;
        }

        const arrayBuffer = await response.arrayBuffer();
        const generationTime = Date.now() - startTime;
        const audioSizeKB = (arrayBuffer.byteLength / 1024).toFixed(2);

        // If client wants JSON response with metadata
        if (returnJson) {
            const audioBase64 = Buffer.from(arrayBuffer).toString('base64');
            res.json({
                success: true,
                text,
                audio: `data:audio/mpeg;base64,${audioBase64}`,
                metadata: {
                    voiceId: ELEVENLABS_VOICE_ID,
                    model: process.env.ELEVENLABS_MODEL_ID ?? 'eleven_monolingual_v1',
                    generationTimeMs: generationTime,
                    audioSizeKB,
                    characterCount: text.length,
                    timestamp: new Date().toISOString()
                }
            });
        } else {
            // Original behavior: stream audio with metadata headers
            res.setHeader('Content-Type', 'audio/mpeg');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Generation-Time-Ms', generationTime.toString());
            res.setHeader('X-Audio-Size-KB', audioSizeKB);
            res.setHeader('X-Character-Count', text.length.toString());
            res.setHeader('X-Voice-Id', ELEVENLABS_VOICE_ID);
            res.send(Buffer.from(arrayBuffer));
        }
    }).catch((error) => {
        console.error('ElevenLabs request failed', error);
        res.status(500).json({ message: 'Failed to generate narration', detail: error.message });
    });
});

app.post('/api/chat/summarize', async (req, res) => {
    if (!openaiClient) {
        res.status(400).json({ message: 'OpenAI API key missing in environment.' });
        return;
    }

    const { command, narration, results } = req.body ?? {};
    const commandText = typeof command === 'string' ? command : 'Unknown command';
    const narrationText = typeof narration === 'string' ? narration : 'No narration provided.';
    const resultsText = results ? JSON.stringify(results).slice(0, 4000) : 'No structured results.';

    try {
        const response = await openaiClient.chat.completions.create({
            model: OPENAI_MODEL,
            messages: [
                {
                    role: 'system',
                    content: 'You are a helpful browsing assistant summarizing web automation results for a user. Speak succinctly in a friendly tone.'
                },
                {
                    role: 'user',
                    content: `Voice command: ${commandText}\nAutomation narration: ${narrationText}\nStructured results (JSON): ${resultsText}\nProvide a short spoken summary of what was found.`
                }
            ],
            temperature: 0.6,
            max_tokens: 220
        });

        const message = response.choices?.[0]?.message?.content?.trim() || narrationText;
        res.json({ message });
    } catch (error) {
        console.error('OpenAI summary failed', error);
        res.status(500).json({ message: 'Failed to generate summary', detail: error.message ?? String(error) });
    }
});

if (fallbackIndex) {
    app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api') || req.path.startsWith('/voice') || req.path.startsWith('/health')) {
            return next();
        }
        res.sendFile(fallbackIndex);
    });
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Voice Browser Server running on http://localhost:${PORT}`);
});
