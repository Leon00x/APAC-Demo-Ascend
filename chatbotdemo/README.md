# chatbotdemo

一个极简、现代化的聊天机器人前后端 demo。后端是零依赖的 Node.js，前端是单页原生 HTML，**只需要改一个配置文件就能接入你部署好的模型端点**。

## 技术栈

- 后端：Node.js 原生 `http`，**零依赖**，无需 `npm install`
- 前端：单页 `public/index.html`（原生 HTML / CSS / JS）
- 通信：后端代理 `/api/chat`，转发到模型的 OpenAI 兼容接口，**SSE 流式**返回
- 为什么要有后端代理：浏览器直连模型端点会被 CORS 拦截，且 API Key 写在前端等于公开泄露。后端转发能同时解决这两个问题，前端也永远拿不到真实 Key。

## 运行

要求 Node.js 18+（用到了内置 `fetch`/`https`，本项目后端只用到标准库）。

```bash
cd chatbotdemo
node server.js
```

然后浏览器打开 http://localhost:3000

## 接入模型（三步）

1. 把 `config.example.json` 复制成 `config.json`（本仓库已带一份占位版本）。
2. 修改 `config.json` 里的 `model` 部分，填你部署好的端点：
   ```json
   {
     "model": {
       "baseUrl": "http://<你的端点>/v1",
       "apiKey": "sk-xxxx",
       "model": "你的模型名"
     }
   }
   ```
3. 重新执行 `node server.js`，刷新页面即可对话。

## 配置项说明（config.json）

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `server.port` | 否 | 网页端口，默认 3000，也可用环境变量 `PORT` 覆盖 |
| `model.baseUrl` | 是 | 模型端点的 **OpenAI 兼容根路径，写到 `/v1` 为止**（不要再带 `/chat/completions`）。后端会自动拼 `/chat/completions` |
| `model.apiKey` | 视端点而定 | 模型服务要求鉴权时填，会以 `Authorization: Bearer <key>` 发送；无鉴权可留空字符串 `""` |
| `model.model` | 是 | 模型名称，需与端点实际暴露的名字一致 |
| `model.systemPrompt` | 否 | 系统提示词，会作为 system 消息注入每次对话 |
| `model.temperature` | 否 | 采样温度，默认 0.7 |
| `model.maxTokens` | 否 | 单次回复最大 token 数，默认 1024 |
| `model.stream` | 否 | 是否流式返回，默认 `true`；设为 `false` 则一次性返回 |
| `model.extraBody` | 否 | 原样合并进上游请求体的额外字段。例如 Qwen3 关闭思考过程：`{"chat_template_kwargs": {"enable_thinking": false}}` |

## 常见端点写法示例

| 场景 | baseUrl 写法 |
| --- | --- |
| 本机 vLLM / ollama(兼容层) | `http://127.0.0.1:8000/v1` |
| 局域网 GPU 服务器 | `http://192.168.1.10:8000/v1` |
| 带鉴权的云端 OpenAI 兼容服务 | `https://your-host/v1`（记得填 apiKey） |
| 华为云 ModelArts 托管在线服务 | 形如 `https://<host>/v2/infer/<service_id>/v1`（具体以前端控制台的调用示例为准；对外端口通常为 80） |

> 提示：如果你直接访问 `<host>/v1/chat/completions` 返回 404（例如 ModelArts.2836），说明路径少了前缀，请按控制台给出的完整调用路径填写 `baseUrl`。本项目会自动在 `baseUrl` 后拼 `/chat/completions`。

## 目录结构

```
chatbotdemo/
├── config.json          # 你的模型配置（改这里）
├── config.example.json  # 配置模板
├── server.js            # 后端：静态托管 + /api/chat 代理
├── public/
│   └── index.html       # 聊天界面
└── README.md
```

## 安全提醒

- `config.json` 里会有你的 API Key，**不要提交到公开仓库**（可加入 `.gitignore`）。
- 本项目用于本地 / 内网 demo，未做用户鉴权与限流，请勿直接以公网开放方式裸奔暴露 Key。