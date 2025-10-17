import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

console.log('🧪 Testing Hacker News - Site that allows scraping\n');

async function testHackerNews() {
    try {
        const run = await client.actor('apify/web-scraper').call({
            startUrls: [{ url: 'https://news.ycombinator.com' }],
            maxCrawlingDepth: 0,
            pageFunction: `async function pageFunction(context) {
                const $ = context.jQuery;

                const stories = [];

                $('.athing').each(function(index) {
                    if (index < 10) {
                        const rank = index + 1;
                        const title = $(this).find('.titleline > a').text().trim();
                        const link = $(this).find('.titleline > a').attr('href');
                        const scoreRow = $(this).next();
                        const score = scoreRow.find('.score').text();

                        if (title) {
                            stories.push({
                                rank,
                                title,
                                score: score || 'N/A',
                                link
                            });
                        }
                    }
                });

                return {
                    site: 'Hacker News',
                    url: context.request.url,
                    storiesFound: stories.length,
                    stories,
                    timestamp: new Date().toISOString()
                };
            }`
        }, {
            waitSecs: 60
        });

        console.log('Status:', run.status);

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            console.log('\n' + '='.repeat(70));
            console.log('🎉 HACKER NEWS DATA EXTRACTED!');
            console.log('='.repeat(70));

            if (dataset.items[0] && !dataset.items[0]['#error']) {
                const data = dataset.items[0];
                console.log(`\n📍 Site: ${data.site}`);
                console.log(`📊 Stories Found: ${data.storiesFound}`);
                console.log(`⏰ Timestamp: ${data.timestamp}\n`);

                if (data.stories && data.stories.length > 0) {
                    console.log('🔥 TOP STORIES ON HACKER NEWS:\n');
                    data.stories.forEach(story => {
                        console.log(`${story.rank}. ${story.title}`);
                        console.log(`   📊 Score: ${story.score}`);
                        console.log(`   🔗 ${story.link}`);
                        console.log('');
                    });
                }

                console.log('='.repeat(70));
                console.log('✅ SUCCESS! Apify is working perfectly!');
                console.log('');
                console.log('💡 Note: Reddit blocks scrapers (403 error)');
                console.log('   This is where the WORLD MODEL comes in!');
                console.log('   World model solves CAPTCHAs → unblocks sites');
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

testHackerNews();
