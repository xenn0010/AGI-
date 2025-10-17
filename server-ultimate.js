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

const apifyClient = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

const wsConnections = new Map();

// 🌟 THE KILLER FEATURE: Cross-Platform Intelligence Fusion
const FUSION_TOOLS = {
    'cross_platform_intelligence': {
        description: 'Analyze what the ENTIRE internet is talking about by fusing data from multiple platforms',

        async execute(topic, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `🧠 Analyzing "${topic}" across the entire internet...`,
                animation: 'processing'
            }));

            ws.send(JSON.stringify({
                type: 'fusion_start',
                topic,
                platforms: ['TikTok', 'Reddit', 'Twitter', 'Hacker News', 'YouTube']
            }));

            // 🚀 THE MAGIC: Launch 5+ Apify actors IN PARALLEL
            const platforms = [
                { name: 'TikTok', promise: scrapeTikTok(topic, ws) },
                { name: 'Reddit', promise: scrapeReddit(topic, ws) },
                { name: 'Twitter', promise: scrapeTwitter(topic, ws) },
                { name: 'HackerNews', promise: scrapeHackerNews(topic, ws) },
                { name: 'YouTube', promise: scrapeYouTube(topic, ws) }
            ];

            // Execute ALL in parallel (Apify's superpower!)
            const results = await Promise.allSettled(
                platforms.map(p => p.promise)
            );

            // Process results
            const data = {};
            results.forEach((result, i) => {
                const platform = platforms[i].name;
                if (result.status === 'fulfilled') {
                    data[platform] = result.value;
                    ws.send(JSON.stringify({
                        type: 'platform_complete',
                        platform,
                        count: result.value.length,
                        animation: 'processing'
                    }));
                } else {
                    data[platform] = [];
                }
            });

            // 🔥 THE INSIGHT ENGINE: Cross-reference all platforms
            const insights = generateCrossPlatformInsights(data, topic);

            ws.send(JSON.stringify({
                type: 'fusion_complete',
                topic,
                insights,
                rawData: data,
                animation: 'success'
            }));

            // Speak the insights
            const summary = formatInsightsSummary(insights);
            ws.send(JSON.stringify({
                type: 'speak',
                text: summary
            }));

            return insights;
        }
    },

    'competitive_intelligence': {
        description: 'Monitor competitors across all platforms simultaneously',

        async execute(competitor, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `🕵️ Running competitive intelligence on ${competitor}...`,
                animation: 'analyzing'
            }));

            // Search for competitor mentions across platforms
            const searches = [
                scrapeRedditMentions(competitor, ws),
                scrapeTwitterMentions(competitor, ws),
                scrapeYouTubeMentions(competitor, ws),
                scrapeNewsArticles(competitor, ws)
            ];

            const results = await Promise.allSettled(searches);

            const intelligence = {
                competitor,
                totalMentions: results.reduce((sum, r) =>
                    sum + (r.status === 'fulfilled' ? r.value.length : 0), 0),
                sentiment: analyzeSentiment(results),
                platforms: {},
                trendingTopics: extractTrendingTopics(results)
            };

            ws.send(JSON.stringify({
                type: 'intelligence_complete',
                data: intelligence,
                animation: 'success'
            }));

            return intelligence;
        }
    },

    'real_time_market_pulse': {
        description: 'Get real-time pulse of what people are actually doing/buying/watching',

        async execute(category, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `📊 Getting market pulse for ${category}...`,
                animation: 'processing'
            }));

            // Scrape actual user behavior, not just what they say
            const signals = await Promise.allSettled([
                scrapeProductHuntLaunches(category, ws),
                scrapeAmazonBestSellers(category, ws),
                scrapeYouTubeTrending(category, ws),
                scrapeRedditDiscussions(category, ws),
                scrapeTikTokHashtags(category, ws)
            ]);

            const pulse = {
                category,
                topProducts: extractTopProducts(signals),
                risingStars: identifyRisingStars(signals),
                momentum: calculateMomentum(signals),
                recommendations: generateRecommendations(signals)
            };

            ws.send(JSON.stringify({
                type: 'pulse_complete',
                data: pulse,
                animation: 'success'
            }));

            return pulse;
        }
    },

    'autonomous_research_agent': {
        description: 'Agent researches a topic autonomously, following threads across the web',

        async execute(question, ws) {
            ws.send(JSON.stringify({
                type: 'status',
                message: `🔬 Autonomous research mode activated for: "${question}"`,
                animation: 'analyzing'
            }));

            const researchPath = [];
            let depth = 0;
            const maxDepth = 3;

            // Start with initial search
            let currentQuery = question;
            let findings = [];

            while (depth < maxDepth) {
                ws.send(JSON.stringify({
                    type: 'research_step',
                    depth,
                    query: currentQuery,
                    message: `Research depth ${depth + 1}: Exploring "${currentQuery}"`
                }));

                // Search multiple sources
                const sources = await Promise.allSettled([
                    scrapeGoogleResults(currentQuery, ws),
                    scrapeRedditDiscussions(currentQuery, ws),
                    scrapeYouTubeExplanations(currentQuery, ws),
                    scrapeAcademicPapers(currentQuery, ws)
                ]);

                findings.push(...sources.filter(s => s.status === 'fulfilled').map(s => s.value).flat());

                // AI decides next research direction
                const nextQuery = determineNextResearchDirection(findings, question);

                if (!nextQuery || nextQuery === currentQuery) break;

                currentQuery = nextQuery;
                researchPath.push(currentQuery);
                depth++;
            }

            const report = synthesizeResearchReport(question, findings, researchPath);

            ws.send(JSON.stringify({
                type: 'research_complete',
                question,
                report,
                sourcesUsed: findings.length,
                researchPath,
                animation: 'success'
            }));

            return report;
        }
    }
};

// Platform scraping functions
async function scrapeTikTok(topic, ws) {
    try {
        const run = await apifyClient.actor('clockworks/free-tiktok-scraper').call({
            hashtags: [topic],
            resultsPerPage: 20
        }, { waitSecs: 60 });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            return dataset.items.map(item => ({
                platform: 'TikTok',
                text: item.text || '',
                engagement: item.diggCount || 0,
                url: item.videoUrl
            }));
        }
    } catch (error) {
        console.error('TikTok error:', error.message);
    }
    return [];
}

async function scrapeReddit(topic, ws) {
    try {
        const run = await apifyClient.actor('trudax/reddit-scraper').call({
            searchQueries: [topic],
            maxItems: 50
        }, { waitSecs: 60 });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            return dataset.items.map(item => ({
                platform: 'Reddit',
                text: item.title || '',
                engagement: item.score || 0,
                url: item.url,
                subreddit: item.subreddit
            }));
        }
    } catch (error) {
        console.error('Reddit error:', error.message);
    }
    return [];
}

async function scrapeTwitter(topic, ws) {
    try {
        const run = await apifyClient.actor('apidojo/twitter-scraper').call({
            searchTerms: [topic],
            maxTweets: 50
        }, { waitSecs: 60 });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            return dataset.items.map(item => ({
                platform: 'Twitter',
                text: item.text || '',
                engagement: (item.likes || 0) + (item.retweets || 0),
                url: item.url
            }));
        }
    } catch (error) {
        console.error('Twitter error:', error.message);
    }
    return [];
}

async function scrapeHackerNews(topic, ws) {
    try {
        const run = await apifyClient.actor('apify/web-scraper').call({
            startUrls: [{ url: 'https://news.ycombinator.com' }],
            pageFunction: `async function pageFunction(context) {
                const items = [];
                const stories = document.querySelectorAll('.athing');
                stories.forEach((story, i) => {
                    if (i < 30) {
                        const title = story.querySelector('.titleline a')?.textContent;
                        const scoreRow = story.nextElementSibling;
                        const score = scoreRow?.querySelector('.score')?.textContent;
                        if (title && title.toLowerCase().includes('${topic.toLowerCase()}')) {
                            items.push({ title, score: parseInt(score) || 0 });
                        }
                    }
                });
                return items;
            }`
        }, { waitSecs: 60 });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            return (dataset.items[0] || []).map(item => ({
                platform: 'HackerNews',
                text: item.title,
                engagement: item.score || 0
            }));
        }
    } catch (error) {
        console.error('HN error:', error.message);
    }
    return [];
}

async function scrapeYouTube(topic, ws) {
    try {
        const run = await apifyClient.actor('bernardo/youtube-scraper').call({
            searchKeywords: [topic],
            maxResults: 30
        }, { waitSecs: 60 });

        if (run.status === 'SUCCEEDED') {
            const dataset = await apifyClient.dataset(run.defaultDatasetId).listItems();
            return dataset.items.map(item => ({
                platform: 'YouTube',
                text: item.title || '',
                engagement: (item.views || 0),
                url: item.url
            }));
        }
    } catch (error) {
        console.error('YouTube error:', error.message);
    }
    return [];
}

// Insight generation
function generateCrossPlatformInsights(data, topic) {
    const allContent = Object.values(data).flat();

    // Extract keywords from all platforms
    const keywords = extractKeywords(allContent);

    // Find common themes
    const commonThemes = findCommonThemes(data);

    // Calculate buzz score
    const totalEngagement = allContent.reduce((sum, item) => sum + item.engagement, 0);

    // Platform breakdown
    const platformBreakdown = Object.keys(data).map(platform => ({
        platform,
        count: data[platform].length,
        totalEngagement: data[platform].reduce((sum, item) => sum + item.engagement, 0)
    })).sort((a, b) => b.totalEngagement - a.totalEngagement);

    return {
        topic,
        buzzScore: totalEngagement,
        totalMentions: allContent.length,
        topKeywords: keywords.slice(0, 10),
        commonThemes,
        platformBreakdown,
        hottest: platformBreakdown[0]?.platform || 'Unknown',
        topContent: allContent.sort((a, b) => b.engagement - a.engagement).slice(0, 5)
    };
}

function extractKeywords(content) {
    const words = {};
    const stopWords = new Set(['the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'as', 'is', 'was', 'are', 'were', 'been', 'be', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'this', 'that', 'these', 'those', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'what', 'which', 'who', 'when', 'where', 'why', 'how']);

    content.forEach(item => {
        const text = (item.text || '').toLowerCase();
        const tokens = text.split(/\W+/);
        tokens.forEach(word => {
            if (word.length > 3 && !stopWords.has(word)) {
                words[word] = (words[word] || 0) + 1;
            }
        });
    });

    return Object.entries(words)
        .sort((a, b) => b[1] - a[1])
        .map(([word, count]) => ({ word, count }));
}

function findCommonThemes(data) {
    // Find topics mentioned across multiple platforms
    const themes = {};

    Object.keys(data).forEach(platform => {
        const keywords = extractKeywords(data[platform]);
        keywords.slice(0, 20).forEach(({ word }) => {
            if (!themes[word]) themes[word] = [];
            themes[word].push(platform);
        });
    });

    return Object.entries(themes)
        .filter(([_, platforms]) => platforms.length >= 2)
        .map(([theme, platforms]) => ({ theme, platforms, strength: platforms.length }))
        .sort((a, b) => b.strength - a.strength)
        .slice(0, 10);
}

function formatInsightsSummary(insights) {
    const { topic, buzzScore, totalMentions, hottest, topKeywords, commonThemes } = insights;

    const topWords = topKeywords.slice(0, 3).map(k => k.word).join(', ');
    const themes = commonThemes.slice(0, 3).map(t => t.theme).join(', ');

    return `Here's what I found about "${topic}" across the entire internet:
    ${totalMentions} total mentions with ${buzzScore.toLocaleString()} engagement.
    ${hottest} is buzzing the most.
    Top keywords: ${topWords}.
    Common themes across platforms: ${themes}.
    This gives you a complete picture no single platform can show.`;
}

// Placeholder functions (you can implement these)
async function scrapeRedditMentions(name, ws) { return []; }
async function scrapeTwitterMentions(name, ws) { return []; }
async function scrapeYouTubeMentions(name, ws) { return []; }
async function scrapeNewsArticles(name, ws) { return []; }
async function scrapeProductHuntLaunches(cat, ws) { return []; }
async function scrapeAmazonBestSellers(cat, ws) { return []; }
async function scrapeYouTubeTrending(cat, ws) { return []; }
async function scrapeRedditDiscussions(topic, ws) { return []; }
async function scrapeTikTokHashtags(cat, ws) { return []; }
async function scrapeGoogleResults(q, ws) { return []; }
async function scrapeYouTubeExplanations(q, ws) { return []; }
async function scrapeAcademicPapers(q, ws) { return []; }

function analyzeSentiment(results) { return 'neutral'; }
function extractTrendingTopics(results) { return []; }
function extractTopProducts(signals) { return []; }
function identifyRisingStars(signals) { return []; }
function calculateMomentum(signals) { return 50; }
function generateRecommendations(signals) { return []; }
function determineNextResearchDirection(findings, q) { return null; }
function synthesizeResearchReport(q, findings, path) { return {}; }

// WebSocket handler
wss.on('connection', (ws) => {
    const sessionId = Math.random().toString(36).substring(7);
    wsConnections.set(sessionId, ws);

    ws.on('message', async (message) => {
        const data = JSON.parse(message);

        if (data.type === 'voice_command') {
            await handleVoiceCommand(ws, data.command);
        }
    });

    ws.on('close', () => wsConnections.delete(sessionId));
});

async function handleVoiceCommand(ws, command) {
    const lower = command.toLowerCase();

    // Route to fusion intelligence
    if (lower.includes('what') && (lower.includes('talking about') || lower.includes('trending') || lower.includes('everyone'))) {
        const topic = extractTopic(command);
        await FUSION_TOOLS.cross_platform_intelligence.execute(topic, ws);
    }
    else if (lower.includes('competitive') || lower.includes('competitor')) {
        const competitor = extractCompetitor(command);
        await FUSION_TOOLS.competitive_intelligence.execute(competitor, ws);
    }
    else if (lower.includes('market') || lower.includes('buying')) {
        const category = extractCategory(command);
        await FUSION_TOOLS.real_time_market_pulse.execute(category, ws);
    }
    else if (lower.includes('research') || lower.includes('explain') || lower.includes('how does')) {
        await FUSION_TOOLS.autonomous_research_agent.execute(command, ws);
    }
    else {
        ws.send(JSON.stringify({
            type: 'status',
            message: `Try: "What's everyone talking about in AI?" or "Research how quantum computing works"`,
            animation: 'idle'
        }));
    }
}

function extractTopic(cmd) {
    const match = cmd.match(/(?:about|in|regarding)\s+(.+?)(?:\?|$)/i);
    return match ? match[1].trim() : 'technology';
}

function extractCompetitor(cmd) {
    const match = cmd.match(/(?:on|about)\s+(.+?)(?:\?|$)/i);
    return match ? match[1].trim() : 'competitor';
}

function extractCategory(cmd) {
    const match = cmd.match(/(?:for|in)\s+(.+?)(?:\?|$)/i);
    return match ? match[1].trim() : 'products';
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`\n${'='.repeat(70)}`);
    console.log(`🌟 APIFY ULTIMATE: Cross-Platform Intelligence Fusion`);
    console.log(`${'='.repeat(70)}`);
    console.log(`\n🚀 The thing ONLY Apify can do: Scrape 5+ platforms in parallel`);
    console.log(`📊 Fuse insights from TikTok, Reddit, Twitter, HN, YouTube`);
    console.log(`🧠 Generate intelligence impossible from single sources`);
    console.log(`\n🌐 URL: http://localhost:${PORT}`);
    console.log(`\n${'='.repeat(70)}\n`);
});
