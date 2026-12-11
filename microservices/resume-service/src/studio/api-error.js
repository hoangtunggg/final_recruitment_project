// Error with an HTTP status and a stable snake_case code; the studio router turns it into
// { success:false, error, code, details? }. Messages never contain CV content.
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const fail = (status, code, message, details) => { throw new ApiError(status, code, message, details); };

module.exports = { ApiError, fail };
