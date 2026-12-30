"""Index bounding boxes using the same EfficientDet model as the browser."""
from pathlib import Path
import json
from PIL import Image
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"
options = vision.ObjectDetectorOptions(
    base_options=BaseOptions(model_asset_path=str(PUBLIC / "models/objects.tflite")),
    score_threshold=0.42, max_results=8,
)

def detect(detector, image_path):
    image = Image.open(image_path).convert("RGB")
    result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.array(image)))
    boxes = []
    for item in result.detections:
        category = item.categories[0]
        box = item.bounding_box
        w = box.width / image.width
        h = box.height / image.height
        x = box.origin_x / image.width + w / 2
        y = box.origin_y / image.height + h / 2
        if w * h < 0.008 or not (0 < x < 1 and 0 < y < 1):
            continue
        boxes.append(dict(label=category.category_name, confidence=round(category.score, 4),
                          x=round(x, 5), y=round(y, 5), w=round(w, 5), h=round(h, 5)))
    return boxes

if __name__ == "__main__":
    sources = json.loads((ROOT / "scripts/photo-sources.json").read_text())
    sources.extend(json.loads((ROOT / "scripts/object-sources.json").read_text()))
    with vision.ObjectDetector.create_from_options(options) as detector:
        subjects = {item['id']: detect(detector, PUBLIC / item["src"]) for item in sources}
    (ROOT / "scripts/subjects.json").write_text(json.dumps(subjects, indent=2) + "\n")
