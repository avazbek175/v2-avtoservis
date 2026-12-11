import { pool } from "./pool";
import { createDb } from "./sql";

export const db = createDb(pool);
export { pool } from "./pool";
export { getDbQueryCount, resetDbQueryCount, toPgPlaceholders } from "./sql";
export type { DbApi, Statement } from "./sql";
