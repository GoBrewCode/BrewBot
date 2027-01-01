import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect, Option } from "effect";
import { type HomeSkill, skillFolderNames } from "./home-skills";
import { readSkillFrontmatter } from "./skill-frontmatter";

const MAX_BOT_SKILLS = 200;

export const listBotSkills = Effect.fn("BotSkills.list")(function* (workspace: string) {
  const root = join(workspace, ".agents", "skills");
  const skills: HomeSkill[] = [];
  for (const slug of [...(yield* skillFolderNames(root))].slice(0, MAX_BOT_SKILLS)) {
    const directory = join(root, slug);
    const file = join(directory, "SKILL.md");
    const text = yield* Effect.tryPromise(() => readFile(file, "utf8")).pipe(Effect.option);
    if (Option.isNone(text)) continue;
    const checked = readSkillFrontmatter(text.value, slug);
    if (checked.problem === undefined) skills.push({ slug, description: checked.description, directory, file });
  }
  return skills;
});
