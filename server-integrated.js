import express from 'express';
import { WebSocketServer } from 'ws';
import { ApifyClient } from 'apify-client';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';

dotenv.config();

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Apify setup
const apifyClient = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

const ACTOR_ID = process.env.APIFY_ACTOR_ID;
const WORLD_MODEL_URL = process.env.WORLD_MODEL_URL;

// Store active sessions
const activeSessions = new Map();
const wsConnections = new Map();

// WebSocket connection
wss.on('connection', (ws) => {
    const sessionId = Math.random().toString(36).substring(7);
    wsConnections.set(sessionId, ws);

    console.log(`✅ Client connected: ${sessionId}`);

    ws.on('message', async (message) => {
        const data = JSON.parse(message);

        switch(data.type) {
            case 'voice_command':
                await handleVoiceCommand(ws, sessionId, data.command);
                break;
            default:
                console.log('Unknown message type:', data.type);
        }
    });

    ws.on('close', () => {
        console.log(`❌ Client disconnected: ${sessionId}`);
        wsConnections.delete(sessionId);
    });
});

// Handle voice commands
async function handleVoiceCommand(ws, sessionId, command) {
    console.log(`\n🎤 Voice command: "${command}"`);

    ws.send(JSON.stringify({
        type: 'status',
        message: `Processing: "${command}"`,
        animation: 'listening'
    }));

    // Parse intent
    const intent = parseIntent(command);
    console.log(`📋 Intent:`, intent);

    // Store session
    activeSessions.set(sessionId, {
        command,
        intent,
        startTime: Date.now()
    });

    // Execute with Apify
    await executeBrowserAction(ws, sessionId, intent);
}

// Parse voice command into intent
function parseIntent(command) {
    const lower = command.toLowerCase();

    if (lower.includes('go to') || lower.includes('open') || lower.includes('navigate')) {
        const url = extractUrl(command);
        return { action: 'navigate', url, task: 'navigation' };
    }

    if (lower.includes('search for')) {
        const query = command.replace(/search for/i, '').trim();
        return { action: 'search', query, url: `https://www.google.com/search?q=${encodeURIComponent(query)}` };
    }

    if (lower.includes('screenshot') || lower.includes('capture')) {
        return { action: 'screenshot', task: 'capture' };
    }

    // Default: just navigate
    return { action: 'navigate', url: 'https://example.com', task: 'navigation' };
}

function extractUrl(command) {
    // Extract URL from command
    const urlMatch = command.match(/(?:go to|open|navigate to)\s+(.+)/i);
    if (urlMatch) {
        let url = urlMatch[1].trim();
        // Remove trailing words like "please"
        url = url.replace(/\s+(please|thanks)$/i, '');
        // Add https if missing
        if (!url.startsWith('http')) {
            url = 'https://' + url;
        }
        return url;
    }
    return 'https://example.com';
}

// Execute with Apify
async function executeBrowserAction(ws, sessionId, intent) {
    try {
        ws.send(JSON.stringify({
            type: 'status',
            message: `Launching browser for ${intent.action}...`,
            animation: 'loading'
        }));

        console.log(`🚀 Starting Apify actor...`);
        console.log(`   Actor ID: ${ACTOR_ID}`);
        console.log(`   URL: ${intent.url}`);

        // Start actor run (don't wait for completion - use public actor for now since our custom one failed)
        const run = await apifyClient.actor('apify/web-scraper').start({
            startUrls: [{ url: intent.url }],
            maxCrawlingDepth: 1,
            maxConcurrency: 1,
            pageFunction: `async function pageFunction(context) {
                const { page, request } = context;

                console.log('Taking screenshot...');
                const screenshot = await page.screenshot({ encoding: 'base64' });

                const title = await page.title();

                return {
                    url: request.url,
                    title: title,
                    screenshot: screenshot,
                    timestamp: new Date().toISOString()
                };
            }`
        });

        console.log(`✅ Actor started: ${run.id}`);

        ws.send(JSON.stringify({
            type: 'browser_action',
            action: intent.action,
            url: intent.url,
            narration: `Browser launched, visiting ${intent.url}`,
            runId: run.id
        }));

        // Poll for completion
        pollActorRun(ws, sessionId, run.id, intent);

    } catch (error) {
        console.error('❌ Error:', error.message);
        ws.send(JSON.stringify({
            type: 'error',
            message: error.message
        }));
    }
}

// Poll actor run status
async function pollActorRun(ws, sessionId, runId, intent) {
    try {
        console.log(`⏳ Waiting for actor to complete...`);

        let attempts = 0;
        const maxAttempts = 30; // 30 * 2.5s = 75 seconds max

        const checkStatus = async () => {
            attempts++;

            try {
                const runInfo = await apifyClient.run(runId).get();

                console.log(`   Status: ${runInfo.status} (attempt ${attempts}/${maxAttempts})`);

                if (runInfo.status === 'SUCCEEDED') {
                    console.log(`✅ Actor completed!`);

                    // Get results
                    const dataset = await apifyClient.dataset(runInfo.defaultDatasetId).listItems();

                    ws.send(JSON.stringify({
                        type: 'browser_complete',
                        narration: `Successfully loaded ${intent.url}`,
                        animation: 'success',
                        results: dataset.items[0] || {},
                        runId
                    }));

                    return;
                }

                if (runInfo.status === 'FAILED' || runInfo.status === 'ABORTED') {
                    console.log(`❌ Actor failed: ${runInfo.status}`);
                    ws.send(JSON.stringify({
                        type: 'error',
                        message: `Browser task failed: ${runInfo.status}`
                    }));
                    return;
                }

                // Still running - check again
                if (attempts < maxAttempts) {
                    setTimeout(checkStatus, 2500);
                } else {
                    console.log(`⏱️ Timeout waiting for actor`);
                    ws.send(JSON.stringify({
                        type: 'error',
                        message: 'Browser task timed out'
                    }));
                }

            } catch (error) {
                console.error(`Error checking status:`, error.message);
            }
        };

        // Start polling
        setTimeout(checkStatus, 2500);

    } catch (error) {
        console.error('❌ Polling error:', error.message);
    }
}

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        sessions: activeSessions.size,
        apify: ACTOR_ID ? 'configured' : 'not configured',
        worldModel: WORLD_MODEL_URL || 'not configured'
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n${'='.repeat(50)}`);
    console.log(`🎙️  Voice Browser Server Running`);
    console.log(`${'='.repeat(50)}`);
    console.log(`\n🌐 URL: http://localhost:${PORT}`);
    console.log(`🤖 Apify Actor: ${ACTOR_ID || 'Not configured'}`);
    console.log(`🧠 World Model: ${WORLD_MODEL_URL || 'Not configured'}`);
    console.log(`\n${'='.repeat(50)}\n`);
});
