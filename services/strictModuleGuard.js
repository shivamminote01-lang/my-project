const STATUS = Object.freeze({
  CONNECTED: "CONNECTED",
  NOT_CONFIGURED: "NOT CONFIGURED",
  ERROR: "ERROR",
  READY: "READY"
});

const AUTH_MODES = Object.freeze({
  NONE: "none",
  API_KEY: "api_key",
  BEARER: "bearer"
});

function parseBooleanFlag(val, fallback = false) {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const normalized = val.trim().toLowerCase();
    if (["true", "1", "yes", "on"].includes(normalized)) return true;
    if (["false", "0", "no", "off"].includes(normalized)) return false;
  }
  return fallback;
}

function isValidHttpEndpoint(url) {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizePath(pathVal, fallbackPath) {
  const raw = (typeof pathVal === "string" && pathVal.trim()) || fallbackPath || "/health";
  return raw.startsWith("/") ? raw : `/${raw}`;
}

function normalizeAuthMode(rawMode) {
  if (!rawMode || typeof rawMode !== "string") return AUTH_MODES.NONE;
  const mode = rawMode.trim().toLowerCase();
  if (mode === "api_key" || mode === "apikey" || mode === "x-api-key") return AUTH_MODES.API_KEY;
  if (mode === "bearer" || mode === "bearer_token" || mode === "token") return AUTH_MODES.BEARER;
  return AUTH_MODES.NONE;
}

function resolveModuleConfig(moduleDef, overrides = {}) {
  const ov = overrides[moduleDef.id] || {};
  const envMap = moduleDef.env || {};

  const rawEndpoint =
    (typeof ov.endpoint === "string" && ov.endpoint.trim()) ||
    (envMap.endpoint && typeof process.env[envMap.endpoint] === "string" ? process.env[envMap.endpoint].trim() : "") ||
    "";

  const healthPath = normalizePath(
    ov.healthPath || (envMap.healthPath ? process.env[envMap.healthPath] : ""),
    moduleDef.defaultHealthPath
  );

  const generatePath = normalizePath(
    ov.generatePath || (envMap.generatePath ? process.env[envMap.generatePath] : ""),
    moduleDef.defaultGeneratePath
  );

  const authMode = normalizeAuthMode(
    ov.authMode || (envMap.authMode ? process.env[envMap.authMode] : "") || AUTH_MODES.NONE
  );

  const apiKeyFromEnv =
    envMap.apiKey && typeof process.env[envMap.apiKey] === "string" ? process.env[envMap.apiKey].trim() : "";
  const bearerTokenFromEnv =
    envMap.bearerToken && typeof process.env[envMap.bearerToken] === "string"
      ? process.env[envMap.bearerToken].trim()
      : "";

  const categoryRaw =
    (typeof ov.modelCategory === "string" && ov.modelCategory.trim()) ||
    process.env.DEFAULT_MODEL_CATEGORY ||
    moduleDef.modelCategoryDefault ||
    "open_source_free";

  const modelCategory = categoryRaw.toLowerCase();
  const isPaidModel = modelCategory === "paid" || modelCategory === "commercial_paid";
  const globalPaidEnabled = parseBooleanFlag(process.env.ALLOW_PAID_APIS, false);
  const modulePaidEnabled = parseBooleanFlag(ov.allowPaid, false);
  const paidAllowed = globalPaidEnabled && modulePaidEnabled;

  const endpointValid = isValidHttpEndpoint(rawEndpoint);
  const authSatisfied =
    authMode === AUTH_MODES.NONE ||
    (authMode === AUTH_MODES.API_KEY && Boolean(apiKeyFromEnv)) ||
    (authMode === AUTH_MODES.BEARER && Boolean(bearerTokenFromEnv));

  const paidBlocked = isPaidModel && !paidAllowed;

  return {
    ...moduleDef,
    endpoint: endpointValid ? rawEndpoint.replace(/\/+$/, "") : "",
    healthPath,
    generatePath,
    authMode,
    apiKeyConfigured: Boolean(apiKeyFromEnv),
    bearerTokenConfigured: Boolean(bearerTokenFromEnv),
    apiKey: apiKeyFromEnv,
    bearerToken: bearerTokenFromEnv,
    modelCategory,
    isPaidModel,
    paidAllowed,
    paidBlocked,
    endpointValid,
    authSatisfied
  };
}

function buildAuthHeaders(resolvedModule) {
  const headers = { Accept: "application/json" };
  if (resolvedModule.authMode === AUTH_MODES.API_KEY && resolvedModule.apiKey) {
    headers["X-API-Key"] = resolvedModule.apiKey;
  } else if (resolvedModule.authMode === AUTH_MODES.BEARER && resolvedModule.bearerToken) {
    headers.Authorization = `Bearer ${resolvedModule.bearerToken}`;
  }
  return headers;
}

function sanitizeModuleReport(resolvedModule, extra = {}) {
  return {
    moduleId: resolvedModule.id,
    label: resolvedModule.label,
    hindiLabel: resolvedModule.hindiLabel,
    executionMode: resolvedModule.executionMode,
    completeness: resolvedModule.completeness,
    completenessLabel: resolvedModule.completenessLabel,
    status: extra.status || STATUS.NOT_CONFIGURED,
    endpoint: resolvedModule.endpoint,
    healthPath: resolvedModule.healthPath,
    generatePath: resolvedModule.generatePath,
    authMode: resolvedModule.authMode,
    credentialsLoadedFromEnv:
      resolvedModule.authMode === AUTH_MODES.NONE
        ? true
        : resolvedModule.authMode === AUTH_MODES.API_KEY
        ? resolvedModule.apiKeyConfigured
        : resolvedModule.bearerTokenConfigured,
    modelCategory: resolvedModule.modelCategory,
    preferOpenSourceFree: true,
    paidApiAllowed: resolvedModule.paidAllowed,
    paidBlocked: resolvedModule.paidBlocked,
    generationAllowed: Boolean(extra.generationAllowed),
    mockGenerationAllowed: false,
    fakeSuccessAllowed: false,
    preservesExistingFeatures: Boolean(resolvedModule.preservesExistingFeatures),
    message: extra.message || "",
    checkedAt: extra.checkedAt || new Date().toISOString()
  };
}

async function testModuleConnection(resolvedModule, fetchImpl = globalThis.fetch, timeoutMs = 4500) {
  const checkedAt = new Date().toISOString();

  if (resolvedModule.executionMode === "local_real_project_data") {
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.READY,
      generationAllowed: true,
      checkedAt,
      message: `${resolvedModule.hindiLabel} स्थानीय प्रोजेक्ट डेटा के साथ READY है।`
    });
  }

  if (resolvedModule.paidBlocked) {
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.NOT_CONFIGURED,
      generationAllowed: false,
      checkedAt,
      message: `Paid API बंद है (NOT CONFIGURED)। बाहरी AI मॉडल उपलब्ध नहीं हैं।`
    });
  }

  if (!resolvedModule.endpointValid) {
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.NOT_CONFIGURED,
      generationAllowed: false,
      checkedAt,
      message: `बाहरी AI मॉडल उपलब्ध नहीं है — स्थिति: NOT CONFIGURED।`
    });
  }

  if (!resolvedModule.authSatisfied) {
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.NOT_CONFIGURED,
      generationAllowed: false,
      checkedAt,
      message: `Auth '${resolvedModule.authMode}' के लिए .env credential नहीं मिला — स्थिति: NOT CONFIGURED।`
    });
  }

  if (typeof fetchImpl !== "function") {
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.ERROR,
      generationAllowed: false,
      checkedAt,
      message: `HTTP Fetch क्लाइंट उपलब्ध नहीं है — स्थिति: ERROR।`
    });
  }

  const healthUrl = `${resolvedModule.endpoint}${resolvedModule.healthPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(healthUrl, {
      method: "GET",
      headers: buildAuthHeaders(resolvedModule),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!res.ok) {
      return sanitizeModuleReport(resolvedModule, {
        status: STATUS.ERROR,
        generationAllowed: false,
        checkedAt,
        message: `Connection Test असफल (HTTP ${res.status}) — स्थिति: ERROR।`
      });
    }

    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }

    if (payload && (payload.status === "ERROR" || payload.error === true)) {
      return sanitizeModuleReport(resolvedModule, {
        status: STATUS.ERROR,
        generationAllowed: false,
        checkedAt,
        message: `मॉडल Endpoint ने ERROR स्थिति लौटाई — स्थिति: ERROR।`
      });
    }

    const isReady = Boolean(
      payload && (payload.status === "READY" || payload.ready === true || payload.modelLoaded === true)
    );
    const finalStatus = isReady ? STATUS.READY : STATUS.CONNECTED;

    return sanitizeModuleReport(resolvedModule, {
      status: finalStatus,
      generationAllowed: finalStatus === STATUS.READY,
      checkedAt,
      message:
        finalStatus === STATUS.READY
          ? `मॉडल Endpoint जुड़ा हुआ और READY है।`
          : `मॉडल Endpoint जुड़ा हुआ है (CONNECTED)।`
    });
  } catch (err) {
    clearTimeout(timer);
    return sanitizeModuleReport(resolvedModule, {
      status: STATUS.ERROR,
      generationAllowed: false,
      checkedAt,
      message: `Connection Test त्रुटि (${err && err.message ? err.message : "Network error"}) — स्थिति: ERROR।`
    });
  }
}

async function auditAllModules(configObj, overrides = {}, fetchImpl = globalThis.fetch) {
  const entries = Object.values(configObj.modules || {});
  const results = [];

  for (const modDef of entries) {
    const resolved = resolveModuleConfig(modDef, overrides);
    const item = await testModuleConnection(resolved, fetchImpl);
    results.push(item);
  }

  const summary = {
    totalModules: results.length,
    NOT_CONFIGURED: results.filter((r) => r.status === STATUS.NOT_CONFIGURED).length,
    CONNECTED: results.filter((r) => r.status === STATUS.CONNECTED).length,
    ERROR: results.filter((r) => r.status === STATUS.ERROR).length,
    READY: results.filter((r) => r.status === STATUS.READY).length,
    sections18Count: (configObj.sections18 || []).length,
    emotions17Count: (configObj.emotions17 || []).length,
    prioritizeOpenSourceFree: true,
    paidApiEnabledByDefault: false,
    mockGenerationAllowed: false,
    fakeSuccessAllowed: false,
    generatedAt: new Date().toISOString()
  };

  return {
    appName: configObj.appName,
    version: configObj.version,
    summary,
    sections18: configObj.sections18 || [],
    emotions17: configObj.emotions17 || [],
    modules: results
  };
}

async function executeLiveModuleGeneration({
  moduleId,
  payload,
  configObj,
  overrides = {},
  fetchImpl = globalThis.fetch
}) {
  const modDef = configObj.modules?.[moduleId];
  if (!modDef) {
    return {
      ok: false,
      status: STATUS.ERROR,
      generationAllowed: false,
      mockGenerated: false,
      fakeSuccess: false,
      message: `अज्ञात मॉड्यूल '${moduleId}'। कोई नकली सफलता नहीं।`,
      data: null
    };
  }

  const resolved = resolveModuleConfig(modDef, overrides);
  const conn = await testModuleConnection(resolved, fetchImpl);

  if (conn.status !== STATUS.READY) {
    return {
      ok: false,
      status: conn.status,
      moduleId,
      hindiLabel: resolved.hindiLabel,
      generationAllowed: false,
      mockGenerated: false,
      fakeSuccess: false,
      message: `${conn.message} बाहरी AI मॉडल उपलब्ध नहीं हैं — कोई नकली AI जनरेशन या नकली सफलता नहीं।`,
      data: null
    };
  }

  const targetUrl = `${resolved.endpoint}${resolved.generatePath}`;
  try {
    const response = await fetchImpl(targetUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...buildAuthHeaders(resolved)
      },
      body: JSON.stringify({
        moduleId,
        modelCategory: resolved.modelCategory,
        input: payload,
        strictLiveOnly: true,
        allowMock: false,
        allowFakeSuccess: false
      })
    });

    if (!response.ok) {
      return {
        ok: false,
        status: STATUS.ERROR,
        moduleId,
        hindiLabel: resolved.hindiLabel,
        generationAllowed: false,
        mockGenerated: false,
        fakeSuccess: false,
        message: `मॉडल जनरेशन API से HTTP ${response.status} त्रुटि — स्थिति: ERROR।`,
        data: null
      };
    }

    const data = await response.json();
    const hasRealOutput =
      data &&
      typeof data === "object" &&
      !data.mock &&
      !data.simulated &&
      !data.fake &&
      !data.fakeSuccess &&
      (data.outputUrl ||
        data.videoUrl ||
        data.imageUrl ||
        data.audioUrl ||
        data.audioBase64 ||
        data.imageBase64 ||
        data.result);

    if (!hasRealOutput) {
      return {
        ok: false,
        status: STATUS.ERROR,
        moduleId,
        hindiLabel: resolved.hindiLabel,
        generationAllowed: false,
        mockGenerated: false,
        fakeSuccess: false,
        message: `मान्य वास्तविक आउटपुट प्राप्त नहीं हुआ — स्थिति: ERROR। कोई नकली सफलता नहीं।`,
        data: null
      };
    }

    return {
      ok: true,
      status: STATUS.READY,
      moduleId,
      hindiLabel: resolved.hindiLabel,
      liveModelVerified: true,
      mockGenerated: false,
      fakeSuccess: false,
      message: `${resolved.hindiLabel} के लिए वास्तविक मॉडल से परिणाम प्राप्त हुआ।`,
      data
    };
  } catch (err) {
    return {
      ok: false,
      status: STATUS.ERROR,
      moduleId,
      hindiLabel: resolved.hindiLabel,
      generationAllowed: false,
      mockGenerated: false,
      fakeSuccess: false,
      message: `जनरेशन कॉल त्रुटि (${err && err.message ? err.message : "Network error"}) — स्थिति: ERROR।`,
      data: null
    };
  }
}

module.exports = {
  STATUS,
  AUTH_MODES,
  isValidHttpEndpoint,
  resolveModuleConfig,
  testModuleConnection,
  auditAllModules,
  executeLiveModuleGeneration
};
