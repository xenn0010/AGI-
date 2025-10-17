import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

console.log('🧪 Testing Reddit Trending Extraction\n');

async function testReddit() {
    try {
        const run = await client.actor('apify/web-scraper').call({
            startUrls: [{ url: 'https://www.reddit.com/r/all' }],
            maxCrawlingDepth: 1,
            maxConcurrency: 1,
            pageFunction: async function pageFunction(context) {
                const { page, request } = context;

                console.log('📄 Scraping Reddit...');

                // Wait for content
                await page.waitForTimeout(3000);

                // Extract trending posts
                const posts = await page.evaluate(() => {
                    const results = [];

                    // Try multiple selectors for Reddit's changing layout
                    const postElements = document.querySelectorAll('div[data-testid*="post"], shreddit-post, .Post, article');

                    console.log('Found elements:', postElements.length);

                    postElements.forEach((post, index) => {
                        if (index >= 10) return; // Top 10

                        try {
                            const titleEl = post.querySelector('h3, [slot="title"], a[data-click-id="body"], h2');
                            const title = titleEl ? titleEl.textContent.trim() : null;

                            const scoreEl = post.querySelector('[id*="vote-button"], .score, [aria-label*="upvote"]');
                            const score = scoreEl ? scoreEl.textContent.trim() : 'N/A';

                            const subredditEl = post.querySelector('a[href*="/r/"]');
                            const subreddit = subredditEl ? subredditEl.textContent.trim() : 'Unknown';

                            if (title && title.length > 5) {
                                results.push({
                                    rank: index + 1,
                                    title: title.substring(0, 100), // Truncate long titles
                                    score: score,
                                    subreddit: subreddit
                                });
                            }
                        } catch (e) {
                            console.log('Error parsing post:', e);
                        }
                    });

                    return results;
                });

                console.log('Extracted', posts.length, 'posts');

                return {
                    url: request.url,
                    timestamp: new Date().toISOString(),
                    site: 'Reddit',
                    totalPosts: posts.length,
                    posts: posts
                };
            }
        }, {
            waitSecs: 120
        });

        console.log('✅ Run completed!');
        console.log('Status:', run.status);
        console.log('Run ID:', run.id);

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            if (dataset.items.length > 0) {
                const data = dataset.items[0];
                console.log('\n' + '='.repeat(60));
                console.log('📊 REDDIT TRENDING POSTS');
                console.log('='.repeat(60));
                console.log(`Site: ${data.site}`);
                console.log(`Timestamp: ${data.timestamp}`);
                console.log(`Total Posts Extracted: ${data.totalPosts}`);
                console.log('='.repeat(60));

                if (data.posts && data.posts.length > 0) {
                    console.log('\n🔥 TOP TRENDING POSTS:\n');
                    data.posts.forEach(post => {
                        console.log(`${post.rank}. ${post.title}`);
                        console.log(`   📊 Score: ${post.score} | 📍 ${post.subreddit}`);
                        console.log('');
                    });
                } else {
                    console.log('\n⚠️  No posts extracted (Reddit layout might have changed)');
                }

                console.log('='.repeat(60));
                console.log('✅ Apify successfully scraped Reddit!');
            } else {
                console.log('⚠️  No data in dataset');
            }
        } else {
            console.log('❌ Run failed:', run.status);
            console.log('Check logs:', `https://console.apify.com/actors/apify~web-scraper/runs/${run.id}`);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

testReddit();
