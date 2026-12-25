# Discord-Jira Worker

A Cloudflare Worker that integrates Discord with Jira and a read-only Zoho MCP chatbot using OpenAI Responses.

## Merged Zoho chatbot

`/zoho ถาม:...` runs through the same Discord application and Worker as the existing Jira commands. Keep the current Interactions Endpoint URL pointing to `https://discord-jira-bot.thagoon-work.workers.dev/`. The Worker verifies Discord signatures, checks guild/channel and user/role allowlists, queues `ZohoChatJob`, and defers the response while OpenAI calls the approved Zoho MCP read tools. No bot token or Discord webhook URL is sent to OpenAI.

Use Node.js 22.9+ and the variable names in `.env.example`. This project keeps the legacy `APP_ID` and `BOT_TOKEN` names. Configure `DISCORD_GUILD_ID`, `ALLOWED_CHANNEL_IDS`, and at least one of `ALLOWED_USER_IDS` / `ALLOWED_ROLE_IDS` for `/zoho`. Configure `ALLOWED_GUILD_IDS` (falling back to `DISCORD_GUILD_ID`) to restrict `/getlicenselist` to approved Discord servers because its Excel attachment includes Product Keys. Other existing Jira and Zoho commands remain registered.

Set `OPENAI_API_KEY`, `OPENAI_MODEL`, `ZOHO_MCP_SERVER_URL`, and explicit read-only `ZOHO_MCP_ALLOWED_TOOLS` locally. MCP results have sensitive fields removed before inference. No scheduled Desk report is added in this chatbot-only merge.

### Security and rollout

- The Zoho CRM license notification endpoint is retired and returns 404. This release requires no Zoho webhook sender configuration. Retirement does not revoke any previously exposed Discord webhook URL.
- `.env` and `.dev.vars` are ignored. `npm run secrets:check` reports suspicious file/line locations without printing matched values. Pattern scans and `npm audit` do not establish whether historical credentials have been revoked or provide a complete security audit.

Review and test locally first:

```powershell
npm ci
npm run check
npm run smoke
npm run deploy:check
```

Run `npm run deploy` when the checks pass. Use `npm run register` only when the global command definitions need updating. Registration upserts the 10 known global commands individually and preserves other commands. Deployment reads chat settings from local `.env` / `.dev.vars`, passes secrets in a temporary file rather than command arguments, and deletes the file afterward. Existing remote Jira/Zoho/bot secrets, KV and D1 bindings are retained. Do not use bare `wrangler deploy`: its checked-in allowlist values are intentionally blank.

The Workflow configuration has no paid-plan CPU override. Dry-run and local tests do not prove live Free-plan CPU limits or the full Discord → OpenAI → Zoho path. After deployment, test `/help`, `/zoho`, and an authorized license export.

## Project Overview

**Purpose:** Provides a Discord bot interface for Jira operations.

**Technologies:** Cloudflare Workers, Discord Interactions API, Jira REST API (v3), Bun.

**Key Dependencies:** `discord-interactions`, `wrangler`.

**Architecture:**
- `src/index.js`: Worker entry point and Workflow export; `src/worker.js` handles existing Discord/Jira routes.
- `src/zoho/`: OpenAI + Zoho MCP chat, authorization, deferred Discord replies and Workflow.
- `register-command.js`: Script to register slash commands with the Discord API.
- `wrangler.toml`: Configuration for Cloudflare Worker and KV namespaces.

## Prerequisites

- Node.js or Bun
- Cloudflare account with Wrangler CLI installed
- Discord application with bot token
- Jira account with API access

## Installation

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd discord-jira-worker
   ```

2. Install dependencies:
   ```bash
   bun install
   # or npm install
   ```

3. Set up environment variables in Cloudflare Workers secrets or local `.env`:
   - `JIRA_EMAIL`: Your Jira account email
   - `JIRA_API_TOKEN`: Your Jira API token
   - `DISCORD_PUBLIC_KEY`: Discord application public key
   - `APP_ID`: Discord application ID
   - `BOT_TOKEN`: Discord bot token

## Available Commands

### Development
- `bun run dev` or `wrangler dev`: Start local development server
- `bun run register` or `bun register-command.js`: Register/update Discord slash commands
- `bun run log` or `wrangler tail`: View worker logs

### Deployment
- `npm run deploy`: Deploy using the local configuration and secret-safe helper described above

## Discord Slash Commands

The bot provides the following slash commands:

- `/create`: Create a Jira task with options for title, description, issue type, priority, assignee, sprint ID, and epic key
- `/sprint`: Display issues in the current active sprint
- `/mytasks`: List Jira tasks assigned to your linked account (requires `/linkjira` first)
- `/done`: Mark a specific Jira task as "Done" by providing the issue key
- `/linkjira`: Link your Discord account to your Jira email for personalized commands
- `/help`: Show bot help and command descriptions

## Auto Create Jira From Discord Thread (Webhook Mode)

This worker now supports a webhook endpoint for auto-creating Jira issues when a Discord thread is created.

- Endpoint: `POST /webhook/discord-thread`
- Header: `x-thread-webhook-secret: <THREAD_WEBHOOK_SECRET>`
- Required env secret: `THREAD_WEBHOOK_SECRET`
- Required payload fields: `threadId`, `threadName`

Example payload:

```json
{
  "threadId": "123456789012345678",
  "threadName": "Bug report: login error",
  "guildId": "111111111111111111",
  "guildName": "My Server",
  "channelId": "222222222222222222",
  "channelName": "support",
  "ownerId": "333333333333333333",
  "threadUrl": "https://discord.com/channels/111/222/123",
  "issuetype": "Task",
  "priority": "High",
  "assignee": "jira-user@email.com",
  "epicKey": "C4-10",
  "zohoTicket": "ZH-1001",
  "imageUrl": "https://cdn.discordapp.com/...",
  "addToActiveSprintWhenEmpty": true
}
```

Notes:
- The endpoint deduplicates by `threadId` (cache key `THREAD_TO_ISSUE_<threadId>`).
- If `title` is not sent, worker uses `[Thread] <threadName>`.
- If `description` is not sent, worker auto-builds description from thread metadata.

Starter listener script:
- File: `examples/thread-listener.js`
- Requires a separate Node process with `discord.js` that listens to `ThreadCreate` and posts to the worker webhook.

## Configuration

### Wrangler Configuration
The `wrangler.toml` file includes:
- Worker name: `discord-jira-bot`
- Main script: `src/index.js`
- KV namespaces for caching: `JIRA_CACHE` and `USER_MAP`
- Environment variables for Jira base URL and project key

### Jira Setup
- Base URL and project key are configured in `wrangler.toml`
- Supports Jira Cloud API v3
- Uses basic authentication with email and API token

### Discord Setup
- Requires a Discord application with bot permissions
- Slash commands are registered via the `register-command.js` script
- Handles Discord interactions securely with signature verification

## Usage Manual

1. **Setup Discord Bot:**
   - Create a Discord application at https://discord.com/developers/applications
   - Add bot to your server with appropriate permissions
   - Run `bun run register` to register slash commands

2. **Configure Jira:**
   - Ensure your Jira account has API access
   - Set up environment variables for Jira credentials
   - Configure project key in `wrangler.toml`

3. **Deploy:**
   - Run `bun run deploy` to deploy the worker
   - Set up the Discord interaction endpoint to point to your worker URL

4. **Using Commands:**
   - `/linkjira your-email@jira.com`: Link your Discord account to Jira
   - `/create`: Fill in the form to create new Jira issues
   - `/sprint`: View current sprint issues
   - `/mytasks`: See your assigned tasks
   - `/done ISSUE-123`: Mark issues as complete

## Troubleshooting

- Ensure all environment variables are set correctly
- Check worker logs with `wrangler tail`
- Verify Discord application permissions
- Confirm Jira API token has necessary scopes

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test locally with `wrangler dev`
5. Submit a pull request

## License

[Add your license here]
