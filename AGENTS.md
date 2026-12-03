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

## 3. 部署流程与注意点（按阶段）

### 3.1 环境与前置检查

- 运行环境按第 1 节、云上资产按第 2 节；复用既有镜像/权重/脚本，勿重建。
- 确认公共池 1 卡规格：`flavor=modelarts.bm.arm.24u.192g.npu.1d910b`（必需）+ `pool_resource_flavor=modelarts.bm.npu.arm.8snt9b2.d.c001`（与 v2/v3 实测一致，未单独验证是否必需），且**不传 pool_id**（公共池）。查规格用 `ListInferClusterFlavors`，必须带 `--limit=100 --offset=0`（默认 size=10 会截断 bm 规格，误用 vm 变体会报 `8084`）。
- KooCLI 参数一律用等号，如 `--cli-profile=hwapac`。

### 3.2 创建在线服务（CreateInferService）

- 创建服务用 hcloud 原生 `CreateInferService`（AK/SK 签名，`--cli-profile=hwapac`）直接调用即可；hcloud ≥7.3.12 已原生支持，**无需**先取 IAM token 再手调 REST（技能正文那条"不支持"是过时结论，仅 hcloud 老版本才回退）。
- 请求体顶层放 `workspace_id`（否则报 `8179`）；`group_configs[]` 需带 `name`/`weight`/`count`/`model`/`secret_type=agency`。
- 组级字段要一次带齐：`deploy_type=MULTI`、`framework=COMMON`、`schedule_strategy=HIGH_AVAILABILITY`、`advanced_config{port=8080,protocol=HTTP,deploy_timeout_minutes=300,upgrade_config.type=ROLLING}`；缺少时平台会误报 `6404 logic cluster 'null'` 或 `8084 No available resource`，遇到这两种错误先补齐这些字段，不要误判为集群/规格不可用。
- 端口与超时：服务端口 `8080`；开公网 `internet_access_enable: true`；`deploy_timeout_minutes=300`；`service_limit.request_timeout=300`（平台默认 30s 会掐断慢请求）。
- 健康检查：`failure_threshold=300`、`initial_delay_seconds=300`、`period_seconds=60`。
- 镜像必须 arm64：`amd64` 会容器 `ExitCode 1`、事件 `already present on machine`（非启动脚本问题）。

### 3.3 等待就绪与调用验证

- 轮询服务状态直到 `RUNNING`（通常约 6 分钟）。
- 调用走 `http://<ip>/v2/infer/<service_id>/v1/...`（对外 80 端口 + 网关前缀，裸 `/v1` 会 404）。

### 3.4 查询、删除等接口约定

- 查询服务用 `ListInferServices`（无 `ListServices`）；删除用 `BatchDeleteInferServices --service_ids.1=…`；`--cli-jsonInput` 键名是驼峰。
- 接口职责区分：推理规格用 `ListInferClusterFlavors`；`ListFlavors` 是 **Notebook 专用**（拿去建服务会报 `8084`）；`ListPools` 公共池返回空属正常；`ListAuthoringClusters --scope=INFER` 仅返回 DEDICATED