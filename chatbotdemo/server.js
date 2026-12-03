const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const CONFIG_PATH = path.join(__dirname, 'config.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

function loadConfig() {
  try {
    return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  } catch (err) {
    console.error('[config] 无法读取 config.json：' + err.message);
    console.error('请把 config.example.json 复制成 config.json 并填写模型信息。');
    process.exit(1);
  }
}

function persistConfig() {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2) + '\n', 'utf8');
}

let config = loadConfig();
const port = Number(process.env.PORT || (config.server && config.server.port) || 3000);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, status, obj) {
  if (res.headersSent) {
    res.end();
    return;
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req, cb) {
  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 10 * 1024 * 1024) req.destroy();
  });
  req.on('end', () => cb(body));
}

function publicConfig() {
  const m = config.model || {};
  return {
    baseUrl: m.baseUrl || '',
    model: m.model || '',
    systemPrompt: m.systemPrompt || '',
    temperature: m.temperature != null ? m.temperature : 0.7,
    maxTokens: m.maxTokens != null ? m.maxTokens : 1024,
    stream: m.stream !== false,
    extraBody: m.extraBody && typeof m.extraBody === 'object' && !Array.isArray(m.extraBody) ? m.extraBody : {},
    hasApiKey: !!(m.apiKey && String(m.apiKey).trim())
  };
}

function handleChat(req, res) {
  readBody(req, (body) => {
    let payload;
    try {
      payload = JSON.parse(body || '{}');
    } catch (err) {
      return sendJson(res, 400, { error: '请求体不是合法 JSON：' + err.message });
    }

    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    if (messages.length === 0) {
      return sendJson(res, 400, { error: 'messages 不能为空' });
    }

    const m = config.model || {};
    const baseUrl = String(m.baseUrl || '').replace(/\/+$/, '');
    if (!baseUrl) {
      return sendJson(res, 500, { error: '未配置模型端点，请点击右上角设置进行配置' });
    }

    const langInstruction = payload.lang === 'en'
      ? 'Always respond in English, regardless of the language the user writes in.'
      : '请始终使用简体中文回答，无论用户使用什么语言提问。';

    const systemParts = [];
    if (m.systemPrompt) systemParts.push(m.systemPrompt);
    systemParts.push(langInstruction);

    const finalMessages = [{ role: 'system', content: systemParts.join('\n\n') }, ...messages];

    const useStream = m.stream !== false && payload.stream !== false;

    const reqBodyObj = {
      model: m.model,
      messages: finalMessages,
      temperature: m.temperature != null ? m.temperature : 0.7,
      max_tokens: m.maxTokens != null ? m.maxTokens : 1024,
      stream: useStream
    };
    if (m.extraBody && typeof m.extraBody === 'object' && !Array.isArray(m.extraBody)) {
      Object.assign(reqBodyObj, m.extraBody);
    }
    const reqBody = JSON.stringify(reqBodyObj);

    let target;
    try {
      target = new URL(baseUrl + '/chat/completions');
    } catch (err) {
      return sendJson(res, 500, { error: 'model.baseUrl 不是合法 URL：' + baseUrl });
    }

    const lib = target.protocol === 'https:' ? https : http;
    const options = {
      method: 'POST',
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: target.pathname + target.search,
      headers: {
        'Content-Type': 'application/json',
        Accept: useStream ? 'text/event-stream' : 'application/json',
        'Content-Length': Buffer.byteLength(reqBody)
      }
    };
    if (m.apiKey) options.headers.Authorization = 'Bearer ' + m.apiKey;

    const upReq = lib.request(options, (upRes) => {
      if (upRes.statusCode >= 400) {
        let errBody = '';
        upRes.on('data', (c) => (errBody += c));
        upRes.on('end', () =>
          sendJson(res, upRes.statusCode, {
            error: '上游模型返回 ' + upRes.statusCode,
            detail: errBody.slice(0, 2000)
          })
        );
        return;
      }

      if (useStream) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no'
        });
        upRes.pipe(res);
      } else {
        let upBody = '';
        upRes.on('data', (c) => (upBody += c));
        upRes.on('end', () => {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(upBody);
        });
      }
    });

    upReq.on('error', (err) => {
      if (res.headersSent) {
        res.end();
      } else {
        sendJson(res, 502, { error: '连接上游模型失败', detail: err.message });
      }
    });

    upReq.setTimeout(120000, () => upReq.destroy(new Error('上游模型响应超时')));
    upReq.write(reqBody);
    upReq.end();
  });
}

function handleConfigPost(req, res) {
  readBody(req, (body) => {
    let p;
    try {
      p = JSON.parse(body || '{}');
    } catch (err) {
      return sendJson(res, 400, { error: '请求体不是合法 JSON' });
    }

    const m = config.model || {};
    const baseUrl = p.baseUrl != null ? String(p.baseUrl).trim() : m.baseUrl || '';
    if (!baseUrl) return sendJson(res, 400, { error: '接口地址 baseUrl 不能为空' });
    if (!/^https?:\/\/.+/i.test(baseUrl)) {
      return sendJson(res, 400, { error: 'baseUrl 需以 http:// 或 https:// 开头' });
    }

    const modelName = p.model != null ? String(p.model).trim() : m.model || '';
    if (!modelName) return sendJson(res, 400, { error: '模型名称不能为空' });

    const apiKey =
      p.apiKey != null && String(p.apiKey).trim()
        ? String(p.apiKey).trim()
        : m.apiKey || '';

    let temperature = m.temperature != null ? m.temperature : 0.7;
    if (p.temperature != null && !isNaN(Number(p.temperature))) {
      temperature = Math.min(2, Math.max(0, Number(p.temperature)));
    }

    let maxTokens = m.maxTokens != null ? m.maxTokens : 1024;
    if (p.maxTokens != null && !isNaN(Number(p.maxTokens))) {
      maxTokens = Math.min(32768, Math.max(1, Math.floor(Number(p.maxTokens))));
    }

    const stream = typeof p.stream === 'boolean' ? p.stream : m.stream !== false;
    const systemPrompt = p.systemPrompt != null ? String(p.systemPrompt) : m.systemPrompt || '';

    config.model = {
      baseUrl: baseUrl.replace(/\/+$/, ''),
      apiKey,
      model: modelName,
      systemPrompt,
      temperature,
      maxTokens,
      stream,
      extraBody: m.extraBody && typeof m.extraBody === 'object' && !Array.isArray(m.extraBody) ? m.extraBody : {}
    };

    try {
      persistConfig();
    } catch (err) {
      return sendJson(res, 500, { error: '写入 config.json 失败：' + err.message });
    }

    sendJson(res, 200, Object.assign({ ok: true }, publicConfig()));
  });
}

function serveStatic(req, res) {
  let urlPath;
  try {
    urlPath = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    urlPath = '/';
  }
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.join(PUBLIC_DIR, path.normalize(urlPath));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];
  if (req.method === 'POST' && pathname === '/api/chat') return handleChat(req, res);
  if (req.method === 'POST' && pathname === '/api/config') return handleConfigPost(req, res);
  if (req.method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, publicConfig());
  }
  if (req.method === 'GET' && pathname === '/api/model') {
    const m = config.model || {};
    return sendJson(res, 200, { model: m.model || null, stream: m.stream !== false });
  }
  if (req.method === 'GET') return serveStatic(req, res);
  res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Method Not Allowed');
});

server.listen(port, () => {
  const m = config.model || {};
  console.log('');
  console.log('  chatbot demo 已启动');
  console.log('  本地访问: http://localhost:' + port);
  console.log('  模型: ' + (m.model || '(未配置)') + '  ->  ' + (m.baseUrl || '(未配置)'));
  console.log('');
});