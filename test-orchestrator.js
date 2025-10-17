import WebSocket from 'ws';

console.log('🧪 Testing AI Orchestrator with Voice Command\n');

const ws = new WebSocket('ws://localhost:3000');

ws.on('open', () => {
    console.log('✅ Connected to orchestrator\n');

    // Simulate voice command
    const command = "What's trending on TikTok today?";
    console.log(`🎤 Sending voice command: "${command}"\n`);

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

        case 'browser_action':
            console.log(`🎯 ${message.narration}`);
            break;

        case 'browser_complete':
            console.log(`\n✅ Complete!`);
            console.log(`📝 Response: ${message.narration}\n`);
            break;

        case 'speak':
            console.log(`🔊 Speaking: ${message.text}\n`);
            setTimeout(() => {
                ws.close();
                process.exit(0);
            }, 1000);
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
    process.exit(1);
});

ws.on('close', () => {
    console.log('👋 Connection closed');
});

// Timeout after 2 minutes
setTimeout(() => {
    console.log('\n⏰ Test timeout - closing');
    ws.close();
    process.exit(0);
}, 120000);
