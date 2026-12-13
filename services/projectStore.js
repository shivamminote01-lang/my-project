const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DEFAULT_DATA_FILE = path.join(__dirname, "..", "data", "project.json");
const VALID_EMOTIONS = [
  "neutral", "joy", "sadness", "anger", "fear", "surprise", "disgust",
  "anticipation", "trust", "determination", "hope", "nostalgia", "anxiety",
  "awe", "compassion", "sarcasm", "triumph"
];

function detectEmotionFromText(text) {
  const t = String(text || "").toLowerCase();
  if (/जीत|सफल|विजय|triumph|victory/.test(t)) return "triumph";
  if (/खुश|हंस|आनंद|joy|happy/.test(t)) return "joy";
  if (/उदास|रो|दुख|आंसू|sad/.test(t)) return "sadness";
  if (/गुस्सा|क्रोध|अक्रोश|anger|angry/.test(t)) return "anger";
  if (/डर|भय|खतरा|fear|afraid/.test(t)) return "fear";
  if (/हैरान|अचंभ|चौं|surprise/.test(t)) return "surprise";
  if (/चिंत|बेचैन|तनाव|anxiety/.test(t)) return "anxiety";
  if (/आशा|उम्मीद|hope/.test(t)) return "hope";
  if (/संकल्प|दृढ़|determination/.test(t)) return "determination";
  if (/याद|अतीत|nostalgia/.test(t)) return "nostalgia";
  if (/अद्भुत|विशाल|भव्य|awe/.test(t)) return "awe";
  if (/करुणा|दया|compassion/.test(t)) return "compassion";
  return "neutral";
}

function createInitialProject(title = "AI Mega Movie Studio Project") {
  const now = new Date().toISOString();
  return {
    id: "proj_" + crypto.randomBytes(4).toString("hex"),
    title,
    createdAt: now,
    updatedAt: now,
    autoSaveEnabled: true,
    lastAutoSavedAt: now,
    workflow: {
      currentStage: "setup",
      completedStages: [],
      lastActiveSceneId: null,
      failedSceneIds: [],
      canResume: false
    },
    story: {
      title,
      logline: "",
      genre: "Drama",
      language: "hi",
      rawStory: ""
    },
    characters: [],
    locations: [],
    environment: {
      timeOfDay: "day",
      weather: "clear",
      lightingMood: "natural",
      notes: ""
    },
    scenes: [],
    storyboard: [],
    timeline: {
      fps: 24,
      resolution: "1280x720",
      assembledScenes: [],
      videoClips: [],
      audioTracks: [],
      textOverlays: [],
      updatedAt: now
    },
    exports: []
  };
}

class ProjectStore {
  constructor(filePath = DEFAULT_DATA_FILE) {
    this.filePath = filePath;
    this.project = this.loadOrInit();
  }

  loadOrInit() {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
        if (parsed && typeof parsed === "object" && parsed.id) {
          return parsed;
        }
      }
    } catch {
      // fall through to clean initialization
    }
    const fresh = createInitialProject();
    this.save(fresh, { autoSave: true, stage: "initialized" });
    return fresh;
  }

  save(nextProject = this.project, meta = {}) {
    const now = new Date().toISOString();
    const prevWorkflow = (this.project && this.project.workflow) || {};
    const nextWorkflow = {
      ...prevWorkflow,
      ...(meta.workflow || {}),
      currentStage: meta.stage || prevWorkflow.currentStage || "editing",
      lastActiveSceneId:
        meta.activeSceneId !== undefined ? meta.activeSceneId : prevWorkflow.lastActiveSceneId || null,
      canResume: true
    };
    this.project = {
      ...nextProject,
      workflow: nextWorkflow,
      autoSaveEnabled: true,
      lastAutoSavedAt: now,
      updatedAt: now
    };
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.project, null, 2), "utf8");
    return this.project;
  }

  getProject() {
    return this.project;
  }

  updateStorySetup({ title, logline, genre, language, rawStory, environment, characters, locations }) {
    if (title !== undefined && String(title).trim()) {
      this.project.title = String(title).trim();
      this.project.story.title = String(title).trim();
    }
    if (logline !== undefined) this.project.story.logline = String(logline).trim();
    if (genre !== undefined) this.project.story.genre = String(genre).trim() || "Drama";
    if (language !== undefined) this.project.story.language = String(language).trim() || "hi";
    if (rawStory !== undefined) this.project.story.rawStory = String(rawStory);

    if (environment && typeof environment === "object") {
      this.project.environment = {
        ...this.project.environment,
        ...environment
      };
    }

    if (Array.isArray(characters)) {
      this.project.characters = characters.map((c, idx) => ({
        id: c.id || `char_${idx + 1}`,
        name: String(c.name || `पात्र ${idx + 1}`).trim(),
        role: String(c.role || "Lead").trim(),
        appearanceLock: String(c.appearanceLock || "").trim(),
        wardrobeLock: String(c.wardrobeLock || "").trim(),
        defaultEmotion: VALID_EMOTIONS.includes(c.defaultEmotion) ? c.defaultEmotion : "neutral",
        voiceProfile: String(c.voiceProfile || "Hindi Narrator / Character Voice").trim()
      }));
    }

    if (Array.isArray(locations)) {
      this.project.locations = locations.map((l, idx) => ({
        id: l.id || `loc_${idx + 1}`,
        name: String(l.name || `स्थान ${idx + 1}`).trim(),
        settingType: String(l.settingType || "Interior / Exterior").trim(),
        description: String(l.description || "").trim()
      }));
    }

    return this.save(this.project, { stage: "story_bible_updated" });
  }

  addCharacter(charInput) {
    const idx = this.project.characters.length + 1;
    const item = {
      id: "char_" + crypto.randomBytes(3).toString("hex"),
      name: String(charInput.name || `पात्र ${idx}`).trim(),
      role: String(charInput.role || "Supporting").trim(),
      appearanceLock: String(charInput.appearanceLock || "").trim(),
      wardrobeLock: String(charInput.wardrobeLock || "").trim(),
      defaultEmotion: VALID_EMOTIONS.includes(charInput.defaultEmotion) ? charInput.defaultEmotion : "neutral",
      voiceProfile: String(charInput.voiceProfile || "Hindi Voice").trim()
    };
    this.project.characters.push(item);
    this.save(this.project, { stage: "characters_updated" });
    return item;
  }

  addLocation(locInput) {
    const idx = this.project.locations.length + 1;
    const item = {
      id: "loc_" + crypto.randomBytes(3).toString("hex"),
      name: String(locInput.name || `स्थान ${idx}`).trim(),
      settingType: String(locInput.settingType || "Location").trim(),
      description: String(locInput.description || "").trim()
    };
    this.project.locations.push(item);
    this.save(this.project, { stage: "locations_updated" });
    return item;
  }

  // Automatic end-to-end workflow from Story -> Characters/Locations/Environment/17 Emotions -> Scenes -> Storyboard -> Timeline plan
  runAutomaticStoryToMovieWorkflow(input = {}) {
    if (input.title) {
      this.project.title = String(input.title).trim();
      this.project.story.title = this.project.title;
    }
    if (input.logline !== undefined) this.project.story.logline = String(input.logline).trim();
    if (input.language !== undefined) this.project.story.language = String(input.language).trim() || "hi";

    const storyText = String(input.rawStory !== undefined ? input.rawStory : this.project.story.rawStory || "").trim();
    this.project.story.rawStory = storyText;

    if (input.environment && typeof input.environment === "object") {
      this.project.environment = { ...this.project.environment, ...input.environment };
    }

    if (Array.isArray(input.characters) && input.characters.length > 0) {
      this.project.characters = input.characters.map((c, i) => ({
        id: c.id || `char_${i + 1}`,
        name: String(c.name || `पात्र ${i + 1}`).trim(),
        role: String(c.role || "Lead").trim(),
        appearanceLock: String(c.appearanceLock || "").trim(),
        wardrobeLock: String(c.wardrobeLock || "").trim(),
        defaultEmotion: VALID_EMOTIONS.includes(c.defaultEmotion) ? c.defaultEmotion : "neutral",
        voiceProfile: String(c.voiceProfile || "Hindi Voice").trim()
      }));
    }

    if (Array.isArray(input.locations) && input.locations.length > 0) {
      this.project.locations = input.locations.map((l, i) => ({
        id: l.id || `loc_${i + 1}`,
        name: String(l.name || `स्थान ${i + 1}`).trim(),
        settingType: String(l.settingType || "Set").trim(),
        description: String(l.description || "").trim()
      }));
    }

    const segments = storyText
      ? storyText
          .split(/\n\s*\n|(?<=[।.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const primaryChar = this.project.characters[0] || {
      id: "char_default",
      name: "मुख्य पात्र",
      appearanceLock: "Consistent character identity",
      wardrobeLock: "Consistent outfit",
      defaultEmotion: "neutral",
      voiceProfile: "Hindi Narrator"
    };
    const primaryLoc = this.project.locations[0] || {
      id: "loc_default",
      name: "मुख्य स्थान",
      description: ""
    };
    const env = this.project.environment || {
      timeOfDay: "day",
      weather: "clear",
      lightingMood: "natural"
    };

    const cameraCycle = config_camera_angles();

    const scenes = segments.map((seg, idx) => {
      const detectedEmotion = VALID_EMOTIONS.includes(input.emotion)
        ? input.emotion
        : detectEmotionFromText(seg);
      const charObj = this.project.characters[idx % Math.max(1, this.project.characters.length)] || primaryChar;
      const locObj = this.project.locations[idx % Math.max(1, this.project.locations.length)] || primaryLoc;
      const camAngle = cameraCycle[idx % cameraCycle.length];
      const durationSec = Math.max(3, Math.min(20, Math.round(seg.length / 10) || 5));

      return {
        id: `scene_${idx + 1}`,
        order: idx + 1,
        heading: `सीन ${idx + 1}: ${locObj.name}`,
        characterId: charObj.id,
        characterName: charObj.name,
        characterConsistencyNote: `${charObj.name} | ${charObj.appearanceLock} | ${charObj.wardrobeLock}`.trim(),
        locationId: locObj.id,
        locationName: locObj.name,
        environment: { ...env },
        emotion: detectedEmotion,
        dialogue: seg,
        cameraAngle: camAngle,
        action: `${charObj.name} (${detectedEmotion}) performs action at ${locObj.name} (${env.timeOfDay}, ${env.weather})`,
        background: `${locObj.name} background with ${env.lightingMood} lighting and ${env.weather} ambience`,
        voice: {
          language: this.project.story.language || "hi",
          speaker: charObj.name,
          voiceProfile: charObj.voiceProfile,
          emotion: detectedEmotion,
          scriptLine: seg
        },
        durationSec,
        status: "READY",
        attempts: 0,
        lastError: null,
        updatedAt: new Date().toISOString()
      };
    });

    const storyboard = scenes.map((sc) => ({
      id: `sb_${sc.order}`,
      sceneId: sc.id,
      order: sc.order,
      shotType: sc.cameraAngle,
      characterName: sc.characterName,
      locationName: sc.locationName,
      emotion: sc.emotion,
      action: sc.action,
      dialogue: sc.dialogue,
      background: sc.background,
      durationSec: sc.durationSec,
      updatedAt: sc.updatedAt
    }));

    // Auto-assemble scene blocks into timeline sequence (preserving any existing videoClips/audioTracks/textOverlays)
    let cursorSec = 0;
    const assembledScenes = scenes.map((sc) => {
      const entry = {
        sceneId: sc.id,
        order: sc.order,
        heading: sc.heading,
        characterName: sc.characterName,
        locationName: sc.locationName,
        emotion: sc.emotion,
        cameraAngle: sc.cameraAngle,
        dialogue: sc.dialogue,
        action: sc.action,
        background: sc.background,
        startSec: cursorSec,
        durationSec: sc.durationSec,
        status: sc.status
      };
      cursorSec += sc.durationSec;
      return entry;
    });

    this.project.scenes = scenes;
    this.project.storyboard = storyboard;
    this.project.timeline.assembledScenes = assembledScenes;
    this.project.timeline.updatedAt = new Date().toISOString();

    return this.save(this.project, {
      stage: "automatic_workflow_completed",
      activeSceneId: scenes[0] ? scenes[0].id : null,
      workflow: {
        currentStage: "automatic_workflow_completed",
        completedStages: [
          "story",
          "characters_locations_environment",
          "emotions_17",
          "scenes_dialogue_camera_action_bg_voice",
          "storyboard",
          "timeline_assembled"
        ],
        lastActiveSceneId: scenes[0] ? scenes[0].id : null,
        failedSceneIds: [],
        canResume: true
      }
    });
  }

  updateSceneDetails(sceneId, patch = {}) {
    const idx = this.project.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return null;

    const cur = this.project.scenes[idx];
    const nextEmotion =
      patch.emotion && VALID_EMOTIONS.includes(patch.emotion) ? patch.emotion : cur.emotion;

    const updated = {
      ...cur,
      heading: patch.heading !== undefined ? String(patch.heading) : cur.heading,
      characterName: patch.characterName !== undefined ? String(patch.characterName) : cur.characterName,
      locationName: patch.locationName !== undefined ? String(patch.locationName) : cur.locationName,
      emotion: nextEmotion,
      dialogue: patch.dialogue !== undefined ? String(patch.dialogue) : cur.dialogue,
      cameraAngle: patch.cameraAngle !== undefined ? String(patch.cameraAngle) : cur.cameraAngle,
      action: patch.action !== undefined ? String(patch.action) : cur.action,
      background: patch.background !== undefined ? String(patch.background) : cur.background,
      voice: {
        ...(cur.voice || {}),
        ...(patch.voice && typeof patch.voice === "object" ? patch.voice : {}),
        emotion: nextEmotion,
        scriptLine: patch.dialogue !== undefined ? String(patch.dialogue) : (cur.voice && cur.voice.scriptLine) || cur.dialogue
      },
      durationSec:
        patch.durationSec !== undefined && Number(patch.durationSec) > 0
          ? Number(patch.durationSec)
          : cur.durationSec,
      status: patch.status || cur.status || "READY",
      lastError: patch.status === "FAILED" ? (patch.lastError || "Scene step failed") : null,
      updatedAt: new Date().toISOString()
    };

    this.project.scenes[idx] = updated;
    this.syncScenesToStoryboardAndTimeline();
    this.save(this.project, { stage: "scene_edited", activeSceneId: sceneId });
    return updated;
  }

  markSceneFailed(sceneId, reason = "Scene processing failed") {
    const idx = this.project.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return null;
    this.project.scenes[idx] = {
      ...this.project.scenes[idx],
      status: "FAILED",
      lastError: String(reason),
      updatedAt: new Date().toISOString()
    };
    const failedIds = new Set(this.project.workflow.failedSceneIds || []);
    failedIds.add(sceneId);
    this.syncScenesToStoryboardAndTimeline();
    this.save(this.project, {
      stage: "scene_failed",
      activeSceneId: sceneId,
      workflow: { failedSceneIds: Array.from(failedIds) }
    });
    return this.project.scenes[idx];
  }

  retryFailedScene(sceneId) {
    const idx = this.project.scenes.findIndex((s) => s.id === sceneId);
    if (idx === -1) return null;
    const prev = this.project.scenes[idx];
    const retried = {
      ...prev,
      status: "READY",
      lastError: null,
      attempts: (Number(prev.attempts) || 0) + 1,
      updatedAt: new Date().toISOString()
    };
    this.project.scenes[idx] = retried;
    const remainingFailed = this.project.scenes.filter((s) => s.status === "FAILED").map((s) => s.id);
    this.syncScenesToStoryboardAndTimeline();
    this.save(this.project, {
      stage: "scene_retried",
      activeSceneId: sceneId,
      workflow: { failedSceneIds: remainingFailed }
    });
    return retried;
  }

  resumeProjectWorkflow() {
    const nextFailed = this.project.scenes.find((s) => s.status === "FAILED");
    const targetSceneId =
      (nextFailed && nextFailed.id) ||
      this.project.workflow.lastActiveSceneId ||
      (this.project.scenes[0] && this.project.scenes[0].id) ||
      null;

    this.save(this.project, {
      stage: "resumed",
      activeSceneId: targetSceneId,
      workflow: { canResume: true, lastActiveSceneId: targetSceneId }
    });

    return {
      resumedFromStage: this.project.workflow.currentStage,
      activeSceneId: targetSceneId,
      failedSceneIds: this.project.scenes.filter((s) => s.status === "FAILED").map((s) => s.id),
      project: this.project
    };
  }

  syncScenesToStoryboardAndTimeline() {
    this.project.storyboard = this.project.scenes.map((sc) => ({
      id: `sb_${sc.order}`,
      sceneId: sc.id,
      order: sc.order,
      shotType: sc.cameraAngle,
      characterName: sc.characterName,
      locationName: sc.locationName,
      emotion: sc.emotion,
      action: sc.action,
      dialogue: sc.dialogue,
      background: sc.background,
      durationSec: sc.durationSec,
      updatedAt: sc.updatedAt
    }));

    let cursorSec = 0;
    this.project.timeline.assembledScenes = this.project.scenes.map((sc) => {
      const item = {
        sceneId: sc.id,
        order: sc.order,
        heading: sc.heading,
        characterName: sc.characterName,
        locationName: sc.locationName,
        emotion: sc.emotion,
        cameraAngle: sc.cameraAngle,
        dialogue: sc.dialogue,
        action: sc.action,
        background: sc.background,
        startSec: cursorSec,
        durationSec: sc.durationSec,
        status: sc.status
      };
      cursorSec += sc.durationSec;
      return item;
    });
    this.project.timeline.updatedAt = new Date().toISOString();
  }

  addVideoClip({ sceneId = null, label, sourceUrl = "", filePath = "", startSec = 0, durationSec = 5 }) {
    const clip = {
      id: "vclip_" + crypto.randomBytes(4).toString("hex"),
      sceneId,
      label: String(label || "Video Clip").trim(),
      sourceUrl: String(sourceUrl || "").trim(),
      filePath: String(filePath || "").trim(),
      startSec: Math.max(0, Number(startSec) || 0),
      durationSec: Math.max(0.5, Number(durationSec) || 5),
      createdAt: new Date().toISOString()
    };
    this.project.timeline.videoClips.push(clip);
    this.save(this.project, { stage: "timeline_clip_added", activeSceneId: sceneId });
    return clip;
  }

  removeVideoClip(clipId) {
    const before = this.project.timeline.videoClips.length;
    this.project.timeline.videoClips = this.project.timeline.videoClips.filter((c) => c.id !== clipId);
    const removed = this.project.timeline.videoClips.length < before;
    if (removed) this.save(this.project, { stage: "timeline_clip_removed" });
    return removed;
  }

  addAudioTrack({ sceneId = null, label, sourceUrl = "", filePath = "", startSec = 0, durationSec = 5, volume = 1.0 }) {
    const track = {
      id: "atrack_" + crypto.randomBytes(4).toString("hex"),
      sceneId,
      label: String(label || "Audio Track").trim(),
      sourceUrl: String(sourceUrl || "").trim(),
      filePath: String(filePath || "").trim(),
      startSec: Math.max(0, Number(startSec) || 0),
      durationSec: Math.max(0.5, Number(durationSec) || 5),
      volume: Math.max(0, Math.min(2, Number(volume) || 1)),
      createdAt: new Date().toISOString()
    };
    this.project.timeline.audioTracks.push(track);
    this.save(this.project, { stage: "timeline_audio_added", activeSceneId: sceneId });
    return track;
  }

  removeAudioTrack(trackId) {
    const before = this.project.timeline.audioTracks.length;
    this.project.timeline.audioTracks = this.project.timeline.audioTracks.filter((t) => t.id !== trackId);
    const removed = this.project.timeline.audioTracks.length < before;
    if (removed) this.save(this.project, { stage: "timeline_audio_removed" });
    return removed;
  }

  addTextOverlay({ sceneId = null, text, startSec = 0, durationSec = 4, position = "bottom" }) {
    const overlay = {
      id: "txt_" + crypto.randomBytes(4).toString("hex"),
      sceneId,
      text: String(text || "").trim(),
      startSec: Math.max(0, Number(startSec) || 0),
      durationSec: Math.max(0.5, Number(durationSec) || 4),
      position: position === "top" || position === "center" ? position : "bottom",
      createdAt: new Date().toISOString()
    };
    this.project.timeline.textOverlays.push(overlay);
    this.save(this.project, { stage: "timeline_text_added", activeSceneId: sceneId });
    return overlay;
  }

  removeTextOverlay(textId) {
    const before = this.project.timeline.textOverlays.length;
    this.project.timeline.textOverlays = this.project.timeline.textOverlays.filter((t) => t.id !== textId);
    const removed = this.project.timeline.textOverlays.length < before;
    if (removed) this.save(this.project, { stage: "timeline_text_removed" });
    return removed;
  }

  recordRealExport(exportRecord) {
    this.project.exports.push(exportRecord);
    this.save(this.project, { stage: "movie_exported" });
    return exportRecord;
  }
}

function config_camera_angles() {
  return [
    "Wide Establishing Shot",
    "Medium Shot",
    "Close-Up",
    "Tracking / Dolly Shot",
    "Over-the-Shoulder (OTS)",
    "Low Angle"
  ];
}

module.exports = {
  VALID_EMOTIONS,
  ProjectStore,
  createInitialProject
};
