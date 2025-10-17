import WebSocket from 'ws';

console.log('🧪 Testing Orchestrator - Get Actual Data\n');

const ws = new WebSocket('ws://localhost:3000');

ws.on('open', () => {
    console.log('✅ Connected\n');

    const command = "What's trending on TikTok today?";
    console.log(`🎤 Command: "${command}"\n`);

    ws.send(JSON.stringify({
        type: 'voice_command',
        command: command
    }));
});

ws.on('message', (data) => {
    const message = JSON.parse(data);

    switch(message.type) {
        case 'status':
            console.log(`⏳ ${message.message}`);
            break;

        case 'browser_complete':
            console.log(`\n✅ RESULTS:\n`);
            console.log(message.narration);

            if (message.results) {
                console.log('\n📊 RAW DATA:');
                console.log(JSON.stringify(message.results, null, 2).slice(0, 2000));
            }
            break;

        case 'speak':
            console.log(`\n🔊 Speaking: ${message.text}\n`);
            setTimeout(() => {
                ws.close();
                process.exit(0);
            }, 2000);
            break;

        case 'error':
            console.error(`❌ Error: ${message.message}`);
            ws.close();
            process.exit(1);
            break;
    }
});

ws.on('error', (error) => {
    console.error('❌ Connection error:', error.message);
});

ws.on('close', () => {
    console.log('\n👋 Done');
    setTimeout(() => process.exit(0), 500);
});

setTimeout(() => {
    console.log('\n⏰ Timeout');
    ws.close();
    process.exit(0);
}, 180000);
