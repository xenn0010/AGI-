# Voice Browser with Apify MCP Integration

An AI-powered voice-controlled browser that uses the official Apify Model Context Protocol (MCP) to execute web scraping and data extraction tasks through natural language commands.

## Features

- 🎤 **Voice Recognition**: Speak your commands naturally
- 🤖 **Official Apify MCP**: Connected to 7 Apify MCP tools including RAG Web Browser
- 🔊 **Voice Responses**: Agent speaks back results using Web Speech API
- 📊 **Structured Results**: Beautiful, easy-to-read display of scraped data
- 🎨 **Animated Orb**: Visual feedback for system states
- ⚡ **Real-time**: WebSocket connection for instant updates

## Setup

### Prerequisites
- Node.js 18+
- Apify API token

### Installation

1. Install backend dependencies:
   \`\`\`bash
   npm install
   \`\`\`

2. Install frontend dependencies:
   \`\`\`bash
   cd frontend
   npm install
   \`\`\`

3. Create \`.env\` file:
   \`\`\`
   APIFY_API_TOKEN=your_token_here
   PORT=3000
   \`\`\`

### Running

1. Start backend:
   \`\`\`bash
   node server-mcp.js
   \`\`\`

2. Start frontend:
   \`\`\`bash
   cd frontend
   npm run dev
   \`\`\`

3. Open \`http://localhost:5174\`

## Usage

Click the orb and speak commands like:
- "What's the weather in San Francisco?"
- "What's trending on TikTok?"
- "Does Amazon have a new catalog of coats?"

## Tech Stack

- **Backend**: Node.js, Express, WebSocket, Apify MCP SDK
- **Frontend**: TypeScript, Vite, Lottie, Web Speech API
- **MCP**: Official \`@apify/actors-mcp-server@latest\`
