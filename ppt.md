# PPT 内容规划（ppt.md）

## P0 封面

**用 CodeArts Agent 在昇腾上部署大模型**

## P1 Live Demo 说明（演示第 2 页）

**左侧架构图** · 华为云在上，包含 ModelArts、Huawei NPU、SWR 和 OBS。Huawei NPU 节点使用服务器图标。CodeArts Agent 与本地 Chatbot 在云区下方。CodeArts Agent 下方标出 Skills 和 KooCLI。各节点配图标，箭头沿实际流向移动。

- **部署** · 华为红虚线从 CodeArts Agent 向上指向 ModelArts，标注「创建资源／进行部署」。
- **推理调用** · 深灰双向实线连接 Chatbot、ModelArts 推理网关和昇腾上的 vLLM-Ascend。
- **资产载入** · 灰色点线从 SWR 和 OBS 指向推理实例，表示拉取镜像和挂载权重及脚本。

默认展示全部连线，点击图例可单独突出某条链路。

**演示内容** · 用 CodeArts Agent 在 ModelArts 上基于昇腾部署 LLM，通过本地 Chatbot 验证模型回复。

**相比手动部署**

- **容易上手** · 手动查规格、核对挂载和探针。Agent 按 Skill 给出部署方案。
- **高效节约** · 手动填配置、查状态、测接口。批准后由 Agent 代部署、跟踪、验证。
- **流程可复用** · 手动按文档再走一遍。Agent 复用 Skill 和项目约定。

## P2 10Mins Qwen3-0.6B 部署实践（演示第 3 页）

- **版式**：左右结构（参考 README 三步）。左侧竖向「三个主要步骤」，点击某一步 → 右侧显示该步详情。
- **右侧详情**：最上方是**提示词**（要复制到 CodeArts Agent 里实测，需醒目、一键可复制）；提示词下方是**说明**（agent 在这一步会做什么）。

### 步骤 1｜使用技能部署
**提示词（可复制）**
```text
使用 /huawei-cloud-modelarts-vllm-ascend-model-deploy 技能。先阅读仓库根目录的 AGENTS.md，并遵循其中的环境与部署约定。

把 Qwen3-0.6B 在华为云国际站 ap-southeast-1 的 910B 公共推理池上，部署成单机单卡的在线服务。

请先给出资源规划、部署架构（字符图）和部署关键步骤，然后我批准后再开始部署。
```
**Agent 流程图** · 在提示词框下方竖排四步。每行左侧放图标和步骤标题，右侧放具体说明，箭头依次向下流动。Agent 执行的节点使用 CodeArts Agent 图标，审批节点使用人物图标和浅红底。

1. 读取约定并给出方案。读取 `AGENTS.md` 和部署 Skill，核对区域与预置资产，给出昇腾 910B 单机单卡方案、架构图和部署步骤。
2. 你批准。审阅资源规格、资产路径和部署步骤。你确认方案后，Agent 再创建资源。
3. 创建在线服务。通过 KooCLI 调用 `CreateInferService`，复用 SWR 镜像，挂载 OBS 权重和脚本，并配置健康检查。
4. 等待 `RUNNING`。通过 `ShowInferService` 跟踪状态。进入 `RUNNING` 后，返回服务 ID 和带网关前缀的公网调用地址。

### 步骤 2｜使用测试
**提示词 1（可复制）**
```text
请给出调用刚才部署的 Qwen3-0.6B 在线服务的完整 curl 示例（OpenAI 兼容的 /v1/chat/completions），并实际跑一次，确认能正常返回。
```
**说明**：生成完整 curl 示例（端点走 /v2/infer/<service_id>/v1/chat/completions）并实际执行一次，确认返回 200。

**提示词 2（可复制）**
```text
把当前已部署的 Qwen3-0.6B 在线服务接入点，配置到本地 chatbotdemo 项目（修改 config.json 的 model.baseUrl 和 model.model，apiKey 留空），启动服务，并用内置浏览器打开页面，确认可以正常对话。
```
**说明**：修改 chatbotdemo/config.json（baseUrl 指向新服务、model=Qwen3-0.6B、apiKey 留空）→ 启动 node 服务 → 内置浏览器打开页面 → 确认端到端对话正常。

### 步骤 3｜清理服务
**提示词（可复制）**
```text
演示结束后，请停止刚才部署的 Qwen3-0.6B 在线服务（hcloud ModelArts StopInferService，service_id=<SERVICE_ID>）；如需彻底释放则删除。
```
**说明**：调用 StopInferService 停止（保留配置、可随时重启）或 BatchDeleteInferServices 彻底删除，停止按实例时长计费。

## P3 从批准部署到首次对话

**版式** · 在 1600 × 900 画布中使用约 1040 像素宽的 16:9 播放区，录屏完成后嵌入本地 MP4。用录屏的真实画面做封面，播放器下方放三个可点击的章节。

- **批准部署** · 展示 Agent 给出的方案和演示者批准执行的画面。
- **服务就绪** · 展示在线服务进入 `RUNNING`。
- **Chatbot 回复** · 展示发送消息和模型流式回复的画面。

**动画** · 入页时封面短暂淡入，视频由演示者点击播放。播放到对应时间点时，华为红高亮依次切换到当前章节。点击章节可以跳到该片段，离开页面时暂停播放。章节时间点按最终录屏标记。

## 附录｜完整部署流程与本次演示

| 步骤 | 阶段 / Stage | 关键动作 / Key actions | 本次演示 / This demo |
|---|---|---|---|
| 1 | 规划方案 / Plan | 确认模型、资源规格与部署形式 / Confirm model, hardware and deployment topology | **现场执行 / Live** · 确认 Qwen3-0.6B 和单机单卡 910B |
| 2 | 权重准备 / Weights | 从 Hugging Face 或 ModelScope 下载权重并上传 OBS / Download weights and upload to OBS | 复用 / Reused · OBS 模型权重 |
| 3 | 镜像准备 / Image | 选定 vLLM-Ascend 镜像版本和架构，推送 SWR / Select the image version and architecture, then push to SWR | 复用 / Reused · SWR arm64 镜像 |
| 4 | 脚本准备 / Scripts | 生成启动和健康检查脚本并上传 OBS / Prepare startup and health-check scripts and upload to OBS | 复用 / Reused · OBS 启动和健康检查脚本 |
| 5 | 部署在线服务 / Deploy | 创建在线服务，配置镜像、OBS 挂载、端口和探针 / Create the online service and configure the image, mounts, port and probes | **现场执行 / Live** · 批准后调用 `CreateInferService` |
| 6 | 验证与调用 / Verify & Call | 等待服务进入 `RUNNING`，验证 API 和 Chatbot / Wait for `RUNNING` and verify the API and Chatbot | **现场执行 / Live** · 获取模型回复 |

**高亮** · 第 1、5、6 行使用浅红底和红色「现场执行」标记。第 2、3、4 行用灰色「复用」标记，保持正文清晰可读。
