# PikPak 普通分流

2026-11-30 已按用户要求撤销 PikPak 专属路由。原专属分组、DoH 绑定、进程规则、STUN IP 和相邻拒绝回退均已移除。

Clash Meta 由原配置的通用规则和主代理决定出口，Shadowrocket 使用 FengGe 的正常分流。原 `FengGe-PikPak-Strict.conf` 地址继续提供正常 FengGe 分流，方便已有订阅更新，专属的默认 REJECT 设置已经撤销。

普通分流允许国内规则匹配的请求直连。此前的强制代理设置已取消，实际登录与出口需要在设备验证。历史提交保留原实现与域名依据。
