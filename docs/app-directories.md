# Listing Digivated in app directories

How the connector and its plugin get into the places people find AI apps, and how to change what is there. The person who owns the accounts signs in and submits. Reviewers use the account in `docs/app-reviewer-account.md`.

## The official MCP registry

Other directories and apps read this list. Digivated has been [in it](https://registry.modelcontextprotocol.io/?q=digivated) as `com.digivated/mcp` since December 29, 2026. `docs/mcp-registry.json` is what was sent.

A version can't be edited, only followed by a newer one. To send one:

1. Change `docs/mcp-registry.json` and raise its `version`.
2. Make a new key for the domain, somewhere outside this repository, and put its public half on the site. This needs OpenSSL 3.

   ```bash
   openssl genpkey -algorithm Ed25519 -out ~/digivated-registry.pem
   ```

   ```bash
   echo "v=MCPv1; k=ed25519; p=$(openssl pkey -in ~/digivated-registry.pem -pubout -outform DER | tail -c 32 | base64)" > public/.well-known/mcp-registry-auth
   ```

3. Release that, and wait until `https://digivated.com/.well-known/mcp-registry-auth` shows the new line.
4. Get `mcp-publisher` from the [registry's releases](https://github.com/modelcontextprotocol/registry/releases), sign in with the key and send the listing.

   ```bash
   MCP_PRIVATE_KEY="$(openssl pkey -in ~/digivated-registry.pem -noout -text | sed -n '/priv:/,/pub:/p' | sed '1d;$d' | tr -d ' :\n')" mcp-publisher login http --domain digivated.com
   ```

   ```bash
   mcp-publisher publish docs/mcp-registry.json
   ```

5. Sign out with `mcp-publisher logout` and delete the key file. The next version gets a new one.

## Claude

Submitted at `claude.ai/directory/manage`, the connector first and then the plugin.

- Connector: `https://digivated.com/mcp`.
- Plugin: this repository, path `plugins/digivated`, branch `main`. `node scripts/build-plugins.mjs` writes that folder.

## ChatGPT and Codex

One plugin covers both, submitted at `platform.openai.com/plugins`. OpenAI doesn't allow digital goods to be sold in one, so it uses `https://digivated.com/mcp/no-payments`.

- The package: write it to a new folder and zip what is inside.

  ```bash
  node scripts/build-plugins.mjs --chatgpt ~/digivated-chatgpt
  ```

- The domain: the portal shows a token. It goes into `public/.well-known/openai-apps-challenge`, with nothing else in the file.

## What updates by itself

Both apps read the tools from the server, so a change to a tool needs no new listing. A change to the plugin's texts or skills does: raise the version in `server/mcp/server.mjs`, run `node scripts/build-plugins.mjs` and merge it. Claude then checks the new commit on `main` by itself, and OpenAI needs a new package.
