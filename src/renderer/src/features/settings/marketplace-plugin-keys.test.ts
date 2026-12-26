import { applyMcpFlow, isMcpFieldLink } from "@brewbot/contracts/mcp-connect-flows";
import { withBundledPlugins } from "@brewbot/contracts/plugin-catalog";
import { expect, test } from "vitest";
import { createPluginAppConfig, MARKETPLACE_PLUGINS } from "./marketplace-plugin-catalog";

function connected(slug: string, values: Record<string, string>) {
  const app = MARKETPLACE_PLUGINS.find((plugin) => plugin.slug === slug)?.apps[0];
  if (!app) throw new Error(`No ${slug} app.`);
  return applyMcpFlow(createPluginAppConfig(app), app.server.auth?.[0], values);
}

test("GitHub gets the token as a bearer header", () => {
  expect(connected("github", { token: "abc" }).headers).toEqual([{ key: "Authorization", value: "Bearer abc" }]);
});

test("TFS gets the address and the token as environment values", () => {
  const config = connected("tfs", { address: " https://tfs.example.com/Main ", token: "abc" });
  expect(config.env).toEqual(
    expect.arrayContaining([
      { key: "AZURE_DEVOPS_ORG_URL", value: "https://tfs.example.com/Main" },
      { key: "AZURE_DEVOPS_PAT", value: "abc" },
    ]),
  );
  expect(isMcpFieldLink("https://tfs.example.com/Main", config)).toBe(true);
  expect(isMcpFieldLink("http://tfs.example.com/Main", config)).toBe(false);
  expect(isMcpFieldLink("tfs", config)).toBe(false);
});

test("apps that only this build has come before the served list", () => {
  expect(withBundledPlugins([{ slug: "a" }], [{ slug: "a" }, { slug: "b" }])).toEqual([{ slug: "b" }, { slug: "a" }]);
});
