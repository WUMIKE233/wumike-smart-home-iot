# WUMIKE 智能家居环境与联动控制平台

## 中文说明

### 1. 项目简介
这是一个面向课程平台部署的 IoT 学生项目，主题为“智能家居环境与联动控制”。

页面展示四类环境传感器数据：

- `temperature` 温度
- `humidity` 湿度
- `light` 光照
- `air_quality` 空气质量

同时提供三个可控设备的真实控制链路：

- `lamp` 主灯照明
- `fan` 空气循环风扇
- `humidifier` 智能加湿器

前端默认进入 MQTT 实时模式，通过 `/latest`、`/history` 和 `/ws/mqtt/WUMIKE` 接入真实数据。用户也可以在系统状态面板手动切换到演示模式；演示数据只在浏览器本地生成，不会写入 SQLite。

首页采用受控全屏分屏滚动体验，支持滚轮、触控滑动、键盘方向键、模块导航和 URL hash 定位；每个模块以一屏展示，页面切换使用深色科技风 slide/fade 转场。

页面内置 `#technical-report` 详细技术报告视图，覆盖项目背景、硬件接入方案、传感器原理、软件架构、接口契约、测试记录和开发过程，可直接使用页面中的“打印报告”按钮打印归档。

项目展示页嵌入了 `assets/mqtt-demo.mp4`，用于展示 MQTT 终端发布数据与前端实时更新的完整演示过程。

仪表盘新增 3D / 伪 3D 房间预览模块：主灯、空气循环风扇和智能加湿器会跟随设备 `actual_state` 展示灯光、扇叶旋转和雾化效果；真实模式下未收到设备回执前只显示待执行提示，不会把前端假装成已成功。

### 2. 目录结构

```text
WUMIKE-project/
├── index.html
├── assets/
│   ├── style.css
│   ├── app.js
│   ├── pet.js
│   ├── mqtt-demo.mp4
│   ├── mqtt-demo-poster.jpg
│   ├── rhodes-logo.png
│   └── pet/
│       ├── pet.json
│       └── spritesheet.webp
├── WUMIKE.py
├── README.md
├── .env.example
└── LICENSE
```

### 3. 平台路径

- 项目公开页：`/project/WUMIKE`
- 详细技术报告：`/project/WUMIKE#technical-report`
- 子应用路径：`/api/student/WUMIKE`
- MQTT 实时推送：`/ws/mqtt/WUMIKE`
- BUG 反馈：<https://github.com/WUMIKE233/wumike-smart-home-iot/issues/new>

### 4. 后端接口

#### 传感器数据

- `GET /api/student/WUMIKE/latest`
  - 返回每种传感器的最新值
- `GET /api/student/WUMIKE/history?limit=50`
  - 返回最近历史记录
- `GET /api/student/WUMIKE/history?limit=50&sensor_type=temperature`
  - 按传感器筛选历史记录
- `GET /api/student/WUMIKE/info`
  - 返回项目元信息、支持的传感器和设备列表
- `GET /api/student/WUMIKE/health`
  - 返回数据库、传感器、设备配置和 `checks` 健康状态数组

#### 控制链路

- `GET /api/student/WUMIKE/controls/status`
  - 查看所有设备当前状态
- `POST /api/student/WUMIKE/controls/command`
  - 创建控制命令
- `GET /api/student/WUMIKE/controls/pending?device_id=lamp`
  - 设备轮询待执行命令
- `POST /api/student/WUMIKE/controls/ack`
  - 设备回执执行结果
- `GET /api/student/WUMIKE/controls/history?limit=10`
  - 查看最近命令历史

### 5. 控制接口请求示例

#### 创建命令

```json
{
  "device_id": "lamp",
  "target_state": "on"
}
```

#### 命令回执

```json
{
  "command_id": 1,
  "status": "executed",
  "actual_state": "on"
}
```

### 6. MQTT 约定

#### Topic 格式

```text
iot/WUMIKE/{device_name}/{sensor_type}
```

推荐设备名使用 `homehub`，例如：

```text
iot/WUMIKE/homehub/temperature
iot/WUMIKE/homehub/humidity
iot/WUMIKE/homehub/light
iot/WUMIKE/homehub/air_quality
```

#### Payload 格式

```json
{
  "value": 26.5,
  "unit": "°C"
}
```

### 7. 设备轮询示例

设备可以定时轮询自己的待执行命令：

```http
GET /api/student/WUMIKE/controls/pending?device_id=fan
```

执行成功后回执：

```http
POST /api/student/WUMIKE/controls/ack
Content-Type: application/json
```

```json
{
  "command_id": 2,
  "status": "executed",
  "actual_state": "on"
}
```

### 8. 本地桥接能力（已集成到 WUMIKE.py）

`WUMIKE.py` 除了作为平台后端子应用，也内置了本地桥接能力。  
当平台导入它时，只会使用 `APIRouter`；当你在本地直接运行它时，它会直接做两件事：

1. 每 5 秒向以下 topic 发布一组模拟的居家环境数据：
   - `iot/WUMIKE/homehub/temperature`
   - `iot/WUMIKE/homehub/humidity`
   - `iot/WUMIKE/homehub/light`
   - `iot/WUMIKE/homehub/air_quality`
2. 每 3 秒轮询一次控制接口，并自动回执：
   - `lamp`
   - `fan`
   - `humidifier`

安装依赖：

```bash
pip install paho-mqtt requests
```

运行：

```bash
export WUMIKE_MQTT_PASSWORD="你的 MQTT 密码"
python WUMIKE.py
```

Windows PowerShell：

```powershell
$env:WUMIKE_MQTT_PASSWORD="你的 MQTT 密码"
python WUMIKE.py
```

开源版本不会提交真实 MQTT 密钥，更多配置项见 `.env.example`。

### 9. 打包部署

在项目目录下打包：

```bash
zip -r project.zip index.html assets/ WUMIKE.py README.md
```

上传到平台后即可通过 `/project/WUMIKE` 访问。

注意：`homehub_bridge.py` 是本地设备/调试脚本，不需要上传到平台 ZIP。

### 10. 开源说明

- 仓库地址：<https://github.com/WUMIKE233/wumike-smart-home-iot>
- BUG 反馈：<https://github.com/WUMIKE233/wumike-smart-home-iot/issues/new>
- 真实 MQTT 密码、`.env`、数据库、压缩包和本地音频文件不会提交到 GitHub。
- 如果需要 BGM，请自行准备音频文件并放到 `assets/bgm-night.mp3`。
- 自定义 Codex 桌宠资源位于 `assets/pet.js` 和 `assets/pet/`。
- 本项目使用 MIT License 开源。

---

## English Guide

### 1. Overview
This is an IoT student project for the course platform. The theme is **smart home environment monitoring and coordinated control**.

The dashboard visualizes four sensor streams:

- `temperature`
- `humidity`
- `light`
- `air_quality`

It also supports a real control workflow for three devices:

- `lamp`
- `fan`
- `humidifier`

The frontend starts in MQTT live mode by default and reads real data from `/latest`, `/history`, and `/ws/mqtt/WUMIKE`. Users can manually switch to demo mode from the runtime status panel; demo data is generated only in the browser and is never written to SQLite.

The homepage uses a controlled full-screen section pager. It supports wheel input, touch swipes, keyboard navigation, module navigation, and URL hash deep links. Each module occupies one viewport with a dark sci-fi slide/fade transition.

The page includes a detailed `#technical-report` view covering project background, hardware integration, sensor principles, software architecture, API contracts, test records, and development history. It can be printed directly from the built-in report toolbar.

The showcase page embeds `assets/mqtt-demo.mp4`, which demonstrates MQTT terminal publishing and frontend live updates in one recording.

The dashboard also includes a 3D / pseudo-3D room preview module. The lamp, circulation fan, and humidifier react to each device `actual_state` with lighting, blade rotation, and mist effects. In live mode, pending commands only show a waiting state until the device acknowledgement arrives.

### 2. Project Structure

```text
WUMIKE-project/
├── index.html
├── assets/
│   ├── style.css
│   ├── app.js
│   ├── pet.js
│   ├── mqtt-demo.mp4
│   ├── mqtt-demo-poster.jpg
│   ├── rhodes-logo.png
│   └── pet/
│       ├── pet.json
│       └── spritesheet.webp
├── WUMIKE.py
├── README.md
├── .env.example
└── LICENSE
```

### 3. Platform Paths

- Public page: `/project/WUMIKE`
- Detailed technical report: `/project/WUMIKE#technical-report`
- Student API base: `/api/student/WUMIKE`
- MQTT WebSocket stream: `/ws/mqtt/WUMIKE`
- Bug reports: <https://github.com/WUMIKE233/wumike-smart-home-iot/issues/new>

### 4. Backend Endpoints

#### Telemetry

- `GET /api/student/WUMIKE/latest`
- `GET /api/student/WUMIKE/history?limit=50`
- `GET /api/student/WUMIKE/history?limit=50&sensor_type=temperature`
- `GET /api/student/WUMIKE/info`
- `GET /api/student/WUMIKE/health`
  - Includes database, sensor, device configuration, and `checks` health status entries

#### Control Flow

- `GET /api/student/WUMIKE/controls/status`
- `POST /api/student/WUMIKE/controls/command`
- `GET /api/student/WUMIKE/controls/pending?device_id=lamp`
- `POST /api/student/WUMIKE/controls/ack`
- `GET /api/student/WUMIKE/controls/history?limit=10`

### 5. Example Control Payloads

#### Create a command

```json
{
  "device_id": "lamp",
  "target_state": "on"
}
```

#### Acknowledge execution

```json
{
  "command_id": 1,
  "status": "executed",
  "actual_state": "on"
}
```

### 6. MQTT Convention

#### Topic format

```text
iot/WUMIKE/{device_name}/{sensor_type}
```

Recommended device name: `homehub`

```text
iot/WUMIKE/homehub/temperature
iot/WUMIKE/homehub/humidity
iot/WUMIKE/homehub/light
iot/WUMIKE/homehub/air_quality
```

#### Payload format

```json
{
  "value": 26.5,
  "unit": "°C"
}
```

### 7. Device Polling Example

Your device can poll pending commands with:

```http
GET /api/student/WUMIKE/controls/pending?device_id=fan
```

Then send an acknowledgement:

```http
POST /api/student/WUMIKE/controls/ack
Content-Type: application/json
```

```json
{
  "command_id": 2,
  "status": "executed",
  "actual_state": "on"
}
```

### 8. Local Bridge Capability

`WUMIKE.py` also includes the local bridge capability. Credentials are read from environment variables so the open-source repository does not expose private keys. When the file is imported by the platform, only the `APIRouter` is used; when you run it locally, it does two jobs:

1. Publishes a smart-home telemetry snapshot every 5 seconds to:
   - `iot/WUMIKE/homehub/temperature`
   - `iot/WUMIKE/homehub/humidity`
   - `iot/WUMIKE/homehub/light`
   - `iot/WUMIKE/homehub/air_quality`
2. Polls the control API every 3 seconds and acknowledges commands for:
   - `lamp`
   - `fan`
   - `humidifier`

Install dependencies:

```bash
pip install paho-mqtt requests
```

Run it:

```bash
export WUMIKE_MQTT_PASSWORD="your_mqtt_password"
python WUMIKE.py
```

On Windows PowerShell:

```powershell
$env:WUMIKE_MQTT_PASSWORD="your_mqtt_password"
python WUMIKE.py
```

See `.env.example` for all supported configuration variables.

### 9. Packaging

Package the project with:

```bash
zip -r project.zip index.html assets/ WUMIKE.py README.md
```

After uploading the ZIP to the platform, open `/project/WUMIKE`.

### 10. Open Source Notes

- Repository: <https://github.com/WUMIKE233/wumike-smart-home-iot>
- Bug reports: <https://github.com/WUMIKE233/wumike-smart-home-iot/issues/new>
- Real MQTT passwords, `.env` files, local databases, ZIP packages, and local audio files are not committed to GitHub.
- To enable BGM in your own deployment, place your own audio file at `assets/bgm-night.mp3`.
- The custom Codex desktop pet lives in `assets/pet.js` and `assets/pet/`.
- This project is released under the MIT License.
