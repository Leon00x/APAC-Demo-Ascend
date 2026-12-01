# 使用CodeArts Agent 在Ascend 部署LLM


# Demo 1  Qwen3-0.6B 快速部署体验
在华为云国际站（`ap-southeast-1`）的昇腾 **910B 公共推理池**上，用 vLLM-Ascend 把 **Qwen3-0.6B** 部署成一个 OpenAI 兼容的在线推理服务，并可直接通过 REST API 调用，用于验证昇腾 NPU 上的大模型推理能力。



---

以下是使用示例，可以部署任意 Ascend 社区已经支持的模型。

为了快速完成 demo，**模型权重和推理镜像已经提前上传好**，直接复用即可，不需要重新下载权重、也不需要制作镜像。账号、局点、资产位置与部署约定统一写在 [`AGENTS.md`](AGENTS.md)。

> 前置条件：已安装**国际站**版本的 hcloud（≥ 7.3.12），并配置好 `ap-southeast-1` 的账号凭据；账号具备 ModelArts 推理服务权限；部署过程只读取 OBS 中已有的权重与脚本，本机无需额外配置 OBS 凭据（详见 `AGENTS.md`）。

## 1.  使用技能部署

把下面这段直接复制给 AI 助手即可：

```text
先阅读仓库根目录的 AGENTS.md，并遵循其中的环境与部署约定。

把 Qwen3-0.6B 在华为云国际站 ap-southeast-1 的 910B 公共推理池上，部署成单机单卡的在线服务。

请先给出资源规划、部署架构（字符图）和部署关键步骤，然后我批准后再开始部署。 
```

---

## 2. 使用测试

部署完成后，依次把下面两段提示词复制给 AI 助手即可。

### 提示词 1：获取调用示例

```text
请给出调用刚才部署的 Qwen3-0.6B 在线服务的完整 curl 示例（OpenAI 兼容的 /v1/chat/completions），并实际跑一次，确认能正常返回。
```

### 提示词 2：接入本地 chatbot 并运行

```text
把当前已部署的 Qwen3-0.6B 在线服务接入点，配置到本地 chatbotdemo 项目（修改 config.json 的 model.baseUrl 和 model.model，apiKey 留空），启动服务，并用内置浏览器打开页面，确认可以正常对话。
```

---

## 3. 清理服务

在线服务处于 RUNNING 状态时按实例时长计费，演示结束后请及时停止或删除：

```bash
# 停止（保留配置，可随时重新启动）
hcloud ModelArts StopInferService --cli-region=ap-southeast-1 --cli-profile=<PROFILE> \
  --service_id=<SERVICE_ID>

# 删除（彻底释放）
hcloud ModelArts BatchDeleteInferServices --cli-region=ap-southeast-1 --cli-profile=<PROFILE> \
  --service_ids.1=<SERVICE_ID>
```