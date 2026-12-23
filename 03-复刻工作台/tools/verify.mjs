import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
let fail = 0;
function check(name, cond, detail) {
  if (cond) console.log("✓ " + name);
  else { console.log("✗ " + name + (detail ? " — " + detail : "")); fail++; }
}

const scenarios = fs.readdirSync(path.join(root, "scenarios")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(root, "scenarios", f), "utf8")));
check("scenarios >= 7", scenarios.length >= 7, "got " + scenarios.length);
for (const s of scenarios) {
  check("scenario " + s.id + " has panels", Array.isArray(s.panels) && s.panels.length > 0);
  check("scenario " + s.id + " panels fit grid", s.panels.every((p) => p.col >= 1 && p.row >= 1 && p.col + p.w - 1 <= (s.cols || 12) && p.row + p.h - 1 <= (s.rows || 12)));
}
const mock = {};
for (const f of fs.readdirSync(path.join(root, "mock")).filter((f) => f.endsWith(".json"))) mock[path.basename(f, ".json")] = JSON.parse(fs.readFileSync(path.join(root, "mock", f), "utf8"));
check("skills total 2436", mock.skills?.total === 2436);
check("envs >= 11", (mock.envs?.envs?.length || 0) >= 11);
check("models default", mock.models?.default === "deepseek-v4.1-flash");
check("index.html exists", fs.existsSync(path.join(root, "index.html")));

const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
for (const t of ["session-list", "chat", "skills", "skill-detail", "envs", "env-new", "coder", "notebook", "lit", "lit-report", "tasks", "task-live", "bit", "bit-usage"]) {
  check("renderer " + t, html.includes('"' + t + '"') || html.includes("'" + t + "'"));
}
check("mock label present", /MOCK/.test(html));
console.log(fail ? "\n" + fail + " check(s) failed" : "\nall checks passed");
process.exit(fail ? 1 : 0);
