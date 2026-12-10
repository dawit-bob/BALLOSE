// Loads KEY=VALUE lines from the file in BALLOSE_ENV_FILE (default ~/ballose.env) into process.env, without overriding existing vars.
const fs = require('fs'), path = require('path'), os = require('os');
const file = process.env.BALLOSE_ENV_FILE || path.join(os.homedir(), 'ballose.env');
try {
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
} catch (e) { if (e.code !== 'ENOENT') throw e; }
