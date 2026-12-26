import fs from "node:fs";
import path from "node:path";

const stylesPath = path.resolve("styles.css");

if (!fs.existsSync(stylesPath)) {
  console.log("Style lint skipped: styles.css not found.");
  process.exit(0);
}

const lines = fs.readFileSync(stylesPath, "utf8").split(/\r?\n/);
const errors = [];

for (const [index, line] of lines.entries()) {
  if (/!\s*important\b/i.test(line)) {
    errors.push(`styles.css:${index + 1}: Avoid !important; use selector specificity or CSS variables.`);
  }
}

if (errors.length > 0) {
  console.error("Style lint failed:\n");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log("Style lint passed.");
