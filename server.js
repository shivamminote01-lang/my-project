require("dotenv").config();
const path = require("path");
const express = require("express");
const config = require("./modules.config.json");
const { auditAllModules } = require("./services/strictModuleGuard");
const { createStudioRouter } = require("./routes/studioRoutes");
const { isFfmpegAvailable } = require("./services/ffmpegExporter");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";

app.use(express.json({ limit: "25mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use(createStudioRouter());

app.get("/api/health", async (req, res) => {
  const report = await auditAllModules(config);
  res.json({
    service: config.appName,
    version: config.version,
    termuxCompatible: true,
    ffmpegAvailable: isFfmpegAvailable(),
    sections18Count: config.sections18.length,
    emotions17Count: config.emotions17.length,
    prioritizeOpenSourceFree: true,
    paidApiEnabledByDefault: false,
    mockGenerationAllowed: false,
    fakeSuccessAllowed: false,
    auditSummary: report.summary
  });
});

if (require.main === module) {
  app.listen(PORT, HOST, async () => {
    const initialReport = await auditAllModules(config);
    console.log(`=== ${config.appName} (${config.version}) running at http://${HOST}:${PORT} ===`);
    console.log(`FFmpeg available: ${isFfmpegAvailable()}`);
    for (const m of initialReport.modules) {
      console.log(`[${m.status}] ${m.moduleId} -> ${m.message}`);
    }
  });
}

module.exports = app;
