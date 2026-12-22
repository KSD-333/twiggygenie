import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'

import type { DbClient } from '@/db'

import { registerTwiggyTools } from './register-tools'

export interface InProcessMcpSession {
  client: Client
  close: () => Promise<void>
}

export interface CreateInProcessMcpOptions {
  userId: string
  dbProvider?: () => DbClient
  nowProvider?: () => Date
}

/**
 * Connects a real @modelcontextprotocol/sdk Client directly to the Twiggy MCP
 * server via InMemoryTransport, executing the exact same JSON-RPC tool schemas,
 * guardrails, and services as external /mcp callers without serverless loopback issues.
 */
export async function createInProcessMcpSession(
  options: CreateInProcessMcpOptions
): Promise<InProcessMcpSession> {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  })

  registerTwiggyTools(server, {
    dbProvider: options.dbProvider,
    nowProvider: options.nowProvider,
    authenticatedUserId: options.userId,
  })

  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()

  const client = new Client({
    name: 'twiggy-genie-web-agent',
    version: '1.0.0',
  })

  await server.connect(serverTransport)
  await client.connect(clientTransport)

  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

export interface McpCallOutcome {
  isError: boolean
  payload: Record<string, unknown>
}

export async function callMcpTool(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<McpCallOutcome> {
  const result = await client.callTool({
    name,
    arguments: args,
  })

  const typed = result as {
    isError?: boolean
    structuredContent?: Record<string, unknown>
    content?: { type: string; text?: string }[]
  }

  if (typed.structuredContent && !typed.isError) {
    return {
      isError: false,
      payload: typed.structuredContent,
    }
  }

  const rawText = typed.content?.[0]?.text ?? '{}'
  try {
    return {
      isError: Boolean(typed.isError),
      payload: JSON.parse(rawText) as Record<string, unknown>,
    }
  } catch {
    return {
      isError: Boolean(typed.isError),
      payload: { raw: rawText },
    }
  }
}
