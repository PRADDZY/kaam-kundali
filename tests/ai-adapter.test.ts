import type { GenerateContentParameters } from "@google/genai";
import sharp from "sharp";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { POST as draftRoute } from "@/app/api/ai/draft/route";
import { POST as queryRoute } from "@/app/api/ai/query/route";
import { AI_MAX_REQUEST_BYTES } from "@/lib/ai/contracts";
import { consumeRateWindow } from "@/lib/server/store";

const { generateContent } = vi.hoisted(() => ({
  generateContent:
    vi.fn<(input: GenerateContentParameters) => Promise<{ text?: string }>>(),
}));
vi.mock("@google/genai", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@google/genai")>()),
  GoogleGenAI: class {
    models = { generateContent };
  },
}));
vi.mock("@/lib/server/store", () => ({ consumeRateWindow: vi.fn() }));

const origin = "https://kaam.example";
const suggestion = {
  id: "sink",
  title: "Sink pipework",
  caption: "Visible pipes beneath a sink.",
  category: "plumbing",
  tags: ["sink"],
  groupId: "sink",
  disposition: "group",
};
let image: { id: string; dataUrl: string };
const unreadable = { id: "damaged", dataUrl: "data:image/jpeg;base64,AAAA" };
const draft = (...images: (typeof image)[]) => ({
  consent: true,
  revision: 17,
  locale: "mr",
  images,
});
const query = (selected = image) => ({
  consent: true,
  locale: "hi",
  image: selected,
});

function post(path: string, body: unknown, init: RequestInit = {}) {
  return new Request(origin + path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: { origin, "content-type": "application/json" },
    ...init,
  });
}

async function expectError(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  const body = await response.json();
  expect(body).toHaveProperty("code", code);
  return body;
}

beforeAll(async () => {
  const jpg = await sharp({
    create: { width: 20, height: 16, channels: 3, background: "#56766a" },
  })
    .jpeg()
    .toBuffer();
  image = {
    id: "sink",
    dataUrl: "data:image/jpeg;base64," + jpg.toString("base64"),
  };
});

beforeEach(() => {
  vi.stubEnv("APP_ORIGIN", origin);
  vi.stubEnv("APP_TEST_MODE", "0");
  vi.stubEnv("GEMINI_ENABLED", "1");
  vi.stubEnv("GEMINI_API_KEY", "sdk-stub");
  vi.stubEnv("GEMINI_MODEL", "fixture-model");
  generateContent.mockReset();
  vi.mocked(consumeRateWindow).mockReset().mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("AI routes with the production adapter", () => {
  it.each([
    ["GEMINI_ENABLED", "0"],
    ["GEMINI_API_KEY", ""],
  ])(
    "offers manual review when %s disables the provider",
    async (setting, value) => {
      vi.stubEnv(setting, value);
      const result = await expectError(
        await draftRoute(post("/api/ai/draft", draft(image))),
        503,
        "AI_DISABLED",
      );
      expect(JSON.stringify(result)).toMatch(/continue manually/i);
      expect(generateContent).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["empty", undefined],
    ["malformed", "{"],
    ["oversized", JSON.stringify({ photos: [], padding: "x".repeat(12_001) })],
    [
      "wrong photo ID",
      JSON.stringify({ photos: [{ ...suggestion, id: "unknown" }] }),
    ],
    [
      "out-of-category tag",
      JSON.stringify({ photos: [{ ...suggestion, tags: ["lighting"] }] }),
    ],
  ])(
    "falls back to manual editing for %s provider output",
    async (_case, output) => {
      generateContent.mockResolvedValueOnce({ text: output });
      const result = await expectError(
        await draftRoute(post("/api/ai/draft", draft(image))),
        503,
        "AI_UNAVAILABLE",
      );
      expect(JSON.stringify(result)).toMatch(/continue manually/i);
      expect(result).not.toHaveProperty("photos");
      expect(generateContent).toHaveBeenCalledOnce();
    },
  );

  it("results contain the submitted revision and only the photos the adapter could prepare", async () => {
    generateContent.mockResolvedValueOnce({
      text: JSON.stringify({ photos: [suggestion] }),
    });
    const response = await draftRoute(
      post("/api/ai/draft", draft(unreadable, image)),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      revision: 17,
      photos: [suggestion],
      failedIds: ["damaged"],
    });
    const [input] = generateContent.mock.calls[0];
    expect(input).toMatchObject({
      model: "fixture-model",
      contents: [
        {
          role: "user",
          parts: [
            { text: "Photo ID: sink" },
            {
              inlineData: { mimeType: "image/jpeg", data: expect.any(String) },
            },
          ],
        },
      ],
      config: {
        systemInstruction: expect.stringContaining("Use Marathi"),
        responseMimeType: "application/json",
      },
    });
  });

  it("returns failed IDs without contacting Gemini if every draft photo fails decoding", async () => {
    const response = await draftRoute(post("/api/ai/draft", draft(unreadable)));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      revision: 17,
      photos: [],
      failedIds: ["damaged"],
    });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("offers manual category selection for an unreadable customer photo", async () => {
    const result = await expectError(
      await queryRoute(post("/api/ai/query", query(unreadable))),
      400,
      "AI_IMAGE",
    );
    expect(JSON.stringify(result)).toMatch(/choose a category/i);
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("returns a valid customer category and falls back on malformed query output", async () => {
    const answer = {
      category: "plumbing",
      tags: ["sink"],
      reason: "Visible pipework.",
    };
    generateContent
      .mockResolvedValueOnce({ text: JSON.stringify(answer) })
      .mockResolvedValueOnce({ text: "invalid" });
    const response = await queryRoute(post("/api/ai/query", query()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(answer);
    const result = await expectError(
      await queryRoute(post("/api/ai/query", query())),
      503,
      "AI_UNAVAILABLE",
    );
    expect(JSON.stringify(result)).toMatch(/choose a category/i);
  });

  it.each(["disconnect", "timeout"])(
    "discards a late model result after %s",
    async (cause) => {
      const caller = new AbortController();
      const deadline = new AbortController();
      const timeout = vi
        .spyOn(AbortSignal, "timeout")
        .mockReturnValue(deadline.signal);
      generateContent.mockImplementationOnce(async () => {
        (cause === "disconnect" ? caller : deadline).abort();
        return { text: JSON.stringify({ photos: [suggestion] }) };
      });
      await expectError(
        await draftRoute(
          post("/api/ai/draft", draft(image), { signal: caller.signal }),
        ),
        503,
        "AI_UNAVAILABLE",
      );
      expect(timeout).toHaveBeenCalledWith(15_000);
      expect(generateContent).toHaveBeenCalledOnce();
      expect(
        generateContent.mock.calls[0][0].config?.abortSignal?.aborted,
      ).toBe(true);
    },
  );

  it.each([
    { name: "draft", handler: draftRoute, body: () => draft(image) },
    { name: "query", handler: queryRoute, body: () => query() },
  ])(
    "rejects $name origin, consent, size and rate failures before calling Gemini",
    async ({ name, handler, body }) => {
      const path = "/api/ai/" + name;
      await expectError(
        await handler(
          post(path, body(), {
            headers: {
              origin: "https://another.example",
              "content-type": "application/json",
            },
          }),
        ),
        403,
        "ORIGIN",
      );
      await expectError(
        await handler(post(path, { ...body(), consent: false })),
        400,
        "AI_INPUT",
      );
      await expectError(
        await handler(
          post(path, { ...body(), padding: "x".repeat(AI_MAX_REQUEST_BYTES) }),
        ),
        413,
        "TOO_LARGE",
      );
      expect(consumeRateWindow).not.toHaveBeenCalled();
      vi.mocked(consumeRateWindow).mockResolvedValueOnce(false);
      await expectError(await handler(post(path, body())), 429, "RATE_LIMIT");
      expect(consumeRateWindow).toHaveBeenCalledWith(
        "ai-" + name,
        expect.any(String),
        null,
        expect.any(Number),
        expect.any(Number),
        expect.any(Number),
      );
      expect(generateContent).not.toHaveBeenCalled();
    },
  );
});
