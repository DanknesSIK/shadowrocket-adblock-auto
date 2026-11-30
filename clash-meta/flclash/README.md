# Windows FlClash 分流片段

将 [shared-rules.yaml](shared-rules.yaml) 合并到现有配置。将 ChatGPT 策略组中的 `use: [subscription]` 改为自己的订阅提供器名称。只有内置节点时可删除 `use`。

ChatGPT 使用 `ChatGPT-NonHK` 可手动选择具体节点，选择 `ChatGPT-自动测速` 恢复自动。候选按节点名称排除香港。

PikPak 已恢复普通分流。升级旧完整配置时，用 [生成器](../find-n2/apply.mjs) 清理旧 PikPak 分组、规则、提供器和专属 DNS 策略，再合并本片段。仅追加新片段无法移除旧配置中已有的条目。

同花顺清单继续直连。启用后在连接记录中检查实际命中的规则与出口，PikPak 登录需实机验证。
