# OPPO Find N2 · Clash Meta

PikPak 已恢复常规分流。生成器会移除旧的 PikPak 专属分组、域名规则、进程规则、STUN IP、拒绝回退及绑定到专属组的 DNS 策略。PikPak 的实际出口由当前配置的通用规则和主代理决定。

ChatGPT 使用可手动选择的 `ChatGPT-NonHK`，第一项 `ChatGPT-自动测速` 恢复自动选择。候选按节点名称排除香港，自动测速间隔为 30 分钟，切换容差为 150 毫秒。

## 更新现有配置

在本机使用当前完整 YAML 生成新文件，再导入 Clash Meta。

```bash
node clash-meta/find-n2/apply.mjs Current-Profile.yaml Updated-Profile.yaml
```

生成器保留节点和其他分流，移除对 PikPak 远程规则清单的引用。已加密的完整订阅位于 [ClashMetaForAndroid](https://github.com/DanknesSIK/ClashMetaForAndroid/tree/main/profiles)，固定 URL 由该仓库维护。

普通分流可能按中国域名及 IP 规则直连部分请求。该配置以恢复正常访问为目标，不再提供 PikPak 专属的代理失败拒绝策略。尚需在手机上验证登录。

## 上游规则

ACL4SSR 镜像继续每日检查并提供给原有规则提供器。[ACL4SSR/ACL4SSR](https://github.com/ACL4SSR/ACL4SSR) 使用 CC BY-SA 4.0。历史 PikPak 镜像保留来源和 GPL-2.0 许可记录，当前配置停止加载。

[同花顺直连清单](../shared/ths-direct.list) 和 [FlClash 片段](../flclash/shared-rules.yaml) 可按需要合并。
