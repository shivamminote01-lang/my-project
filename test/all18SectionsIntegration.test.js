const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const config = require("../modules.config.json");
const { VALID_EMOTIONS, ProjectStore } = require("../services/projectStore");
const { exportMovieWithFfmpeg } = require("../services/ffmpegExporter");
const { STATUS, auditAllModules, executeLiveModuleGeneration } = require("../services/strictModuleGuard");

test("18 sections, 17 emotions, story-to-movie workflow, scene fields, auto-save/resume/retry integrate cleanly", () => {
  assert.equal(config.sections18.length, 18);
  assert.equal(VALID_EMOTIONS.length, 17);

  const tmpFile = path.join(os.tmpdir(), `mega_studio_18_${Date.now()}.json`);
  const store = new ProjectStore(tmpFile);

  store.addCharacter({
    name: "आरव",
    role: "Protagonist",
    appearanceLock: "short black hair, scar on left brow",
    wardrobeLock: "olive jacket",
    defaultEmotion: "determination",
    voiceProfile: "Hindi Deep Baritone"
  });
  store.addLocation({
    name: "मनाली घाटी",
    settingType: "Mountain Valley",
    description: "Pine trees and misty ridge"
  });

  const proj = store.runAutomaticStoryToMovieWorkflow({
    title: "हिमालय की यात्रा",
    rawStory: "आरव ने घाटी में कदम रखा। अचानक तूफान ने रास्ता रोक लिया।",
    environment: { timeOfDay: "evening", weather: "storm", lightingMood: "dramatic" }
  });

  assert.equal(proj.autoSaveEnabled, true);
  assert.equal(proj.scenes.length, 2);
  assert.equal(proj.storyboard.length, 2);
  assert.equal(proj.timeline.assembledScenes.length, 2);

  // Edit scene 1 details: Dialogue, Camera Angle, Action, Background, Voice, 17 Emotions
  const edited = store.updateSceneDetails("scene_1", {
    dialogue: "हम पीछे नहीं हटेंगे।",
    emotion: "triumph",
    cameraAngle: "Low Angle",
    action: "आरव चट्टान पर खड़ा होकर आगे बढ़ता है",
    background: "कोहरे से ढकी पहाड़ी पृष्ठभूमि",
    voice: { voiceProfile: "Hindi Heroic Voice" }
  });
  assert.equal(edited.emotion, "triumph");
  assert.equal(edited.cameraAngle, "Low Angle");
  assert.equal(store.getProject().timeline.assembledScenes[0].emotion, "triumph");

  // Mark failed & retry
  store.markSceneFailed("scene_2", "Simulated step failure");
  assert.equal(store.getProject().scenes[1].status, "FAILED");
  const retried = store.retryFailedScene("scene_2");
  assert.equal(retried.status, "READY");
  assert.equal(retried.attempts, 1);

  // Resume checkpoint
  const resumed = store.resumeProjectWorkflow();
  assert.equal(resumed.project.workflow.canResume, true);

  fs.rmSync(tmpFile, { force: true });
});

test("FFmpeg MP4 export blocks fake export when ffmpeg or real clip is missing", () => {
  const proj = {
    id: "proj_ff",
    timeline: {
      assembledScenes: [],
      videoClips: [{ id: "vc1", filePath: "/missing/video.mp4", durationSec: 4 }],
      audioTracks: [],
      textOverlays: []
    }
  };
  const noClip = exportMovieWithFfmpeg({
    project: proj,
    outputDir: os.tmpdir(),
    spawnImpl: () => ({ status: 0, stdout: "ffmpeg", stderr: "" })
  });
  assert.equal(noClip.ok, false);
  assert.equal(noClip.fakeExport, false);
});

test("External AI modules remain NOT CONFIGURED when unavailable and never return fake AI generation", async () => {
  const report = await auditAllModules(config, {}, async () => {
    throw new Error("Should not fetch without endpoint");
  });
  const map = Object.fromEntries(report.modules.map((m) => [m.moduleId, m]));
  for (const id of ["video_generation", "image_to_video", "image_generation", "hindi_tts"]) {
    assert.equal(map[id].status, STATUS.NOT_CONFIGURED);
    const res = await executeLiveModuleGeneration({
      moduleId: id,
      payload: { prompt: "x" },
      configObj: config,
      fetchImpl: async () => {
        throw new Error("No network");
      }
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, STATUS.NOT_CONFIGURED);
    assert.equal(res.mockGenerated, false);
    assert.equal(res.fakeSuccess, false);
  }
});
