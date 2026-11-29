# Shadowrocket AdBlock Auto

## 完整主配置：FengGe.conf

新增适合日常使用的 [FengGe.conf](profiles/FengGe.conf)：完整代理分组、国内直连、AI/视频独立分流、轻量广告域名拦截与内置 Tailscale 域名分流。默认关闭 HTTPS 解密，不加载脚本。节点仍由首页订阅管理。

v1.1 增加每日检查后发布：北京时间 08:47 检查上游，验证通过后更新主配置中的固定规则版本；失败时保留现有版本。主配置安装地址不变。GitHub 和手机后台任务都可能延迟。

- [Windows FlClash 合并片段与验证方法](clash-meta/flclash/README.md)
- [OPPO Find N2 合并方式](clash-meta/find-n2/README.md)
- [安装与分流说明](profiles/README.md)
- [配置直链](https://raw.githubusercontent.com/DanknesSIK/shadowrocket-adblock-auto/main/profiles/FengGe.conf)
- [静态验证与远程来源报告](profiles/validation-report.json)
- [主配置每日更新状态](../../actions/workflows/profile.yml)
- [应急配置直链](https://raw.githubusercontent.com/DanknesSIK/shadowrocket-adblock-auto/main/profiles/FengGe-Emergency.conf)（需提前下载；无远程规则、仅保留精确拒绝项、无自动测速；不访问远程 Tailscale）
- [PikPak 严格全代理配置](https://raw.githubusercontent.com/DanknesSIK/shadowrocket-adblock-auto/main/profiles/FengGe-PikPak-Strict.conf)（独立配置；默认拒绝，需在「PikPak严格」中选择真实节点；启用期间其它公网流量也走该节点）

主配置的 AdvertisingLite 已注释暂停，可配合下方独立 `AllApps-Auto.sgmodule` 使用。启用前停用其他旧分流和广告模块。报告不代表 iPhone 实机测试。

日用配置优先代理已核实的 PikPak 域名与官网 STUN 检测 IP，保留其它业务的原分流。要覆盖未知下载域名、裸 IP 或第三方连接，请切换上面的严格配置，按[启用说明](profiles/README.md#pikpak-严格全代理配置)操作。严格配置使用经代理发送的 DoH，并拒绝节点不支持的 UDP；节点自身的引导解析和 iOS 隧道断开期间不属于配置级保证。

## 独立去广告模块（原有功能）

将多个公开规则仓库的 Shadowrocket 广告规则聚合到**一个远程订阅模块**，由 GitHub Actions 自动更新。原来的节点订阅与代理分流配置不需要改变。

## 安装地址

```
https://raw.githubusercontent.com/DanknesSIK/shadowrocket-adblock-auto/main/dist/AllApps-Auto.sgmodule
```

进入 Shadowrocket → 配置 → 模块 → 添加远程模块，粘贴上述地址。保留来源中的 HTTPS 重写需要有效的 HTTPS 解密证书。开启模块后刷新订阅。

聚合器不再保留 PikPak `area_accessible` 地区检测接口的拒绝重写；该接口应通过代理正常请求。其它广告来源开关保持原样。

- [查看生成模块](dist/AllApps-Auto.sgmodule)
- [查看构建报告](dist/build-report.json)
- [查看自动构建](../../actions/workflows/build.yml)
- [调整来源与许可脚本](sources.json)

## 启用的来源

- fmz200/wool_scripts，通用广告规则。
- blackmatrix7/ios_rule_script，补充 URL 重写。
- semomanli/Shadowrocket，小红书独立模块。
- letswish/Shadowrocket-Module，多 App 合集及经过筛选的响应脚本。

知乎独立来源 `semomanli-zhihu` 已停用。综合来源中仍可能包含知乎相关条目。此前暂停的补充来源已恢复，远程脚本开关已启用，继续使用现有脚本文件和服务域名白名单。构建报告记录当前脚本和来源清单。

## 自动更新

工作流 `.github/workflows/build.yml` 在每天北京时间 **11:17 左右** 运行（GitHub 定时任务可能延迟），拉取上游模块、去重、过滤、检查输出并提交 `dist/AllApps-Auto.sgmodule` 与 `dist/build-report.json`。

在 Shadowrocket 中需要**刷新远程模块订阅**才能获取新的生成文件，手机不会随 GitHub 构建立即更新。自动构建失败时原来的生成文件保留。

如需关闭全部第三方 JS：将 `sources.json` 的 `settings.include_remote_scripts` 改为 `false`，提交后等待构建成功，再在 Shadowrocket 刷新订阅。
