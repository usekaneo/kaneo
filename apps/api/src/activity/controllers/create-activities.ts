import { sql } from "drizzle-orm";
import db from "../../database";
import { activityTable } from "../../database/schema";

type NewActivity = typeof activityTable.$inferInsert;

const utcClockNow = sql`(clock_timestamp() AT TIME ZONE 'utc')`;

// Postgres caps a statement at 65535 bind parameters and each row binds a
// handful of columns, so a batch that scales with a project's task count has
// to be chunked rather than sent as one statement.
const INSERT_CHUNK_SIZE = 500;

async function createActivities(
  activities: NewActivity[],
  database: Pick<typeof db, "insert"> = db,
) {
  const timestamped = activities.map((activity) => ({
    ...activity,
    createdAt: activity.createdAt ?? utcClockNow,
  }));
  for (let index = 0; index < timestamped.length; index += INSERT_CHUNK_SIZE) {
    await database
      .insert(activityTable)
      .values(timestamped.slice(index, index + INSERT_CHUNK_SIZE));
  }
}

export default createActivities;
