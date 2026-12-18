/** What a request names is not there. A route answers 404. */
export class NotFound extends Error {}

/** What a request asks cannot be done, and the message says why. A route answers 400, or the status given. */
export class Refused extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
