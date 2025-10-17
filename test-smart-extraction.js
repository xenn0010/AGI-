// Test the smart actor with different sites
import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

const ACTOR_ID = process.env.APIFY_ACTOR_ID;

console.log('🧪 Testing Smart Data Extraction\n');
console.log(`Using actor: ${ACTOR_ID}\n`);

async function testExtraction(url, description) {
    console.log(`${'='.repeat(60)}`);
    console.log(`Testing: ${description}`);
    console.log(`URL: ${url}`);
    console.log(`${'='.repeat(60)}\n`);

    try {
        console.log('🚀 Starting actor...');

        const run = await client.actor(ACTOR_ID).call({
            url,
            task: 'extract'
        }, {
            waitSecs: 90
        });

        console.log(`Status: ${run.status}`);

        if (run.status === 'SUCCEEDED') {
            const dataset = await client.dataset(run.defaultDatasetId).listItems();

            if (dataset.items.length > 0) {
                const data = dataset.items[0];
                console.log('\n✅ Extracted Data:\n');
                console.log(JSON.stringify(data.data, null, 2));
            } else {
                console.log('⚠️  No data extracted');
            }
        } else {
            console.log(`❌ Run failed: ${run.status}`);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);
    }

    console.log('\n');
}

async function runTests() {
    // Test 1: Reddit
    await testExtraction(
        'https://www.reddit.com/r/all',
        'Reddit Trending Posts'
    );

    // Test 2: Hacker News
    await testExtraction(
        'https://news.ycombinator.com',
        'Hacker News Top Stories'
    );

    // Test 3: GitHub Trending
    await testExtraction(
        'https://github.com/trending',
        'GitHub Trending Repos'
    );

    console.log('✅ All tests completed!');
}

runTests();
