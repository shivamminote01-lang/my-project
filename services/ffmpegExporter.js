const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

function isFfmpegAvailable(spawnImpl = spawnSync) {
  try {
    const res = spawnImpl("ffmpeg", ["-version"], { encoding: "utf8" });
    return Boolean(res && res.status === 0);
  } catch {
    return false;
  }
}

function escapeDrawtext(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'")
    .replace(/\n/g, " ");
}

function exportMovieWithFfmpeg({
  project,
  outputDir,
  outputFilename = null,
  spawnImpl = spawnSync
}) {
  const ffmpegOk = isFfmpegAvailable(spawnImpl);
  if (!ffmpegOk) {
    return {
      ok: false,
      status: "ERROR",
      ffmpegAvailable: false,
      fakeExport: false,
      message:
        "FFmpeg उपलब्ध नहीं है। Termux में 'pkg install ffmpeg' या सिस्टम में FFmpeg इंस्टॉल करें। कोई नकली MP4 एक्सपोर्ट नहीं बनाया गया।",
      exportRecord: null
    };
  }

  const timeline = project.timeline || {};
  const clips = Array.isArray(timeline.videoClips) ? timeline.videoClips : [];
  const audioTracks = Array.isArray(timeline.audioTracks) ? timeline.audioTracks : [];
  const textOverlays = Array.isArray(timeline.textOverlays) ? timeline.textOverlays : [];

  const validClips = clips.filter((c) => c.filePath && fs.existsSync(c.filePath));
  const validAudio = audioTracks.filter((a) => a.filePath && fs.existsSync(a.filePath));

  if (validClips.length === 0) {
    return {
      ok: false,
      status: "NOT CONFIGURED",
      ffmpegAvailable: true,
      fakeExport: false,
      message:
        "Timeline में कोई वास्तविक स्थानीय वीडियो क्लिप फ़ाइल मौजूद नहीं है। वास्तविक MP4 मूवी एक्सपोर्ट के लिए मान्य वीडियो क्लिप जोड़ें।",
      exportRecord: null
    };
  }

  fs.mkdirSync(outputDir, { recursive: true });
  const safeName =
    (outputFilename && String(outputFilename).replace(/[^a-zA-Z0-9._-]/g, "_")) ||
    `${project.id}_movie_${Date.now()}.mp4`;
  const outPath = path.join(outputDir, safeName.endsWith(".mp4") ? safeName : `${safeName}.mp4`);

  const tempListPath = path.join(os.tmpdir(), `ffmpeg_concat_${Date.now()}.txt`);
  const concatContent = validClips
    .map((c) => `file '${String(c.filePath).replace(/'/g, "'\''")}'`)
    .join("\n");
  fs.writeFileSync(tempListPath, concatContent, "utf8");

  const args = ["-y", "-f", "concat", "-safe", "0", "-i", tempListPath];
  if (validAudio.length > 0) {
    args.push("-i", validAudio[0].filePath);
  }

  const filters = ["scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2"];
  for (const ov of textOverlays) {
    if (ov.text) {
      const start = Math.max(0, Number(ov.startSec) || 0);
      const end = start + Math.max(0.5, Number(ov.durationSec) || 4);
      const yExpr = ov.position === "top" ? "40" : ov.position === "center" ? "(h-text_h)/2" : "h-text_h-48";
      filters.push(
        `drawtext=text='${escapeDrawtext(ov.text)}':x=(w-text_w)/2:y=${yExpr}:fontsize=28:fontcolor=white:enable='between(t,${start},${end})'`
      );
    }
  }

  args.push("-vf", filters.join(","));
  if (validAudio.length > 0) {
    args.push("-map", "0:v:0", "-map", "1:a:0", "-c:v", "libx264", "-preset", "veryfast", "-c:a", "aac", "-shortest");
  } else {
    args.push("-c:v", "libx264", "-preset", "veryfast", "-an");
  }
  args.push(outPath);

  const proc = spawnImpl("ffmpeg", args, { encoding: "utf8" });
  try {
    fs.rmSync(tempListPath, { force: true });
  } catch {
    // ignore cleanup error
  }

  if (!proc || proc.status !== 0 || !fs.existsSync(outPath)) {
    return {
      ok: false,
      status: "ERROR",
      ffmpegAvailable: true,
      fakeExport: false,
      message: `FFmpeg MP4 एक्सपोर्ट विफल रहा: ${(proc && (proc.stderr || proc.stdout)) || "Unknown FFmpeg error"}`,
      exportRecord: null
    };
  }

  const stats = fs.statSync(outPath);
  const record = {
    id: "exp_" + Date.now(),
    fileName: path.basename(outPath),
    filePath: outPath,
    sizeBytes: stats.size,
    scenesAssembled: (timeline.assembledScenes || []).length,
    clipsConcatenated: validClips.length,
    audioTracksUsed: validAudio.length,
    textOverlaysApplied: textOverlays.length,
    createdAt: new Date().toISOString()
  };

  return {
    ok: true,
    status: "READY",
    ffmpegAvailable: true,
    fakeExport: false,
    message: `FFmpeg से वास्तविक MP4 मूवी एक्सपोर्ट पूरा हुआ: ${record.fileName}`,
    exportRecord: record
  };
}

module.exports = {
  isFfmpegAvailable,
  exportMovieWithFfmpeg
};
