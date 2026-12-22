import express from 'express';
import rateLimit from 'express-rate-limit';
import { loadCustomThemes } from './customThemes.js';
import { getInstances, isRemoteInstance, loadInstances, onInstanceRemoved, onInstanceSaved, storedInstanceIds } from './instances.js';
import logger from './logger.js';
import { diagnosticMiddleware, errorHandler } from './errorReporting.js';
import { errorDefinition } from './errorRegistry.js';
import { parseExternalUrls } from './externalUrls.js';
import { authMiddleware, initializeAuthentication, sessionMiddleware } from './middleware/auth.js';
import { createCrossSiteMiddleware, misnamedExternalUrlVariables } from './middleware/crossSite.js';
import { createCsrfMiddleware } from './middleware/csrf.js';
import { createApiTokenMiddleware } from './middleware/apiToken.js';
import { instanceMiddleware } from './middleware/instance.js';
import { isSafeMethod } from './middleware/safeMethods.js';
import { forgetInstanceNotifications, initNotifications, notifyCheckResults, notifyConfigurationChange } from './notifications.js';
import authRouter from './routes/auth.js';
import pagesRouter from './routes/pages.js';
import caddyfileRouter from './routes/caddyfile.js';
import customThemesRouter from './routes/customThemes.js';
import healthRouter from './routes/health.js';
import instancesRouter from './routes/instances.js';
import logsRouter, { appLogsRouter } from './routes/logs.js';
import metricsRouter, { metricsSummary, rawMetrics } from './routes/metrics.js';
import notificationsRouter from './routes/notifications.js';
import auditRouter from './routes/audit.js';
import { loadAuditLog } from './auditLog.js';
import settingsRouter from './routes/settings.js';
import { initCaddyfileTitles } from './caddyfileTitles.js';
import routenotesRouter from './routes/routenotes.js';
import routesRouter from './routes/routes.js';
import servernamesRouter from './routes/servernames.js';
import statusRouter from './routes/status.js';
import tlsRouter from './routes/tls.js';
import { migrateLegacyHistory } from './configurationHistory.js';
import { BACKEND_PORT } from './dockerDiscovery.js';
import { claimSavedMaintenance, loadMaintenance, releaseInstanceMaintenance, retrySavedMaintenanceClaim } from './maintenance.js';
import { forgetInstanceChecks, onCheckResults, startMonitoring } from './monitoring.js';
import { claimNotes, cleanupOrphanedNotes, retryNoteClaims } from './noteOwners.js';
import { loadRouteNotes, releaseInstanceNotes } from './routeNotes.js';
import { getAllServerNames, loadServerNames, removeInstanceServerNames } from './serverNames.js';
import { loadSettings } from './settings.js';
import { initUptimeHistory } from './uptimeHistory.js';
import { getUpdateInfo, noteFrontendVersion, startUpdateCheck } from './updateCheck.js';
import { forgetConfigDrift, onExternalConfigurationChange, startConfigDriftMonitor } from './configDrift.js';
import { createProxyTrust } from './trustedProxies.js';
import { getAvailableFonts, getEnabledLanguages } from './languages.js';
import { remoteSessions } from './remoteSessions.js';
import { AppError } from './AppError.js';
import { federationMiddleware } from './middleware/federation.js';
import { createFederationSessions, parseFederationCentrals } from './federationSessions.js';
import { createFederationRouter, exchangeFederationCode, revokeFederationSession } from './routes/federation.js';
import { BACKEND_ID, FEDERATION_HEADER } from './federationTransport.js';

// Read once here and passed to what depends on them
const externalUrl = process.env.CADDY_UI_EXTERNAL_URL;
const publicMetrics = process.env.CADDY_UI_PUBLIC_METRICS === 'true';
const authentication = await initializeAuthentication({ externalUrls: parseExternalUrls(externalUrl), publicMetrics });
const app = express();
const APP_VERSION = process.env.APP_VERSION || 'dev';
const proxyTrust = await createProxyTrust(process.env.CADDY_UI_TRUSTED_PROXIES);
app.set('trust proxy', proxyTrust.trust);
app.use(express.json());
app.use(express.text({ type: 'text/plain' }));
app.use(diagnosticMiddleware);

app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const elapsed = Date.now() - start;
        // A registered failure logs at its own level, so an expected state, such as a
        // remote that needs a sign-in, doesn't warn on every status poll.
        const appError = res.locals.appError;
        const level = appError ? errorDefinition(appError.code).level : res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        logger[level](`${req.method} ${req.diagnosticPath}`, {
            status: res.statusCode,
            elapsed,
            ip: req.ip,
            requestId: req.diagnosticId,
        });
    });
    next();
});

const rateLimitOptions = {
    windowMs: 60_000,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    // Untrusted forwarding headers are intentionally ignored in direct mode.
    validate: { xForwardedForHeader: false, forwardedHeader: false },
};

const apiLimiter = rateLimit({
    ...rateLimitOptions,
    limit: 200,
    message: { error: 'Too many requests, please try again later' },
});

const authLimiter = rateLimit({
    ...rateLimitOptions,
    limit: 15,
    skip: req => isSafeMethod(req.method),
    message: { error: 'Too many login attempts, please try again later' },
});

const publicLimiter = rateLimit({
    ...rateLimitOptions,
    limit: 200,
    message: { error: 'Too many requests, please try again later' },
});

// Public responses served to end-users via Caddy's reverse_proxy (no auth).
// Separate limiter so public traffic cannot exhaust the management API budget.
app.use('/public/responses', publicLimiter, pagesRouter);

app.use('/api', apiLimiter);
for (const name of misnamedExternalUrlVariables(process.env)) {
    logger.warn(`${name} is set but ignored. Rename it to CADDY_UI_EXTERNAL_URL; until then, browser sign-in over plain HTTP is rejected.`);
}
app.use('/api', createCrossSiteMiddleware(externalUrl));
// Central caddy/ui backends this one lets an administrator approve, from CADDY_UI_FEDERATION_CENTRALS.
const federationSessions = createFederationSessions({ centrals: parseFederationCentrals(process.env.CADDY_UI_FEDERATION_CENTRALS) });
authentication.sessions.onAllSessionsRevoked(() => federationSessions.revokeAll());
authentication.sessions.onSessionEnded(id => remoteSessions.endSession(id));

// A federated request from this backend to itself would proxy forever.
app.use('/api', (req, res, next) => next(req.get(FEDERATION_HEADER) === BACKEND_ID ? new AppError('REMOTE_LOOP') : undefined));
app.use('/api', createApiTokenMiddleware(authentication, federationSessions));
// Cookie-free calls from a central backend: the code and the session token are the credentials.
app.post('/api/federation/sessions', authLimiter, exchangeFederationCode(federationSessions));
app.delete('/api/federation/sessions/current', revokeFederationSession(federationSessions));
app.use('/api', createCsrfMiddleware(authentication.sessions));

app.use('/api/auth', authLimiter, authRouter);

// GET /api/version -- always public, non-sensitive. ?frontend=<version> lets
// the sidebar learn whether either image is behind (from the cached manifest)
app.get('/api/version', (req, res) => {
    const frontend = typeof req.query.frontend === 'string' ? req.query.frontend.slice(0, 64) : null;
    noteFrontendVersion(frontend);
    res.json({ version: APP_VERSION, update: getUpdateInfo({ backend: APP_VERSION, frontend }) });
});

// Instance, settings, custom-theme and notification routes require a session but not instance middleware
app.use('/api/instances', sessionMiddleware, instancesRouter);
app.use('/api/federation', sessionMiddleware, createFederationRouter(federationSessions, remoteSessions));
// GET /api/server-names/all -- labels for every instance, keyed by instance ID. Application-wide,
// so it's mounted ahead of the instance middleware and never forwarded to a remote instance's backend.
app.get('/api/server-names/all', sessionMiddleware, (req, res) => res.json(getAllServerNames()));
app.use('/api/settings', sessionMiddleware, settingsRouter);
app.use('/api/custom-themes', sessionMiddleware, customThemesRouter);
// Notification settings cover every instance, so they work with none configured
app.use('/api/notifications', sessionMiddleware, notificationsRouter);
// Covers application-wide actions and every instance's, including removed ones
app.use('/api/audit', sessionMiddleware, auditRouter);

// GET /api/languages -- always public, non-sensitive
app.get('/api/languages', (req, res) => res.json({
    languages: getEnabledLanguages(),
    fonts: getAvailableFonts(),
}));
// caddy/ui application logs are global and must remain available even when
// there is no valid Caddy instance to attach to the request.
app.use('/api/logs/app', sessionMiddleware, appLogsRouter);

// Metrics reads are public if CADDY_UI_PUBLIC_METRICS=true, otherwise they
// require auth. Configuring metrics always does.
const metricsAuth = publicMetrics ? [] : [authMiddleware];
// Public metrics cover this backend's own Caddy. A remote's are read with its
// management token, so they still need a session or a token for that instance.
const remoteMetricsAuth = (req, res, next) => (publicMetrics && isRemoteInstance(req.instance) ? authMiddleware(req, res, next) : next());
app.get('/api/metrics/raw', metricsAuth, instanceMiddleware, remoteMetricsAuth, federationMiddleware, rawMetrics);
app.get('/api/metrics', metricsAuth, instanceMiddleware, remoteMetricsAuth, federationMiddleware, metricsSummary);

// All other /api/* routes require a session, then a valid instance.
// Auth runs first so unauthenticated callers can't probe which instance ids exist.
app.use('/api', authMiddleware, instanceMiddleware);

// Remote instances are proxied to their backend; local instances proceed to feature routers.
app.use('/api', federationMiddleware);

app.use('/api/caddyfile', caddyfileRouter);
app.use('/api/routes', routesRouter);
app.use('/api/status', statusRouter);
app.use('/api/logs', logsRouter);
app.use('/api/metrics', metricsRouter);
app.use('/api/server-names', servernamesRouter);
app.use('/api/tls', tlsRouter);
app.use('/api/health', healthRouter);
app.use('/api/route-notes', routenotesRouter);

app.use(errorHandler);

await loadInstances();
await migrateLegacyHistory();
await loadServerNames(storedInstanceIds());
await loadSettings();
await loadAuditLog();
await loadMaintenance();
await loadRouteNotes();
await initCaddyfileTitles();
await loadCustomThemes();
await initUptimeHistory();
for (const release of [forgetInstanceNotifications, forgetInstanceChecks, forgetConfigDrift, removeInstanceServerNames, releaseInstanceMaintenance, releaseInstanceNotes, remoteSessions.forgetInstance]) {
    onInstanceRemoved(release);
}
// Saving an instance can make the owner of saved legacy state provable. Not
// awaited: the save doesn't wait on reading every instance's config.
onInstanceSaved(() => {
    claimSavedMaintenance();
    claimNotes();
});
await initNotifications({ apiTokens: () => authentication.apiTokenMetadata() });
onCheckResults(notifyCheckResults);
// An instance whose check succeeded can be read again, so a claim that
// couldn't read it is retried. Upstream rounds run every 30s whatever the settings.
onCheckResults((kind, instance) => {
    if (kind !== 'upstream') {
        return;
    }
    retrySavedMaintenanceClaim(instance.id);
    retryNoteClaims(instance.id);
});
onExternalConfigurationChange(notifyConfigurationChange);
startMonitoring();
startConfigDriftMonitor();
startUpdateCheck();

const server = app.listen(BACKEND_PORT, error => {
    // Express wraps this callback with `once`, which fires it for whichever
    // server event comes first — 'listening' or 'error'. Keep bind failures
    // fatal so startup cannot report success without a bound HTTP server.
    if (error) {
        throw error;
    }
    const port = server.address().port;
    logger.info(`Caddy UI backend running`, { port, version: APP_VERSION });
    logger.info(`Caddy instances`, { instances: getInstances().map(({ id, adminUrl, configPath }) => ({ id, adminUrl, configPath })) });
    logger.info(`Public metrics`, { enabled: publicMetrics });
    logger.info(`Enabled languages`, { languages: getEnabledLanguages() });
    logger.info(`Available UI fonts`, { languages: getAvailableFonts() });
    // Launchers using IPC can discover an OS-assigned port after it is bound.
    if (process.connected) {
        process.send({ type: 'caddy-ui:listening', port });
    }
    cleanupOrphanedNotes();
    claimSavedMaintenance();
});
