import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

// Get the last successful run
const runs = await client.actor('apify/rag-web-browser').lastRun();

if (runs && runs.defaultDatasetId) {
    const dataset = await client.dataset(runs.defaultDatasetId).listItems();
    
    console.log('\n📊 Weather Query Results:');
    console.log('Number of items:', dataset.items.length);
    console.log('\n📝 Sample data structure:');
    console.log(JSON.stringify(dataset.items[0], null, 2).slice(0, 1000));
}
