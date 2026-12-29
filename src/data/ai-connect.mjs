// How to connect each AI app to Digivated. The connect page, the help that AI apps read and the Markdown guide all come
// from here. Steps are Markdown: **the words on a button**, `something to type` and [a link](https://…).
export const MCP_URL = 'https://digivated.com/mcp';
/** The same server for apps that only look for a sign-in while they connect. See server/mcp/http.mjs. */
export const LOGIN_URL = MCP_URL + '?login';
export const KEYS_URL = 'https://digivated.com/dashboard#ai-apps';
/** The server and three skills in one. scripts/build-plugins.mjs writes it into plugins/digivated. */
export const pluginCommands = {
  claude: 'claude plugin marketplace add techwrkn/Digivated\nclaude plugin install digivated@digivated',
  codex: 'codex plugin marketplace add techwrkn/Digivated\ncodex plugin add digivated@digivated',
};

const lines = value => JSON.stringify(value, null, 2);
const packed = value => btoa(JSON.stringify(value));
const one = JSON.stringify;
const servers = (address, more = {}) => lines({ mcpServers: { digivated: { ...more, url: address } } });

/**
 * id, name, mark (src/lib/ai-marks.mjs) and where the app runs. `address` is what to paste, `command` what to run and
 * `code` what to add to a file, folded away unless it is the main way. `go` is a link that opens the app: with `paste` the
 * address is copied on the way.
 */
export const connectApps = [
  {
    id: 'claude', name: 'Claude', mark: 'claude', where: 'Web, desktop and phone', address: MCP_URL,
    go: { label: 'Add to Claude', href: 'https://claude.ai/customize/connectors?' + new URLSearchParams({ modal: 'add-custom-connector', connectorName: 'Digivated', connectorUrl: MCP_URL }) },
    steps: [
      'Press **Add to Claude**. The name and the address are already filled in.',
      'Claude asks you to check the address. It should be `https://digivated.com/mcp`. Then add it.',
      'Start a chat and ask about Digivated. It also works in Claude’s desktop and phone apps.',
    ],
    note: 'Claude’s free plan has room for one connector of your own. To add it by hand, open [Connectors](https://claude.ai/customize/connectors), press **Add** and choose **Add custom connector**.',
  },
  {
    id: 'chatgpt', name: 'ChatGPT', mark: 'chatgpt', where: 'Web, then every device', address: MCP_URL,
    go: { label: 'Copy address and open ChatGPT', href: 'https://chatgpt.com/plugins', paste: true },
    steps: [
      'Open [Plugins](https://chatgpt.com/plugins) in ChatGPT, press the plus button and choose **Add custom MCP server**.',
      'Name it Digivated, paste the address as the **Server URL** and choose **OAuth**.',
      'Tick **I understand and want to continue**, press **Create as a plugin** and sign in to Digivated.',
    ],
  },
  {
    id: 'gemini', name: 'Gemini', mark: 'gemini', where: 'Web, then your phone', address: LOGIN_URL,
    go: { label: 'Copy address and open Gemini', href: 'https://gemini.google.com/apps', paste: true },
    steps: [
      'Open [Connected Apps](https://gemini.google.com/apps) in Gemini, find **Custom apps** and paste the address there.',
      'Press **Next** and follow the screens to sign in to Digivated.',
      'It then works in the Gemini phone app too.',
    ],
    note: 'Google offers this in English to people in the US who are 18 or over and use a personal Google Account with History on.',
  },
  {
    id: 'claude-code', name: 'Claude Code', mark: 'claude-code', where: 'Terminal, desktop and editors', address: MCP_URL,
    command: `claude mcp add --scope user --transport http digivated ${MCP_URL}`,
    steps: [
      'Run the command in your terminal. It adds Digivated to every project.',
      'Start Claude Code and ask about Digivated.',
      'To use your own account, run `claude mcp login digivated`, or type `/mcp` in Claude Code and choose **digivated**.',
    ],
    more: 'Add it as a plugin with three skills', code: [{ title: 'Run these instead of the command above', lang: 'bash', text: pluginCommands.claude, plugin: true }],
  },
  {
    id: 'codex', name: 'Codex', mark: 'codex', where: 'App, terminal and editors', address: MCP_URL,
    command: `codex mcp add digivated --url ${MCP_URL}`,
    steps: [
      'Run the command in your terminal. The Codex app and editor extension use the same settings.',
      'Codex opens the Digivated sign-in straight away. You can skip it and run `codex mcp login digivated` later.',
      'Start Codex and ask about Digivated.',
    ],
    more: 'Other ways to add it', code: [
      { title: 'Run these instead to add it as a plugin with three skills', lang: 'bash', text: pluginCommands.codex, plugin: true },
      { title: 'Or add this to ~/.codex/config.toml', lang: 'toml', text: `[mcp_servers.digivated]\nurl = "${MCP_URL}"` },
    ],
  },
  {
    id: 'cursor', name: 'Cursor', mark: 'cursor', where: 'Editor', address: LOGIN_URL,
    go: { label: 'Add to Cursor', href: `cursor://anysphere.cursor-deeplink/mcp/install?name=digivated&config=${encodeURIComponent(packed({ url: LOGIN_URL }))}` },
    steps: [
      'Press **Add to Cursor**. The editor opens and shows what it is about to add.',
      'Install it, then sign in to Digivated when Cursor asks.',
      'Ask about Digivated in the chat.',
    ],
    code: [{ title: 'Add this to ~/.cursor/mcp.json', lang: 'json', text: servers(LOGIN_URL) }],
  },
  {
    id: 'vscode', name: 'VS Code', mark: 'vscode', where: 'GitHub Copilot Chat', address: MCP_URL,
    go: { label: 'Add to VS Code', href: 'vscode:mcp/install?' + encodeURIComponent(one({ name: 'digivated', type: 'http', url: MCP_URL })) },
    steps: [
      'Press **Add to VS Code**. The editor opens and shows what it is about to add.',
      'Install it, then ask about Digivated in Copilot Chat.',
      'The first time you use your own account, VS Code opens the sign-in for you.',
    ],
    code: [
      { title: 'Run this in your terminal', lang: 'bash', text: `code --add-mcp '${one({ name: 'digivated', type: 'http', url: MCP_URL })}'` },
      { title: 'Add this to .vscode/mcp.json', lang: 'json', text: lines({ servers: { digivated: { type: 'http', url: MCP_URL } } }) },
    ],
  },
  {
    id: 'windsurf', name: 'Windsurf', mark: 'windsurf', where: 'Editor', address: LOGIN_URL,
    steps: [
      'In Cascade, open the MCP menu and choose **Open MCP config file**.',
      'Paste the lines, save the file and press refresh in the same menu.',
      'Sign in to Digivated when Windsurf asks.',
    ],
    code: [{ title: 'mcp_config.json', lang: 'json', text: lines({ mcpServers: { digivated: { serverUrl: LOGIN_URL } } }), main: true }],
  },
  {
    id: 'perplexity', name: 'Perplexity', mark: 'perplexity', where: 'Web', address: LOGIN_URL,
    go: { label: 'Copy address and open Perplexity', href: 'https://www.perplexity.ai/computer/plugins', paste: true },
    steps: [
      'Open [Plugins](https://www.perplexity.ai/computer/plugins) in Perplexity, press **Add custom**, then **Add MCP connector**, and choose **Remote**.',
      'Name it Digivated and paste the address as the **MCP server URL**.',
      'Tick the box, press **Add as plugin**, then **Connect** to sign in to Digivated.',
    ],
  },
  {
    id: 'grok', name: 'Grok', mark: 'grok', where: 'Web', address: LOGIN_URL,
    go: { label: 'Copy address and open Grok', href: 'https://grok.com/connectors', paste: true },
    steps: [
      'Open [Connectors](https://grok.com/connectors) in Grok, press **New Connector** and choose **Custom**.',
      'Paste the address and sign in to Digivated.',
      'Ask about Digivated in a new chat.',
    ],
    note: 'On Business and Enterprise plans, an admin adds it first.',
  },
  {
    id: 'mistral', name: 'Mistral', mark: 'mistral', where: 'Vibe and Le Chat', address: LOGIN_URL,
    steps: [
      'Open **Connectors**, press **Add Connector** and choose **Custom MCP Connector**.',
      'Name it Digivated and paste the address as the **Server URL**.',
      'Press **Connect** and sign in to Digivated.',
    ],
  },
  {
    id: 'lovable', name: 'Lovable', mark: 'lovable', where: 'Web', address: LOGIN_URL,
    go: { label: 'Copy address and open Lovable', href: 'https://lovable.dev/dashboard?connectors', paste: true },
    steps: [
      'Open [Connectors](https://lovable.dev/dashboard?connectors) in Lovable, press **Add custom** and choose **MCP server**.',
      'Name it Digivated and paste the address as the **Server URL**. Leave the sign-in on OAuth.',
      'Press **Add & authorize** and sign in to Digivated.',
    ],
  },
  {
    id: 'replit', name: 'Replit', mark: 'replit', where: 'Replit Agent', address: LOGIN_URL,
    go: { label: 'Add to Replit', href: 'https://replit.com/integrations?mcp=' + encodeURIComponent(packed({ displayName: 'Digivated', baseUrl: LOGIN_URL })) },
    steps: [
      'Press **Add to Replit**. The name and the address are already filled in.',
      'Press **Test & save** and sign in to Digivated.',
      'Ask Replit Agent about Digivated.',
    ],
  },
  {
    id: 'v0', name: 'v0', mark: 'v0', where: 'Web', address: LOGIN_URL,
    steps: [
      'In the prompt box, open the **+** menu and choose **MCPs**.',
      'Add a server of your own, name it Digivated and paste the address.',
      'Choose **OAuth** and sign in to Digivated.',
    ],
  },
  {
    id: 'zed', name: 'Zed', mark: 'zed', where: 'Editor', address: LOGIN_URL,
    steps: [
      'Open **Settings**, then **AI** and **MCP Servers**.',
      'Press **Add Server**, choose **Add Remote Server** and paste the address.',
      'Zed opens the Digivated sign-in for you.',
    ],
    code: [{ title: 'Add this to settings.json', lang: 'json', text: lines({ context_servers: { digivated: { url: LOGIN_URL } } }) }],
  },
  {
    id: 'gemini-cli', name: 'Gemini CLI', mark: 'gemini-cli', where: 'Terminal', address: MCP_URL,
    command: `gemini mcp add --transport http digivated ${MCP_URL}`,
    steps: [
      'Run the command in your terminal.',
      'Start Gemini CLI and ask about Digivated.',
      'To use your own account, type `/mcp auth digivated`.',
    ],
  },
  {
    id: 'copilot-cli', name: 'Copilot CLI', mark: 'copilot', where: 'Terminal', address: MCP_URL,
    command: `copilot mcp add --transport http digivated ${MCP_URL}`,
    steps: [
      'Run the command in your terminal.',
      'Start Copilot CLI and ask about Digivated.',
      'To use your own account, type `/mcp auth digivated`.',
    ],
  },
  {
    id: 'opencode', name: 'opencode', mark: 'opencode', where: 'Terminal', address: LOGIN_URL,
    command: `opencode mcp add digivated --url "${LOGIN_URL}"`,
    steps: [
      'Run the command in your terminal.',
      'Run `opencode mcp auth digivated` and sign in to Digivated.',
      'Start opencode and ask about Digivated.',
    ],
  },
  {
    id: 'goose', name: 'goose', mark: 'goose', where: 'Desktop and terminal', address: LOGIN_URL,
    go: { label: 'Add to goose', href: 'goose://extension?' + [['url', LOGIN_URL], ['type', 'streamable_http'], ['id', 'digivated'], ['name', 'Digivated'], ['description', 'Launch and grow indie products']].map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&') },
    steps: [
      'Press **Add to goose** and confirm in the app.',
      'Sign in to Digivated when goose asks.',
      'In the terminal, run `goose configure`, choose **Remote Extension (Streamable HTTP)** and paste the address.',
    ],
  },
  {
    id: 'cline', name: 'Cline', mark: 'cline', where: 'Editor extension', address: LOGIN_URL,
    steps: [
      'Press the **MCP Servers** icon and open the **Remote Servers** tab.',
      'Name it digivated, paste the address and choose **Streamable HTTP**.',
      'Press **Add Server** and sign in to Digivated.',
    ],
    code: [{ title: 'Add this to cline_mcp_settings.json', lang: 'json', text: servers(LOGIN_URL, { type: 'streamableHttp' }) }],
  },
  {
    id: 'kiro', name: 'Kiro', mark: 'kiro', where: 'Editor', address: LOGIN_URL,
    go: { label: 'Add to Kiro', href: `https://kiro.dev/launch/mcp/add?name=digivated&config=${encodeURIComponent(one({ url: LOGIN_URL }))}` },
    steps: [
      'Press **Add to Kiro**. The editor opens with everything filled in.',
      'Confirm, then sign in to Digivated when Kiro asks.',
      'Ask about Digivated in the chat.',
    ],
    code: [{ title: 'Add this to mcp.json', lang: 'json', text: servers(LOGIN_URL) }],
  },
  {
    id: 'warp', name: 'Warp', mark: 'warp', where: 'Terminal', address: LOGIN_URL,
    steps: [
      'Open **Settings**, then **Agents** and **MCP servers**, and press **Add**.',
      'Paste the lines and save.',
      'Warp opens the Digivated sign-in in your browser.',
    ],
    code: [{ title: 'Paste this', lang: 'json', text: servers(LOGIN_URL), main: true }],
  },
  {
    id: 'raycast', name: 'Raycast', mark: 'raycast', where: 'Mac, Windows and iPhone', address: MCP_URL,
    steps: [
      'Run the **Install MCP Server** command in Raycast.',
      'Name it Digivated, choose **HTTP**, paste the address and set **OAuth Type** to **Dynamic**.',
      'Press **Install MCP Server**. To use your own account, press **Sign In**.',
    ],
    note: 'Raycast offers MCP servers with Raycast Pro.',
  },
  {
    id: 'other', name: 'Any other app', mark: 'mcp', where: 'Every app that takes a remote MCP server', address: MCP_URL,
    steps: [
      'Look for **MCP servers**, **connectors** or **extensions** in the app’s settings and add a remote server. The type is Streamable HTTP.',
      'Paste the address. If the app asks how to sign in, choose **OAuth**. There is nothing to register first.',
      `If the app never opens a sign-in, use \`${LOGIN_URL}\`. If it cannot sign in at all, make a key in [your dashboard](${KEYS_URL}) and add it as a header.`,
    ],
    more: 'Connect with a key', code: [{ title: 'Add this to the app’s MCP settings', lang: 'json', text: lines({ mcpServers: { digivated: { url: MCP_URL, headers: { Authorization: 'Bearer YOUR_KEY' } } } }) }],
    note: 'This is also the way for Bolt, JetBrains AI Assistant, LM Studio and others.',
  },
];

/** The one thing to press for an app: a link that opens it, or what to copy. */
export const mainAction = app => app.go ? { label: app.go.label, href: app.go.href, copy: app.go.paste ? app.address : '' }
  : app.command ? { label: 'Copy command', copy: app.command }
    : app.code?.[0].main ? { label: 'Copy these lines', copy: app.code[0].text } : { label: 'Copy address', copy: app.address };

/** The steps for one app as Markdown, for the help and the guide. */
export const connectText = app => [
  ...app.steps.map((step, index) => `${index + 1}. ${step}`),
  '', `Address: \`${app.address}\``,
  ...(app.command ? ['', '```bash', app.command, '```'] : []),
  ...(app.go && !app.go.paste ? ['', `${app.go.label}: ${app.go.href}`] : []),
  ...(app.code || []).flatMap(({ title, lang, text }) => ['', title + ':', '', '```' + lang, text, '```']),
  ...(app.note ? ['', app.note] : []),
].join('\n');
