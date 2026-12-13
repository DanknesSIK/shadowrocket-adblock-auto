# OPPO Find N2 · 完整分流方案

完整加密订阅由 [ClashMetaForAndroid/profiles](https://github.com/DanknesSIK/ClashMetaForAndroid/tree/main/profiles) 发布。这里维护公开策略、迁移程序和每日同步的规则镜像。

| 流量 | 默认出口 | 手动调整 |
| --- | --- | --- |
| 局域网、同花顺 | DIRECT | 同花顺优先直连 |
| ChatGPT、Gemini、其他规则覆盖的海外 AI | ChatGPT-NonHK | 非香港节点，或非香港自动测速 |
| YouTube、Netflix、Telegram | 主代理 | 每类独立选节点或自动测速 |
| 微软、OneDrive、Bing | DIRECT | 微软服务组可切换代理 |
| 苹果 | DIRECT | 苹果服务组可切换代理 |
| 国外媒体 | 主代理 | 独立选节点或自动测速 |
| Steam 国内下载 | DIRECT | 优先于游戏平台规则 |
| Steam、Epic、Origin、Sony、Nintendo | 主代理 | 游戏平台组可选直连或节点 |
| 国内域名、国内媒体及国内 IP | 国内直连 | 默认 DIRECT |
| 广告 | REJECT | 广告过滤选 DIRECT 可关闭域名广告拦截 |
| 其他国外规则、未匹配流量 | 主代理、漏网之鱼 | 漏网之鱼保留原兜底作为第一项 |

ChatGPT-NonHK 保留原名称，覆盖 Gemini。地区按节点名称过滤，并不能保证服务解锁。新增自动测速使用 30 分钟间隔、150 毫秒容差。既有节点、DNS、TUN 和用户自定义分组保留；既有自动组参数保留。

PikPak 继续使用通用规则，没有恢复旧专属分组、拒绝回退或专属 DNS。国内规则仍可能使部分请求直连。

## 配置文件

- [公开完整示例](routing.example.yaml)：有完整分组、规则与提供器；唯一节点是文档保留地址，必须换成自己的节点才能使用。它不含私人订阅和真实节点。
- [生成器](apply.mjs) 调用 [完整策略模块](full-routing.mjs)，将已有完整配置迁移到当前方案。
- [同花顺直连清单](../shared/ths-direct.list) 与 [ChatGPT 清单](../shared/chatgpt.list) 独立维护。

```bash
node clash-meta/find-n2/apply.mjs Current-Profile.yaml Updated-Profile.yaml
node --test clash-meta/find-n2/apply.test.mjs
```

程序拒绝覆盖输入或既有输出，保留自定义规则；服务规则排在通用国内规则之前，自定义规则排在新通用规则之前，最后只保留一个兜底。重复执行结果一致。

## 自动更新

GitHub Actions 每日检查 ACL4SSR 镜像，失败则不发布不完整快照。规则提供器每天刷新。手机上只有远程订阅“更新配置”才会更新分组结构，刷新规则提供器不会新增分组。完整配置继续用原 Age 私钥导入和解密；不能把明文节点、私钥提交仓库。

新增规则镜像与共享清单通过主代理下载，避免 GitHub 原始链接直连不通导致规则缺失。规则下载失败时应查看日志与主代理的连通性。

上游 [ACL4SSR/ACL4SSR](https://github.com/ACL4SSR/ACL4SSR) 使用 CC BY-SA 4.0，许可保存在 mirror/licenses。历史 PikPak 镜像保留来源与 GPL-2.0 许可，当前配置不加载。
