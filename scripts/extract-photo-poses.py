"""Regenerate the 33 MediaPipe landmarks for the original built-in photos."""

import json
from pathlib import Path

import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision
from PIL import Image
import numpy as np

PROJECT = Path(__file__).resolve().parent.parent
SCRIPTS = PROJECT / "scripts"
PUBLIC = PROJECT / "public"
sources = json.loads((SCRIPTS / "photo-sources.json").read_text(encoding="utf-8"))
options = vision.PoseLandmarkerOptions(
    base_options=BaseOptions(model_asset_path=str(PUBLIC / "models" / "pose-full.task")),
    num_poses=1,
)
poses = []
with vision.PoseLandmarker.create_from_options(options) as detector:
    for source in sources:
        image = Image.open(PUBLIC / source["src"]).convert("RGB")
        result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.array(image)))
        if not result.pose_landmarks:
            raise RuntimeError(f"No pose detected in {source['src']}")
        landmarks = [
            {"x": round(p.x, 5), "y": round(p.y, 5), "z": round(p.z, 5), "visibility": round(p.visibility, 4)}
            for p in result.pose_landmarks[0]
        ]
        poses.append({
            **source,
            "aspect": image.width / image.height,
            "source": "builtin",
            "credit": "생성 레퍼런스 · Pose Twin",
            "landmarks": landmarks,
        })
(SCRIPTS / "photo-landmarks.json").write_text(json.dumps(poses, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
