// Create a smart actor that can extract trending topics from Reddit
import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

console.log('🚀 Creating SMART voice browser actor with data extraction...\n');

async function createSmartActor() {
    try {
        const actorSourceCode = `
import { Actor } from 'apify';
import { PuppeteerCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput();
const { url = 'https://reddit.com', task = 'extract', query = '' } = input;

console.log('🌐 Smart Browser Actor starting...');
console.log('Task:', task);
console.log('URL:', url);

const results = {
    task,
    url,
    timestamp: new Date().toISOString(),
    data: []
};

const crawler = new PuppeteerCrawler({
    async requestHandler({ page, request }) {
        console.log('📄 Processing:', request.url);

        // Wait for page to load
        await page.waitForLoadState('networkidle');

        // Extract data based on site
        let extractedData = {};

        if (request.url.includes('reddit.com')) {
            console.log('🔍 Extracting Reddit trending topics...');

            extractedData = await page.evaluate(() => {
                const posts = [];

                // Try multiple selectors for different Reddit layouts
                const postElements = document.querySelectorAll([
                    'div[data-testid="post-container"]',
                    '.Post',
                    'shreddit-post',
                    '[slot="post"]'
                ].join(','));

                console.log('Found', postElements.length, 'posts');

                postElements.forEach((post, index) => {
                    if (index >= 10) return; // Top 10 only

                    const title = post.querySelector('h3, [slot="title"], a[data-click-id="body"]')?.textContent?.trim();
                    const upvotes = post.querySelector('[id*="vote"], .score')?.textContent?.trim();
                    const subreddit = post.querySelector('a[href*="/r/"]')?.textContent?.trim();
                    const link = post.querySelector('a[data-click-id="body"]')?.href;

                    if (title) {
                        posts.push({
                            title,
                            upvotes: upvotes || 'N/A',
                            subreddit: subreddit || 'Unknown',
                            link: link || '',
                            rank: index + 1
                        });
                    }
                });

                return {
                    site: 'Reddit',
                    type: 'trending_posts',
                    count: posts.length,
                    posts
                };
            });

        } else if (request.url.includes('news.ycombinator.com') || request.url.includes('hackernews')) {
            console.log('🔍 Extracting Hacker News stories...');

            extractedData = await page.evaluate(() => {
                const stories = [];
                const storyRows = document.querySelectorAll('.athing');

                storyRows.forEach((row, index) => {
                    if (index >= 10) return;

                    const title = row.querySelector('.titleline > a')?.textContent?.trim();
                    const link = row.querySelector('.titleline > a')?.href;
                    const scoreRow = row.nextElementSibling;
                    const score = scoreRow?.querySelector('.score')?.textContent?.trim();

                    if (title) {
                        stories.push({
                            title,
                            score: score || 'N/A',
                            link: link || '',
                            rank: index + 1
                        });
                    }
                });

                return {
                    site: 'Hacker News',
                    type: 'top_stories',
                    count: stories.length,
                    stories
                };
            });

        } else if (request.url.includes('github.com/trending')) {
            console.log('🔍 Extracting GitHub trending repos...');

            extractedData = await page.evaluate(() => {
                const repos = [];
                const repoElements = document.querySelectorAll('article.Box-row');

                repoElements.forEach((repo, index) => {
                    if (index >= 10) return;

                    const title = repo.querySelector('h2 a')?.textContent?.trim().replace(/\\s+/g, ' ');
                    const description = repo.querySelector('p')?.textContent?.trim();
                    const stars = repo.querySelector('svg.octicon-star')?.parentElement?.textContent?.trim();
                    const link = repo.querySelector('h2 a')?.href;

                    if (title) {
                        repos.push({
                            title,
                            description: description || 'No description',
                            stars: stars || 'N/A',
                            link: 'https://github.com' + link,
                            rank: index + 1
                        });
                    }
                });

                return {
                    site: 'GitHub',
                    type: 'trending_repos',
                    count: repos.length,
                    repos
                };
            });

        } else {
            console.log('🔍 Generic extraction...');

            extractedData = await page.evaluate(() => {
                const title = document.querySelector('h1')?.textContent?.trim();
                const headings = Array.from(document.querySelectorAll('h2, h3'))
                    .slice(0, 5)
                    .map(h => h.textContent?.trim())
                    .filter(Boolean);

                return {
                    site: document.title,
                    type: 'generic',
                    title,
                    headings
                };
            });
        }

        // Take screenshot
        const screenshot = await page.screenshot({
            encoding: 'base64',
            fullPage: false
        });

        // Get page title
        const title = await page.title();

        results.title = title;
        results.data = extractedData;
        results.screenshot = screenshot.substring(0, 200) + '...'; // Truncate for storage
        results.status = 'completed';

        await Actor.pushData(results);

        console.log('✅ Extraction completed');
        console.log('Extracted items:', JSON.stringify(extractedData, null, 2));
    },

    maxRequestsPerCrawl: 1,
});

await crawler.run([url]);

await Actor.setValue('OUTPUT', results);
await Actor.exit();
`;

        const packageJson = {
            name: 'voice-browser-smart',
            version: '1.0.0',
            type: 'module',
            dependencies: {
                'apify': '^3.1.0',
                'crawlee': '^3.7.0'
            }
        };

        const inputSchema = {
            title: 'Smart Voice Browser Input',
            type: 'object',
            schemaVersion: 1,
            properties: {
                url: {
                    title: 'URL',
                    type: 'string',
                    description: 'URL to visit and extract data from',
                    editor: 'textfield',
                    example: 'https://reddit.com'
                },
                task: {
                    title: 'Task',
                    type: 'string',
                    description: 'Task to perform (extract, navigate, screenshot)',
                    editor: 'textfield',
                    example: 'extract'
                },
                query: {
                    title: 'Search Query',
                    type: 'string',
                    description: 'Optional search query',
                    editor: 'textfield',
                    example: ''
                }
            }
        };

        console.log('Creating smart actor...');

        const actor = await client.actors().create({
            name: 'voice-browser-smart',
            title: 'Smart Voice Browser with Data Extraction',
            description: 'Extracts trending topics from Reddit, HN, GitHub, and more',
            isPublic: false,
            versions: [{
                versionNumber: '0.1',
                sourceType: 'SOURCE_FILES',
                envVars: [],
                sourceFiles: [
                    {
                        name: 'main.js',
                        format: 'TEXT',
                        content: actorSourceCode
                    },
                    {
                        name: 'package.json',
                        format: 'TEXT',
                        content: JSON.stringify(packageJson, null, 2)
                    },
                    {
                        name: 'INPUT_SCHEMA.json',
                        format: 'TEXT',
                        content: JSON.stringify(inputSchema, null, 2)
                    }
                ],
                buildTag: 'latest'
            }]
        });

        console.log('✅ Actor created!');
        console.log(`   ID: ${actor.id}`);
        console.log(`   Name: ${actor.name}`);

        // Build
        console.log('\n📦 Building actor...');
        const build = await client.actor(actor.id).build('0.1');
        console.log('   Waiting for build...');

        let buildInfo = await client.build(build.id).waitForFinish();

        if (buildInfo.status === 'SUCCEEDED') {
            console.log('✅ Build successful!');

            // Test with Reddit
            console.log('\n🧪 Testing with Reddit trending...');
            const run = await client.actor(actor.id).call({
                url: 'https://www.reddit.com/r/all',
                task: 'extract'
            }, {
                waitSecs: 120
            });

            console.log('✅ Test completed!');
            console.log(`   Status: ${run.status}`);

            if (run.status === 'SUCCEEDED') {
                const dataset = await client.dataset(run.defaultDatasetId).listItems();
                console.log('\n📊 Extracted data:');
                console.log(JSON.stringify(dataset.items[0]?.data, null, 2));
            }

            console.log(`\n📝 Update your .env:`);
            console.log(`   APIFY_ACTOR_ID=${actor.id}`);

        } else {
            console.log('❌ Build failed:', buildInfo.status);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);

        if (error.message.includes('already exists')) {
            console.log('\n💡 Deleting old actor and recreating...');
            try {
                const actors = await client.actors().list();
                const existing = actors.items.find(a => a.name === 'voice-browser-smart');
                if (existing) {
                    await client.actor(existing.id).delete();
                    console.log('   Deleted old actor, please run again.');
                }
            } catch (e) {
                console.log('Could not delete:', e.message);
            }
        }
    }
}

createSmartActor();
