import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface MCPServerConfig {
  command: string;
  args: string[];
}

export interface MCPClientConfig {
  mcpServers: Record<string, MCPServerConfig>;
}

/**
 * MCP Client Service
 * Manages connections to MCP servers and handles protocol communication
 */
export class MCPClientService {
  private clients: Map<string, Client> = new Map();
  private config: MCPClientConfig;

  constructor(config: MCPClientConfig) {
    this.config = config;
  }

  /**
   * Initialize connection to an MCP server
   */
  async connectToServer(serverName: string): Promise<Client> {
    if (this.clients.has(serverName)) {
      return this.clients.get(serverName)!;
    }

    const serverConfig = this.config.mcpServers[serverName];
    if (!serverConfig) {
      throw new Error(`Server ${serverName} not found in configuration`);
    }

    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args,
    });

    const client = new Client(
      {
        name: "xmesh",
        version: "1.0.0",
      },
      {
        capabilities: {
          roots: {
            listChanged: true,
          },
          sampling: {},
        },
      }
    );

    await client.connect(transport);
    this.clients.set(serverName, client);

    return client;
  }

  /**
   * List available tools from a server
   */
  async listTools(serverName: string) {
    try {
      const client = await this.connectToServer(serverName);
      const response = await client.listTools();
      return response.tools;
    } catch (error: any) {
      console.error(`Error listing tools for ${serverName}:`, error);
      throw new Error(`Failed to list tools: ${error.message}`);
    }
  }

  /**
   * Call a tool on a server
   */
  async callTool(serverName: string, toolName: string, args: Record<string, unknown>) {
    try {
      const client = await this.connectToServer(serverName);
      const response = await client.callTool({
        name: toolName,
        arguments: args,
      });
      return response;
    } catch (error: any) {
      console.error(`Error calling tool ${toolName} on ${serverName}:`, error);
      throw new Error(`Failed to call tool: ${error.message}`);
    }
  }

  /**
   * List available resources from a server
   */
  async listResources(serverName: string) {
    const client = await this.connectToServer(serverName);
    const response = await client.listResources();
    return response.resources;
  }

  /**
   * Read a resource from a server
   */
  async readResource(serverName: string, uri: string) {
    const client = await this.connectToServer(serverName);
    const response = await client.readResource({ uri });
    return response;
  }

  /**
   * Get server capabilities
   */
  async getServerInfo(serverName: string) {
    try {
      const client = await this.connectToServer(serverName);
      // Return basic info about the server
      const tools = await this.listTools(serverName);
      const resources = await this.listResources(serverName);
      
      return {
        name: serverName,
        tools: tools.map(t => ({
          name: t.name,
          description: t.description,
        })),
        resources: resources.map(r => ({
          uri: r.uri,
          name: r.name,
          description: r.description,
          mimeType: r.mimeType,
        })),
      };
    } catch (error: any) {
      // Return partial info if connection fails
      return {
        name: serverName,
        tools: [],
        resources: [],
        error: error.message || "Failed to connect to server",
      };
    }
  }

  /**
   * Disconnect from a server
   */
  async disconnect(serverName: string) {
    const client = this.clients.get(serverName);
    if (client) {
      await client.close();
      this.clients.delete(serverName);
    }
  }

  /**
   * Disconnect from all servers
   */
  async disconnectAll() {
    const disconnectPromises = Array.from(this.clients.keys()).map(
      (serverName) => this.disconnect(serverName)
    );
    await Promise.all(disconnectPromises);
  }
}

// Default configuration for MCP servers
export const defaultMCPConfig: MCPClientConfig = {
  mcpServers: {},
};

