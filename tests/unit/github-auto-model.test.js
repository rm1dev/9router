import { beforeEach, describe, expect, it, vi } from "vitest";

const { proxyAwareFetch } = vi.hoisted(() => ({ proxyAwareFetch: vi.fn() }));
vi.mock("../../open-sse/utils/proxyFetch.js", () => ({ proxyAwareFetch }));
vi.mock("@/lib/usageDb.js", () => ({
  trackPendingRequest: vi.fn(),
  appendRequestLog: vi.fn(async () => {}),
  saveRequestDetail: vi.fn(async () => {}),
  saveRequestUsage: vi.fn(async () => {}),
}));
vi.mock("../../open-sse/utils/requestLogger.js", () => ({
  createRequestLogger: async () => ({
    logClientRawRequest: vi.fn(),
    logRawRequest: vi.fn(),
    logTargetRequest: vi.fn(),
    logProviderResponse: vi.fn(),
    logConvertedResponse: vi.fn(),
    logError: vi.fn(),
  }),
}));

import { GithubExecutor } from "../../open-sse/executors/github.js";
import { clearCopilotModelCache, resolveCopilotModels } from "../../open-sse/services/copilotModels.js";
import { handleChatCore } from "../../open-sse/handlers/chatCore.js";

describe("GitHub Copilot Auto model", () => {
  beforeEach(() => {
    proxyAwareFetch.mockReset();
    clearCopilotModelCache();
  });

  it("creates an Auto session and sends inference through Responses", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({
        selected_model: "gpt-4.1",
        session_token: "copilot-session",
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      }));

    const result = await new GithubExecutor().execute({
      model: "auto",
      body: {
        model: "auto",
        messages: [
          { role: "user", content: "earlier question" },
          { role: "assistant", content: "earlier answer" },
          {
            role: "user",
            content: [
              { type: "text", text: "latest question" },
              { type: "image_url", image_url: { url: "data:image/png;base64,abc" } },
            ],
          },
        ],
      },
      stream: false,
      credentials: { copilotToken: "copilot-token" },
    });

    const [sessionUrl, sessionRequest] = proxyAwareFetch.mock.calls[0];
    const [inferenceUrl, inferenceRequest] = proxyAwareFetch.mock.calls[1];
    expect(sessionUrl).toBe("https://api.githubcopilot.com/models/session");
    expect(sessionRequest.headers["x-github-api-version"]).toBe("2026-06-01");
    expect(JSON.parse(sessionRequest.body)).toEqual({ auto_mode: { model_hints: ["auto"] } });
    expect(inferenceUrl).toBe("https://api.githubcopilot.com/responses");
    expect(inferenceRequest.headers["Copilot-Session-Token"]).toBe("copilot-session");
    expect(inferenceRequest.headers["x-github-api-version"]).toBe("2026-06-01");
    expect(inferenceRequest.headers.Accept).toBe("text/event-stream");
    expect(JSON.parse(inferenceRequest.body)).toMatchObject({ model: "gpt-4.1", stream: true });
    expect(result.url).toBe(inferenceUrl);
  });

  it("resolves Auto before chatCore translates and routes the request", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({
        selected_model: "gpt-4.1",
        session_token: "core-session",
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: "chatcmpl-auto",
        object: "chat.completion",
        model: "gpt-4.1",
        choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      }), { status: 200, headers: { "content-type": "application/json" } }));

    await handleChatCore({
      body: { model: "gh/auto", stream: false, messages: [{ role: "user", content: "hello" }] },
      modelInfo: { provider: "github", model: "auto" },
      credentials: {
        copilotToken: "copilot-token",
        providerSpecificData: {},
      },
      connectionId: "github-test-connection",
      clientRawRequest: {
        endpoint: "/v1/chat/completions",
        body: { model: "gh/auto" },
        headers: { accept: "application/json" },
      },
      log: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), line: vi.fn() },
      rtkEnabled: false,
      headroomEnabled: false,
      cavemanEnabled: false,
      ponytailEnabled: false,
      customPromptEnabled: false,
      pxpipeEnabled: false,
    });

    expect(proxyAwareFetch).toHaveBeenCalledTimes(2);
    expect(proxyAwareFetch.mock.calls[0][0]).toBe("https://api.githubcopilot.com/models/session");
    const [inferenceUrl, inferenceRequest] = proxyAwareFetch.mock.calls[1];
    expect(inferenceUrl).toBe("https://api.githubcopilot.com/responses");
    expect(JSON.parse(inferenceRequest.body).model).toBe("gpt-4.1");
    expect(inferenceRequest.headers["Copilot-Session-Token"]).toBe("core-session");
  });

  it("uses the Anthropic endpoint when Auto selects Claude", async () => {
    proxyAwareFetch
      .mockResolvedValueOnce(new Response(JSON.stringify({
        selected_model: "claude-sonnet-5",
        session_token: "claude-session",
      }), { status: 200, headers: { "content-type": "application/json" } }))
      .mockResolvedValueOnce(new Response("data: [DONE]\n\n", {
        status: 200,
        headers: { "content-type": "text/event-stream" },
      }));

    await new GithubExecutor().execute({
      model: "auto",
      body: { messages: [{ role: "user", content: "hello" }] },
      stream: false,
      credentials: { copilotToken: "copilot-token" },
    });

    expect(proxyAwareFetch.mock.calls[0][0]).toBe("https://api.githubcopilot.com/models/session");
    const [url, request] = proxyAwareFetch.mock.calls[1];
    expect(url).toBe("https://api.githubcopilot.com/v1/messages");
    expect(request.headers["Copilot-Session-Token"]).toBe("claude-session");
    expect(JSON.parse(request.body).model).toBe("claude-sonnet-5");
  });

  it("does not send explicit models when Copilot's live catalog is empty", async () => {
    proxyAwareFetch.mockResolvedValueOnce(new Response(JSON.stringify({ data: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));

    const result = await resolveCopilotModels({
      accessToken: "github-token",
      providerSpecificData: { copilotToken: "copilot-token" },
    });

    expect(result.models).toEqual([{ id: "auto", name: "Auto" }]);
  });

  it("returns Copilot selection errors without attempting inference", async () => {
    proxyAwareFetch.mockResolvedValueOnce(new Response("plan does not allow model selection", {
      status: 403,
    }));

    const result = await new GithubExecutor().execute({
      model: "auto",
      body: { messages: [{ role: "user", content: "hello" }] },
      stream: false,
      credentials: { copilotToken: "copilot-token" },
    });

    expect(result.response.status).toBe(403);
    expect(proxyAwareFetch).toHaveBeenCalledTimes(1);
  });
});
