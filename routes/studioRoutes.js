const path = require("path");
const express = require("express");
const config = require("../modules.config.json");
const {
  resolveModuleConfig,
  testModuleConnection,
  auditAllModules,
  executeLiveModuleGeneration
} = require("../services/strictModuleGuard");
const { ProjectStore } = require("../services/projectStore");
const { isFfmpegAvailable, exportMovieWithFfmpeg } = require("../services/ffmpegExporter");

function createStudioRouter({
  customFetch = globalThis.fetch,
  projectStore = new ProjectStore(),
  exportsDir = path.join(__dirname, "..", "exports")
} = {}) {
  const router = express.Router();

  router.get("/api/studio/meta", (req, res) => {
    res.json({
      ok: true,
      appName: config.appName,
      version: config.version,
      sections18: config.sections18,
      emotions17: config.emotions17,
      cameraAngles: config.cameraAngles,
      ffmpegAvailable: isFfmpegAvailable(),
      project: projectStore.getProject()
    });
  });

  router.get("/api/modules/status", async (req, res) => {
    const overrides = req.headers["x-module-overrides"]
      ? JSON.parse(req.headers["x-module-overrides"])
      : {};
    const report = await auditAllModules(config, overrides, customFetch);
    const proj = projectStore.getProject();
    res.json({
      ...report,
      ffmpegAvailable: isFfmpegAvailable(),
      projectSummary: {
        id: proj.id,
        title: proj.title,
        scenesCount: proj.scenes.length,
        storyboardCount: proj.storyboard.length,
        assembledScenesCount: (proj.timeline.assembledScenes || []).length,
        videoClipsCount: proj.timeline.videoClips.length,
        audioTracksCount: proj.timeline.audioTracks.length,
        textOverlaysCount: proj.timeline.textOverlays.length,
        exportsCount: proj.exports.length,
        workflow: proj.workflow
      }
    });
  });

  router.post("/api/modules/:moduleId/test-connection", async (req, res) => {
    const { moduleId } = req.params;
    const modDef = config.modules?.[moduleId];
    if (!modDef) {
      return res.status(404).json({ ok: false, status: "ERROR", message: `मॉड्यूल '${moduleId}' नहीं मिला।` });
    }
    const overrides = req.body?.endpointOverrides || {};
    const resolved = resolveModuleConfig(modDef, overrides);
    const result = await testModuleConnection(resolved, customFetch);
    res.json({ ok: result.status === "READY" || result.status === "CONNECTED", result });
  });

  router.get("/api/project", (req, res) => {
    res.json({ ok: true, project: projectStore.getProject() });
  });

  // Auto-save explicit endpoint (also auto-saved on every mutation)
  router.post("/api/project/autosave", (req, res) => {
    const saved = projectStore.save(projectStore.getProject(), { stage: "manual_autosave" });
    res.json({
      ok: true,
      status: "READY",
      message: "प्रोजेक्ट Auto-Save हो गया।",
      lastAutoSavedAt: saved.lastAutoSavedAt,
      project: saved
    });
  });

  // Resume workflow from saved checkpoint
  router.post("/api/project/resume", (req, res) => {
    const info = projectStore.resumeProjectWorkflow();
    res.json({
      ok: true,
      status: "READY",
      message: `प्रोजेक्ट स्टेज '${info.resumedFromStage}' से Resume हो गया।`,
      ...info
    });
  });

  // Update Story Bible (Characters, Locations, Environment, Premise)
  router.post("/api/story/bible", (req, res) => {
    const project = projectStore.updateStorySetup(req.body || {});
    res.json({ ok: true, status: "READY", message: "Story Bible अपडेट हुई।", project });
  });

  router.post("/api/story/characters", (req, res) => {
    const character = projectStore.addCharacter(req.body || {});
    res.status(201).json({ ok: true, status: "READY", character, project: projectStore.getProject() });
  });

  router.post("/api/story/locations", (req, res) => {
    const location = projectStore.addLocation(req.body || {});
    res.status(201).json({ ok: true, status: "READY", location, project: projectStore.getProject() });
  });

  // Automatic end-to-end workflow: Story -> Characters/Locations/Env/17 Emotions -> Scenes -> Storyboard -> Timeline
  router.post("/api/workflow/story-to-movie", (req, res) => {
    const rawStory = req.body?.rawStory !== undefined ? req.body.rawStory : projectStore.getProject().story.rawStory;
    if (!rawStory || !String(rawStory).trim()) {
      return res.status(400).json({
        ok: false,
        status: "ERROR",
        message: "कहानी (Story) खाली है। कृपया स्वचालित वर्कफ़्लो के लिए कहानी दर्ज करें।"
      });
    }
    const project = projectStore.runAutomaticStoryToMovieWorkflow(req.body || {});
    res.json({
      ok: true,
      status: "READY",
      message: `स्वचालित वर्कफ़्लो पूर्ण: ${project.scenes.length} सीन, स्टोरीबोर्ड और टाइमलाइन तैयार किए गए।`,
      project
    });
  });

  // Scene detail editing (Dialogue, Camera Angle, Action, Background, Voice, 17 Emotions)
  router.patch("/api/scenes/:sceneId", (req, res) => {
    const updated = projectStore.updateSceneDetails(req.params.sceneId, req.body || {});
    if (!updated) {
      return res.status(404).json({ ok: false, status: "ERROR", message: "सीन नहीं मिला।" });
    }
    res.json({
      ok: true,
      status: "READY",
      message: `सीन (${updated.heading}) अपडेट हुआ।`,
      scene: updated,
      project: projectStore.getProject()
    });
  });

  router.post("/api/scenes/:sceneId/fail", (req, res) => {
    const failed = projectStore.markSceneFailed(req.params.sceneId, req.body?.reason || "Scene step failed");
    if (!failed) {
      return res.status(404).json({ ok: false, status: "ERROR", message: "सीन नहीं मिला।" });
    }
    res.json({ ok: true, status: "ERROR", scene: failed, project: projectStore.getProject() });
  });

  router.post("/api/scenes/:sceneId/retry", (req, res) => {
    const retried = projectStore.retryFailedScene(req.params.sceneId);
    if (!retried) {
      return res.status(404).json({ ok: false, status: "ERROR", message: "सीन नहीं मिला।" });
    }
    res.json({
      ok: true,
      status: "READY",
      message: `सीन (${retried.heading}) सफलतापूर्वक Retry हो गया।`,
      scene: retried,
      project: projectStore.getProject()
    });
  });

  // Timeline Editor elements
  router.post("/api/timeline/clips", (req, res) => {
    const clip = projectStore.addVideoClip(req.body || {});
    res.status(201).json({ ok: true, status: "READY", clip, project: projectStore.getProject() });
  });

  router.delete("/api/timeline/clips/:clipId", (req, res) => {
    const removed = projectStore.removeVideoClip(req.params.clipId);
    if (!removed) return res.status(404).json({ ok: false, message: "क्लिप नहीं मिली।" });
    res.json({ ok: true, status: "READY", project: projectStore.getProject() });
  });

  router.post("/api/timeline/audio", (req, res) => {
    const track = projectStore.addAudioTrack(req.body || {});
    res.status(201).json({ ok: true, status: "READY", track, project: projectStore.getProject() });
  });

  router.delete("/api/timeline/audio/:trackId", (req, res) => {
    const removed = projectStore.removeAudioTrack(req.params.trackId);
    if (!removed) return res.status(404).json({ ok: false, message: "ऑडियो ट्रैक नहीं मिला।" });
    res.json({ ok: true, status: "READY", project: projectStore.getProject() });
  });

  router.post("/api/timeline/texts", (req, res) => {
    const overlay = projectStore.addTextOverlay(req.body || {});
    res.status(201).json({ ok: true, status: "READY", overlay, project: projectStore.getProject() });
  });

  router.delete("/api/timeline/texts/:textId", (req, res) => {
    const removed = projectStore.removeTextOverlay(req.params.textId);
    if (!removed) return res.status(404).json({ ok: false, message: "टेक्स्ट ओवरले नहीं मिला।" });
    res.json({ ok: true, status: "READY", project: projectStore.getProject() });
  });

  // Real FFmpeg MP4 Export
  router.post("/api/timeline/export-mp4", (req, res) => {
    const proj = projectStore.getProject();
    const out = exportMovieWithFfmpeg({
      project: proj,
      outputDir: exportsDir,
      outputFilename: req.body?.outputFilename
    });
    if (!out.ok) {
      return res.status(out.status === "NOT CONFIGURED" ? 400 : 500).json(out);
    }
    projectStore.recordRealExport(out.exportRecord);
    res.json({ ...out, project: projectStore.getProject() });
  });

  // External AI Generation routes (kept NOT CONFIGURED / blocked without real model endpoint; zero fake generation)
  const aiRoutes = [
    ["/api/generate/video", "video_generation"],
    ["/api/generate/image-to-video", "image_to_video"],
    ["/api/generate/image", "image_generation"],
    ["/api/generate/hindi-tts", "hindi_tts"]
  ];

  for (const [routePath, moduleId] of aiRoutes) {
    router.post(routePath, async (req, res) => {
      const overrides = req.body?.endpointOverrides || {};
      const payload = req.body?.payload || req.body || {};
      const result = await executeLiveModuleGeneration({
        moduleId,
        payload,
        configObj: config,
        overrides,
        fetchImpl: customFetch
      });
      const httpCode = result.ok ? 200 : result.status === "NOT CONFIGURED" ? 503 : 502;
      res.status(httpCode).json(result);
    });
  }

  return router;
}

module.exports = { createStudioRouter };
