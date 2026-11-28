# 本地运行与 GitHub Pages 部署

版本：v1.2 | 适用于开发完成后的静态源码

## 1. 本地预览

直接用浏览器打开 index.html 可作为简易预览，但 file:// 的 LocalStorage 行为因浏览器而异。推荐在项目根目录运行系统已有的 Python 3 静态服务器：

```bash
python3 -m http.server 8000
```

然后打开 http://localhost:8000/；测试入口为 http://localhost:8000/tests/。此命令仅用于本地预览，不是项目运行时依赖，不需要安装 Python 包。部署后不需要 Python。

在可信局域网中可用电脑局域网地址让 iPhone Safari 访问测试页面；测试后停止服务器，不在公共网络暴露个人资料。

## 2. GitHub Pages（仅供用户人工操作）

以下步骤不属于 Codex 开发任务。Codex 不执行 Git 命令、远程仓库操作、GitHub Pages 配置或发布；只检查本地静态兼容性。

1. 创建仓库，例如 income-demo；先检查无真实隐私资料或官方税务截图。
2. 将开发完成的静态文件提交到 main 分支根目录，确保 index.html 与 .nojekyll 存在。
3. 进入仓库 Settings → Pages，在 Build and deployment 中选择 Deploy from a branch。
4. 选择 main 分支与 /(root)，保存配置。
5. 发布成功后，使用仓库 Pages 设置显示的实际站点地址；项目站点一般为 https://<用户名>.github.io/<仓库名>/。
6. 使用 iPhone Safari 验证页面、切换年度、编辑、刷新及汇总；检查静态资源路径均为相对路径。

具体 Pages 可用性取决于仓库设置、账号权限和 GitHub 服务；不需要额外自定义构建工作流。官方参考：<https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>

## 3. 数据与隐私

GitHub Pages 是静态站点托管，不提供本项目的后端、数据库或身份认证。默认发布的站点通常公开可访问；即使仓库访问受限，也不要假定 Pages 同样私有。

录入数据保存在当前浏览器 LocalStorage，不自动同步设备。不要保存真实税务、工资或雇主敏感信息；不要提交本地导出 JSON、截图或私有配置。删除浏览器数据、无痕会话结束或改变站点 origin 可能导致数据不可访问。定期导出演示备份。更改仓库路径但同域时注意命名空间碰撞风险。

部署站点初次访问需联网；没有 Service Worker 时，不承诺关闭网络后重新加载可用。

## 4. 常见问题

- 页面空白：查看控制台和网络面板，确认文件名大小写、脚本加载顺序和相对路径。
- CSS 或 JS 404：检查是否误用了以 / 开头的根路径，以及发布分支和目录。
- 明细刷新丢失：检查 LocalStorage 权限、浏览器是否清理数据、访问 origin 是否改变。
- 汇总错误：运行整数分相关测试，并检查同月多条是否各有独立 ID。
