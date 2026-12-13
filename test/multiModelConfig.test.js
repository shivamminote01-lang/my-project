const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../modules.config.json");
const {
  STATUS,
  AUTH_MODES,
  resolveModuleConfig,
  testModuleConnection,
  auditAllModules,
  executeLiveModuleGeneration
} = require("../services/strictModuleGuard");

test("All 4 core modules default to NOT CONFIGURED, open-source/free priority, and paid API disabled", async () => {
  const report = await auditAllModules(config, {}, async () => {
    throw new Error("Should not call fetch when unconfigured");
  });

  const byId = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));
  for (const id of ["video_generation", "image_to_video", "image_generation", "hindi_tts"]) {
    assert.equal(byId[id].status, STATUS.NOT_CONFIGURED);
    assert.equal(byId[id].preferOpenSourceFree, true);
    assert.equal(byId[id].paidApiAllowed, false);
    assert.equal(byId[id].generationAllowed, false);
    assert.equal(byId[id].mockGenerationAllowed, false);
  }
});

test("Paid API is blocked by default even when an endpoint is supplied", async () => {
  const res = await executeLiveModuleGeneration({
    moduleId: "image_generation",
    payload: { prompt: "Test" },
    configObj: config,
    overrides: {
      image_generation: {
        endpoint: "https://example.org",
        modelTier: "paid",
        allowPaid: false
      }
    },
    fetchImpl: async () => {
      throw new Error("Should not call paid endpoint when paid API is disabled by default");
    }
  });

  assert.equal(res.ok, false);
  assert.equal(res.status, STATUS.NOT_CONFIGURED);
  assert.equal(res.mockGenerated, false);
});

test("Supports none, api_key (.env), and bearer (.env) auth modes and per-module Connection Test", async () => {
  process.env.VIDEO_GEN_API_KEY = "env-video-key";
  process.env.HINDI_TTS_BEARER_TOKEN = "env-tts-bearer";

  const seenAuthHeaders = {};
  const mockFetch = async (url, opts) => {
    seenAuthHeaders[url] = opts.headers;
    return {
      ok: true,
      status: 200,
      json: async () => ({ status: "READY", ready: true })
    };
  };

  const videoResolved = resolveModuleConfig(config.modules.video_generation, {
    video_generation: { endpoint: "https://video.local.test", authMode: AUTH_MODES.API_KEY }
  });
  const videoTest = await testModuleConnection(videoResolved, mockFetch);
  assert.equal(videoTest.status, STATUS.READY);
  assert.equal(seenAuthHeaders["https://video.local.test/health"]["X-API-Key"], "env-video-key");

  const ttsResolved = resolveModuleConfig(config.modules.hindi_tts, {
    hindi_tts: { endpoint: "https://tts.local.test", authMode: AUTH_MODES.BEARER }
  });
  const ttsTest = await testModuleConnection(ttsResolved, mockFetch);
  assert.equal(ttsTest.status, STATUS.READY);
  assert.equal(seenAuthHeaders["https://tts.local.test/health"].Authorization, "Bearer env-tts-bearer");

  const i2vResolved = resolveModuleConfig(config.modules.image_to_video, {
    image_to_video: { endpoint: "https://i2v.local.test", authMode: AUTH_MODES.NONE }
  });
  const i2vTest = await testModuleConnection(i2vResolved, mockFetch);
  assert.equal(i2vTest.status, STATUS.READY);
  assert.equal(seenAuthHeaders["https://i2v.local.test/health"].Authorization, undefined);
  assert.equal(seenAuthHeaders["https://i2v.local.test/health"]["X-API-Key"], undefined);

  delete process.env.VIDEO_GEN_API_KEY;
  delete process.env.HINDI_TTS_BEARER_TOKEN;
});
