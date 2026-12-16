import { afterEach } from 'vitest';

import { resetNoticesForTests } from '../notice';

// The notice store is one per page (docs/REBUILD.md G7), so a test file's earlier notice would
// reach the next test's region; every test starts with no notice and no region.
afterEach(() => {
  resetNoticesForTests();
});
