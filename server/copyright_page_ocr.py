import base64
import io
import json
import sys
import traceback

import cv2
import numpy as np
from PIL import Image, ImageOps
from rapidocr_onnxruntime import RapidOCR


def main():
    payload = json.load(sys.stdin)
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(payload["image"])))).convert("RGB")
    max_side = 2600
    scale = min(1.0, max_side / max(image.size))
    if scale < 1.0:
        image = image.resize((round(image.width * scale), round(image.height * scale)), Image.Resampling.LANCZOS)
    array = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
    result, _ = RapidOCR()(array)
    lines = []
    for box, text, score in result or []:
        lines.append({
            "text": str(text).strip(),
            "score": float(score),
            "box": [[float(point[0]), float(point[1])] for point in box],
        })
    lines = [line for line in lines if line["text"]]
    lines.sort(key=lambda line: (min(point[1] for point in line["box"]), min(point[0] for point in line["box"])))
    print("MUSEION_OCR_JSON=" + json.dumps({"lines": lines}, ensure_ascii=False), flush=True)


try:
    main()
except Exception:
    traceback.print_exc()
    print("MUSEION_OCR_ERROR=" + str(sys.exc_info()[1]), flush=True)
    raise SystemExit(1)
