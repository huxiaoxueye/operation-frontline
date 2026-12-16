# 锋线 OPERATION FRONTLINE

现代兵棋推演 —— 纯前端、零依赖、单文件即可在浏览器运行。

- 七阵营（中国 / 美国 / 俄罗斯 / 欧洲 / 日本 / 印度 / 伊朗）不对称对抗
- 六角格战场：地形、视线、射程、情报与战争迷雾、指挥链、补给、电子战、天基能力卡
- 五机型空军（中美具名）：重型隐身战斗机、隐身中型多用途战机、隐身战略轰炸机、电子战飞机、空中预警机；半自动推荐任务与目标，一键执行；显式制空权
- 战斗回放：粒子、屏幕震动、弹坑焦痕、镜头跟随；可缩放拖拽的写实战区地图与小地图

## 直接游玩

打开 [`dist/index.html`](dist/index.html) 即可（单文件，无外部资源、无需服务器）。

## 仓库结构

```
src/                  源码
  game-core.js        规则与数据（地形、单位、阵营、指令、结算、AI）
  ui.js               界面、渲染、镜头、特效、操作引导
  audio.js            程序化音效（WebAudio，无外部音频）
  index.template.html 页面模板与样式
build.js              把 src/* 内联打包为 dist/index.html
test-logic.js         核心规则纯逻辑回归（node 直跑）
itest.js              无头浏览器交互回归（Edge/Chrome + 原生 CDP，无第三方依赖）
balance-check.js      阵营平衡抽样脚本
docs/                 设计文档（项目总览、规则基准、UI 规范、阵营详表、上手指南等）
dist/index.html       构建产物（可直接游玩）
```

## 构建与测试

```bash
node build.js          # 生成 dist/index.html
node test-logic.js     # 规则逻辑回归（171 项）
node itest.js          # 交互回归（267 项，会重写 shots/*.png）
```

环境：Node.js（内置 `WebSocket`，建议 22+）与 Edge / Chrome。

## 文档

从 [`docs/00-项目总览与文档索引-v1.0.md`](docs/00-项目总览与文档索引-v1.0.md) 开始；
新手建议直接读 [`docs/13-玩家教程与上手指南-v1.0.md`](docs/13-玩家教程与上手指南-v1.0.md)。

## 说明

本项目为虚构的兵棋推演游戏，用于规则与交互的实验与娱乐；其中的阵营数值、编制与剧本均为游戏设定，不代表任何现实军事情报或立场。
