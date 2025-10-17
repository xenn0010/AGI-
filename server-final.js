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

// Apify setup
const apifyClient = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

const WORLD_MODEL_URL = process.env.WORLD_MODEL_URL;

// Store active sessions
const wsConnections = new Map();

// Tool definitions for the agent
const TOOLS = {
    'get_trending': {
        description: 'Get trending content from social media platforms',
        platforms: ['tiktok', 'reddit', 'twitter', 'youtube'],
        async execute(platform, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `Getting trending content from ${platform}...`,
                animation: 'processing'
            }));

            const actors = {
                tiktok: 'clockworks/free-tiktok-scraper',
                reddit: 'trudax/reddit-scraper',
                twitter: 'apidojo/twitter-scraper',
                youtube: 'bernardo/youtube-scraper'
            };

            const inputs = {
                tiktok: {
                    profiles: [],
                    hashtags: ['fyp', 'trending'],
                    resultsPerPage: 10
                },
                reddit: {
                    startUrls: ['https://www.reddit.com/r/all/'],
                    maxItems: 10
                },
                twitter: {
                    searchTerms: ['trending'],
                    maxTweets: 10
                },
                youtube: {
                    startUrls: ['https://www.youtube.com/feed/trending'],
                    maxResults: 10
                }
            };

            try {
                const run = await apifyClient.actor(actors[platform]).call(inputs[platform], {
                    waitSecs: 90
                });

                if (run.status === 'SUCCEEDED') {
                    const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
                    return {
                        success: true,
                        platform,
                        data: dataset.items.slice(0, 10)
                    };
                }
            } catch (error) {
                console.error('Trending fetch error:', error.message);
            }

            return { success: false, error: 'Failed to get trending content' };
        }
    },

    'search_web': {
        description: 'Search the web for information',
        async execute(query, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `Searching for: ${query}`,
                animation: 'processing'
            }));

            try {
                const run = await apifyClient.actor('apify/google-search-scraper').call({
                    queries: [query],
                    maxPagesPerQuery: 1,
                    resultsPerPage: 10
                }, {
                    waitSecs: 60
                });

                if (run.status === 'SUCCEEDED') {
                    const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
                    return {
                        success: true,
                        query,
                        results: dataset.items
                    };
                }
            } catch (error) {
                console.error('Search error:', error.message);
            }

            return { success: false, error: 'Search failed' };
        }
    },

    'extract_from_url': {
        description: 'Extract structured data from any URL',
        async execute(url, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `Extracting data from ${url}`,
                animation: 'processing'
            }));

            try {
                const run = await apifyClient.actor('apify/web-scraper').call({
                    startUrls: [{ url }],
                    pageFunction: `async function pageFunction(context) {
                        const { page } = context;
                        const title = await page.title();
                        const headings = await page.evaluate(() => {
                            return Array.from(document.querySelectorAll('h1, h2, h3'))
                                .slice(0, 10)
                                .map(h => h.textContent.trim());
                        });
                        const links = await page.evaluate(() => {
                            return Array.from(document.querySelectorAll('a'))
                                .slice(0, 20)
                                .map(a => ({ text: a.textContent.trim(), href: a.href }))
                                .filter(l => l.text.length > 0);
                        });
                        return { url: context.request.url, title, headings, links };
                    }`
                }, {
                    waitSecs: 60
                });

                if (run.status === 'SUCCEEDED') {
                    const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
                    return {
                        success: true,
                        data: dataset.items[0]
                    };
                }
            } catch (error) {
                console.error('Extraction error:', error.message);
            }

            return { success: false, error: 'Extraction failed' };
        }
    }
};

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

// Parse voice command and route to tools
async function handleVoiceCommand(ws, sessionId, command) {
    console.log(`\n🎤 Voice command: "${command}"`);

    const lower = command.toLowerCase();

    // Route to appropriate tool
    if (lower.includes('trending') || lower.includes('what\'s popular')) {
        // Detect platform
        let platform = 'tiktok'; // default
        if (lower.includes('reddit')) platform = 'reddit';
        else if (lower.includes('twitter') || lower.includes('x.com')) platform = 'twitter';
        else if (lower.includes('youtube')) platform = 'youtube';
        else if (lower.includes('tiktok')) platform = 'tiktok';

        const result = await TOOLS.get_trending.execute(platform, ws);

        if (result.success) {
            ws.send(JSON.stringify({
                type: 'browser_complete',
                narration: `Found ${result.data.length} trending items on ${platform}`,
                animation: 'success',
                results: result.data
            }));

            // Format and speak results
            const summary = formatTrendingSummary(result.data, platform);
            ws.send(JSON.stringify({
                type: 'speak',
                text: summary
            }));
        } else {
            ws.send(JSON.stringify({
                type: 'error',
                message: result.error
            }));
        }

    } else if (lower.includes('search for') || lower.includes('find')) {
        const query = extractSearchQuery(command);
        const result = await TOOLS.search_web.execute(query, ws);

        if (result.success) {
            ws.send(JSON.stringify({
                type: 'browser_complete',
                narration: `Found ${result.results.length} results for "${query}"`,
                animation: 'success',
                results: result.results
            }));
        }

    } else if (lower.includes('go to') || lower.includes('visit')) {
        const url = extractUrl(command);
        const result = await TOOLS.extract_from_url.execute(url, ws);

        if (result.success) {
            ws.send(JSON.stringify({
                type: 'browser_complete',
                narration: `Extracted data from ${url}`,
                animation: 'success',
                results: result.data
            }));
        }

    } else {
        // Default: just acknowledge
        ws.send(JSON.stringify({
            type: 'status',
            message: `I heard: "${command}". Try asking about trending topics or searching the web!`,
            animation: 'idle'
        }));
    }
}

function formatTrendingSummary(data, platform) {
    if (platform === 'tiktok') {
        const topVideos = data.slice(0, 3).map((item, i) =>
            `${i + 1}. ${item.text || 'Video'} with ${item.diggCount || 0} likes`
        ).join('. ');
        return `Here are the top trending TikToks: ${topVideos}`;
    }

    if (platform === 'reddit') {
        const topPosts = data.slice(0, 3).map((item, i) =>
            `${i + 1}. ${item.title} with ${item.score || 0} upvotes`
        ).join('. ');
        return `Top trending on Reddit: ${topPosts}`;
    }

    return `I found ${data.length} trending items on ${platform}`;
}

function extractSearchQuery(command) {
    const match = command.match(/(?:search for|find)\s+(.+)/i);
    return match ? match[1].trim() : command;
}

function extractUrl(command) {
    const match = command.match(/(?:go to|visit)\s+(.+)/i);
    if (match) {
        let url = match[1].trim();
        if (!url.startsWith('http')) {
            url = 'https://' + url;
        }
        return url;
    }
    return 'https://example.com';
}

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        worldModel: WORLD_MODEL_URL || 'not configured',
        tools: Object.keys(TOOLS)
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n${'='.repeat(60)}`);
    console.log(`🎙️  Voice Browser with Agentic Tools`);
    console.log(`${'='.repeat(60)}`);
    console.log(`\n🌐 URL: http://localhost:${PORT}`);
    console.log(`🧠 World Model: ${WORLD_MODEL_URL || 'Not configured'}`);
    console.log(`🔧 Tools Available: ${Object.keys(TOOLS).length}`);
    console.log(`   - get_trending (TikTok, Reddit, Twitter, YouTube)`);
    console.log(`   - search_web`);
    console.log(`   - extract_from_url`);
    console.log(`\n${'='.repeat(60)}\n`);
});
