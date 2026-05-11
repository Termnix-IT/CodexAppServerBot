import { describe, expect, it } from "vitest";
import { redactSecrets } from "../src/security/redactSecrets.js";

describe("redactSecrets", () => {
  it("redacts common secret assignments and token formats", () => {
    const slackToken = ["xoxb", "123456789012", "abcdefghijklmnop"].join("-");
    const redacted = redactSecrets(
      [
        "DISCORD_TOKEN=abc.def.ghi",
        "OPENAI_API_KEY=sk-1234567890abcdef",
        "MY_SECRET: super-secret-value",
        "Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456",
        "github token ghp_abcdefghijklmnopqrstuvwxyz123456",
        `slack token ${slackToken}`
      ].join("\n")
    );

    expect(redacted).toContain("DISCORD_TOKEN=[REDACTED]");
    expect(redacted).toContain("OPENAI_API_KEY=[REDACTED]");
    expect(redacted).toContain("MY_SECRET:[REDACTED]");
    expect(redacted).toContain("Authorization: [REDACTED]");
    expect(redacted).not.toContain("sk-1234567890abcdef");
    expect(redacted).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz123456");
    expect(redacted).not.toContain(slackToken);
  });
});
