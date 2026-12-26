import { isWorkflowGraph, workflowGraphProblem } from "@brewbot/contracts/ipc";
import { sourceText } from "@brewbot/i18n/source";
import { WORKFLOW_FEATURES_V1 } from "@brewbot/ui/features/workflows/workflow-model";
import { offeredTemplates, templateGraph } from "@brewbot/ui/features/workflows/workflow-start";
import { expect, it } from "vitest";
import { STORY_CATALOGS } from "../../../stories/workflow-story-data";

it("every ready-made workflow is a graph that the server accepts", () => {
  const host = { t: sourceText, features: WORKFLOW_FEATURES_V1, catalogs: STORY_CATALOGS };
  const templates = offeredTemplates(host, true);
  expect(templates.length).toBeGreaterThan(1);
  for (const template of templates) {
    const graph = templateGraph(template, host);
    expect(isWorkflowGraph(graph), template.id).toBe(true);
    expect(workflowGraphProblem(graph), template.id).toBeNull();
  }
  expect(offeredTemplates(host, false).map(({ id }) => id)).toContain("teamRelay");
});
