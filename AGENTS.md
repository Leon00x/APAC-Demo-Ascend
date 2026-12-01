# AGENTS.md

本文件描述本项目的运行环境与既有资产。AI Agent 在部署前应先阅读并遵循本节约定。

> 迁移到其他账号时，替换账号、profile、区域与下方资产路径即可。

## 1. 环境信息

- 账号：`hwstaff_intl_APClouddemoSA`（华为云**国际站**）
- 局点 / 区域：`ap-southeast-1`（香港），ModelArts 在线推理
- hcloud profile：`hwapac`（AK/SK 模式，已配置）
- 工具要求：hcloud 必须是**国际站构建**且 **≥ 7.3.12**（该版本原生支持 ModelArts InferService：`CreateInferService` / `ShowInferService` / `ListInferServices` / `StopInferService` 等）
- 仅做部署、不向 OBS 上传文件时，本机无需配置 OBS 凭据

## 2. 云上已有资产（直接复用，勿重建）

| 类型 | 位置 |
|---|---|
| 推理镜像 | `swr.ap-southeast-1.myhuaweicloud.com/test-ai/vllm-ascend:v0.32.0rc1-arm64` |
| 模型权重 | `obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B/` |
| 启动与健康检查脚本 | `obs://apac-ai-demo2/qwen3-0.6b-demo/code/qwen3-0.6b-single/` |

- 不要重新下载权重、不要重新制作镜像、不要重写启动/健康检查脚本。

## 3. 部署注意点

- 优先用 hcloud 原生 `ModelArts CreateInferService`（AK/SK 签名）直接部署；**不要走"先取 IAM token 再手动调 REST"的老路**（技能正文此结论已过时，仅 hcloud 老版本才需回退 token）
- 1 卡规格用 `modelarts.bm.arm.24u.192g.npu.1d910b`；查规格 `ListInferClusterFlavors` 必须加 `--limit=100 --offset=0`（默认 size=10 会截断 bm 规格，误用 vm 变体会报 `ModelArts.8084`）
- 服务端口 `8080`；请求体开公网 `internet_access_enable: true`；`deploy_timeout_minutes: 300`
- 健康检查：`failure_threshold=300`、`initial_delay_seconds=300`、`period_seconds=60`
- 调用走 `http://<ip>/v2/infer/<service_id>/v1/...`（对外 80 端口 + 网关前缀，裸 `/v1` 会 404）
- Qwen3 默认开启思考模式，调用时加 `chat_template_kwargs.enable_thinking: false`
- KooCLI 参数一律用等号，如 `--cli-profile=hwapac`
- 服务进入 RUNNING 即按实例时长计费，演示结束后及时停止或删除