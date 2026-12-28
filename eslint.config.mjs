export default [{
  files: [
    'server/v2-*.mjs', 'src/scripts/v2-*.js', 'api/cron/*.js', 'scripts/import-digivated-v2.mjs',
    // The MCP server, the public API and their pages.
    'server/mcp/**/*.{mjs,js}', 'server/product-schema.mjs', 'server/maker-cards.mjs', 'public/webmcp.js', 'scripts/build-ai-files.mjs', 'scripts/build-api-examples.mjs',
    'src/scripts/{ai-*,api-*,copy,developer-home}.js', 'src/data/{ai-*,api-*,agent-*,developer-text}.mjs', 'src/lib/{ai-marks,api-code,api-operations,field-words,inline-markdown,markdown-pages,page-markdown,return-path}.mjs',
  ],
  rules: {
    'no-constant-binary-expression': 'error',
    'no-dupe-keys': 'error',
    'no-fallthrough': 'error',
    'no-unreachable': 'error',
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'valid-typeof': 'error',
  },
}];
