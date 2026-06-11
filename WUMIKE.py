import json
import os
import random
import sqlite3
import sys
import time
from contextlib import closing
from datetime import datetime
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field


router = APIRouter(prefix="/WUMIKE", tags=["WUMIKE"])

SUPPORTED_SENSORS = {
    "temperature": "°C",
    "humidity": "%",
    "light": "lux",
    "air_quality": "AQI",
}

SUPPORTED_DEVICES = {
    "lamp": "主灯照明",
    "fan": "空气循环风扇",
    "humidifier": "智能加湿器",
}

ALLOWED_DEVICE_STATES = {"on", "off"}
ALLOWED_COMMAND_STATUS = {"pending", "executed", "failed"}

MQTT_BROKER = os.getenv("WUMIKE_MQTT_BROKER", "123.207.27.63")
MQTT_TCP_PORT = int(os.getenv("WUMIKE_MQTT_TCP_PORT", "1883"))
MQTT_WS_PORT = int(os.getenv("WUMIKE_MQTT_WS_PORT", "9001"))
MQTT_USERNAME = os.getenv("WUMIKE_MQTT_USERNAME", "WUMIKE")
MQTT_PASSWORD = os.getenv("WUMIKE_MQTT_PASSWORD", "")
MQTT_DEVICE_NAME = os.getenv("WUMIKE_MQTT_DEVICE_NAME", "homehub")
BRIDGE_API_BASE = os.getenv("WUMIKE_BRIDGE_API_BASE", "http://123.207.27.63/api/student/WUMIKE")
BRIDGE_PUBLISH_INTERVAL_SECONDS = float(os.getenv("WUMIKE_BRIDGE_PUBLISH_INTERVAL_SECONDS", "5.0"))
BRIDGE_POLL_INTERVAL_SECONDS = float(os.getenv("WUMIKE_BRIDGE_POLL_INTERVAL_SECONDS", "3.0"))
BRIDGE_HTTP_TIMEOUT_SECONDS = float(os.getenv("WUMIKE_BRIDGE_HTTP_TIMEOUT_SECONDS", "10.0"))

SENSOR_TOPICS = {
    "temperature": (f"iot/{MQTT_USERNAME}/{MQTT_DEVICE_NAME}/temperature", "°C"),
    "humidity": (f"iot/{MQTT_USERNAME}/{MQTT_DEVICE_NAME}/humidity", "%"),
    "light": (f"iot/{MQTT_USERNAME}/{MQTT_DEVICE_NAME}/light", "lux"),
    "air_quality": (f"iot/{MQTT_USERNAME}/{MQTT_DEVICE_NAME}/air_quality", "AQI"),
}

_BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(_BASE, "data")
DB_PATH = os.path.join(DATA_DIR, "WUMIKE.db")


class ControlCommandRequest(BaseModel):
    device_id: Literal["lamp", "fan", "humidifier"]
    target_state: Literal["on", "off"]


class ControlAckRequest(BaseModel):
    command_id: int = Field(gt=0)
    status: Literal["executed", "failed"]
    actual_state: Optional[Literal["on", "off"]] = None
    error_message: Optional[str] = Field(default=None, max_length=240)


class BridgeState:
    def __init__(self) -> None:
        self.device_states: Dict[str, str] = {
            "lamp": "off",
            "fan": "off",
            "humidifier": "off",
        }
        self.telemetry: Dict[str, float] = {
            "temperature": 25.0,
            "humidity": 48.0,
            "light": 260.0,
            "air_quality": 38.0,
        }

    def tick(self) -> Dict[str, float]:
        fan_on = self.device_states["fan"] == "on"
        lamp_on = self.device_states["lamp"] == "on"
        humidifier_on = self.device_states["humidifier"] == "on"

        self.telemetry["temperature"] += random.uniform(-0.25, 0.25)
        self.telemetry["humidity"] += random.uniform(-0.45, 0.45)
        self.telemetry["light"] += random.uniform(-10.0, 10.0)
        self.telemetry["air_quality"] += random.uniform(-1.2, 1.2)

        if fan_on:
            self.telemetry["temperature"] -= 0.25
            self.telemetry["air_quality"] -= 1.0
        else:
            self.telemetry["temperature"] += 0.08

        if humidifier_on:
            self.telemetry["humidity"] += 0.8
        else:
            self.telemetry["humidity"] -= 0.18

        if lamp_on:
            self.telemetry["light"] += 55.0
        else:
            self.telemetry["light"] -= 22.0

        self.telemetry["temperature"] = max(20.0, min(31.5, self.telemetry["temperature"]))
        self.telemetry["humidity"] = max(30.0, min(72.0, self.telemetry["humidity"]))
        self.telemetry["light"] = max(20.0, min(750.0, self.telemetry["light"]))
        self.telemetry["air_quality"] = max(8.0, min(140.0, self.telemetry["air_quality"]))

        return {
            "temperature": round(self.telemetry["temperature"], 1),
            "humidity": round(self.telemetry["humidity"], 1),
            "light": round(self.telemetry["light"]),
            "air_quality": round(self.telemetry["air_quality"], 1),
        }


def now_iso() -> str:
    return datetime.utcnow().replace(microsecond=0).isoformat() + "Z"


def ensure_data_dir() -> None:
    os.makedirs(DATA_DIR, exist_ok=True)


def row_to_dict(row: Optional[sqlite3.Row]) -> Optional[dict]:
    return dict(row) if row is not None else None


def get_db() -> sqlite3.Connection:
    ensure_data_dir()
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS mqtt_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic TEXT,
            payload TEXT,
            device_name TEXT,
            sensor_type TEXT,
            value REAL,
            unit TEXT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS control_commands (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            device_id TEXT NOT NULL,
            target_state TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            actual_state TEXT,
            requested_at TEXT NOT NULL,
            acknowledged_at TEXT,
            source TEXT NOT NULL DEFAULT 'dashboard',
            error_message TEXT
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS device_state (
            device_id TEXT PRIMARY KEY,
            desired_state TEXT NOT NULL DEFAULT 'off',
            actual_state TEXT NOT NULL DEFAULT 'off',
            command_status TEXT NOT NULL DEFAULT 'idle',
            updated_at TEXT,
            last_seen TEXT,
            last_command_id INTEGER
        )
        """
    )
    conn.commit()
    ensure_seed_device_state(conn)
    return conn


def ensure_seed_device_state(conn: sqlite3.Connection) -> None:
    for device_id in SUPPORTED_DEVICES:
      conn.execute(
          """
          INSERT OR IGNORE INTO device_state (
              device_id, desired_state, actual_state, command_status, updated_at, last_seen, last_command_id
          ) VALUES (?, 'off', 'off', 'idle', ?, NULL, NULL)
          """,
          (device_id, now_iso()),
      )
    conn.commit()


def get_device_status(conn: sqlite3.Connection, device_id: str) -> dict:
    row = conn.execute(
        """
        SELECT device_id, desired_state, actual_state, command_status, updated_at, last_seen, last_command_id
        FROM device_state
        WHERE device_id = ?
        """,
        (device_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="设备状态不存在")
    payload = dict(row)
    payload["device_name"] = SUPPORTED_DEVICES.get(device_id, device_id)
    return payload


def validate_sensor_type(sensor_type: Optional[str]) -> None:
    if sensor_type is not None and sensor_type not in SUPPORTED_SENSORS:
        raise HTTPException(status_code=400, detail="不支持的传感器类型")


def validate_device_id(device_id: str) -> None:
    if device_id not in SUPPORTED_DEVICES:
        raise HTTPException(status_code=400, detail="不支持的设备 ID")


@router.get("/latest")
def latest() -> dict:
    with closing(get_db()) as conn:
        result = {}
        for sensor_type, default_unit in SUPPORTED_SENSORS.items():
            row = conn.execute(
                """
                SELECT value, unit, timestamp, device_name
                FROM mqtt_log
                WHERE sensor_type = ?
                ORDER BY id DESC
                LIMIT 1
                """,
                (sensor_type,),
            ).fetchone()
            if row:
                result[sensor_type] = {
                    "value": row["value"],
                    "unit": row["unit"] or default_unit,
                    "time": row["timestamp"],
                    "device_name": row["device_name"],
                }
            else:
                result[sensor_type] = {
                    "value": None,
                    "unit": default_unit,
                    "time": "",
                    "device_name": "homehub",
                }
        return result


@router.get("/history")
def history(
    limit: int = Query(default=50, ge=1, le=200),
    sensor_type: Optional[str] = Query(default=None),
) -> List[dict]:
    validate_sensor_type(sensor_type)
    with closing(get_db()) as conn:
        if sensor_type:
            rows = conn.execute(
                """
                SELECT sensor_type, value, unit, timestamp, device_name
                FROM mqtt_log
                WHERE sensor_type = ?
                ORDER BY id DESC
                LIMIT ?
                """,
                (sensor_type, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT sensor_type, value, unit, timestamp, device_name
                FROM mqtt_log
                WHERE sensor_type IN (?, ?, ?, ?)
                ORDER BY id DESC
                LIMIT ?
                """,
                (*SUPPORTED_SENSORS.keys(), limit),
            ).fetchall()
        return [dict(row) for row in reversed(rows)]


@router.get("/info")
def info() -> dict:
    return {
        "name": "WUMIKE 智能家居环境与联动控制平台",
        "student": "WUMIKE",
        "display_name": "MIKEWU",
        "tech": ["HTML", "CSS", "JavaScript", "FastAPI", "SQLite", "Chart.js"],
        "sensors": [
            {"sensor_type": key, "label": key, "unit": unit}
            for key, unit in SUPPORTED_SENSORS.items()
        ],
        "devices": [
            {"device_id": key, "label": label, "states": sorted(ALLOWED_DEVICE_STATES)}
            for key, label in SUPPORTED_DEVICES.items()
        ],
        "api_base": "/api/student/WUMIKE",
        "project_url": "/project/WUMIKE",
        "mqtt_ws": "/ws/mqtt/WUMIKE",
        "telemetry_topic": "iot/WUMIKE/homehub/{sensor_type}",
    }


@router.get("/health")
def health() -> dict:
    with closing(get_db()) as conn:
        telemetry_rows = conn.execute("SELECT COUNT(*) AS count FROM mqtt_log").fetchone()
        pending_rows = conn.execute(
            "SELECT COUNT(*) AS count FROM control_commands WHERE status = 'pending'"
        ).fetchone()
        device_rows = conn.execute("SELECT COUNT(*) AS count FROM device_state").fetchone()
        latest_row = conn.execute(
            "SELECT timestamp FROM mqtt_log ORDER BY id DESC LIMIT 1"
        ).fetchone()
        checks = [
            {
                "name": "database",
                "status": "ok",
                "message": "SQLite database is reachable",
            },
            {
                "name": "telemetry",
                "status": "ok" if telemetry_rows["count"] else "warn",
                "message": "latest telemetry exists" if telemetry_rows["count"] else "no telemetry has been recorded yet",
            },
            {
                "name": "control_queue",
                "status": "warn" if pending_rows["count"] else "ok",
                "message": f"{pending_rows['count']} pending command(s)",
            },
            {
                "name": "device_state",
                "status": "ok" if device_rows["count"] >= len(SUPPORTED_DEVICES) else "warn",
                "message": f"{device_rows['count']} device state row(s)",
            },
        ]
        return {
            "status": "ok" if all(check["status"] == "ok" for check in checks) else "degraded",
            "time": now_iso(),
            "checks": checks,
            "database": {
                "engine": "sqlite",
                "file": os.path.basename(DB_PATH),
                "telemetry_rows": telemetry_rows["count"],
                "pending_commands": pending_rows["count"],
                "device_state_rows": device_rows["count"],
                "latest_telemetry_at": latest_row["timestamp"] if latest_row else "",
            },
            "supported": {
                "sensors": sorted(SUPPORTED_SENSORS.keys()),
                "devices": sorted(SUPPORTED_DEVICES.keys()),
            },
        }


@router.get("/controls/status")
def controls_status() -> dict:
    with closing(get_db()) as conn:
        rows = conn.execute(
            """
            SELECT device_id, desired_state, actual_state, command_status, updated_at, last_seen, last_command_id
            FROM device_state
            ORDER BY device_id
            """
        ).fetchall()
        devices = []
        for row in rows:
            payload = dict(row)
            payload["device_name"] = SUPPORTED_DEVICES.get(payload["device_id"], payload["device_id"])
            devices.append(payload)
        return {"devices": devices}


@router.post("/controls/command")
def controls_command(payload: ControlCommandRequest) -> dict:
    validate_device_id(payload.device_id)
    if payload.target_state not in ALLOWED_DEVICE_STATES:
        raise HTTPException(status_code=400, detail="不支持的目标状态")

    requested_at = now_iso()
    with closing(get_db()) as conn:
        cursor = conn.execute(
            """
            INSERT INTO control_commands (
                device_id, target_state, status, actual_state, requested_at, acknowledged_at, source, error_message
            ) VALUES (?, ?, 'pending', NULL, ?, NULL, 'dashboard', NULL)
            """,
            (payload.device_id, payload.target_state, requested_at),
        )
        command_id = cursor.lastrowid
        conn.execute(
            """
            UPDATE device_state
            SET desired_state = ?, command_status = 'pending', updated_at = ?, last_command_id = ?
            WHERE device_id = ?
            """,
            (payload.target_state, requested_at, command_id, payload.device_id),
        )
        conn.commit()
        return {
            "message": "命令已加入队列",
            "command_id": command_id,
            "device_status": get_device_status(conn, payload.device_id),
        }


@router.get("/controls/pending")
def controls_pending(device_id: str = Query(...)) -> dict:
    validate_device_id(device_id)
    with closing(get_db()) as conn:
        seen_at = now_iso()
        conn.execute(
            "UPDATE device_state SET last_seen = ? WHERE device_id = ?",
            (seen_at, device_id),
        )
        rows = conn.execute(
            """
            SELECT id, device_id, target_state, status, requested_at
            FROM control_commands
            WHERE device_id = ? AND status = 'pending'
            ORDER BY id ASC
            """,
            (device_id,),
        ).fetchall()
        conn.commit()
        return {
            "device_id": device_id,
            "pending_commands": [
                {
                    "command_id": row["id"],
                    "device_id": row["device_id"],
                    "target_state": row["target_state"],
                    "status": row["status"],
                    "requested_at": row["requested_at"],
                }
                for row in rows
            ],
        }


@router.post("/controls/ack")
def controls_ack(payload: ControlAckRequest) -> dict:
    if payload.status not in ALLOWED_COMMAND_STATUS - {"pending"}:
        raise HTTPException(status_code=400, detail="不支持的命令回执状态")

    acknowledged_at = now_iso()
    with closing(get_db()) as conn:
        command = conn.execute(
            """
            SELECT id, device_id, target_state, status
            FROM control_commands
            WHERE id = ?
            """,
            (payload.command_id,),
        ).fetchone()
        if command is None:
            raise HTTPException(status_code=404, detail="命令不存在")
        if command["status"] != "pending":
            raise HTTPException(status_code=409, detail="命令已被回执")

        actual_state = payload.actual_state or (
            command["target_state"] if payload.status == "executed" else None
        )
        conn.execute(
            """
            UPDATE control_commands
            SET status = ?, actual_state = ?, acknowledged_at = ?, error_message = ?
            WHERE id = ?
            """,
            (payload.status, actual_state, acknowledged_at, payload.error_message, payload.command_id),
        )
        if payload.status == "executed":
            conn.execute(
                """
                UPDATE device_state
                SET actual_state = ?, desired_state = ?, command_status = ?, updated_at = ?, last_seen = ?
                WHERE device_id = ?
                """,
                (actual_state or "off", command["target_state"], payload.status, acknowledged_at, acknowledged_at, command["device_id"]),
            )
        else:
            conn.execute(
                """
                UPDATE device_state
                SET command_status = ?, updated_at = ?, last_seen = ?
                WHERE device_id = ?
                """,
                (payload.status, acknowledged_at, acknowledged_at, command["device_id"]),
            )
        conn.commit()
        return {
            "message": "命令回执已记录",
            "command_id": payload.command_id,
            "device_status": get_device_status(conn, command["device_id"]),
        }


@router.get("/controls/history")
def controls_history(limit: int = Query(default=10, ge=1, le=50)) -> dict:
    with closing(get_db()) as conn:
        rows = conn.execute(
            """
            SELECT
                id AS command_id,
                device_id,
                target_state,
                status,
                actual_state,
                requested_at,
                acknowledged_at,
                error_message
            FROM control_commands
            ORDER BY id DESC
            LIMIT ?
            """,
            (limit,),
        ).fetchall()
        return {
            "commands": [dict(row) for row in rows],
        }


def _require_bridge_dependencies():
    try:
        import paho.mqtt.client as mqtt
    except ImportError as exc:
        raise SystemExit(
            "Missing dependency: paho-mqtt. Install it with `pip install paho-mqtt requests`."
        ) from exc

    try:
        import requests
    except ImportError as exc:
        raise SystemExit(
            "Missing dependency: requests. Install it with `pip install paho-mqtt requests`."
        ) from exc

    return mqtt, requests


class HomeHubBridge:
    def __init__(self) -> None:
        mqtt, requests = _require_bridge_dependencies()
        if not MQTT_PASSWORD:
            raise SystemExit(
                "Missing MQTT password. Set WUMIKE_MQTT_PASSWORD before running the local bridge."
            )
        self.http = requests.Session()
        self.state = BridgeState()
        self.client = mqtt.Client()
        self.client.username_pw_set(MQTT_USERNAME, MQTT_PASSWORD)
        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.last_publish = 0.0
        self.last_poll = 0.0

    def _on_connect(self, _client, _userdata, _flags, rc):
        print(f"[MQTT] connected rc={rc} broker={MQTT_BROKER}:{MQTT_TCP_PORT}")

    def _on_disconnect(self, _client, _userdata, rc):
        print(f"[MQTT] disconnected rc={rc}")

    def connect(self) -> None:
        print("[BOOT] starting WUMIKE integrated homehub bridge")
        print(f"[BOOT] API base: {BRIDGE_API_BASE}")
        print(f"[BOOT] MQTT topic root: iot/{MQTT_USERNAME}/{MQTT_DEVICE_NAME}/...")
        self.client.connect(MQTT_BROKER, MQTT_TCP_PORT, 60)
        self.client.loop_start()

    def publish_snapshot(self) -> None:
        snapshot = self.state.tick()
        for sensor_type, value in snapshot.items():
            topic, unit = SENSOR_TOPICS[sensor_type]
            payload = json.dumps({"value": value, "unit": unit}, ensure_ascii=False)
            info = self.client.publish(topic, payload)
            info.wait_for_publish(timeout=2.0)
            print(f"[PUB] {topic} -> {payload}")

    def poll_control_commands(self) -> None:
        for device_id in SUPPORTED_DEVICES:
            try:
                response = self.http.get(
                    f"{BRIDGE_API_BASE}/controls/pending",
                    params={"device_id": device_id},
                    timeout=BRIDGE_HTTP_TIMEOUT_SECONDS,
                )
                response.raise_for_status()
                payload = response.json()
            except Exception as exc:
                print(f"[HTTP] pending poll failed for {device_id}: {exc}")
                continue

            for command in payload.get("pending_commands", []):
                self.handle_command(device_id, command)

    def handle_command(self, device_id: str, command: dict) -> None:
        command_id = command["command_id"]
        target_state = command["target_state"]
        print(f"[CMD] {device_id} -> {target_state} (command #{command_id})")

        if target_state in ALLOWED_DEVICE_STATES:
            self.state.device_states[device_id] = target_state
            ack_payload = {
                "command_id": command_id,
                "status": "executed",
                "actual_state": target_state,
            }
        else:
            ack_payload = {
                "command_id": command_id,
                "status": "failed",
                "actual_state": self.state.device_states[device_id],
                "error_message": "unsupported target state",
            }

        try:
            response = self.http.post(
                f"{BRIDGE_API_BASE}/controls/ack",
                json=ack_payload,
                timeout=BRIDGE_HTTP_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            print(f"[ACK] command #{command_id} -> {ack_payload['status']}")
        except Exception as exc:
            print(f"[HTTP] ack failed for command #{command_id}: {exc}")

    def run_forever(self) -> None:
        self.connect()
        try:
            while True:
                now = time.monotonic()
                if now - self.last_publish >= BRIDGE_PUBLISH_INTERVAL_SECONDS:
                    self.publish_snapshot()
                    self.last_publish = now

                if now - self.last_poll >= BRIDGE_POLL_INTERVAL_SECONDS:
                    self.poll_control_commands()
                    self.last_poll = now

                time.sleep(0.2)
        except KeyboardInterrupt:
            print("\n[BOOT] stopping bridge")
        finally:
            self.client.loop_stop()
            self.client.disconnect()


def main() -> int:
    HomeHubBridge().run_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
