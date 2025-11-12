# xMesh

**Pay, prove, and verify — through one unified mesh.**

xMesh is a Next.js application that provides a unified platform for payments, proof generation, and verification through the Reclaim Protocol. Built with OpenAI integration for natural language understanding and seamless user interactions.

## Features

- 🤖 **OpenAI Integration**: Powered by OpenAI's GPT models for natural language understanding
- 🔐 **Reclaim Protocol**: Connect to Reclaim Protocol for proof generation and verification
- 🛠️ **Tool Discovery**: Browse and explore available verification providers
- 💬 **Interactive Chat**: Chat interface for interacting with verification services through OpenAI
- 🎨 **Modern UI**: Clean, responsive interface with dark mode support
- 📝 **Markdown Rendering**: Beautiful markdown rendering for rich content display

## Prerequisites

- Node.js 18+ installed
- OpenAI API key ([Get one here](https://platform.openai.com/api-keys))
- npm or yarn package manager

## Installation

1. **Clone or navigate to the project directory:**
   ```bash
   cd xmesh
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Set up environment variables:**
   Create a `.env.local` file in the root directory:
   ```bash
   cp .env.example .env.local
   ```
   
   Edit `.env.local` and add your OpenAI API key:
   ```
   OPENAI_API_KEY=your_openai_api_key_here
   ```

## Running the Application

1. **Start the development server:**
   ```bash
   npm run dev
   ```

2. **Open your browser:**
   Navigate to [http://localhost:3000](http://localhost:3000)

3. **Start using xMesh:**
   - The application will automatically connect to the Reclaim Protocol MCP server
   - View available tools in the right sidebar
   - Start chatting to interact with verification providers through OpenAI

## Usage Examples

Try these example queries:

- "Get GitHub username provider"
- "List all providers"
- "Find Gmail account provider"
- "Show me verification providers"

## Project Structure

```
xmesh/
├── app/
│   ├── api/
│   │   ├── chat/          # Chat API endpoint with OpenAI integration
│   │   ├── mcp/           # MCP server communication endpoints
│   │   └── server/        # Reclaim Protocol MCP server
│   ├── page.tsx           # Main application page
│   └── layout.tsx         # Root layout
├── components/
│   ├── MCPChat.tsx        # Chat interface component
│   └── ToolsPanel.tsx     # Tools browser component
├── lib/
│   ├── mcp-client.ts      # MCP client service
│   └── openai-client.ts   # OpenAI integration service
└── mcp.config.json        # MCP server configuration
```

## API Endpoints

### GET `/api/mcp`
Get MCP server information, tools, or resources.

**Query Parameters:**
- `server` (optional): Server name (default: "reclaim-protocol")
- `action` (optional): Action to perform ("info", "tools", "resources")

**Example:**
```bash
GET /api/mcp?action=tools&server=reclaim-protocol
```

### POST `/api/mcp`
Execute MCP operations (call tools, read resources).

**Body:**
```json
{
  "action": "call-tool",
  "server": "reclaim-protocol",
  "tool": "get_github_provider",
  "arguments": {}
}
```

### POST `/api/chat`
Chat with OpenAI using MCP tools.

**Body:**
```json
{
  "message": "Get GitHub username provider",
  "server": "reclaim-protocol",
  "model": "gpt-4o"
}
```

### POST `/api/chat/stream`
Stream chat responses with OpenAI using MCP tools.

**Body:**
```json
{
  "message": "List all providers",
  "server": "reclaim-protocol",
  "model": "gpt-4o",
  "conversationHistory": []
}
```

## Technologies Used

- **Next.js 16**: React framework for production
- **TypeScript**: Type-safe JavaScript
- **Model Context Protocol SDK**: Official MCP SDK for client implementation
- **OpenAI SDK**: OpenAI API integration
- **Tailwind CSS**: Utility-first CSS framework
- **React Markdown**: Markdown rendering for rich content

## Resources

- [Model Context Protocol Documentation](https://modelcontextprotocol.io/docs/learn/client-concepts)
- [OpenAI MCP Guide](https://platform.openai.com/docs/guides/tools-connectors-mcp)
- [Reclaim Protocol Documentation](https://docs.reclaimprotocol.org/)

## Development

### Building for Production

```bash
npm run build
npm start
```

### Linting

```bash
npm run lint
```

## License

This project is open source and available under the MIT License.
