/** An error the API can show as-is: a status, a short code, and a plain-words message. */
export class DataError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
