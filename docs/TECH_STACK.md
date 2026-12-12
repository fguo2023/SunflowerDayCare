# 技术栈

- 前端使用 React、严格模式的 TypeScript、Vite、React Router 和 Tailwind CSS。PWA 使用 `vite-plugin-pwa`。
- Firebase 相关工具包括模块化 Firebase JS SDK、Firebase CLI、Auth 模拟器和 Firestore 模拟器。
- 测试、检查和自动化使用 Vitest、`@firebase/rules-unit-testing`、Playwright、ESLint、Prettier 和 GitHub Actions。
- 显示屏使用 Web Speech API 或本地音频。

暂定 Node.js 24 LTS 和 Java 21，锁定版本前须核实支持情况。在持续集成中使用 `npm ci`，并锁定相互兼容的依赖版本。类型检查与 Vite 打包分开运行。

## 建议布局

- 应用目录包括 `src/app`、`config`、`features/{auth,parent,teacher,display,pickup,messaging}`、`components`、`hooks`、`types` 和 `utils`。
- 测试目录为 `tests/{unit,security,e2e}`。
- 脚本和图标分别放在 `scripts` 和 `public/icons`。Firebase 配置文件为 `firestore.rules`、`firestore.indexes.json` 和 `firebase.json`。

项目不使用 Spring Boot、Kubernetes、Redis、SQL、短信或付费服务。
