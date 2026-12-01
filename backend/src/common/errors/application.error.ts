export class ApplicationError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode = 400,
    public readonly details?: unknown,
    public readonly publicDetails?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.name = 'ApplicationError';
  }

  static withDetails(
    code: string,
    message: string,
    statusCode: number,
    details: Readonly<Record<string, unknown>>,
  ) {
    return new ApplicationError(code, message, statusCode, details, details);
  }
}
