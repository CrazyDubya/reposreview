/**
 * Safe process execution: arguments are passed as an array (no shell), and
 * user-supplied identifiers are checked before use.
 */
const { execFile } = require('child_process');
const { promisify } = require('util');

const execFileAsync = promisify(execFile);

// repo/owner/name/branch/project style identifiers: no spaces, no shell characters,
// cannot start with "-" (so they cannot be read as CLI flags).
const IDENT = /^[A-Za-z0-9_][A-Za-z0-9_.\-/]*$/;

function ident(value, label = 'value') {
  if (typeof value !== 'string' || !IDENT.test(value)) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return value;
}

// Free text (titles, bodies): any string, but never starts a flag by itself since
// it is always passed as the value of a named option.
function text(value, label = 'value') {
  if (typeof value !== 'string') {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return value;
}

// Filesystem path: no NUL, cannot start with "-" (not a flag). Safe from shell
// interpretation because no shell is used.
function pathArg(value, label = 'path') {
  if (typeof value !== 'string' || !value || value.includes('\0') || value.startsWith('-')) {
    const err = new Error(`Invalid ${label}`);
    err.status = 400;
    throw err;
  }
  return value;
}

module.exports = { execFileAsync, ident, text, pathArg };
