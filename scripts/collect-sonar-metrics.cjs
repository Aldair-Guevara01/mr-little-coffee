/* Read-only report collector. SONAR_ENDPOINT is a secret Azure task variable;
 * map it explicitly to this process. Never publish scanner settings or tokens. */
const fs = require('node:fs/promises');
const path = require('node:path');

const METRICS = [
  'bugs', 'vulnerabilities', 'code_smells', 'reliability_rating', 'security_rating',
  'sqale_rating', 'sqale_index', 'sqale_debt_ratio',
  'software_quality_reliability_issues', 'software_quality_security_issues',
  'software_quality_maintainability_issues', 'software_quality_reliability_rating',
  'software_quality_security_rating', 'software_quality_maintainability_rating',
  'software_quality_maintainability_remediation_effort',
  'software_quality_maintainability_debt_ratio',
  'security_hotspots', 'security_hotspots_reviewed', 'security_review_rating',
  'duplicated_lines_density', 'duplicated_lines', 'duplicated_blocks',
  'coverage', 'line_coverage', 'branch_coverage', 'lines_to_cover', 'uncovered_lines',
  'conditions_to_cover', 'uncovered_conditions', 'ncloc', 'files', 'alert_status',
];

class CollectionError extends Error {
  constructor(code, httpStatus) { super(code); this.code = code; this.httpStatus = httpStatus; }
}
const safeText = (value, max = 200) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max) : null;
const safeId = value => typeof value === 'string' && /^[\w-]{1,150}$/.test(value) ? value : null;
const diagnostic = (stage, error) => ({
  stage,
  status: error instanceof CollectionError ? error.code : 'unexpected_error',
  ...(error instanceof CollectionError && error.httpStatus ? { httpStatus: error.httpStatus } : {}),
});

async function collect(env = process.env) {
  const report = {
    schemaVersion: 1,
    collectedAt: new Date().toISOString(),
    status: 'incomplete',
    build: {
      id: /^\d+$/.test(env.BUILD_BUILDID || '') ? env.BUILD_BUILDID : null,
      commit: /^[a-f\d]{40,64}$/i.test(env.BUILD_SOURCEVERSION || '') ? env.BUILD_SOURCEVERSION : null,
    },
    serverVersion: safeText(env.SONAR_SERVER_VERSION, 80),
    analysis: null,
    verification: { status: 'not_verified' },
    qualityGate: null,
    measures: null,
    diagnostics: [],
    notes: [
      'Las medidas ausentes no equivalen a cero. Standard Experience y MQR son familias distintas.',
      'La deuda técnica se expresa en minutos; la cobertura refleja únicamente lo informado por SonarQube.',
    ],
  };
  let stage = 'configuration';
  try {
    // The endpoint JSON is consumed only in memory and is never included in output.
    let endpoint;
    try { endpoint = JSON.parse(env.SONAR_ENDPOINT || ''); }
    catch { throw new CollectionError('missing_or_invalid_endpoint'); }
    const data = endpoint?.data;
    let base;
    try { base = new URL(data?.url); }
    catch { throw new CollectionError('invalid_server_url'); }
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
      throw new CollectionError('invalid_server_url');
    }
    base.pathname = base.pathname.replace(/\/$/, '') + '/';
    const token = data?.token || data?.username;
    if (typeof token !== 'string' || !token || /[\r\n]/.test(token) || data?.password) {
      throw new CollectionError('missing_or_unsupported_credentials');
    }
    // Basic token authentication is supported by both older and current servers.
    const authorization = 'Basic ' + Buffer.from(token + ':', 'utf8').toString('base64');
    async function get(route, params) {
      const url = new URL(route, base);
      for (const [key, value] of Object.entries(params || {})) url.searchParams.set(key, value);
      let response;
      try {
        response = await fetch(url, {
          headers: { Authorization: authorization, Accept: 'application/json' },
          redirect: 'error', signal: AbortSignal.timeout(15000),
        });
      } catch { throw new CollectionError('connection_or_timeout'); }
      if (!response.ok) {
        await response.body?.cancel();
        throw new CollectionError(response.status === 401 ? 'unauthorized'
          : response.status === 403 ? 'forbidden' : 'http_error', response.status);
      }
      const chunks = [];
      let bytes = 0;
      try {
        for await (const chunk of response.body) {
          bytes += chunk.length;
          if (bytes > 2 * 1024 * 1024) throw new CollectionError('response_too_large');
          chunks.push(chunk);
        }
      } catch (error) {
        if (error instanceof CollectionError) throw error;
        throw new CollectionError('connection_or_timeout');
      }
      try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { throw new CollectionError('invalid_json_response'); }
    }

    stage = 'read_analysis_report';
    const reportFile = env.SONAR_SCANNER_REPORTTASKFILE;
    if (!reportFile || reportFile.startsWith('$(')) throw new CollectionError('analysis_report_missing');
    let contents;
    try {
      if ((await fs.stat(reportFile)).size > 65536) throw new CollectionError('invalid_analysis_report');
      contents = await fs.readFile(reportFile, 'utf8');
    } catch (error) {
      if (error instanceof CollectionError) throw error;
      throw new CollectionError('analysis_report_missing');
    }
    const settings = Object.fromEntries(contents.split(/\r?\n/).filter(line => line.includes('=')).map(line => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)];
    }));
    const taskId = safeId(settings.ceTaskId);
    const projectKey = settings.projectKey;
    if (!taskId || !/^[A-Za-z\d_.:-]{1,400}$/.test(projectKey || '')) {
      throw new CollectionError('invalid_analysis_report');
    }
    // Never send credentials to URLs supplied by the report file.
    if (settings.serverUrl && settings.serverUrl.replace(/\/$/, '') !== base.href.replace(/\/$/, '')) {
      throw new CollectionError('server_url_mismatch');
    }

    stage = 'ce_task';
    const { task } = await get('api/ce/task', { id: taskId });
    if (task?.status !== 'SUCCESS' || !safeId(task?.analysisId)) {
      report.analysis = { taskId, projectKey, status: ['PENDING', 'IN_PROGRESS', 'FAILED', 'CANCELED'].includes(task?.status) ? task.status : 'not_completed' };
      throw new CollectionError('analysis_not_successful');
    }
    if (task.componentKey && task.componentKey !== projectKey) throw new CollectionError('project_mismatch');
    const analysisId = task.analysisId;
    report.analysis = { taskId, analysisId, projectKey, status: 'SUCCESS' };

    stage = 'quality_gate';
    try {
      const { projectStatus } = await get('api/qualitygates/project_status', { analysisId });
      if (!projectStatus || !['OK', 'WARN', 'ERROR', 'NONE'].includes(projectStatus.status)) {
        throw new CollectionError('invalid_quality_gate_response');
      }
      report.qualityGate = {
        status: projectStatus.status,
        conditions: (Array.isArray(projectStatus.conditions) ? projectStatus.conditions : []).map(item => ({
          metric: safeText(item.metricKey), status: safeText(item.status, 30),
          comparator: safeText(item.comparator, 30), threshold: safeText(item.errorThreshold, 80),
          actualValue: safeText(item.actualValue, 80),
        })),
      };
    } catch (error) { report.diagnostics.push(diagnostic(stage, error)); }

    async function latestAnalysis() {
      const result = await get('api/project_analyses/search', { project: projectKey, ps: '1' });
      const latest = result?.analyses?.[0];
      if (!safeId(latest?.key)) throw new CollectionError('latest_analysis_unavailable');
      return latest;
    }
    stage = 'latest_analysis_before';
    const before = await latestAnalysis();
    if (before.key !== analysisId) throw new CollectionError('latest_analysis_mismatch');
    function checkRevision(latest) {
      if (report.build.commit && typeof latest.revision === 'string' && latest.revision
        && latest.revision.toLowerCase() !== report.build.commit.toLowerCase()) {
        throw new CollectionError('analysis_revision_mismatch');
      }
    }
    checkRevision(before);

    stage = 'metric_catalog';
    const catalog = new Map();
    for (let page = 1; page <= 10; page++) {
      const result = await get('api/metrics/search', { ps: '500', p: String(page) });
      if (!Array.isArray(result.metrics)) throw new CollectionError('invalid_metric_catalog');
      for (const metric of result.metrics) {
        if (METRICS.includes(metric.key)) catalog.set(metric.key, metric);
      }
      const total = Number(result.total ?? result.paging?.total);
      if (result.metrics.length < 500 || (Number.isFinite(total) && page * 500 >= total)) break;
      if (page === 10) throw new CollectionError('metric_catalog_limit');
    }
    const available = METRICS.filter(key => catalog.has(key));
    if (!available.length) throw new CollectionError('requested_metrics_unavailable');

    stage = 'measures';
    const result = await get('api/measures/component', { component: projectKey, metricKeys: available.join(',') });
    if (result.component?.key !== projectKey || !Array.isArray(result.component?.measures)) {
      throw new CollectionError('invalid_measures_response');
    }
    const rows = result.component.measures.filter(item => available.includes(item.metric)).map(item => {
      const definition = catalog.get(item.metric);
      const value = typeof item.value === 'string' || typeof item.value === 'number' ? String(item.value) : '';
      const number = value.trim() === '' ? NaN : Number(value);
      return {
        key: item.metric, name: safeText(definition.name), type: safeText(definition.type, 40),
        value: Number.isFinite(number) ? number : (item.metric === 'alert_status' && ['OK', 'WARN', 'ERROR', 'NONE'].includes(value) ? value : null),
      };
    });

    stage = 'latest_analysis_after';
    const after = await latestAnalysis();
    if (after.key !== analysisId) throw new CollectionError('latest_analysis_mismatch');
    checkRevision(after);
    const commitVerified = Boolean(report.build.commit && typeof after.revision === 'string' && after.revision);
    report.verification = {
      status: commitVerified ? 'verified' : 'analysis_verified_commit_unavailable',
      latestAnalysisId: after.key, commitStatus: commitVerified ? 'matches_build' : 'not_verified',
    };
    if (!commitVerified) report.notes.push('El análisis CE coincide con la instantánea, pero falta una revisión para verificar su commit contra Azure.');
    report.analysis.date = safeText(after.date, 80);
    report.analysis.revision = safeText(after.revision, 80);
    report.measures = rows.filter(item => item.value !== null);
    report.unsupportedMetrics = METRICS.filter(key => !catalog.has(key));
    report.notReportedMetrics = available.filter(key => !report.measures.some(item => item.key === key));
    report.status = report.qualityGate && commitVerified && !report.diagnostics.length ? 'complete' : 'partial';
  } catch (error) {
    report.diagnostics.push(diagnostic(stage, error));
    report.verification = { status: 'not_verified', reason: report.diagnostics.at(-1).status };
    report.measures = null;
  }
  return report;
}

async function main() {
  const output = process.env.SONAR_METRICS_OUTPUT
    || path.join(process.env.BUILD_ARTIFACTSTAGINGDIRECTORY || process.cwd(), 'sonar-quality');
  const report = await collect();
  try {
    await fs.mkdir(output, { recursive: true });
    await fs.writeFile(path.join(output, 'sonar-metrics.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    if (report.status !== 'complete') {
      console.log('##vso[task.logissue type=warning]SonarQube metrics report is incomplete; see its explicit status and diagnostics.');
    } else console.log('SonarQube metrics report exported.');
  } catch {
    console.log('##vso[task.logissue type=warning]Could not write the SonarQube metrics report.');
  }
}

module.exports = { collect, METRICS };
if (require.main === module) main().catch(() => {
  console.log('##vso[task.logissue type=warning]SonarQube metrics collection could not complete.');
});
