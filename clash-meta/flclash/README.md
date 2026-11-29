# Windows FlClash 分流片段

用现有可连接配置的副本合并 [shared-rules.yaml](shared-rules.yaml)，在 FlClash 的「配置 → 添加 → 文件」导入。该片段需要合并到已有配置。

1. 将四个 PikPak 和 ChatGPT 策略组的 `use` 填为原配置 `proxy-providers` 中的全部订阅名称。只有内置节点时，可以删除这些组的 `use`。`include-all-proxies` 会纳入配置内节点。保留原来的节点订阅地址。PikPak 组的 `exclude-type` 与 `empty-fallback: REJECT` 必须保留。
2. 将所需策略组合并进原来的 `proxy-groups`，将对应提供器合并进 `rule-providers`。升级时替换原有同名组，不能只追加：`PikPak-Auto` 和 `ChatGPT-NonHK` 的类型必须改为 `select`。把旧的 PikPak 和 ChatGPT 分流条目改为模板中的规则目标；如删除旧 `PikPak-Select` / `ChatGPT-Select`，先将其他引用它们的规则和分组分别改指向两个原入口。
3. 将片段中的规则放在通用广告和兜底规则之前。同花顺已有的域名和 Windows 进程路径直连保留在前面。进程路径按你自己的安装目录添加。
4. 启用后查看 `PikPak-Auto` 是否显示「PikPak-自动测速」和真实节点。点击具体节点应改变选中项。如果首次导入自动组只显示 `REJECT` 或 `COMPATIBLE`，等节点订阅缓存建立后，切回原配置再切回来。仍为空时，检查 `use` 拼写和提供器的更新时间。
5. 通过 FlClash 的代理访问 `https://mypikpak.com/en-US/faq` 和 `https://pikpak.me/en-US/faq`，在「连接」确认命中 `PikPak-Auto` 和当前选定节点。广告域名应命中 `REJECT`，普通 OPPO 域名可作为对照。验证 GitHub 镜像返回 HTTP 200。

在「代理」页直接打开原来的 `PikPak-Auto` 或 `ChatGPT-NonHK`，可以选择具体节点，也可以选择列表第一项恢复自动测速。ChatGPT 的手动列表同样按节点名称排除香港。两个自动测速子组标记 `hidden: true`，由上述入口调用，支持隐藏标记的客户端不会再单独显示辅助标签。

将模板的 `dns.nameserver-policy` 合并到现有 DNS 块，并保留原 `proxy-server-nameserver`；原配置没有节点域名解析设置时可使用模板中的 `system` 引导解析。每条 PikPak 代理规则后面的同条件 `REJECT` 必须紧邻保留，且整段放在国内直连与兜底之前。这样节点不支持 UDP 时会拒绝连接，不继续匹配直连。配置必须以规则模式运行。

模板中的 Android 包名规则适用于可识别包名的客户端。桌面浏览器访问和未识别进程靠域名及已知 STUN IP 规则覆盖，不能据此承诺所有未知第三方连接均被识别；需要覆盖未知流量时，应使用经过实际验证的全代理模式。详细证据与限制见 [PikPak 代理出口说明](../find-n2/PIKPAK-ROUTING.md)。

两种服务均未设置额外的节点名称排除名单，与 Find N2 的 `consumer.excludedNodeNames` 同步。元信息过滤以及 ChatGPT 的香港地区过滤继续生效。

`PikPak-自动测速` 探测 [PikPak 官方 FAQ](https://mypikpak.com/en-US/faq)，以 HTTP 200 判断探测成功。PikPak 和 ChatGPT 自动子组的测速间隔均为 30 分钟，切换容差均为 150 毫秒。已有健康检查的订阅提供器沿用自身的检查周期及按需设置。延迟反映探测响应时间，下载和播放速度还取决于实际文件线路，也不代表服务地区可用性已通过验证。

这是需要合并的配置片段，不是含节点的完整订阅。已导入手机或电脑的静态配置必须重新合并并导入；刷新规则提供者不会自动改变策略组类型。

PikPak 镜像由 [Find N2 同步流程](../find-n2/README.md) 刷新，Shadowrocket 构建时也读取同一份镜像。精确广告拒绝项由 [共享清单](../find-n2/sources.json) 定义。更新清单中的广告项时同步更新本片段的精确规则。[ChatGPT](../shared/chatgpt.list) 和 [同花顺](../shared/ths-direct.list) 规则也供 Shadowrocket 使用。ChatGPT 组按节点名称排除香港并自动测速。策略组无候选节点时使用 `REJECT`。

