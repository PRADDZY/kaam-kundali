export function isLoopback(origin: string) {
  try {
    const url = new URL(origin);
    return (
      url.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
    );
  } catch {
    return false;
  }
}

export function testFixturesEnabled() {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    process.env.APP_TEST_MODE === "1" &&
    isLoopback(process.env.APP_ORIGIN ?? "")
  );
}
