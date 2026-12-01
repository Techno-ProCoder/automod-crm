/**
 * Run an Express controller handler and return its JSON payload as a Promise.
 */
function promisifyController(handler, req, body = null, params = null) {
  return new Promise((resolve, reject) => {
    const mockReq = {
      ...req,
      ...(body != null ? { body } : {}),
      ...(params != null ? { params } : {}),
    };
    const mockRes = {
      statusCode: 200,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(data) {
        if (this.statusCode >= 400) {
          const err = new Error(data?.error || data?.message || 'Request failed');
          err.statusCode = this.statusCode;
          err.payload = data;
          reject(err);
        } else {
          resolve(data);
        }
      },
    };
    Promise.resolve(handler(mockReq, mockRes)).catch(reject);
  });
}

module.exports = { promisifyController };
