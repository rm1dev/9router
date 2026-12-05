// Integration checks for handleChat with combo skills, per-combo saver overrides,
// nested combos, and plain combo / single-model fallback.
import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({
  combos: [],
  skills: [],
  settings: {},
  handleChatCore: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getSettings: async () => state.settings,
  getModelAliases: async () => ({}),
  getComboByName: async (name) => state.combos.find((c) => c.name === name) || null,
  getCombos: async () => state.combos,
  getSkills: async () => state.skills,
  getProviderNodes: async () => [],
  getProviderConnections: async () => [],
  getProviderConnectionById: async () => null,
  getCustomModels: async () => [],
  getApiKeys: async () => [],
  getApiKeyByKey: async () => null,
}));
vi.mock("@/lib/db/repos/combosRepo.js", () => ({ getCombos: async () => state.combos }));
vi.mock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyByKey: async () => null }));
vi.mock("@/lib/usageDb.js", () => ({ saveRequestUsage: vi.fn() }));
vi.mock("@/sse/services/auth.js", () => ({
  getProviderCredentials: vi.fn(async () => ({ connectionId: "conn-1", connectionName: "mock" })),
  markAccountUnavailable: vi.fn(async () => ({ shouldFallback: false })),
  clearAccountError: vi.fn(),
  extractApiKey: () => null,
  isValidApiKey: async () => true,
}));
vi.mock("@/sse/services/tokenRefresh.js", () => ({
  checkAndRefreshToken: async (_p, c) => c,
  updateProviderCredentials: vi.fn(),
}));
vi.mock("open-sse/handlers/chatCore.js", () => ({ handleChatCore: state.handleChatCore }));

const { handleChat } = await import("@/sse/handlers/chat.js");

function chatRequest(model) {
  return new Request("http://localhost/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, stream: false, messages: [{ role: "user", content: "hi" }] }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.settings = {
    requireApiKey: false,
    comboStrategy: "fallback",
    cavemanEnabled: false,
    cavemanLevel: "full",
    ponytailEnabled: false,
    ponytailLevel: "full",
    customPromptEnabled: false,
    customPrompt: "disabled global prompt",
  };
  state.skills = [
    { id: "s1", name: "first", content: "Skill one." },
    { id: "s2", name: "second", content: "Skill two." },
  ];
  state.combos = [
    { id: "c-plain", name: "plain-combo", models: ["openai/gpt-4o"], skills: [], savers: {} },
    {
      id: "c-outer",
      name: "outer-combo",
      models: ["inner-combo"],
      skills: ["s1"],
      savers: { caveman: { enabled: true, level: "lite" }, ponytail: { enabled: true, level: "full" } },
    },
    {
      id: "c-inner",
      name: "inner-combo",
      models: ["openai/gpt-4.1"],
      skills: ["s2"],
      savers: { ponytail: { enabled: true, level: "ultra" } },
    },
  ];
  state.handleChatCore.mockResolvedValue({
    success: true,
    response: Response.json({ choices: [{ message: { content: "ok" } }] }),
  });
});

describe("handleChat combo integration", () => {
  it("routes a plain combo without throwing and inherits global savers", async () => {
    state.settings.cavemanEnabled = true;
    state.settings.cavemanLevel = "ultra";
    const res = await handleChat(chatRequest("plain-combo"));
    expect(res.status).toBe(200);
    expect(state.handleChatCore).toHaveBeenCalledTimes(1);
    const args = state.handleChatCore.mock.calls[0][0];
    expect(args.modelInfo).toEqual({ provider: "openai", model: "gpt-4o" });
    expect(args.cavemanEnabled).toBe(true);
    expect(args.cavemanLevel).toBe("ultra");
    expect(args.ponytailEnabled).toBe(false);
    expect(args.customPromptEnabled).toBe(false);
    expect(args.customPrompt).toBe("");
  });

  it("stacks nested combo skills, lets inner savers win, and ignores disabled global customPrompt", async () => {
    const res = await handleChat(chatRequest("outer-combo"));
    expect(res.status).toBe(200);
    expect(state.handleChatCore).toHaveBeenCalledTimes(1);
    const args = state.handleChatCore.mock.calls[0][0];
    expect(args.modelInfo).toEqual({ provider: "openai", model: "gpt-4.1" });
    expect(args.cavemanEnabled).toBe(true);
    expect(args.cavemanLevel).toBe("lite");
    expect(args.ponytailEnabled).toBe(true);
    expect(args.ponytailLevel).toBe("ultra");
    expect(args.customPromptEnabled).toBe(true);
    expect(args.customPrompt).toBe("Skill one.\n\nSkill two.");
  });

  it("appends combo skills after enabled global customPrompt and supports single models", async () => {
    state.settings.customPromptEnabled = true;
    state.settings.customPrompt = "Global prompt.";

    const comboRes = await handleChat(chatRequest("inner-combo"));
    expect(comboRes.status).toBe(200);
    expect(state.handleChatCore.mock.calls[0][0].customPrompt).toBe("Global prompt.\n\nSkill two.");

    const singleRes = await handleChat(chatRequest("openai/gpt-4o"));
    expect(singleRes.status).toBe(200);
    const singleArgs = state.handleChatCore.mock.calls[1][0];
    expect(singleArgs.cavemanEnabled).toBe(false);
    expect(singleArgs.customPromptEnabled).toBe(true);
    expect(singleArgs.customPrompt).toBe("Global prompt.");
  });
});
