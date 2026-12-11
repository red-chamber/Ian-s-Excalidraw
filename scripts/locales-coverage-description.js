const { execSync } = require("child_process");
const fs = require("fs");

const THRESSHOLD = 85;

const crowdinMap = { "zh-CN": "en-zhcn" };
const flags = { en: "\u{1f1fa}\u{1f1f8}", "zh-CN": "\u{1f1e8}\u{1f1f3}" };
const languages = { en: "English", "zh-CN": "\u7b80\u4f53\u4e2d\u6587" };

const PERCENTAGES_PATH = "packages/excalidraw/locales/percentages.json";
// Compare the translation coverage against the baseline published branch.
const PRODUCTION_REF = process.env.PRODUCTION_REF || "origin/master";

const percentages = fs.readFileSync(`${__dirname}/../${PERCENTAGES_PATH}`);
const rowData = JSON.parse(percentages);

const getProductionCoverages = () => {
  try {
    return JSON.parse(
      execSync(`git show ${PRODUCTION_REF}:${PERCENTAGES_PATH}`, {
        cwd: `${__dirname}/..`,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }),
    );
  } catch {
    return null;
  }
};

const coverages = Object.entries(rowData)
  .sort(([, a], [, b]) => b - a)
  .reduce((r, [k, v]) => ({ ...r, [k]: v }), {});

const boldIf = (text, condition) => (condition ? `**${text}**` : text);

const printHeader = () => {
  let result = "| | Flag | Locale | % |\n";
  result += "| :--: | :--: | -- | :--: |";
  return result;
};

const printRow = (id, locale, coverage) => {
  const isOver = coverage >= THRESSHOLD;
  let result = `| ${isOver ? id : "..."} | `;
  result += `${locale in flags ? flags[locale] : ""} | `;
  const language = locale in languages ? languages[locale] : locale;
  if (locale in crowdinMap && crowdinMap[locale]) {
    result += `[${boldIf(
      language,
      isOver,
    )}](https://crowdin.com/translate/excalidraw/10/${crowdinMap[locale]}) | `;
  } else {
    result += `${boldIf(language, isOver)} | `;
  }
  result += `${coverage === 100 ? "💯" : boldIf(coverage, isOver)} |`;
  return result;
};

const printLanguage = (locale) => {
  const language = locale in languages ? languages[locale] : locale;
  return locale in flags ? `${flags[locale]} ${language}` : language;
};

// languages that crossed the threshold (either way) compared to production
const printProductionDiff = () => {
  const production = getProductionCoverages();
  if (!production) {
    return;
  }
  const added = [];
  const removed = [];
  for (const locale in coverages) {
    if (locale === "en") {
      continue;
    }
    const before = production[locale] ?? 0;
    const after = coverages[locale];
    const line = `${printLanguage(locale)} (${before}% → ${after}%)`;
    if (before < THRESSHOLD && after >= THRESSHOLD) {
      added.push(line);
    } else if (before >= THRESSHOLD && after < THRESSHOLD) {
      removed.push(line);
    }
  }
  console.info("### Changes compared to production");
  console.info("\r");
  if (!added.length && !removed.length) {
    console.info(`No language crossed the ${THRESSHOLD}% threshold.`);
  }
  for (const line of added) {
    console.info(`- 🟢 **Added**: ${line}`);
  }
  for (const line of removed) {
    console.info(`- 🔴 **Removed**: ${line}`);
  }
  console.info("\n\r");
};

console.info(
  `The editor ships English and Simplified Chinese. The report highlights languages meeting the ${THRESSHOLD}% coverage target.`,
);
console.info("\n\r");
printProductionDiff();
console.info(printHeader());
let index = 1;
for (const coverage in coverages) {
  if (coverage === "en") {
    continue;
  }
  console.info(printRow(index, coverage, coverages[coverage]));
  index++;
}
console.info("\n\r");
console.info("\\* Languages in **bold** are going to appear on production.");
