import bcrypt from "../../../apps/api/node_modules/bcryptjs/index.js";

// Real bcrypt at its lowest cost. Hashing at the production cost took most of
// the time in every test that signs a user in.
const TEST_COST = 4;

export default {
  ...bcrypt,
  hash: (value: string) => bcrypt.hash(value, TEST_COST),
};
