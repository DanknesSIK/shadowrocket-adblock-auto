# OPPO Find N2 · Clash Meta

本目录维护 Find N2 的公开分流层和本地生成器。完整配置可在本机用现有 YAML 与这一层合成，节点与账户参数的明文不提交仓库。

需要直接导入并自动更新完整配置时，使用 [ClashMetaForAndroid 仓库的加密远程配置](https://github.com/DanknesSIK/ClashMetaForAndroid/tree/main/profiles)。将其中的固定 Raw 地址填入客户端，并填写单独保存的 Age 私钥和自动更新间隔。该版本的节点来自已保存的静态快照，详见该目录说明；本目录生成脚本的变化不会自动重建那份密文。

- 精确拒绝 `adx.ads.heytapmobi.com`。
- `PikPak-Auto` 现在是可手动选择的入口，点具体节点即可固定出口；第一项 `PikPak-自动测速` 用于恢复自动选择。自动组汇集配置内节点和各订阅的真实节点，探测 [PikPak 官方 FAQ](https://mypikpak.com/en-US/faq)，以 HTTP 200 判断探测成功，按实测延迟自动选节点，切换容差为 150 毫秒。保留旧入口名是为了兼容已有分流引用，名称中的 Auto 不再表示这个菜单不能手动选。
- 策略组的测速间隔设为 30 分钟。已有健康检查的订阅提供器沿用自身的检查周期及按需设置。延迟反映官网探测响应时间，下载和播放速度还取决于实际文件线路。策略组为空时使用 `REJECT`。
- `ChatGPT-NonHK` 同样是可手动选择的入口，第一项 `ChatGPT-自动测速` 用于恢复自动选择。自动和手动选择均按节点名称排除香港线路。无非香港候选节点时，自动组使用 `REJECT`。香港节点仍可用于 PikPak。两个自动组均为 30 分钟测速、150 毫秒切换容差。
- 在 Clash Meta 的「代理」页直接进入原来的 `PikPak-Auto` 或 `ChatGPT-NonHK` 标签，点具体节点即手动切换。自动子组设置 `hidden: true`，供入口调用；支持隐藏标记的客户端不会再单独显示这些辅助标签。旧配置中已有的 `PikPak-Select` / `ChatGPT-Select` 会保留为隐藏兼容入口，避免其他规则引用失效；不会新建这两个旧菜单。
- `sources.json` 的 `consumer.excludedNodeNames` 当前为空，不额外按完整节点名称排除候选。元信息过滤和 ChatGPT 的香港地区过滤继续生效。
- PikPak 按 Android 包名 `com.pikcloud.pikpak` 优先进入代理组，覆盖可识别的应用连接、未知域名与纯 IP 请求；官网及备用域名、已核实的 STUN 地址另有独立规则。每条 PikPak 代理规则后紧接相同条件的 `REJECT`，防止节点不支持 UDP 时继续落入国内直连。两个 PikPak 组按类型排除 Direct/Pass 等旁路出口，空组使用 `REJECT`。
- 已确认的 PikPak 域名通过 `nameserver-policy` 使用显式指定 `PikPak-Auto` 的 DoH；原节点域名解析与其他 DNS 策略保留。生成器将配置设为规则模式，并确保按需进程识别启用。Android VPN 必须接管 PikPak；应用绕过、VPN 未运行和无法识别的连接不受这份规则控制。
- 按设备原配置镜像 31 份 ACL4SSR 列表。PikPak 镜像在既有上游基础上补齐官网源码认可的 13 个根域。证据、边界和验证方法见 [PikPak 代理出口说明](PIKPAK-ROUTING.md)。
- GitHub Actions 每天北京时间约 09:23 检查上游提交，校验格式、数量和许可，再用一次提交发布。失败时 GitHub 上保留上一次成功的规则。定时运行可能延迟。
- Clash Meta 从固定的镜像地址刷新规则提供者，间隔为 24 小时。设备必须先导入本机生成的配置并运行。公开规则更新无需重新导入。配置组这类结构性变更需要重新生成和导入。

## 在本机生成完整配置

使用当前配置的 YAML 导出或原始「ACL4SSR 整包」配置。脚本生成一份新文件，将已有的 PikPak / ChatGPT 自动组升级为可选入口，并更新自动子组参数；其他节点、订阅和分流组保留。服务分流与拒绝回退规则会移到通用直连和兜底规则前，合并 PikPak 专属 DNS 策略。`dns.nameserver-policy` 须使用块映射；已有 PikPak 域名及其子域的冲突 DNS 策略会替换，无关策略保留。重复执行不会新增重复分组。生成文件含自己的节点信息，请仅留在自己的设备。

```bash
node clash-meta/find-n2/apply.mjs Current-ACL4SSR.yaml FindN2-ACL4SSR.yaml
```

将输出作为 Clash Meta 的本地配置重新导入并启用。保留原配置可在配置列表随时切回。必须完成这一步，手机里已经导入的本地配置才会变成可选菜单；更新本仓库、刷新节点订阅或刷新域名规则提供者，都不会自动改变旧配置中的分组类型。若使用完整远程 YAML，需要先更新那份完整配置，再在客户端更新。

验证时进入这两个原入口，选择一个具体节点并查看当前选中项；再选择各自的「自动测速」恢复自动模式。记录中应显示对应入口和实际节点。测速成功只表示探测地址可用，不等于 PikPak 地区限制或 ChatGPT 服务可用性已通过实机验证。

## 上游

- [ACL4SSR/ACL4SSR](https://github.com/ACL4SSR/ACL4SSR)，CC BY-SA 4.0。镜像保留源文件和许可。
- [blackmatrix7/ios_rule_script 的 PikPak 规则](https://github.com/blackmatrix7/ios_rule_script/tree/master/rule/Clash/PikPak)，GPL-2.0，源文件标注作者为 tugepaopao。镜像转换为 Clash classical 文本、去重并补齐服务域名。生成脚本及修改在本目录可查。
- [自动更新记录](../../actions/workflows/find-n2-clash.yml)

## 可选共享域名规则

[同花顺直连](../shared/ths-direct.list) 可按 [Mihomo 配置片段](../flclash/shared-rules.yaml) 并入已有配置。

