const { PassThrough } = require('stream');

/**
 * Collect PDF output from controllers that pipe PDFKit to `res`.
 */
function createPdfResponseCollector() {
  const stream = new PassThrough();
  const chunks = [];
  let rejectFn = null;
  // Capture native end before Object.assign shadows stream.end (avoids infinite recursion).
  const endPassThrough = PassThrough.prototype.end.bind(stream);

  const done = new Promise((resolve, reject) => {
    rejectFn = reject;
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', reject);
  });

  const res = Object.assign(stream, {
    headersSent: false,
    setHeader() {},
    status(code) {
      res._statusCode = code;
      return res;
    },
    json(body) {
      const err = new Error(body?.message || 'PDF generation failed');
      err.statusCode = res._statusCode || 500;
      err.body = body;
      rejectFn(err);
      return res;
    },
    end(chunk, encoding, callback) {
      return endPassThrough(chunk, encoding, callback);
    },
  });

  return { res, done };
}

async function generatePdfBuffer(req, generateFn) {
  const { res, done } = createPdfResponseCollector();
  await generateFn(req, res);
  return done;
}

module.exports = { generatePdfBuffer };
