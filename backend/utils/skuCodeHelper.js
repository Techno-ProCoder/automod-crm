const { query } = require("./pg");

/**
 * SKU code auto-generation: SKU-<CATEGORY_INITIALS>-<SERIES>
 * - Multi-word category: first letter of each word (Paint Remover -> PR)
 * - Single-word category: first 2 letters (chemicals -> CH)
 * - Series: per-category counter starting at 100
 */

function deriveCategoryInitials(category) {
  if (!category) return "GEN";

  const normalized = String(category)
    .toLowerCase()
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

  const words = normalized.split(" ").filter(Boolean);

  let initials;
  if (words.length >= 2) {
    initials = words
      .slice(0, 4)
      .map((w) => w.replace(/[^a-z]/gi, "").charAt(0))
      .join("");
  } else {
    const word = words[0] || normalized.replace(/[^a-z]/gi, "");
    initials = word.slice(0, 2);
  }

  initials = initials.replace(/[^a-z]/gi, "").toUpperCase();
  return initials || "GEN";
}

function buildSkuCodePrefix(category) {
  return `SKU-${deriveCategoryInitials(category)}-`;
}

async function generateSkuCode(companyId, category) {
  const prefix = buildSkuCodePrefix(category);

  const { data: existingSkus, error } = await query(
    `SELECT code FROM skus WHERE company_id = $1 AND code ILIKE $2`,
    [companyId, `${prefix}%`]
  );

  if (error) throw error;

  let maxSeries = 99;
  for (const row of existingSkus || []) {
    const match = String(row.code || "").match(
      new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`, "i")
    );
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxSeries) {
        maxSeries = num;
      }
    }
  }

  return `${prefix}${maxSeries + 1}`;
}

module.exports = {
  deriveCategoryInitials,
  buildSkuCodePrefix,
  generateSkuCode,
};
