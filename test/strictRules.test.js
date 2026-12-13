const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../modules.config.json");
const {
  STATUS,
  auditAllModules,
  executeLiveModuleGeneration
} = require("../services/strictModuleGuard");

test("Rules 1-3: Missing Video, Image-to-Video, Image Gen, and Hindi TTS return NOT CONFIGURED", async () => {
  const report = await auditAllModules(config, {}, async () => {
    throw new Error("Should not call fetch when endpoint is not configured");
  });

  const byId = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));
  assert.equal(byId.video_generation.status, STATUS.NOT_CONFIGURED);
  assert.equal(byId.image_to_video.status, STATUS.NOT_CONFIGURED);
  assert.equal(byId.image_generation.status, STATUS.NOT_CONFIGURED);
  assert.equal(byId.hindi_tts.status, STATUS.NOT_CONFIGURED);
  assert.equal(report.summary.mockGenerationAllowed, false);
});

test("Rules 4-5: Never generates fake video/audio/results when endpoint is missing", async () => {
  for (const modId of ["video_generation", "image_to_video", "image_generation", "hindi_tts"]) {
    const res = await executeLiveModuleGeneration({
      moduleId: modId,
      payload: { prompt: "Test prompt" },
      configObj: config,
      overrides: {},
      fetchImpl: async () => {
        throw new Error("Network should not be called without endpoint");
      }
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, STATUS.NOT_CONFIGURED);
    assert.equal(res.mockGenerated, false);
    assert.equal(res.data, null);
  }
});

test("Rule 6: Accurately reports CONNECTED, ERROR, and READY states", async () => {
  const mockFetch = async (url) => {
    if (url.startsWith("https://ready-model.example.com/health")) {
      return { ok: true, status: 200, json: async () => ({ status: "READY", ready: true }) };
    }
    if (url.startsWith("https://connected-only.example.com/health")) {
      return { ok: true, status: 200, json: async () => ({ status: "CONNECTED", ready: false }) };
    }
    if (url.startsWith("https://broken-model.example.com/health")) {
      return { ok: false, status: 503, json: async () => ({ error: "Down" }) };
    }
    throw new Error("Connection refused");
  };

  const report = await auditAllModules(
    config,
    {
      video_generation: { endpoint: "https://ready-model.example.com" },
      image_generation: { endpoint: "https://connected-only.example.com" },
      hindi_tts: { endpoint: "https://broken-model.example.com" }
    },
    mockFetch
  );

  const byId = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));
  assert.equal(byId.video_generation.status, STATUS.READY);
  assert.equal(byId.image_generation.status, STATUS.CONNECTED);
  assert.equal(byId.hindi_tts.status, STATUS.ERROR);
  assert.equal(byId.image_to_video.status, STATUS.NOT_CONFIGURED);
});

test("Rule 5 & 8: Live generation succeeds only when endpoint returns real output; preserves all modules", async () => {
  const liveRes = await executeLiveModuleGeneration({
    moduleId: "hindi_tts",
    payload: { text: "नमस्ते" },
    configObj: config,
    overrides: { hindi_tts: { endpoint: "https://live-tts.example.com", apiKey: "live-key" } },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ audioBase64: "REAL_WAV_BYTES_BASE64", mock: false })
    })
  });

  assert.equal(liveRes.ok, true);
  assert.equal(liveRes.liveVerified, true);
  assert.equal(liveRes.mockGenerated, false);
  assert.equal(liveRes.data.audioBase64, "REAL_WAV_BYTES_BASE64");
  assert.ok(config.modules.script_storyboard.preservesExistingFeatures);
  assert.ok(config.modules.timeline_editor.preservesExistingFeatures);
});
