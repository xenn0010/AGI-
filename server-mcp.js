import express from 'express';
import { WebSocketServer } from 'ws';
import { ApifyClient } from 'apify-client';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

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

// MCP Client for Apify
let mcpClient = null;
let mcpTools = [];

// Initialize MCP connection to Apify
async function initializeMCP() {
    try {
        console.log('🔌 Connecting to Official Apify MCP Server...');

        // Create MCP client
        mcpClient = new Client({
            name: 'voice-browser-client',
            version: '1.0.0'
        }, {
            capabilities: {
                tools: {}
            }
        });

        // Connect via stdio to official Apify MCP server
        const transport = new StdioClientTransport({
            command: 'npx',
            args: ['-y', '@apify/actors-mcp-server@latest'],
            env: {
                ...process.env,
                APIFY_TOKEN: process.env.APIFY_API_TOKEN
            }
        });

        await mcpClient.connect(transport);

        // List available tools from the official server
        const toolsResponse = await mcpClient.listTools();
        mcpTools = toolsResponse.tools;

        console.log('✅ Connected to Official Apify MCP Server');
        console.log(`🛠️  MCP Tools available: ${mcpTools.map(t => t.name).join(', ')}`);

        return true;

    } catch (error) {
        console.error('❌ MCP initialization failed:', error.message);
        console.log('⚠️  Falling back to direct Apify API calls');

        // Fallback: Define tools manually
        mcpTools = [
            {
                name: 'search-actors',
                description: 'Search for actors in the Apify Store',
                inputSchema: {
                    type: 'object',
                    properties: {
                        query: { type: 'string', description: 'Search query' },
                        limit: { type: 'number', description: 'Max results', default: 5 }
                    },
                    required: ['query']
                }
            },
            {
                name: 'fetch-actor-details',
                description: 'Get detailed information about a specific actor',
                inputSchema: {
                    type: 'object',
                    properties: {
                        actorId: { type: 'string', description: 'Actor ID or name' }
                    },
                    required: ['actorId']
                }
            },
            {
                name: 'call-actor',
                description: 'Run an actor with specified input',
                inputSchema: {
                    type: 'object',
                    properties: {
                        actorId: { type: 'string', description: 'Actor ID or name' },
                        input: { type: 'object', description: 'Actor input' },
                        waitForFinish: { type: 'boolean', default: true }
                    },
                    required: ['actorId', 'input']
                }
            }
        ];

        return false;
    }
}

// MCP-powered actor search
async function searchActors(query, limit = 5) {
    try {
        console.log(`🔍 Searching Apify Store for: "${query}"`);

        // Try official MCP first
        if (mcpClient) {
            try {
                const result = await mcpClient.callTool({
                    name: 'search-actors',
                    arguments: { query, limit }
                });
                console.log(`✅ Found actors via MCP`);
                return JSON.parse(result.content[0].text);
            } catch (mcpError) {
                console.log('⚠️  MCP search failed, using fallback');
            }
        }

        // Fallback: Use Apify API directly
        const actors = await apifyClient.actors().list({
            my: false,
            limit: limit
        });

        const filtered = actors.items.filter(actor => {
            const searchText = `${actor.name} ${actor.title} ${actor.description}`.toLowerCase();
            return searchText.includes(query.toLowerCase());
        });

        console.log(`✅ Found ${filtered.length} actors matching "${query}"`);

        return filtered.map(actor => ({
            id: actor.id,
            name: actor.name,
            title: actor.title,
            description: actor.description,
            stats: actor.stats
        }));

    } catch (error) {
        console.error('Search error:', error.message);
        return [];
    }
}

// Get actor details
async function getActorDetails(actorId) {
    try {
        console.log(`📋 Fetching details for actor: ${actorId}`);

        // Try official MCP first
        if (mcpClient) {
            try {
                const result = await mcpClient.callTool({
                    name: 'fetch-actor-details',
                    arguments: { actorId }
                });
                console.log(`✅ Retrieved actor via MCP`);
                return JSON.parse(result.content[0].text);
            } catch (mcpError) {
                console.log('⚠️  MCP get details failed, using fallback');
            }
        }

        // Fallback: Use Apify API directly
        const actor = await apifyClient.actor(actorId).get();

        console.log(`✅ Retrieved actor: ${actor.name}`);

        return {
            id: actor.id,
            name: actor.name,
            title: actor.title,
            description: actor.description,
            defaultRunOptions: actor.defaultRunOptions,
            exampleRunInput: actor.exampleRunInput
        };

    } catch (error) {
        console.error('Actor details error:', error.message);
        return null;
    }
}

// Run actor with MCP
async function callActor(actorId, input, ws) {
    try {
        console.log(`▶️  Running actor: ${actorId}`);
        console.log(`📥 Input:`, JSON.stringify(input, null, 2));

        ws.send(JSON.stringify({
            type: 'status',
            message: `Running ${actorId}...`,
            animation: 'processing'
        }));

        // Try official MCP first - use dedicated RAG browser tool if available
        if (mcpClient && actorId === 'apify/rag-web-browser') {
            try {
                const result = await mcpClient.callTool({
                    name: 'apify-slash-rag-web-browser',
                    arguments: input
                });
                console.log(`✅ Actor completed via MCP`);
                const mcpResult = JSON.parse(result.content[0].text);
                return {
                    success: true,
                    runId: mcpResult.runId,
                    status: 'SUCCEEDED',
                    data: mcpResult.output || mcpResult.items || []
                };
            } catch (mcpError) {
                console.log('⚠️  MCP run failed, using fallback:', mcpError.message);
            }
        }

        // Fallback: Use Apify API directly
        const run = await apifyClient.actor(actorId).call(input, {
            waitSecs: 120
        });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();

            console.log(`✅ Actor completed successfully. ${dataset.items.length} items returned.`);

            return {
                success: true,
                runId: run.id,
                status: run.status,
                data: dataset.items
            };
        } else {
            console.log(`⚠️  Actor finished with status: ${run.status}`);
            return {
                success: false,
                status: run.status,
                error: `Actor run ${run.status}`
            };
        }

    } catch (error) {
        console.error('Actor execution error:', error.message);
        return {
            success: false,
            error: error.message
        };
    }
}

// WebSocket connection
wss.on('connection', (ws) => {
    const sessionId = Math.random().toString(36).substring(7);
    wsConnections.set(sessionId, ws);

    console.log(`✅ Client connected: ${sessionId}`);

    ws.on('message', async (message) => {
        const data = JSON.parse(message);

        switch(data.type) {
            case 'voice_command':
                await handleVoiceCommandWithMCP(ws, sessionId, data.command);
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

// Agentic voice command handler with MCP
async function handleVoiceCommandWithMCP(ws, sessionId, command) {
    console.log(`\n🎤 Voice command: "${command}"`);

    const lower = command.toLowerCase();

    // Step 1: Interpret the command and determine what kind of actor we need
    let intent = determineIntent(lower);

    console.log(`🧠 Detected intent: ${intent.type} for ${intent.platform || intent.target}`);

    ws.send(JSON.stringify({
        type: 'status',
        message: `Understanding your request...`,
        animation: 'processing'
    }));

    // Step 2: Use direct actor ID or search for appropriate actors
    let selectedActor;
    if (intent.actorId) {
        // Use the specified actor directly
        console.log(`🎯 Using specified actor: ${intent.actorId}`);
        selectedActor = {
            id: intent.actorId,
            name: intent.actorId,
            title: intent.searchQuery
        };
    } else {
        // Search for appropriate actors
        const actors = await searchActors(intent.searchQuery, 3);

        if (actors.length === 0) {
            ws.send(JSON.stringify({
                type: 'error',
                message: `No actors found for "${intent.searchQuery}"`
            }));
            return;
        }

        // Pick the best actor (first result)
        selectedActor = actors[0];
        console.log(`🎯 Selected actor: ${selectedActor.name} (${selectedActor.id})`);
    }

    ws.send(JSON.stringify({
        type: 'browser_action',
        action: 'actor_selected',
        narration: `Using ${selectedActor.title || selectedActor.name}`,
        animation: 'processing'
    }));

    // Step 4: Get actor details to understand input schema
    const details = await getActorDetails(selectedActor.id);

    // Step 5: Build input based on intent
    const input = buildActorInput(intent, details);

    console.log(`📤 Prepared input:`, JSON.stringify(input, null, 2));

    // Step 6: Run the actor
    const result = await callActor(selectedActor.id, input, ws);

    // Step 7: Return results
    if (result.success) {
        const summary = summarizeResults(result.data, intent);

        ws.send(JSON.stringify({
            type: 'browser_complete',
            narration: summary,
            animation: 'success',
            results: result.data.slice(0, 10)
        }));

        ws.send(JSON.stringify({
            type: 'speak',
            text: summary
        }));
    } else {
        ws.send(JSON.stringify({
            type: 'error',
            message: result.error || 'Actor execution failed'
        }));
    }
}

// Determine user intent from voice command
function determineIntent(command) {
    // Trending content
    if (command.includes('trending') || command.includes('popular')) {
        let platform = 'tiktok';
        if (command.includes('reddit')) platform = 'reddit';
        else if (command.includes('twitter')) platform = 'twitter';
        else if (command.includes('youtube')) platform = 'youtube';
        else if (command.includes('tiktok')) platform = 'tiktok';

        return {
            type: 'trending',
            platform: platform,
            searchQuery: `${platform} scraper`
        };
    }

    // Weather queries - use RAG web browser
    if (command.includes('weather') || command.includes('temperature') || command.includes('forecast')) {
        const location = command.match(/(?:weather|temperature|forecast)\s+(?:in|for|at)\s+(.+)/i)?.[1] || 'San Francisco';
        return {
            type: 'rag_search',
            target: `weather ${location}`,
            searchQuery: 'rag web browser',
            actorId: 'apify/rag-web-browser'
        };
    }

    // E-commerce queries - use RAG web browser
    if (command.includes('amazon') || command.includes('catalog') || command.includes('does') || command.includes('have')) {
        return {
            type: 'rag_search',
            target: command,
            searchQuery: 'rag web browser',
            actorId: 'apify/rag-web-browser'
        };
    }

    // Web search - use RAG web browser
    if (command.includes('search for') || command.includes('find')) {
        const query = command.match(/(?:search for|find)\s+(.+)/i)?.[1] || command;
        return {
            type: 'rag_search',
            target: query,
            searchQuery: 'rag web browser',
            actorId: 'apify/rag-web-browser'
        };
    }

    // URL extraction
    if (command.includes('go to') || command.includes('visit')) {
        const url = command.match(/(?:go to|visit)\s+(.+)/i)?.[1] || '';
        return {
            type: 'extract',
            target: url,
            searchQuery: 'web scraper'
        };
    }

    // Default: RAG web browser
    return {
        type: 'rag_search',
        target: command,
        searchQuery: 'rag web browser',
        actorId: 'apify/rag-web-browser'
    };
}

// Build actor input based on intent and actor schema
function buildActorInput(intent, actorDetails) {
    // Use example input as template if available
    const baseInput = actorDetails?.exampleRunInput || {};

    switch(intent.type) {
        case 'trending':
            if (intent.platform === 'tiktok') {
                return {
                    hashtags: ['fyp', 'trending'],
                    resultsPerPage: 20,
                    ...baseInput
                };
            } else if (intent.platform === 'reddit') {
                return {
                    startUrls: ['https://www.reddit.com/r/all/'],
                    maxItems: 20,
                    ...baseInput
                };
            } else if (intent.platform === 'youtube') {
                return {
                    startUrls: ['https://www.youtube.com/feed/trending'],
                    maxResults: 20,
                    ...baseInput
                };
            }
            return baseInput;

        case 'rag_search':
            // RAG Web Browser input format
            return {
                query: intent.target,
                maxResults: 5,
                outputFormats: ['markdown', 'text']
            };

        case 'search':
            return {
                queries: [intent.target],
                maxPagesPerQuery: 1,
                resultsPerPage: 10,
                ...baseInput
            };

        case 'extract':
            let url = intent.target;
            if (!url.startsWith('http')) {
                url = 'https://' + url;
            }
            return {
                startUrls: [{ url }],
                maxCrawlPages: 1,
                ...baseInput
            };

        default:
            return baseInput;
    }
}

// Summarize results for voice output
function summarizeResults(data, intent) {
    if (!data || data.length === 0) {
        return `I couldn't find any results for ${intent.target || intent.platform}`;
    }

    const count = data.length;
    const platform = intent.platform || intent.target || 'the web';

    if (intent.type === 'trending') {
        const preview = data.slice(0, 3).map((item, i) => {
            const title = item.title || item.text || item.description || 'Item';
            const engagement = item.score || item.diggCount || item.likes || 0;
            return `${i + 1}. ${title.slice(0, 50)} with ${engagement} engagement`;
        }).join('. ');

        return `Found ${count} trending items on ${platform}. Top 3: ${preview}`;
    }

    return `Found ${count} results from ${platform}`;
}

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        mcp: mcpTools.length > 0 ? 'connected' : 'fallback',
        worldModel: WORLD_MODEL_URL || 'not configured',
        tools: mcpTools.map(t => t.name)
    });
});

const PORT = process.env.PORT || 3000;

// Initialize MCP before starting server
initializeMCP().then(() => {
    server.listen(PORT, () => {
        console.log(`\n${'='.repeat(70)}`);
        console.log(`🎙️  VOICE BROWSER WITH APIFY MCP INTEGRATION`);
        console.log(`${'='.repeat(70)}`);
        console.log(`\n🌐 Server: http://localhost:${PORT}`);
        console.log(`🧠 World Model: ${WORLD_MODEL_URL || 'Not configured'}`);
        console.log(`🔌 MCP Status: ${mcpTools.length > 0 ? 'Connected' : 'Fallback mode'}`);
        console.log(`🛠️  MCP Tools: ${mcpTools.length}`);
        mcpTools.forEach(tool => {
            console.log(`   - ${tool.name}: ${tool.description}`);
        });
        console.log(`\n💡 How it works:`);
        console.log(`   1. User speaks a command`);
        console.log(`   2. AI determines intent (trending, search, extract, etc.)`);
        console.log(`   3. MCP searches 5,000+ Apify actors dynamically`);
        console.log(`   4. Best actor is selected automatically`);
        console.log(`   5. Actor runs and returns results`);
        console.log(`   6. Results are narrated back to user`);
        console.log(`\n🎯 Example commands:`);
        console.log(`   - "What's trending on TikTok today?"`);
        console.log(`   - "Find information about AI agents"`);
        console.log(`   - "Go to news.ycombinator.com"`);
        console.log(`\n${'='.repeat(70)}\n`);
    });
}).catch(error => {
    console.error('Failed to start server:', error);
    process.exit(1);
});
