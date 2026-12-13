const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../modules.config.json");
const {
  STATUS,
  auditAllModules,
  executeLiveModuleGeneration
} = require("../services/strictModuleGuard");

test("All 4 core modules are open_source_free ready, NOT CONFIGURED without endpoint, and never report fake success", async () => {
  const report = await auditAllModules(config, {}, async () => {
    throw new Error("No network call should occur without a configured endpoint");
  });

  const map = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));
  for (const id of ["video_generation", "image_to_video", "image_generation", "hindi_tts"]) {
    assert.equal(map[id].status, STATUS.NOT_CONFIGURED);
    assert.equal(map[id].modelCategory, "open_source_free");
    assert.equal(map[id].preferOpenSourceFree, true);
    assert.equal(map[id].paidApiAllowed, false);
    assert.equal(map[id].generationAllowed, false);
    assert.equal(map[id].fakeSuccessAllowed, false);

    const genRes = await executeLiveModuleGeneration({
      moduleId: id,
      payload: { prompt: "test" },
      configObj: config,
      overrides: {},
      fetchImpl: async () => {
        throw new Error("Should not call fetch when NOT CONFIGURED");
      }
    });
    assert.equal(genRes.ok, false);
    assert.equal(genRes.status, STATUS.NOT_CONFIGURED);
    assert.equal(genRes.fakeSuccess, false);
  }
});
