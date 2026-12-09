export class ApiError extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
export const bad = (m, extra) => new ApiError(400, 'bad_request', m, extra);
