import { purgeExpiredApplications } from "../src/store/applications.js";

const result = await purgeExpiredApplications();
console.log(`[purge-expired] purged ${result.purged} application(s)`);
