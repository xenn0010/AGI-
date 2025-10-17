import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({ token: process.env.APIFY_API_TOKEN });

console.log('🧪 Debug Test - See what Apify returns\n');

async function debugTest() {
    try {
        console.log('🚀 Visiting example.com (simple test)...\n');

        const run = await client.actor('apify/web-scraper').call({
            startUrls: [{ url: 'https://example.com' }],
            pageFunction: `async function pageFunction(context) {
                return {
                    url: context.request.url,
                    title: await context.page.title(),
                    text: await context.page.evaluate(() => document.body.innerText)
                };
            }`
        }, {
            waitSecs: 60
        });

        console.log('Status:', run.status);

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            console.log('\n📦 RAW DATASET:');
            console.log(JSON.stringify(dataset, null, 2));

            console.log('\n✅ APIFY WORKS!');
            console.log('Browser visited example.com and extracted:');
            if (dataset.items[0]) {
                console.log('- Title:', dataset.items[0].title);
                console.log('- URL:', dataset.items[0].url);
                console.log('- Text:', dataset.items[0].text?.substring(0, 100));
            }
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
        console.error(error);
    }
}

debugTest();
