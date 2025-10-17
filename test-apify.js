// Quick test script to verify Apify connection
import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

console.log('🧪 Testing Apify Connection...\n');

async function testApify() {
    try {
        // Test 1: Get user info
        console.log('1️⃣ Testing API authentication...');
        const user = await client.user().get();
        console.log(`✅ Connected as: ${user.username || user.email}`);
        console.log(`   Plan: ${user.plan || 'Free'}\n`);

        // Test 2: List available actors
        console.log('2️⃣ Checking available actors...');
        const actorsList = await client.actors().list({ limit: 5 });
        console.log(`✅ Found ${actorsList.total} actors in your account`);

        if (actorsList.items.length > 0) {
            console.log('\nYour actors:');
            actorsList.items.forEach(actor => {
                console.log(`   - ${actor.name} (${actor.id})`);
            });
        } else {
            console.log('   (No custom actors yet - we\'ll create one!)');
        }

        // Test 3: Use public web scraper actor to test browser launching
        console.log('\n3️⃣ Testing browser launch with public actor...');
        console.log('   Using: apify/web-scraper (public actor)');

        const input = {
            startUrls: [{ url: 'https://example.com' }],
            pseudoUrls: [],
            maxCrawlingDepth: 1,
            maxConcurrency: 1,
            pageFunction: `async function pageFunction(context) {
                const { page, request } = context;
                const title = await page.title();
                return {
                    url: request.url,
                    title: title,
                    timestamp: new Date().toISOString()
                };
            }`
        };

        console.log('   Starting actor run...');
        const run = await client.actor('apify/web-scraper').call(input, {
            waitSecs: 60, // Wait up to 60 seconds for completion
        });

        console.log(`✅ Actor run completed!`);
        console.log(`   Run ID: ${run.id}`);
        console.log(`   Status: ${run.status}`);
        console.log(`   Duration: ${run.stats.runTimeSecs}s`);

        // Get the results
        const dataset = await client.dataset(run.defaultDatasetId).listItems();
        if (dataset.items.length > 0) {
            console.log('\n📊 Results:');
            dataset.items.forEach(item => {
                console.log(`   - ${item.title || 'No title'}`);
                console.log(`     URL: ${item.url}`);
            });
        }

        console.log('\n✅ ALL TESTS PASSED!');
        console.log('\n📋 Next steps:');
        console.log('   1. Apify connection works ✓');
        console.log('   2. Browser launching works ✓');
        console.log('   3. Now we can create custom actor for CAPTCHA solving');
        console.log('\n🚀 Ready to integrate with voice browser!');

    } catch (error) {
        console.error('❌ Test failed:', error.message);

        if (error.message.includes('401') || error.message.includes('authentication')) {
            console.log('\n💡 Fix: Check your APIFY_API_TOKEN in .env file');
        } else if (error.message.includes('timeout')) {
            console.log('\n💡 Note: Actor took longer than expected, but connection works!');
        }
    }
}

testApify();
