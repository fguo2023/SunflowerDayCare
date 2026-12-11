# 架构 v1.1

```mermaid
flowchart TD
 P[家长端 PWA] --> SDK[Firebase JS SDK]
 T[教师端浏览器或 PWA] --> SDK
 D[工作人员显示屏浏览器] --> SDK
 H[Firebase Hosting HTTPS] --> P & T & D
 SDK --> A[Firebase Auth]
 SDK --> F[Firestore 与安全规则]
 G[GitHub Actions 定时清理] --> F
```

Firebase Hosting 提供静态资源，React 在浏览器中运行。Firebase Auth 签发身份令牌，Firestore 安全规则对每次客户端操作执行授权检查。应用保持连接时，`onSnapshot` 提供实时更新。系统无需自建 WebSocket 或 REST 服务器。清理工作由单独授权的可信任务执行。有特权的 IAM 访问会绕过安全规则，必须经过审查。

## 模块与边界

功能模块包括身份验证（`auth`）、家长端（`parent`）、教师端（`teacher`）、显示屏（`display`）、接领（`pickup`）、消息（`messaging`）及后续的管理端（`admin`）。共享内容包括类型化模型、Firebase 配置、路由守卫、连接状态、语音和时间工具。Firebase 调用放在服务模块中，监听器放在 Hook 中，并在组件卸载或切换租户时取消订阅。演示测试数据与生产适配器分开。使用按园所划分的路径，并检查成员资格是否有效。同一 Firebase 项目中的租户隔离需要通过访问控制落实。

## 接领流程

1. 监护人提交事务，安全规则验证接领授权及有效请求锁的唯一性。
2. Firestore 提交事务，教师端和显示屏通过监听器更新。
3. 工作人员核验身份后，以原子操作完成请求并释放锁，监护人随后看到状态。

取消请求时同样以原子操作释放锁。`IDLE` 仅用于界面显示，`ARRIVED` 只能转为 `COMPLETED` 或 `CANCELLED`，终态不可逆。本地乐观快照不能作为送达确认。超时时显示结果未知，并在重试前读取服务端状态核对结果。

## 运行环境

使用本地模拟器（合成数据）及经批准的生产 Spark 项目。无需付费预发布环境。将来可选用 Capacitor 或原生应用分发，目前不依赖这些方式。
