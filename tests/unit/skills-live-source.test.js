// Live check of the documented example SKILL.md URL through the real SSRF guard.
// Skips when the network is unavailable so the suite stays hermetic.
import { describe, it, expect } from "vitest";
import { fetchSkillSource } from "@/lib/skills/skillSource.js";

const URL_UNDER_TEST =
  "https://raw.githubusercontent.com/decolua/9router/refs/heads/master/skills/9router-web-search/SKILL.md";

describe("skill source (live)", () => {
  it("fetches the documented example SKILL.md", async () => {
    let body;
    try {
      body = await fetchSkillSource(URL_UNDER_TEST);
    } catch (error) {
      if (/fetch failed|ENOTFOUND|EAI_AGAIN|network|timed out/i.test(error.message)) {
        console.warn("skipping live skill source check:", error.message);
        return;
      }
      throw error;
    }
    expect(body.length).toBeGreaterThan(100);
    expect(body).toMatch(/web search/i);
  }, 20000);
});
