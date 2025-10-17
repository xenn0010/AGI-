import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

console.log('🧪 Testing Reddit - Correct pageFunction format\n');

async function testRedditWorking() {
    try {
        const run = await client.actor('apify/web-scraper').call({
            startUrls: [{ url: 'https://www.reddit.com/r/all' }],
            maxCrawlingDepth: 0,
            pageFunction: `async function pageFunction(context) {
                const $ = context.jQuery;
                const title = $('title').text();

                // Extract post titles
                const posts = [];
                $('h3').each(function(index) {
                    if (index < 10) {
                        const text = $(this).text().trim();
                        if (text.length > 5) {
                            posts.push({
                                rank: index + 1,
                                title: text
                            });
                        }
                    }
                });

                return {
                    url: context.request.url,
                    pageTitle: title,
                    postsFound: posts.length,
                    posts: posts,
                    timestamp: new Date().toISOString()
                };
            }`
        }, {
            waitSecs: 90
        });

        console.log('Status:', run.status);

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            console.log('\n' + '='.repeat(70));
            console.log('🎉 REDDIT DATA EXTRACTED!');
            console.log('='.repeat(70));

            if (dataset.items[0] && !dataset.items[0]['#error']) {
                const data = dataset.items[0];
                console.log(`\n📍 URL: ${data.url}`);
                console.log(`📄 Page Title: ${data.pageTitle}`);
                console.log(`📊 Posts Found: ${data.postsFound}`);
                console.log(`⏰ Timestamp: ${data.timestamp}\n`);

                if (data.posts && data.posts.length > 0) {
                    console.log('🔥 TOP TRENDING POSTS:\n');
                    data.posts.forEach(post => {
                        console.log(`${post.rank}. ${post.title}`);
                    });
                }

                console.log('\n' + '='.repeat(70));
                console.log('✅ SUCCESS! Apify extracted Reddit data!');
                console.log('='.repeat(70));
            } else {
                console.log('\n⚠️  Error in extraction:');
                console.log(JSON.stringify(dataset.items[0], null, 2));
            }
        } else {
            console.log('❌ Run failed:', run.status);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

testRedditWorking();
