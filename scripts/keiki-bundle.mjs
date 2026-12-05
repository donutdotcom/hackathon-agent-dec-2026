// Builds keiki/.bundle.json: everything the Keiki agent needs, assembled from
// prompts/ (words) + keiki/ (settings and tool code). See prompts/README.md.
import { readFileSync, writeFileSync } from "node:fs";

const read = (p) => readFileSync(p, "utf8");
const stripNotes = (t) => t.replace(/<!--[\s\S]*?-->/g, "").trim();

const agent = JSON.parse(read("keiki/agent.json"));
const shared = read("keiki/tools/_shared.js");

const bundle = {
  agentId: agent.agentId,
  settings: { ...agent.settings, systemPrompt: stripNotes(read("prompts/agent.md")) },
  tools: Object.entries(agent.tools).map(([name, inputSchema]) => ({
    name,
    description: stripNotes(read(`prompts/tools/${name}.md`)),
    inputSchema,
    source: `${read(`keiki/tools/${name}.js`).trim()}\n\n${shared.trim()}\n`,
  })),
};

writeFileSync("keiki/.bundle.json", JSON.stringify(bundle, null, 2));
console.log(`keiki/.bundle.json: prompt ${bundle.settings.systemPrompt.length} chars, tools: ${bundle.tools.map((t) => t.name).join(", ")}`);
