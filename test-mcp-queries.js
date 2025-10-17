import WebSocket from 'ws';

const ws = new WebSocket('ws://localhost:3000');

ws.on('open', () => {
    console.log('✅ Connected to server\n');

    // Test 1: Weather in San Francisco
    console.log('📤 Sending query: Weather in San Francisco');
    ws.send(JSON.stringify({
        type: 'voice_command',
        command: 'What is the weather in San Francisco?'
    }));

    // Test 2: Amazon coats catalog (after 10 seconds)
    setTimeout(() => {
        console.log('\n📤 Sending query: Amazon new catalog of coats');
        ws.send(JSON.stringify({
            type: 'voice_command',
            command: 'Does Amazon have a new catalog of coats?'
        }));

        // Close after 30 more seconds
        setTimeout(() => {
            console.log('\n✅ Tests complete, closing connection');
            ws.close();
            process.exit(0);
        }, 30000);
    }, 10000);
});

ws.on('message', (data) => {
    const message = JSON.parse(data);
    console.log(`📨 Received [${message.type}]:`,
        message.narration || message.message || message.text || JSON.stringify(message).slice(0, 200)
    );
});

ws.on('error', (error) => {
    console.error('❌ WebSocket error:', error.message);
});

ws.on('close', () => {
    console.log('🔌 Disconnected from server');
});
