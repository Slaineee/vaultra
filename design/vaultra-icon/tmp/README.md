# Vaultra 图标文件索引

这里保存现有图标的源文件和生成记录。修改本目录的文件不会自动更新应用图标。

## 应用实际使用的文件

- [网页入口](../../../index.html)引用 [public/vaultra-icon.svg](../../../public/vaultra-icon.svg)。它与当前的[圆角预览 SVG](../vaultra-icon.preview.svg)内容相同。
- 桌面程序使用 [src-tauri/icons](../../../src-tauri/icons/) 中的资源。[Tauri 配置](../../../src-tauri/tauri.conf.json)的 `bundle.icon` 列出打包文件，[构建脚本](../../../src-tauri/build.rs)跟踪这些文件的变化。

## 原始资源和生成记录

| 内容 | 文件 |
| --- | --- |
| 完整画布 | [SVG](../vaultra-icon.svg)、[PNG](../vaultra-icon.png)、[分层 SVG](../layers/) |
| 圆角预览 | [SVG](../vaultra-icon.preview.svg)、[PNG](../vaultra-icon.preview.png) |
| 小尺寸预览 | [32 px](work/preview-32.png)、[64 px](work/preview-64.png)、[256 px](work/preview-256.png) |
| 生成记录 | [输入参数](work/spec.json)、[生成报告](reports/style-report.json)、[文件校验](reports/package-verification.json) |

报告中的相对路径以[图标目录](../)为起点。输入参数和报告只描述当时生成的图标。
