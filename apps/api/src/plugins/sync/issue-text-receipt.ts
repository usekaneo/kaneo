import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import db from "../../database";
import { exportTextKey } from "./issue-creation-scope";

type Text = { title: string; description: string };

function fingerprints(name: string, text: Text) {
  const digest = (field: keyof Text) =>
    createHash("sha256")
      .update(name)
      .update("\0")
      .update(field)
      .update("\0")
      .update(text[field])
      .digest("base64url");
  return { title: digest("title"), description: digest("description") };
}

export function issueTextReceipt(
  receiptName: string,
  number: number,
  submitted: { title: string; description: string | null },
) {
  const name = exportTextKey(receiptName);
  const { title, description } = fingerprints(name, {
    title: submitted.title,
    // formatIssueBody sends just the footer for blank descriptions.
    description: submitted.description?.trim() ? submitted.description : "",
  });
  return { name, owner: `${number}:${title}:${description}` };
}

// A null field skips outbound initialization, including a retry after linking.
// Preserve the provider on concurrent edits and for legacy, unproven receipts.
export function recoveredIssueText(
  receipt: { name: string; owner: string } | undefined,
  remote: Text,
) {
  if (!receipt) return { title: null, description: null };
  const [, title, description] = receipt.owner.split(":");
  const current = fingerprints(receipt.name, remote);
  return {
    title: current.title === title ? remote.title : null,
    description:
      current.description === description ? remote.description : null,
  };
}

// A removed installation or task cannot consume its receipt. Keep the
// fingerprints during pauses and moves, while the original binding exists.
export function cleanupIssueTextReceipts() {
  return db.execute(sql`
    with obsolete as (
      select f.name from job_lease f
      where f.name like 'sync-export-text:%'
        and f.expires_at <= timezone('UTC', clock_timestamp())
        and not exists (
          select 1 from job_lease j
          join integration i on i.id = split_part(f.name, ':', 2)
          join task t on t.id = split_part(f.name, ':', 3)
          where j.name = 'sync-export:' || substr(f.name, length('sync-export-text:') + 1)
            and j.owner = split_part(f.owner, ':', 1)
        )
      order by f.expires_at, f.name limit 25 for update of f skip locked
    )
    delete from job_lease f using obsolete where f.name = obsolete.name
  `);
}
