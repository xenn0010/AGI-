import express from 'express';
import { WebSocketServer } from 'ws';
import { ApifyClient } from 'apify-client';
import { createServer } from 'http';
import cors from 'cors';
import dotenv from 'dotenv';
import OpenAI from 'openai';

dotenv.config();

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());

// Initialize clients
const apifyClient = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

const openai = new OpenAI({
    apiKey: process.env.OPEN_AI_API_KEY,
});

const WORLD_MODEL_URL = process.env.WORLD_MODEL_URL;

// Store active sessions
const wsConnections = new Map();

// MCP Tools definition for GPT function calling
const MCP_TOOLS = [
    {
        type: 'function',
        function: {
            name: 'search_apify_actors',
            description: 'Search for actors in the Apify Store that can perform a specific task (scraping, data extraction, etc.)',
            parameters: {
                type: 'object',
                properties: {
                    query: {
                        type: 'string',
                        description: 'Search query to find relevant actors (e.g., "tiktok scraper", "google search", "reddit data")'
                    },
                    limit: {
                        type: 'number',
                        description: 'Maximum number of actors to return',
                        default: 5
                    }
                },
                required: ['query']
            }
        }
    },
    {
        type: 'function',
        function: {
            name: 'run_apify_actor',
            description: 'Execute an Apify actor with specified input parameters',
            parameters: {
                type: 'object',
                properties: {
                    actorId: {
                        type: 'string',
                        description: 'The actor ID or name (e.g., "clockworks/free-tiktok-scraper")'
                    },
                    input: {
                        type: 'object',
                        description: 'Input parameters for the actor'
                    }
                },
                required: ['actorId', 'input']
            }
        }
    }
];

// Curated actor recommendations for common platforms
const CURATED_ACTORS = {
    'tiktok': [
        {
            id: 'clockworks/free-tiktok-scraper',
            name: 'clockworks/free-tiktok-scraper',
            title: 'TikTok Data Extractor',
            description: 'Extract TikTok videos, users, and trends by hashtags',
            runs: 50000
        }
    ],
    'reddit': [
        {
            id: 'trudax/reddit-scraper',
            name: 'trudax/reddit-scraper',
            title: 'Reddit Scraper',
            description: 'Scrape Reddit posts, comments, and subreddits',
            runs: 30000
        }
    ],
    'youtube': [
        {
            id: 'bernardo/youtube-scraper',
            name: 'bernardo/youtube-scraper',
            title: 'YouTube Scraper',
            description: 'Extract YouTube videos, channels, and comments',
            runs: 40000
        }
    ],
    'twitter': [
        {
            id: 'apidojo/twitter-scraper',
            name: 'apidojo/twitter-scraper',
            title: 'Twitter/X Scraper',
            description: 'Scrape tweets, profiles, and trends',
            runs: 25000
        }
    ],
    'google': [
        {
            id: 'apify/google-search-scraper',
            name: 'apify/google-search-scraper',
            title: 'Google Search Scraper',
            description: 'Extract Google search results',
            runs: 100000
        }
    ],
    'web': [
        {
            id: 'apify/web-scraper',
            name: 'apify/web-scraper',
            title: 'Web Scraper',
            description: 'Universal web scraper for any website',
            runs: 200000
        }
    ]
};

// MCP Tool implementations
async function searchApifyActors(query, limit = 5) {
    try {
        console.log(`🔍 Searching Apify Store: "${query}"`);

        // Check curated actors first
        for (const [platform, actors] of Object.entries(CURATED_ACTORS)) {
            if (query.toLowerCase().includes(platform)) {
                console.log(`✅ Found ${actors.length} curated actors for ${platform}`);
                return actors.slice(0, limit);
            }
        }

        // Fallback: Try API search
        const response = await apifyClient.actors().list({
            my: false,
            limit: 30
        });

        // Filter by query
        const matches = response.items.filter(actor => {
            const searchText = `${actor.name} ${actor.title || ''} ${actor.description || ''}`.toLowerCase();
            return searchText.includes(query.toLowerCase());
        });

        const results = matches.slice(0, limit).map(actor => ({
            id: actor.id,
            name: actor.name,
            title: actor.title,
            description: actor.description?.slice(0, 200),
            runs: actor.stats?.totalRuns || 0
        }));

        if (results.length > 0) {
            console.log(`✅ Found ${results.length} actors from API`);
            return results;
        }

        // Final fallback: universal web scraper
        console.log(`⚠️  No matches, returning universal web scraper`);
        return CURATED_ACTORS.web;

    } catch (error) {
        console.error('Search error:', error.message);
        return CURATED_ACTORS.web;
    }
}

async function runApifyActor(actorId, input, ws) {
    try {
        console.log(`▶️  Running actor: ${actorId}`);
        console.log(`📥 Input:`, JSON.stringify(input, null, 2));

        ws.send(JSON.stringify({
            type: 'status',
            message: `Executing ${actorId}...`,
            animation: 'processing'
        }));

        const run = await apifyClient.actor(actorId).call(input, {
            waitSecs: 120
        });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            console.log(`✅ Success! ${dataset.items.length} items returned`);

            return {
                success: true,
                data: dataset.items,
                runId: run.id
            };
        } else {
            console.log(`⚠️  Actor status: ${run.status}`);
            return {
                success: false,
                error: `Actor ${run.status}`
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
                await orchestrateWithLLM(ws, sessionId, data.command);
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

// Main orchestrator: LLM decides which actors to use
async function orchestrateWithLLM(ws, sessionId, userCommand) {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`🎤 Voice Command: "${userCommand}"`);
    console.log(`${'='.repeat(70)}`);

    ws.send(JSON.stringify({
        type: 'status',
        message: 'AI is thinking...',
        animation: 'processing'
    }));

    try {
        // Step 1: Let GPT-4 decide what to do
        const messages = [
            {
                role: 'system',
                content: `You are an AI assistant with access to 5,000+ Apify actors through MCP.

Your job:
1. Understand the user's intent
2. Search for appropriate Apify actors using search_apify_actors
3. IMMEDIATELY execute the best actor using run_apify_actor with smart input
4. Return natural language summary of the actual results

CRITICAL: You MUST call run_apify_actor after finding actors. Don't just tell the user you found an actor - EXECUTE IT and return real data!

Example workflow:
User: "What's trending on TikTok?"
Step 1: Call search_apify_actors({"query": "tiktok", "limit": 3})
Step 2: Get result: [{id: "clockworks/free-tiktok-scraper", ...}]
Step 3: IMMEDIATELY call run_apify_actor({"actorId": "clockworks/free-tiktok-scraper", "input": {"hashtags": ["fyp", "trending"], "resultsPerPage": 20}})
Step 4: Summarize: "Here are today's trending TikToks: [list top 3 from actual data]"

Input parameters guide:
- TikTok: {"hashtags": ["fyp", "trending"], "resultsPerPage": 20}
- Reddit: {"startUrls": ["https://www.reddit.com/r/all/"], "maxItems": 20}
- YouTube: {"startUrls": ["https://www.youtube.com/feed/trending"], "maxResults": 20}
- Google Search: {"queries": "search term here", "maxPagesPerQuery": 1, "resultsPerPage": 10}
- Web Scraper (for any website): {"startUrls": [{"url": "https://weather.com/weather/today/l/San+Francisco+CA"}], "maxCrawlPages": 1}

For weather queries: Use Google Search actor with query like "weather San Francisco"
For any website: Use web-scraper with the appropriate URL

CRITICAL: ALWAYS provide the "input" parameter! Never call run_apify_actor without input!

ALWAYS execute, don't just search!`
            },
            {
                role: 'user',
                content: userCommand
            }
        ];

        console.log('🧠 Sending to GPT-4 with function calling...');

        const response = await openai.chat.completions.create({
            model: 'gpt-4o',
            messages: messages,
            tools: MCP_TOOLS,
            tool_choice: 'auto',
            temperature: 0.3
        });

        const assistantMessage = response.choices[0].message;
        console.log('📨 GPT-4 response received');

        // Step 2: Handle function calls
        if (assistantMessage.tool_calls) {
            console.log(`🔧 GPT-4 wants to call ${assistantMessage.tool_calls.length} function(s)`);

            messages.push(assistantMessage);

            for (const toolCall of assistantMessage.tool_calls) {
                const functionName = toolCall.function.name;
                const functionArgs = JSON.parse(toolCall.function.arguments);

                console.log(`📞 Calling: ${functionName}(${JSON.stringify(functionArgs)})`);

                let functionResult;

                if (functionName === 'search_apify_actors') {
                    functionResult = await searchApifyActors(functionArgs.query, functionArgs.limit || 5);

                    ws.send(JSON.stringify({
                        type: 'status',
                        message: `Found ${functionResult.length} actors for "${functionArgs.query}"`,
                        animation: 'processing'
                    }));

                } else if (functionName === 'run_apify_actor') {
                    ws.send(JSON.stringify({
                        type: 'status',
                        message: `Running ${functionArgs.actorId}...`,
                        animation: 'processing'
                    }));

                    functionResult = await runApifyActor(functionArgs.actorId, functionArgs.input, ws);
                }

                // Add function result to conversation
                messages.push({
                    role: 'tool',
                    tool_call_id: toolCall.id,
                    content: JSON.stringify(functionResult)
                });
            }

            // Step 3: Get final response from GPT-4 (allow more tool calls if needed)
            console.log('🔄 Getting final response from GPT-4...');

            const finalResponse = await openai.chat.completions.create({
                model: 'gpt-4o',
                messages: messages,
                tools: MCP_TOOLS,
                tool_choice: 'auto',
                temperature: 0.7
            });

            const finalAssistantMessage = finalResponse.choices[0].message;

            // Step 4: If GPT-4 wants to call more functions (like run_apify_actor), handle them
            if (finalAssistantMessage.tool_calls) {
                console.log(`🔧 GPT-4 wants to call ${finalAssistantMessage.tool_calls.length} more function(s)`);

                messages.push(finalAssistantMessage);

                for (const toolCall of finalAssistantMessage.tool_calls) {
                    const functionName = toolCall.function.name;
                    const functionArgs = JSON.parse(toolCall.function.arguments);

                    console.log(`📞 Calling: ${functionName}(${JSON.stringify(functionArgs).slice(0, 100)}...)`);

                    let functionResult;

                    if (functionName === 'run_apify_actor') {
                        ws.send(JSON.stringify({
                            type: 'status',
                            message: `Running ${functionArgs.actorId}...`,
                            animation: 'processing'
                        }));

                        functionResult = await runApifyActor(functionArgs.actorId, functionArgs.input, ws);
                    }

                    messages.push({
                        role: 'tool',
                        tool_call_id: toolCall.id,
                        content: JSON.stringify(functionResult)
                    });
                }

                // Get final summary after running actor
                console.log('🔄 Getting summary from GPT-4...');
                const summaryResponse = await openai.chat.completions.create({
                    model: 'gpt-4o',
                    messages: messages,
                    temperature: 0.7
                });

                const finalMessage = summaryResponse.choices[0].message.content;
                console.log('✅ Final response:', finalMessage);

                // Extract the actual data from functionResult
                const lastResult = messages[messages.length - 1].content;
                const resultData = JSON.parse(lastResult);

                ws.send(JSON.stringify({
                    type: 'browser_complete',
                    narration: finalMessage,
                    animation: 'success',
                    results: resultData.success ? resultData.data : []
                }));

                ws.send(JSON.stringify({
                    type: 'speak',
                    text: finalMessage
                }));

            } else {
                // No more tool calls, just return the message
                const finalMessage = finalAssistantMessage.content;
                console.log('✅ Final response:', finalMessage);

                // Send success with results
                ws.send(JSON.stringify({
                    type: 'browser_complete',
                    narration: finalMessage,
                    animation: 'success'
                }));

                ws.send(JSON.stringify({
                    type: 'speak',
                    text: finalMessage
                }));
            }

        } else {
            // No function calls, just return GPT's response
            const message = assistantMessage.content;
            console.log('💬 Direct response:', message);

            ws.send(JSON.stringify({
                type: 'browser_complete',
                narration: message,
                animation: 'success'
            }));

            ws.send(JSON.stringify({
                type: 'speak',
                text: message
            }));
        }

    } catch (error) {
        console.error('❌ Orchestration error:', error.message);
        ws.send(JSON.stringify({
            type: 'error',
            message: `Error: ${error.message}`
        }));
    }
}

// Health check
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        llm: 'gpt-4o',
        mcp: 'enabled',
        worldModel: WORLD_MODEL_URL || 'not configured',
        apifyActors: '5000+'
    });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`🎙️  AI ORCHESTRATOR - VOICE BROWSER WITH GPT-4 + MCP + APIFY`);
    console.log(`${'='.repeat(70)}`);
    console.log(`\n🌐 Server: http://localhost:${PORT}`);
    console.log(`🤖 LLM: GPT-4o (OpenAI)`);
    console.log(`🔌 MCP: Enabled`);
    console.log(`🐝 Apify: 5,000+ actors available`);
    console.log(`🧠 World Model: ${WORLD_MODEL_URL || 'Not configured'}`);
    console.log(`\n🎯 How it works:`);
    console.log(`   1. User speaks: "What's trending on TikTok?"`);
    console.log(`   2. GPT-4 interprets intent intelligently`);
    console.log(`   3. GPT-4 searches Apify Store via function calling`);
    console.log(`   4. GPT-4 selects best actor automatically`);
    console.log(`   5. GPT-4 generates smart input parameters`);
    console.log(`   6. Actor executes and returns data`);
    console.log(`   7. GPT-4 summarizes results in natural language`);
    console.log(`\n💡 This is TRUE agentic behavior - AI orchestrates everything!`);
    console.log(`${'='.repeat(70)}\n`);
});
