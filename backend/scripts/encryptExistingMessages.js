/**
 * One-time script: encrypt existing plain-text rows in messages + group_messages.
 * Usage (from car_crm_backend): node scripts/encryptExistingMessages.js
 */
require("dotenv").config();
const { query, updateOne, pool } = require("../utils/pg");
const {
  encryptMessageText,
  isEncryptedMessageText,
} = require("../utils/messageCrypto");

const BATCH = 100;

async function encryptTable(tableName) {
  let offset = 0;
  let encrypted = 0;
  let skipped = 0;

  for (;;) {
    const { data, error } = await query(
      `SELECT id, message_text FROM ${tableName} ORDER BY id ASC LIMIT $1 OFFSET $2`,
      [BATCH, offset]
    );

    if (error) throw error;
    if (!data || data.length === 0) break;

    for (const row of data) {
      const { id, message_text: text } = row;
      if (!text || isEncryptedMessageText(text)) {
        skipped += 1;
        continue;
      }

      const { error: updateErr } = await updateOne(
        tableName,
        { message_text: encryptMessageText(text) },
        "id = $1",
        [id]
      );

      if (updateErr) throw updateErr;
      encrypted += 1;
      console.log(`[${tableName}] encrypted id=${id}`);
    }

    offset += data.length;
    if (data.length < BATCH) break;
  }

  return { encrypted, skipped };
}

async function main() {
  console.log("Encrypting existing messages at rest...");
  const direct = await encryptTable("messages");
  const groups = await encryptTable("group_messages");
  console.log("Done.");
  console.log(`messages: ${direct.encrypted} encrypted, ${direct.skipped} skipped`);
  console.log(
    `group_messages: ${groups.encrypted} encrypted, ${groups.skipped} skipped`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => pool.end());
