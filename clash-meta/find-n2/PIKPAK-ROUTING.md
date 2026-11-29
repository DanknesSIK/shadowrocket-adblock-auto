# PikPak 代理出口说明

核查日期：2026-11-30。目标是让已进入客户端、已识别为 PikPak 的业务连接使用代理节点的公网出口，无法代理时拒绝连接。

## 已实现的保护

- Android 包名 `com.pikcloud.pikpak` 的连接优先进入 `PikPak-Auto`，不受后面的中国网站／IP 直连规则影响。包名识别成功时也覆盖未知域名、纯 IP、UDP 和 QUIC。
- 13 个官网认可根域及既有上游域名走相同入口。核心根域已内置在完整配置中，不仅依靠远程规则列表。
- 官网源码的 STUN 检测地址 `43.160.172.169:3478` 通过精确 `/32` 规则送入代理。没有把整段云厂商地址划为 PikPak。
- 每条 PikPak 代理规则后面都有同条件 `REJECT`。Mihomo 会跳过不支持 UDP 的代理匹配；第二条规则会接住这类请求，防止继续落入 `DIRECT`。
- PikPak 手动组及自动组排除 `Direct|Compatible|Pass|PassRule|Rematch` 类型，避免改名的直连出站被 `include-all` 纳入。组为空时使用 `REJECT`。
- PikPak DNS 使用带 `#PikPak-Auto` 的 DoH 地址，明确通过同一代理组访问解析服务。节点域名引导解析独立保留，避免循环依赖。
- 保留手动选择、自动测速的 30 分钟间隔与 150 毫秒容差。此前恢复的三个节点仍可用于 PikPak。

## 域名依据

官网当前加载的 [公开 JavaScript](https://mypikpak.com/pikcloud/BHfOQMgR.js) 的 `DEFAULT_PIKPAK_ROOT_DOMAINS` 包含：

```text
mypikpak.com
mypikpak.net
pikpak.me
pickpackapp.com
pikpakdrive.com
pikpak.cc
pickpack.me
pikpak.io
pikcloud.net
pikpax.net
pikpakse.com
pikpak.site
pikpak.ai
```

其中 `mypikpak.com`、`mypikpak.net`、`pikpak.me`、`pikpakdrive.com` 用于当前网页的 API／地区检查备用逻辑，`pikpak.io` 也用于配置服务；其余为官方 JS Bridge 认可的根域，并非声称本次网页加载全部请求了这些域名。

同一脚本包含默认 STUN 端点 `stun:43.160.172.169:3478`。该脚本核查时 SHA-256 为 `cfbe6ce90b60fba7cacce7a933b4cb297babeb24aa8b0eff5f9f1829ebda1a3f`。网页脚本和服务端点未来可能改变，因此保留上游镜像与 Android 包名规则共同覆盖。

Android 包名来自 [Google Play 正式应用页](https://play.google.com/store/apps/details?id=com.pikcloud.pikpak)。原有六个 Sandai 子域继续沿用 [blackmatrix7 上游清单](https://github.com/blackmatrix7/ios_rule_script/blob/master/rule/Clash/PikPak/PikPak.yaml)。

## 客户端条件与验证

Clash Meta 需要处于 VPN 运行状态和规则模式，PikPak 不能列入绕过应用。配置文件不能替代 Android 的 VPN 接管、应用白名单／黑名单及系统断网保护。当前应用会自行创建 TUN，单独把 YAML 的 `tun.enable` 改为 true 不等于解决应用绕过。

更新配置后先断开并重连 VPN，再完全关闭并重新打开 PikPak，避免沿用旧连接。查看连接记录中的 PikPak 包名、`access.*`、`api-drive.*`、下载域名及上述 STUN 地址，应命中 `PikPak-Auto` 和实际节点，或在不能代理时被拒绝。不能只看延迟测试或 HTTP 200 就判定地区检查已经通过。

若 Android 无法取得连接对应 UID／包名，未知域名与新裸 IP 仍可能无法归类。iOS Shadowrocket 日常域名分流也不能等同于逐应用全流量控制；本仓库另提供 `profiles/FengGe-PikPak-Strict.conf`，在使用期间把全部公网流量送入代理，以覆盖未知请求。

本次完成的是配置、顺序、防回退及生成一致性检查，未在用户手机上抓包验证。这里控制公网网络出口，不改变账号地区、设备语言、SIM 信息，也不保证某个代理出口被 PikPak 识别为可用地区。

## 核心行为依据

- [Mihomo 规则优先级及 UDP 跳过行为](https://wiki.metacubex.one/config/rules/)。
- [DNS 指定代理与节点引导解析](https://wiki.metacubex.one/config/dns/)。
- [当前 App 固定核心的类型过滤与空组处理](https://github.com/DanknesSIK/mihomo/blob/f768b31c996da38624d8003d3b0f05cdb500e96f/adapter/outboundgroup/groupbase.go)。
- [Android VPN 接管设置](https://github.com/DanknesSIK/ClashMetaForAndroid/blob/main/service/src/main/java/com/github/kr328/clash/service/TunService.kt)。
