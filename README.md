# Token 计费器 · dsh-round-cost-meter

一个为 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）制作的轻量计费插件。

输入框下方只显示带币种符号的金额（如 `¥2.74`）；点开可以查看**每一轮对话**的合计花费、总费用、使用的模型和 Token 用量。同一轮的多次模型调用、重试和缓存命中会合并计算，不逐步骤刷屏。

- 每轮费用四舍五入到分（两位小数），**总计等于所有轮次已取整费用之和**。
- 默认按 DeepSeek 官方目录价自动区分北京时间的高峰/空闲时段，并内置 2026 年法定节假日。
- 支持中英文界面，支持人民币 `¥` / 美元 `$` 切换，以及按 `provider/model` 自定义单价。
- 全部在本地计算：不发起网络请求，不需要额外账号或密钥，也不注册任何工具或提示词。

![输入框下方的金额按钮](docs/screenshot-dock.png)

![每轮花费对话框](docs/screenshot-dialog.png)

## 安装

要求已安装可用的 DSH，版本满足 `^0.3.0-rc.2`（已在 `0.3.0-rc.2`、`0.3.0-rc.3` 上验证）。

### 方式一：npm（推荐）

已发布到 npm 官方源：[dsh-round-cost-meter](https://www.npmjs.com/package/dsh-round-cost-meter)。

```sh
# Web profile
dsh plugin --profile web add dsh-round-cost-meter

# Desktop profile
dsh plugin --profile desktop add dsh-round-cost-meter
```

也可以指定版本：`dsh plugin --profile desktop add dsh-round-cost-meter@1.0.3`。如果 npm 官方源在你的网络下较慢，可以在命令末尾加 `--registry=https://registry.npmmirror.com`（同步可能有延迟）。

安装完成后重新启动 DSH（或让 DSH 重新加载 profile）。npm 包已内置唯一依赖 `zod`，不需要单独下载依赖或授权构建脚本。

### 方式二：CDN 自包含安装包（无法访问 npm/GitHub 时）

如果 GitHub 在你的网络下无法访问，可以直接从 jsDelivr 安装**自包含 tarball**。包内已经带有唯一依赖 `zod`，安装过程不需要访问 GitHub 或 npm registry，也不需要 npm 账号或构建脚本授权。

```sh
# 默认 Web profile
dsh plugin --profile web add https://cdn.jsdelivr.net/gh/guojun-wu/dsh-round-cost-meter@v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz

# 桌面版 Desktop profile
dsh plugin --profile desktop add https://cdn.jsdelivr.net/gh/guojun-wu/dsh-round-cost-meter@v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz
```

如果 `cdn.jsdelivr.net` 也不可用，可以把域名换成下面任一镜像（文件相同）：

- `gcore.jsdelivr.net`：`https://gcore.jsdelivr.net/gh/guojun-wu/dsh-round-cost-meter@v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz`
- `testingcf.jsdelivr.net`：`https://testingcf.jsdelivr.net/gh/guojun-wu/dsh-round-cost-meter@v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz`
- `gh-proxy.com`：`https://gh-proxy.com/https://raw.githubusercontent.com/guojun-wu/dsh-round-cost-meter/v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz`
- `gh-proxy.org`：`https://gh-proxy.org/https://raw.githubusercontent.com/guojun-wu/dsh-round-cost-meter/v1.0.3/dist/dsh-round-cost-meter-1.0.3.tgz`

也可以先手动下载 `dsh-round-cost-meter-1.0.3.tgz`，再执行本地安装：

```sh
dsh plugin --profile desktop add ./dsh-round-cost-meter-1.0.3.tgz
```

安装包的 SHA-256 记录在 `dist/SHA256SUMS.txt`。安装完成后重新启动 DSH（或让 DSH 重新加载 profile）即可。

### 方式三：从 GitHub 安装（网络可访问 GitHub 时）

在终端执行（桌面版把 `web` 改为 `desktop`，或换成你自己的 profile 名）：

```sh
dsh plugin --profile web add github:guojun-wu/dsh-round-cost-meter
```

```sh
# 例如使用 Desktop profile 时
dsh plugin --profile desktop add github:guojun-wu/dsh-round-cost-meter
```

安装完成后重新启动 DSH（或让 DSH 重新加载 profile）。从 GitHub 源码安装时，Host 依赖 `zod@4.6.6` 由 DSH 的 pnpm 在安装时自动获取；仓库是纯 JavaScript，无需构建步骤，也不需要授权构建脚本。

### 通过插件索引安装

仓库带有 `dsh-plugin` GitHub topic，并已向 [DSH Plugin Hub](https://dsh-plugin.org/) 提交收录申请，会被社区插件目录发现。DSH 官方核心不内置任何默认市场，第三方目录的收录状态以站点为准。npm 包 `dsh-round-cost-meter` 已经发布，支持 npm 源的目录在同步后即可按包名安装。

## 使用

安装并启用插件后，打开任意会话：

1. 输入框下方的状态行会出现一个金币图标和金额，例如 `¥2.74`。
2. 点击金额，打开“Token 计费器”对话框：
   - 顶部是本次会话总花费、总轮数和总 Token 数；
   - 下面按最新在前列出每一轮：`第 N 轮 · 北京时间`、模型、合计 Token 用量和本轮费用；
   - 如果某轮含未配置价格的调用，会单独给出提示，这些调用不计入合计。
3. 点击关闭按钮、按 `Esc` 或点击对话框外部即可关闭；键盘可用 `Tab` 聚焦列表并用方向键 / `PageDown` 浏览较早的轮次。

金额只保留两位小数；界面语言跟随 DSH 的中英文设置切换。

## 计费口径

费用使用提供方上报到持久会话日志的 `usage` 计算。每个 `assistant/message` 以及重试产生的 `assistant/attempt` 按日志回放；同一调用重复上报的相同用量只算一次。每次模型调用先按它结算时刻对应的北京时间时段计价：

> 费用 =（未命中输入 + 缓存写入）× 未命中单价 ÷ 1,000,000  
> ＋ 缓存命中 Token × 缓存命中单价 ÷ 1,000,000  
> ＋ 输出 Token × 输出单价 ÷ 1,000,000

`reasoningTokens` 已包含在输出 Token 中，不重复计费。缓存写入没有单列价格，按未命中价计。

随后把同一轮（同一个 `turn`）内所有已定价调用的费用相加，**按分四舍五入（半分进位）** 得到该轮花费；会话总计是各轮取整后花费的整数分累加。因此不会显示步骤或单次调用的花费，并且界面上的总计始终等于各轮显示值之和。若某一轮中有未定价的调用，它们不参与该轮取整。

### 时段规则

**北京时间（UTC+8）**：周一至周五 09:00–11:59、14:00–17:59 为高峰时段；其余时段、周末及法定节假日全天为空闲时段。默认内置根据[国务院办公厅 2026 年部分节假日安排](https://www.gov.cn/zhengce/zhengceku/202511/content_7047091.htm)整理的 2026 年节假日；之后年份可通过 `holidays` 配置补充。调休上班的周末仍按周末计价。

### 默认单价

内置默认价格按**模型 ID** 匹配，因此无论是 `deepseek-official`（API Key）还是 `deepseek-account`（DeepSeek 账号登录）路由，`deepseek-flash` 等模型都会正常计价。配置了 `provider/model` 精确单价时优先使用精确单价；只写模型名（如 `deepseek-flash`）则作为所有未单独配置的 provider 的回退规则。

每百万 Token，单位：人民币元。

| 模型 ID | 时段 | 缓存命中输入 | 未命中输入 | 输出 |
|---|---|---:|---:|---:|
| `deepseek-flash`、`deepseek-v4-flash`、`deepseek-v4-flash-vision-exp` | 空闲 | 0.02 | 1 | 4 |
| 同上 | 高峰 | 0.04 | 2 | 8 |
| `deepseek-v4-pro` | 空闲 | 0.15 | 4.5 | 13.5 |
| 同上 | 高峰 | 0.30 | 9 | 27 |

以上为 2026-12-16 查询到的 [DeepSeek 官方价格](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/)；官方美元页的对应价格也内置在 `USD` 币种中。价格可能调整，请以官方页面为准。

## 配置

在 DSH 的 profile 配置补丁中用相同 `id` 覆盖 `token-cost-meter` 行的 `config`。`config: {}` 即使用默认值；只写需要改的字段即可。

```yaml
- id: token-cost-meter
  name: dsh-round-cost-meter
  config:
    currency: CNY            # CNY 或 USD；切换后下面的价格都按该币种解释
    prices:                  # 键可以是 "provider/model"（优先）或只写模型名（跨 provider 回退）；每个键替换整组价格
      custom-provider/custom-model:
        offPeak: { cacheHit: 0.10, cacheMiss: 2.0, output: 8.0 }
        peak: { cacheHit: 0.20, cacheMiss: 4.0, output: 16.0 }
      deepseek-official/deepseek-v4-pro:
        offPeak: { cacheHit: 0.15, cacheMiss: 4.5, output: 13.5 }
        peak: { cacheHit: 0.30, cacheMiss: 9.0, output: 27.0 }
    holidays:                # 追加到内置列表的节假日，格式 YYYY-MM-DD（北京时间）
      - '2027-01-01'
```

- `prices` 中每个路由必须同时给出 `offPeak` 和 `peak`，并各含 `cacheHit`、`cacheMiss`、`output` 三个非负数字；无效条目会被忽略并保留该路由的默认值。
- `provider` 必须与请求使用的路由 ID 完全一致（可查看会话的 `request/header` 事件）。
- 当前仅支持人民币 `CNY`（¥）和美元 `USD`（$）两种显示格式。
- 修改价格会重新计价：历史调用按新配置重算，不保留旧金额。由于时段规则依赖调用时刻，价格调整前的历史估算不保证与当时实际账单一致。

## 兼容性、权限与已知限制

- **DSH 版本**：`engines.dsh: ^0.3.0-rc.2`。运行环境为 DSH 自带的 Node.js；在 Windows 上的 DSH Desktop 实测，纯 JavaScript 实现，不包含原生模块。
- **权限**：仅使用 DSH 的 `sessionProjections`（Host）和 `slots` / `locale`（Client）服务；不调用网络，不读取文件，不执行子进程，不发送遥测。
- **估算，不是官方账单**：按目录价和当前配置计算，不含账户优惠、赠送余额、汇率换算或实际结算规则；DeepSeek 的实际扣费以官方账单为准。
- **统计范围**：仅统计会话日志中带提供方 `usage` 的 `assistant/message` / `assistant/attempt`；未上报用量的失败请求或辅助请求不在其中。每个会话独立统计，仅显示当前会话。
- **节假日**：内置仅覆盖 2026 年中国法定节假日；跨年后请通过 `holidays` 补充，或关注后续版本。
- **主题**：界面只使用 DSH 主题变量（`--dsw-alias-*`）；实际截图验证于浅色主题，深色主题按同一组变量适配。

## 开发与测试

```sh
npm install
npm test
```

- `index.js`：Host 插件，注册 `tokenCost` 会话投影（`stateVersion: 2`），所有输入/状态/视图均通过 Zod 校验。
- `pricing.js`：可独立测试的日志折叠、按轮聚合与按分取整逻辑。
- `client.js`：浏览器模块，向 `conversation.composer.dock` 注册金额按钮和详情对话框，只读取 `tokenCost` 投影。
- `test/`：23 项自动化测试，覆盖峰谷时段与节假日、官方单价、跨 provider 模型回退（DeepSeek 账号路由）、精确路由覆盖、缓存/输出计费、按轮聚合、半分进位取整、总计等于各轮之和、重试/重复 usage 去重、未定价路由和 Host 投影校验。

当前版本：`1.0.3`，MIT License。问题与建议请通过本仓库的 Issues 反馈。

## 收录声明

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

DSH Plugin Hub 是社区维护的非官方插件目录；本插件与 DeepSeek AI 无隶属关系。
