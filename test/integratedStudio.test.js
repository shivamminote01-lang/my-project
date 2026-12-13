const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../modules.config.json");
const { ProjectStore } = require("../services/projectStore");
const { exportTimelineWithFfmpeg } = require("../services/ffmpegExporter");
const {
  STATUS,
  auditAllModules,
  executeLiveModuleGeneration
} = require("../services/strictModuleGuard");

test("Script & Storyboard connects to Scenes and Timeline without fake data", () => {
  const tmpFile = path.join(os.tmpdir(), `studio_proj_${Date.now()}.json`);
  const store = new ProjectStore(tmpFile);
  const proj = store.saveScriptAndBuildStoryboard({
    title: "टेस्ट फ़िल्म",
    rawText: "पहला दृश्य पहाड़ों में शुरू होता है। दूसरा दृश्य शहर में पहुंचता है।"
  });

  assert.equal(proj.scenes.length, 2);
  assert.equal(proj.storyboard.length, 2);
  assert.equal(proj.timeline.scenes.length, 2);

  store.addVideoClip({ sceneId: "scene_1", label: "Clip 1", durationSec: 4 });
  store.addAudioTrack({ sceneId: "scene_1", label: "Hindi Voice", durationSec: 4 });
  store.addTextOverlay({ sceneId: "scene_1", text: "दृश्य 1", position: "bottom" });

  const updated = store.updateScene("scene_1", { durationSec: 6, heading: "अपडेटेड सीन 1" });
  assert.equal(updated.durationSec, 6);
  assert.equal(store.getProject().timeline.scenes[0].durationSec, 6);
  assert.equal(store.getProject().timeline.videoClips.length, 1);
  assert.equal(store.getProject().timeline.audioTracks.length, 1);
  assert.equal(store.getProject().timeline.textOverlays.length, 1);

  fs.rmSync(tmpFile, { force: true });
});

test("FFmpeg export never fakes export when ffmpeg or real clip file is missing", () => {
  const proj = {
    id: "proj_test",
    timeline: {
      videoClips: [{ id: "c1", filePath: "/nonexistent/path/video.mp4", durationSec: 3 }],
      audioTracks: [],
      textOverlays: []
    }
  };

  const resMissingFile = exportTimelineWithFfmpeg({
    project: proj,
    outputDir: os.tmpdir(),
    spawnImpl: () => ({ status: 0, stdout: "ffmpeg version 6.0", stderr: "" })
  });
  assert.equal(resMissingFile.ok, false);
  assert.equal(resMissingFile.fakeExport, false);

  const resMissingFfmpeg = exportTimelineWithFfmpeg({
    project: proj,
    outputDir: os.tmpdir(),
    spawnImpl: () => {
      throw new Error("ENOENT");
    }
  });
  assert.equal(resMissingFfmpeg.ok, false);
  assert.equal(resMissingFfmpeg.ffmpegAvailable, false);
  assert.equal(resMissingFfmpeg.fakeExport, false);
});

test("All 4 open-source model modules default to NOT CONFIGURED and never return fake success", async () => {
  const report = await auditAllModules(config, {}, async () => {
    throw new Error("Should not call network without endpoint");
  });
  const byId = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));

  assert.equal(byId.script_storyboard.status, STATUS.READY);
  assert.equal(byId.timeline_editor.status, STATUS.READY);

  for (const modId of ["video_generation", "image_to_video", "image_generation", "hindi_tts"]) {
    assert.equal(byId[modId].status, STATUS.NOT_CONFIGURED);
    assert.equal(byId[modId].modelCategory, "open_source_free");

    const gen = await executeLiveModuleGeneration({
      moduleId: modId,
      payload: { prompt: "test" },
      configObj: config,
      overrides: {},
      fetchImpl: async () => {
        throw new Error("No network call");
      }
    });
    assert.equal(gen.ok, false);
    assert.equal(gen.status, STATUS.NOT_CONFIGURED);
    assert.equal(gen.fakeSuccess, false);
  }
});
