/**
 * Minimal leveled logger.
 *
 * Wraps console.* but gates non-critical output behind a configurable level so
 * production can stay quiet while development stays verbose. No new dependency.
 *
 * Configure with LOG_LEVEL=error|warn|info|debug (default: "info" in
 * production, "debug" otherwise). `error` and `warn` always go to stderr.
 *
 * Usage:
 *   const logger = require('./utils/logger');
 *   logger.info('Server started', { port });
 *   logger.debug('Detailed state', payload); // suppressed unless LOG_LEVEL=debug
 */
const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

const isProduction = process.env.NODE_ENV === 'production';
const configured = (process.env.LOG_LEVEL || (isProduction ? 'info' : 'debug')).toLowerCase();
const threshold = LEVELS[configured] !== undefined ? LEVELS[configured] : LEVELS.info;

function shouldLog(level) {
  return LEVELS[level] <= threshold;
}

module.exports = {
  error: (...args) => { if (shouldLog('error')) console.error(...args); },
  warn: (...args) => { if (shouldLog('warn')) console.warn(...args); },
  info: (...args) => { if (shouldLog('info')) console.log(...args); },
  debug: (...args) => { if (shouldLog('debug')) console.log(...args); },
  level: configured,
};
