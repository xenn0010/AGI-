import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

console.log('🧪 Simple Apify Test - Prove browser works\n');

async function simpleTest() {
    try {
        console.log('🚀 Starting actor to visit Reddit...\n');

        const run = await client.actor('apify/web-scraper').call({
            startUrls: [
                { url: 'https://www.reddit.com/r/all' },
                { url: 'https://news.ycombinator.com' }
            ],
            maxCrawlingDepth: 0,
            pageFunction: async function pageFunction(context) {
                const { page, request } = context;

                // Get basic info
                const title = await page.title();
                const url = page.url();

                // Get some text content
                const bodyText = await page.evaluate(() => {
                    return document.body.innerText.substring(0, 500);
                });

                // Count some elements
                const linkCount = await page.evaluate(() => {
                    return document.querySelectorAll('a').length;
                });

                const headingCount = await page.evaluate(() => {
                    return document.querySelectorAll('h1, h2, h3').length;
                });

                return {
                    url: url,
                    title: title,
                    linkCount: linkCount,
                    headingCount: headingCount,
                    preview: bodyText,
                    timestamp: new Date().toISOString()
                };
            }
        }, {
            waitSecs: 90
        });

        console.log('✅ Actor completed!');
        console.log('Status:', run.status);
        console.log('Duration:', run.stats.runTimeSecs, 'seconds\n');

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            console.log('='.repeat(70));
            console.log('📊 RESULTS FROM APIFY BROWSER');
            console.log('='.repeat(70));

            dataset.items.forEach((item, index) => {
                console.log(`\n${index + 1}. ${item.url}`);
                console.log(`   Title: ${item.title}`);
                console.log(`   Links found: ${item.linkCount}`);
                console.log(`   Headings found: ${item.headingCount}`);
                console.log(`   Content preview: ${item.preview.substring(0, 100)}...`);
            });

            console.log('\n' + '='.repeat(70));
            console.log('✅ APIFY IS WORKING PERFECTLY!');
            console.log('   - Browser launched ✓');
            console.log('   - Pages visited ✓');
            console.log('   - Data extracted ✓');
            console.log('   - Results returned ✓');
            console.log('='.repeat(70));

        } else {
            console.log('❌ Run failed:', run.status);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
    }
}

simpleTest();
