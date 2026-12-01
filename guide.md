# Ascend 910B + ModelArts 托管在线服务部署实战指南

> 实战案例：Qwen3-0.6B / vLLM-Ascend / 香港国际站（ap-southeast-1）公共推理池
> 使用技能：`huawei-cloud-modelarts-vllm-ascend-model-deploy`
> 结论：已跑通。`/v1/models`、`/v1/chat/completions` 验证通过，验证后已删除服务止损。

---

## 0. 环境与账号（先对齐，否则后面全白做）

| 项 | 值 |
|---|---|
| hcloud profile | `hwapac` |
| 站点 / 区域 | 国际站 · ap-southeast-1（香港） |
| projectId | `a3e5cc5ba8ad4d42a4094833e296429a` |
| 规格 flavor | `modelarts.bm.arm.24u.192g.npu.1d910b`（1×Snt9b，24 vCPU / 192GB，arch=**aarch64**） |
| 资源池 flavor | `modelarts.bm.npu.arm.8snt9b2.d.c001` |

**关键前提**：`hcloud` 各子命令的凭据来源不一致

- `hcloud ModelArts` / `hcloud SWR` → 走 `--cli-profile`，用 `hwapac` 正确。
- `hcloud obs` → **obsutil 原生，完全不读 profile**，只认 `~/.obsutilconfig` 或 `-i/-k/-e`。本机默认配置指向**中国站 cn-north-4 的另一个账号**，直接用会把文件传到错误账号。
- ⇒ 所有 OBS 操作必须显式指定国际站凭据（见 §2.1）。

**SWR 登录不需要人工密码**：

```bash
hcloud SWR CreateSecret --cli-region=ap-southeast-1 --projectname=ap-southeast-1
# 返回 {"auths":{"swr.ap-southeast-1.myhuaweicloud.com":{"auth":"<base64(user:pass)>"}}}
# 解码后 docker login --username=... --password-stdin
```

---

## 1. 资产清单（本次已产出，可直接复用，不需要重做）

### 1.1 镜像（SWR，arm64，**最贵的一步，已经做好了**）

```
swr.ap-southeast-1.myhuaweicloud.com/test-ai/vllm-ascend:v0.32.0rc1-arm64
```

- 18 层，9.57GB，`architecture=arm64`、`os=linux`
- 上游来源：`quay.io/ascend/vllm-ascend:v0.32.0rc1`（manifest list，含 arm64 + amd64）
- 同仓库还留着旧的 `v0.32.0rc1`（**amd64，坏镜像**），仅作对照，不要再用
- 首次拉取到节点耗时 **2m54s**

### 1.2 权重（OBS，账号 hwstaff_intl_APClouddemoSA）

```
obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B/
```

12 个文件 / 1.41GB，含 `config.json`（必需）、`model.safetensors`（1.40GB，36 分片）、tokenizer 全套、`generation_config.json`。挂载到容器 `/home/ma-user/model/`。

### 1.3 启动脚本（OBS）

```
obs://apac-ai-demo2/qwen3-0.6b-demo/code/qwen3-0.6b-single/
```

7 个文件 / 90KB：`start_vllm.sh`（281 行，末行 `exec vllm serve`）、`health_check.sh`、`a5_hixlep/*.whl` 等。挂载到 `/home/ma-user/code/`。

### 1.4 可复用请求体

`/tmp/body_arm64.json`（注意：`/tmp` 会丢，建议长期保存到本目录）。
**下次直接用时要补一个字段：`runtime_config.service_invoke.internet_access_enable = true`**（见坑 G）。

---

## 2. 部署步骤（从零到可调用）

### 2.1 上传权重与脚本到 OBS

```bash
# 用 hwapac 的 AK/SK 生成临时 obsutil 配置（复制默认配置，只改 3 行）
#   endpoint=obs.ap-southeast-1.myhuaweicloud.com
#   ak=<hwapac AK>   sk=<hwapac SK>
# 注意：文件扁平 key=value，没有 [default] 段；用 -config= 指定

hcloud obs cp ./qwen3-0.6b/ obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B/ -r -f -config=/tmp/obs_hwapac.conf
hcloud obs cp ./qwen3-0.6b-single/ obs://apac-ai-demo2/qwen3-0.6b-demo/code/ -r -f -config=/tmp/obs_hwapac.conf
```

校验（务必确认 `config.json` 在）：

```bash
hcloud obs ls obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B/ -config=/tmp/obs_hwapac.conf
```

> 用默认 `~/.obsutilconfig` 查会报 `NoSuchBucket`——那是走到中国站去了，不代表桶不存在。

### 2.2 准备 arm64 镜像并推送 SWR（最耗时，约 11 分钟拉 + 23 分钟传）

```bash
docker pull --platform linux/arm64 quay.io/ascend/vllm-ascend:v0.32.0rc1
docker inspect --format '{{.Architecture}}' quay.io/ascend/vllm-ascend:v0.32.0rc1   # 必须是 arm64
docker tag  quay.io/ascend/vllm-ascend:v0.32.0rc1 swr.ap-southeast-1.myhuaweicloud.com/test-ai/vllm-ascend:v0.32.0rc1-arm64
```

**不要用 `docker push`**（本机会卡死，见坑 E），改用 VM 内读 containerd blob 分块上传：

```text
1. blob 路径：/mnt/lima-colima/containerd/io.containerd.content.v1.content/blobs/sha256/<hex>
   （colima + lima 的 VM 内路径；宿主通过 colima ssh 访问）
2. 逐层 HEAD /v2/test-ai/vllm-ascend/blobs/<digest>，200 就跳过（通常 18 层里 13 层已有）
3. 缺失层：POST /v2/<repo>/blobs/uploads/ → 16MB 分块 PATCH（带 Content-Range）→ PUT ?digest=<digest>
4. 全部完成后 PUT /v2/<repo>/manifests/<tag>，Content-Type 用原 manifest 的 mediaType
5. 3 路并发，实测合计 5~7MB/s；最大层（4.38GB）排最后
```

推送后自检（**必做**）：

```bash
# manifest 200，config blob 里 architecture 必须是 arm64
curl -H "Authorization: Bearer <token>" https://swr.ap-southeast-1.myhuaweicloud.com/v2/test-ai/vllm-ascend/manifests/v0.32.0rc1-arm64
```

### 2.3 构造创建请求体（`--cli-jsonInput` 是驼峰！）

```json
{
  "body": {
    "name": "qwen3-0-6b-demo",
    "type": "REAL_TIME",
    "deploy_type": "SINGLE",
    "workspace_id": "0",
    "deploy_timeout_minutes": 300,
    "log_configs": [{"type": "STDOUT", "status": "ON"}, {"type": "EVENT", "status": "ON"}],
    "runtime_config": {
      "service_invoke": {
        "auth_type": "NONE",
        "port": 8080,
        "protocol": "HTTP",
        "internet_access_enable": true
      },
      "service_limit": {
        "request_timeout": 300, "request_size_limit": 20,
        "rate_limit": {"num": 200, "unit": "SECONDS"}
      }
    },
    "group_configs": [{
      "name": "master", "weight": 100, "count": 1,
      "secret_type": "agency",
      "schedule_strategy": "HIGH_AVAILABILITY",
      "async_scheduling": false,
      "model": {
        "address": "obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B",
        "mount_path": "/home/ma-user/model/",
        "source": "OBS", "type": "MODEL", "read_only": true, "host_cache": true
      },
      "unit_configs": [{
        "name": "master", "count": 1, "group_count": 1, "role": "COMMON",
        "cmd": "bash /home/ma-user/code/start_vllm.sh",
        "image": {
          "source": "SWR",
          "swr_path": "swr.ap-southeast-1.myhuaweicloud.com/test-ai/vllm-ascend:v0.32.0rc1-arm64"
        },
        "liveness_health":  {"check_method": "EXEC", "cmd": "bash /home/ma-user/code/health_check.sh liveness",  "failure_threshold": 300, "initial_delay_seconds": 300, "period_seconds": 60, "timeout_seconds": 60},
        "readiness_health": {"check_method": "EXEC", "cmd": "bash /home/ma-user/code/health_check.sh readiness", "failure_threshold": 300, "initial_delay_seconds": 300, "period_seconds": 60, "timeout_seconds": 60},
        "startup_health":   {"check_method": "EXEC", "cmd": "bash /home/ma-user/code/health_check.sh startup",   "failure_threshold": 300, "initial_delay_seconds": 300, "period_seconds": 60, "timeout_seconds": 60},
        "recovery": "Instance",
        "termination_grace": {"termination_grace_period_seconds": 1},
        "files": [{
          "address": "obs://apac-ai-demo2/qwen3-0.6b-demo/code/qwen3-0.6b-single",
          "mount_path": "/home/ma-user/code/",
          "source": "OBS", "type": "FILE", "read_only": true, "host_cache": true
        }],
        "flavor": "modelarts.bm.arm.24u.192g.npu.1d910b"
      }]
    }]
  }
}
```

### 2.4 创建服务

```bash
hcloud ModelArts CreateInferService --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --cli-jsonInput=/tmp/body_arm64.json
# 返回 id，即 service_id
```

### 2.5 等待 RUNNING（并观察 Pod 事件）

```bash
SID=<service_id>

# 实例
hcloud ModelArts ListInferDeploymentInstances --cli-region=ap-southeast-1 --cli-profile=hwapac --id=$SID --name=all

# deployment_id
hcloud ModelArts ListInferDeployments --cli-region=ap-southeast-1 --cli-profile=hwapac --service_id=$SID

# pod 名
hcloud ModelArts ListInferDeploymentPods --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --id=$SID --deployment_name=<deployment_id> --name=all

# 事件（三参数缺一不可，deployment_name 必须加 infer- 前缀）
hcloud ModelArts ListInferDeploymentPodEvents --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --id=$SID --deployment_name=infer-<deployment_id> --instance_name=<instance_name> --name=<pod 名>
```

本次时间线（可作预期基线）：

```
16:54:58 Scheduled → 16:55:06 Pulling → 16:58:01 Pulled (2m54s)
16:58:02 Started container → 17:03:59 Healthy → 17:04 RUNNING
```

### 2.6 开启公网访问（创建时漏了就跑不通）

```bash
hcloud ModelArts UpdateInferService --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --service_id=$SID --runtime_config.service_invoke.internet_access_enable=true
# 会进入 UPGRADING 滚动升级，随后回到 RUNNING
```

### 2.7 调用验证（路径必须带网关前缀）

```bash
BASE="http://119.13.125.207/v2/infer/$SID"

curl "$BASE/v1/models"

curl -X POST "$BASE/v1/chat/completions" -H 'Content-Type: application/json' -d '{
  "model": "Qwen3-0.6B",
  "messages": [{"role": "user", "content": "用一句话介绍你自己"}],
  "max_tokens": 256,
  "chat_template_kwargs": {"enable_thinking": false}
}'
```

成功判定：`choices[0].message.content` 非空。

> 注意：公网 IP 每次创建都会变，`BASE` 里的 IP 从 `ShowInferService` 的 `predict_url` 实时取，不要照抄。

### 2.8 切换 API Key 鉴权（可选，默认 NONE）

```bash
# 1) 改服务的鉴权类型
hcloud ModelArts UpdateInferService --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --cli-jsonInput=/tmp/auth.json     # {"service_id":"$SID","auth_type":"API_KEY"}

# 2) 创建 Key（csv 会下载到当前目录，注意后续清理）
hcloud ModelArts CreateInferApiKey --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --cli-jsonInput=/tmp/apikey.json   # {"name":"qwen3-demo-key","scope":"SERVICE"}

# 3) 绑定到服务
hcloud ModelArts BindInferApiKey --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --cli-jsonInput=/tmp/bind.json     # {"key_id":"<key_id>","service_id":"$SID"}
```

调用时 header 用 **`Authorization: Bearer <key>`**：

```bash
curl -X POST "$BASE/v1/chat/completions" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"model":"Qwen3-0.6B","messages":[{"role":"user","content":"hi"}],"max_tokens":64}'
```

- `auth_type` 只有 `NONE` / `TOKEN` / `API_KEY` 三种，`API_KEY` 最省事。
- **`X-Api-Key` 无效**，必须是 `Authorization: Bearer`。
- 不带 key → `401 ModelArts.8902 Api key auth failed`；带错 key 同样 401。
- `CreateInferApiKey` 会把 key 明文 csv 落到 cwd，记得 `chmod 600` 并加进 `.gitignore`。

### 2.9 删除止损

```bash
hcloud ModelArts BatchDeleteInferServices --cli-region=ap-southeast-1 --cli-profile=hwapac --service_ids.1=$SID
# 状态 DELETING，约 45s 后 ListInferServices 才归零
hcloud ModelArts ListInferServices --cli-region=ap-southeast-1 --cli-profile=hwapac --limit=50
```

---

## 3. 踩过的坑：现象 → 根因 → 解决

### 坑 A（核心）：容器 `Started` 后立刻 `ExitCode: 1`

**现象**

- 服务长期 `DEPLOYING`；Pod 事件：`Container image ... already present on machine` → `Started container` → `Back-off restarting failed container` → `exited with ExitCode: 1`
- LTS 里没有任何容器输出

**根因**：镜像架构是 **amd64**，节点是 **aarch64** → `exec format error`，进程根本无法执行。

**决定性证据**：把 `cmd` 换成诊断脚本 `bash -c 'echo ...; ls -la ...; sleep 600'`，**同样 ExitCode 1** → 说明不是业务脚本（`config.json` 自检、`vllm serve` 报错）的问题。再直接拉镜像 config blob，看到 `"architecture": "amd64"`。

**解决**：`docker pull --platform linux/arm64` → 推成 `v0.32.0rc1-arm64` → 重建服务。修复后首次即 `Started → Healthy → RUNNING`。

**为什么之前会推成 amd64**：`quay.io/ascend/vllm-ascend:v0.32.0rc1` 是 **manifest list（arm64 + amd64 都有）**，不带 `--platform` 时 docker 按本机/默认架构挑，结果是 amd64。

### 坑 B：误判"SWR 私有镜像拉不动"

匿名直接 GET manifest 返回 **401 是正常现象**（公开镜像也要先向 `realm` 换 Bearer token）。国际站 realm：`/swr/auth/v2/registry/auth/`，`service=dockyard`。

正确验证：先用匿名 token 端点换 token，再带 token 拉 manifest，返回 200 即公开可拉。即便如此，Pod 仍 ExitCode 1 → 公开化**不是**根因。

### 坑 C：误判"权重没挂载 / 缺 config.json"

`start_vllm.sh` 第 47 行有 `config.json` 自检并 `exit 1`，很容易被当成元凶。但坑 A 的诊断实验已证明：脚本压根没机会执行。先确认架构，再查文件。

### 坑 D：OBS 传错账号

`hcloud obs` 是 obsutil 原生，读 `~/.obsutilconfig`（中国站账号），与 `--cli-profile=hwapac` 无关。

- 表现：上传"成功"但目标账号找不到；或查桶报 `NoSuchBucket`
- 解决：所有 OBS 命令显式 `-config=<改过 endpoint/ak/sk 的临时配置>`，或 `-i/-k/-e obs.ap-southeast-1.myhuaweicloud.com`
- 附带：平台禁止 Agent 删除 OBS 对象/桶，删除需用户手动

### 坑 E：`docker push` 卡死（0% CPU、零流量）

docker 29 + containerd 环境下的兼容问题，日志只有一堆 `Unavailable`，上行 2KB/s，能挂十几分钟不动。

**解决**：不用 `docker push`。在 colima VM 内直接读 containerd blob，按 §2.2 的 HEAD/PATCH/PUT 流程上传。

### 坑 F：大层传输（quay 下载 / SWR 上传）

- quay 单连接约 0.23MB/s，`crane` 对 4.45GB 大层会 EOF 后从头重传，永远完不成
- SWR 单连接约 0.4MB/s；重试时重复 PATCH 会导致 offset 错乱、PUT 400
- 解决：多连接/多分块并发；块大小 16MB；重试前先 GET 校正 offset；最大层最后传
- 本次实测：docker 多连接下载 7.7MB/s（11 分钟下完 9.57GB）；VM 内 3 路并发上传 5~7MB/s（23 分钟传完 7.85GB）

### 坑 G：服务 RUNNING 但公网连不上

**现象**：`predict_url` 有 PUBLIC IP，ping 通（46ms），但 TCP 8080 超时；`ShowInferService` 里 `internet_access_enable = None`。

**根因**：创建请求体里漏了 `runtime_config.service_invoke.internet_access_enable`，公网访问没开。

**解决**：

```bash
hcloud ModelArts UpdateInferService ... --runtime_config.service_invoke.internet_access_enable=true
```

不填的字段保留原值，会触发 `UPGRADING` 后回到 `RUNNING`。

### 坑 H：路径不对，返回 `404 ModelArts.2836 Path not found`

对外是 **80 端口**（不是容器里的 8080），且路径必须带网关前缀：

- ❌ `http://<ip>:8080/v1/chat/completions`
- ❌ `http://<ip>/v1/chat/completions`
- ✅ `http://<ip>/v2/infer/<service_id>/v1/chat/completions`

80 端口能连通但返回 `Path not found` 时，基本就是少了 `/v2/infer/{service_id}`。

### 坑 I：规格 id 选错 / 查规格用错接口

- 1 卡要用 `modelarts.bm.arm.24u.192g.npu.1d910b`，**不是** `...1snt9b2`（那是 8 卡池 flavor）
- 查公共池规格用 `ListInferClusterFlavors`，不是 `ListFlavors`

### 坑 J：接口名与参数坑

| 想做的事 | 别用 | 应该用 |
|---|---|---|
| 列服务 | `ListServices`（返回 0） | `ListInferServices` |
| 删服务 | `DeleteService`（报 3502） | `BatchDeleteInferServices --service_ids.1=<id>` |
| JSON 入参 | `--cli-json-input` | `--cli-jsonInput`（驼峰） |
| 查服务详情 | 需要 service_id | `ShowInferService --service_id` |
| SWR 列仓库 | `ListRepos` | `ListReposDetails` |
| SWR 改命名空间 | `UpdateNamespace` | `UpdateNamespaceAuth` |
| CLI 参数格式 | `--cli-profile hwapac`（报参数格式错误） | `--cli-profile=hwapac`（等号） |
| 列全部规格 | 默认调用（size=10，会截断） | 加 `--limit=100 --offset=0` |

### 坑 K：Pod 事件永远查不到（6404）

必须参数齐全，且 `deployment_name` 要加 `infer-` 前缀：

```bash
--id=<service_id> --deployment_name=infer-<deployment_id> --instance_name=<instance_name> --name=<完整 pod 名>
```

`--name=all` 会报 `KubeInferPod 'all' not found`。

### 坑 L：LTS 日志是空的

容器秒退时 LTS 采不到 stdout；即使 `log_configs` 开了 `STDOUT/EVENT` 也一样。**容器立刻退出时不要指望日志，走 Pod 事件 + 诊断命令。**

### 坑 M：Qwen3 默认 thinking 吃满 token

`max_tokens=128` 时全部输出在 `<think>` 里，看起来"没回答"。加大 `max_tokens`，或加 `"chat_template_kwargs": {"enable_thinking": false}`。

### 坑 N：删除后没立刻归零

`BatchDeleteInferServices` 后进入 `DELETING`，约 45 秒后 `ListInferServices` 才返回 0，别急着断言失败。

### 坑 O：切了 API_KEY 后调用报 401

`401 ModelArts.8902 Api key auth failed`。两种常见原因：

1. 还在用 `X-Api-Key` header —— 必须改成 `Authorization: Bearer <key>`。
2. 只 `CreateInferApiKey` 没 `BindInferApiKey`，key 没绑到服务上。

查当前鉴权类型：`ShowInferService` 的 `auth_type` 字段。

### 坑 P：`ListInferClusterFlavors` 默认分页 + vm 1 卡规格报 8084

**现象**：默认调用只返回 10 条，1 卡只看到 `modelarts.vm.arm.24u.192g.npu.1d910b`；用它创建报
`ModelArts.8084 No available resource for the specified flavor`。

**根因**：`total=20` 但 `size=10`，`bm` 1 卡规格被截断在第二页；`vm` 变体不在公共推理池资源里。

**解决**：必须显式翻页，并优先用 `bm` 变体：

```bash
hcloud ModelArts ListInferClusterFlavors --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --limit=100 --offset=0 | jq -r '.data[] | "\(.id) | npu=\(.ascend.npu // "-") | \(.category)"'
```

正确 1 卡规格：`modelarts.bm.arm.24u.192g.npu.1d910b`（24 vCPU / 192GB / aarch64）。

### 坑 Q：hcloud 7.3.12 已原生支持 CreateInferService（不需要 IAM token）

旧结论"hcloud 不支持 InferService"已过期。`hcloud ModelArts --help` 里可直接看到
`CreateInferService` / `ShowInferService` / `ListInferServices` / `ListInferDeploymentPods` 等，
走 `--cli-profile=hwapac` 的 AK/SK 签名即可，**省掉 IAM token 获取和 Bearer 头**。

```bash
hcloud ModelArts CreateInferService --cli-region=ap-southeast-1 --cli-profile=hwapac \
  --cli-jsonInput=/tmp/body_v2_input.json   # 文件内容为 {"body": {平铺请求体}}
```

请求体仍建议先用技能脚本的 `validate_request_body()` 本地校验（探针 300 / flavor / workspace_id / files.host_cache）。

---

## 4. 快速复用清单（下次照抄）

```text
1. 复用镜像   swr.ap-southeast-1.myhuaweicloud.com/test-ai/vllm-ascend:v0.32.0rc1-arm64
2. 复用权重   obs://apac-ai-demo2/qwen3-0.6b-demo/model/Qwen3-0.6B
3. 复用脚本   obs://apac-ai-demo2/qwen3-0.6b-demo/code/qwen3-0.6b-single
4. 复用规格   modelarts.bm.arm.24u.192g.npu.1d910b
5. 请求体     §2.3（务必带 internet_access_enable=true）
6. 创建       hcloud ModelArts CreateInferService --cli-jsonInput=... --cli-region=ap-southeast-1
7. 等 RUNNING 约 5~10 分钟（镜像未缓存时 +3 分钟拉取）
8. 验证       http://<ip>/v2/infer/<sid>/v1/chat/completions
9. 删除       hcloud ModelArts BatchDeleteInferServices --service_ids.1=<sid>
```

**验收标准**：`choices[0].message.content` 非空 + `/v1/models` 返回期望的 model id。

**成本提醒**：服务 RUNNING 即按 910B 实例时长计费，验证完立刻删。