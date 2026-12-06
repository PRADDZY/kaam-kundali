export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

export function ownerNotFound() {
  return new HttpError(404, "Portfolio not found.", "OWNER_NOT_FOUND");
}

export function publicationConflict() {
  return new HttpError(
    409,
    "The portfolio changed. Refresh and review before trying again.",
    "VERSION_CONFLICT",
  );
}
