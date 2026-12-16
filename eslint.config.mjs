export default [{
  files: ['server/v2-*.mjs', 'src/scripts/v2-*.js', 'api/cron/*.js', 'scripts/import-digivated-v2.mjs'],
  rules: {
    'no-constant-binary-expression': 'error',
    'no-dupe-keys': 'error',
    'no-fallthrough': 'error',
    'no-unreachable': 'error',
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    'valid-typeof': 'error',
  },
}];
