import fs from "node:fs";
const p = "mock/skills.json";
const text = fs.readFileSync(p, "utf8");
const next = text.replaceAll('"author": "Biomamba"', '"author": "内置"');
fs.writeFileSync(p, next, "utf8");
console.log("replaced:", (text.match(/"author": "Biomamba"/g) || []).length);
