// Digivated's MCP server in your own agent, ready to paste. The developer home, its Markdown version and the AI docs share it.
// MODEL_ID stands for the model a person picks. The commented line is the one to add to act for an account.
import { MCP_URL } from './ai-connect.mjs';

const ASK = 'Which indie products are leading on Digivated today?';
export const agentCode = [
  {
    id: 'openai', name: 'OpenAI', title: 'Responses API', install: 'npm install openai',
    text: `import OpenAI from 'openai';

const openai = new OpenAI();
const response = await openai.responses.create({
  model: 'MODEL_ID',
  tools: [{
    type: 'mcp',
    server_label: 'digivated',
    server_url: '${MCP_URL}',
    require_approval: 'never',
    // authorization: process.env.DIGIVATED_KEY,
  }],
  input: '${ASK}',
});
console.log(response.output_text);`,
  },
  {
    id: 'claude', name: 'Claude', title: 'Messages API', install: 'npm install @anthropic-ai/sdk',
    text: `import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();
const message = await anthropic.beta.messages.create({
  model: 'MODEL_ID',
  max_tokens: 16000,
  betas: ['mcp-client-2025-11-20'],
  mcp_servers: [{
    type: 'url',
    name: 'digivated',
    url: '${MCP_URL}',
    // authorization_token: process.env.DIGIVATED_KEY,
  }],
  tools: [{ type: 'mcp_toolset', mcp_server_name: 'digivated' }],
  messages: [{ role: 'user', content: '${ASK}' }],
});
for (const block of message.content) if (block.type === 'text') console.log(block.text);`,
  },
  {
    id: 'ai-sdk', name: 'AI SDK', title: 'Any model, with Vercel’s AI SDK', install: 'npm install ai @ai-sdk/mcp',
    text: `import { createMCPClient } from '@ai-sdk/mcp';
import { generateText, isStepCount } from 'ai';

const digivated = await createMCPClient({
  transport: {
    type: 'http',
    url: '${MCP_URL}',
    // headers: { Authorization: \`Bearer \${process.env.DIGIVATED_KEY}\` },
  },
});
const { text } = await generateText({
  model: 'MODEL_ID',
  tools: await digivated.tools(),
  stopWhen: isStepCount(5),
  prompt: '${ASK}',
});
console.log(text);
await digivated.close();`,
  },
  {
    id: 'mcp', name: 'MCP client', title: 'No model, just the tools', install: 'npm install @modelcontextprotocol/client',
    text: `import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const digivated = new Client({ name: 'my-agent', version: '1.0.0' });
await digivated.connect(new StreamableHTTPClientTransport(new URL('${MCP_URL}'), {
  // requestInit: { headers: { Authorization: \`Bearer \${process.env.DIGIVATED_KEY}\` } },
}));

const { tools } = await digivated.listTools();
const board = await digivated.callTool({ name: 'get_leaderboard', arguments: { limit: 3 } });
console.log(tools.length, board.structuredContent);
await digivated.close();`,
  },
];
