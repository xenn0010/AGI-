// Create a simple actor on Apify for testing
import { ApifyClient } from 'apify-client';
import dotenv from 'dotenv';

dotenv.config();

const client = new ApifyClient({
    token: process.env.APIFY_API_TOKEN,
});

console.log('🚀 Creating simple voice browser actor...\n');

async function createActor() {
    try {
        // Simple actor code that launches browser and takes screenshot
        const actorSourceCode = `
import { Actor } from 'apify';
import { PuppeteerCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput();
const { url = 'https://example.com', task = 'navigate' } = input;

console.log('🌐 Voice Browser Actor starting...');
console.log('Task:', task);
console.log('URL:', url);

const results = {
    task,
    url,
    timestamp: new Date().toISOString(),
    status: 'started'
};

const crawler = new PuppeteerCrawler({
    async requestHandler({ page, request }) {
        console.log('📄 Processing:', request.url);

        // Take screenshot
        const screenshot = await page.screenshot({ encoding: 'base64' });

        // Get page title
        const title = await page.title();

        // Get page content
        const content = await page.evaluate(() => document.body.innerText);

        results.title = title;
        results.screenshot = screenshot.substring(0, 100) + '...'; // Truncate for demo
        results.contentLength = content.length;
        results.status = 'completed';

        await Actor.pushData(results);

        console.log('✅ Task completed');
    },

    maxRequestsPerCrawl: 1,
});

await crawler.run([url]);

await Actor.setValue('OUTPUT', results);
await Actor.exit();
`;

        // Create actor
        console.log('Creating actor on Apify...');

        const actor = await client.actors().create({
            name: 'voice-browser-test',
            title: 'Voice Browser Test Actor',
            description: 'Simple actor for testing voice-controlled browser',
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
                        content: JSON.stringify({
                            name: 'voice-browser-test',
                            version: '1.0.0',
                            type: 'module',
                            dependencies: {
                                'apify': '^3.1.0',
                                'crawlee': '^3.5.0'
                            }
                        }, null, 2)
                    },
                    {
                        name: 'INPUT_SCHEMA.json',
                        format: 'TEXT',
                        content: JSON.stringify({
                            title: 'Voice Browser Input',
                            type: 'object',
                            schemaVersion: 1,
                            properties: {
                                url: {
                                    title: 'URL',
                                    type: 'string',
                                    description: 'URL to visit',
                                    editor: 'textfield',
                                    example: 'https://example.com'
                                },
                                task: {
                                    title: 'Task',
                                    type: 'string',
                                    description: 'Task to perform',
                                    editor: 'textfield',
                                    example: 'navigate'
                                }
                            }
                        }, null, 2)
                    }
                ],
                buildTag: 'latest'
            }]
        });

        console.log('✅ Actor created!');
        console.log(`   ID: ${actor.id}`);
        console.log(`   Name: ${actor.name}`);
        console.log(`   URL: https://console.apify.com/actors/${actor.id}`);

        // Build the actor
        console.log('\n📦 Building actor...');
        const build = await client.actor(actor.id).build('0.1');
        console.log('   Build started:', build.id);

        // Wait for build to complete
        console.log('   Waiting for build to complete (this may take 1-2 minutes)...');
        let buildInfo = await client.build(build.id).waitForFinish();

        if (buildInfo.status === 'SUCCEEDED') {
            console.log('✅ Build successful!');

            // Test run the actor
            console.log('\n🧪 Testing actor with example.com...');
            const run = await client.actor(actor.id).call({
                url: 'https://example.com',
                task: 'navigate'
            });

            console.log('✅ Test run completed!');
            console.log(`   Run ID: ${run.id}`);
            console.log(`   Status: ${run.status}`);

            // Update .env with actor ID
            console.log(`\n📝 Add this to your .env file:`);
            console.log(`   APIFY_ACTOR_ID=${actor.id}`);

        } else {
            console.log('❌ Build failed:', buildInfo.status);
        }

    } catch (error) {
        console.error('❌ Error:', error.message);

        if (error.message.includes('already exists')) {
            console.log('\n💡 Actor might already exist. Checking...');
            const actors = await client.actors().list();
            const existing = actors.items.find(a => a.name === 'voice-browser-test');
            if (existing) {
                console.log(`   Found existing actor: ${existing.id}`);
                console.log(`   Add to .env: APIFY_ACTOR_ID=${existing.id}`);
            }
        }
    }
}

createActor();
