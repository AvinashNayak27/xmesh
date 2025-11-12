# xMesh Quick Start Guide

## Setup Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create environment file:**
   ```bash
   cp .env.example .env.local
   ```

3. **Add your OpenAI API key to `.env.local`:**
   ```
   OPENAI_API_KEY=sk-your-key-here
   ```

4. **Start the development server:**
   ```bash
   npm run dev
   ```

5. **Open your browser:**
   Navigate to [http://localhost:3000](http://localhost:3000)

## First Use

1. The app will automatically connect to the Reclaim Protocol MCP server
2. Check the right sidebar to see available tools
3. Start chatting! Try: "Get GitHub username provider" or "List all providers"

## Troubleshooting

### MCP Server Connection Issues

If you see connection errors:
- Ensure your internet connection is working (server connects via HTTPS)
- The first connection may take a few seconds to establish
- Check the browser console for detailed error messages

### OpenAI API Errors

If you see API errors:
- Verify your `OPENAI_API_KEY` is set correctly in `.env.local`
- Check that your OpenAI account has available credits
- Ensure the API key has proper permissions

## Architecture

```
User Browser
    ↓
Next.js Frontend (React Components)
    ↓
Next.js API Routes (/api/chat, /api/mcp, /api/server)
    ↓
Reclaim Protocol MCP Server (HTTP-based)
    ↓
OpenAI API (for natural language processing)
```

## Configuration

The Reclaim Protocol MCP server is configured in `app/api/server/route.ts` and provides:

- `list_providers`: List all verified providers from Reclaim Protocol
- `get_provider_by_name`: Get provider information by name
- `get_github_provider`: Get the GitHub username provider ID

## Features

- **Markdown Rendering**: All responses are rendered with beautiful markdown formatting
- **Streaming Responses**: Real-time streaming of AI responses
- **Tool Discovery**: Browse available verification providers
- **Dark Mode**: Full dark mode support
