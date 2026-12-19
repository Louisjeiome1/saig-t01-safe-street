"""Offline image analysis. No filenames, face landmarks or persistent identifiers."""
from __future__ import annotations

from base64 import b64encode
from io import BytesIO
from pathlib import Path
from time import perf_counter

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps, UnidentifiedImageError

MODELS = Path(__file__).resolve().parent / 'models'
# RF-DETR uses original (non-contiguous) COCO category IDs.
CATEGORIES = {
    1: 'person', 2: 'bicycle', 3: 'car', 4: 'motorcycle', 6: 'bus', 8: 'truck',
    27: 'backpack', 28: 'umbrella', 31: 'handbag', 33: 'suitcase', 39: 'baseball bat',
    41: 'skateboard', 43: 'tennis racket', 44: 'bottle', 49: 'knife', 54: 'sandwich',
    58: 'hot dog', 77: 'cell phone', 87: 'scissors',
}
JOINTS = {
    11: 'leftShoulder', 12: 'rightShoulder', 13: 'leftElbow', 14: 'rightElbow',
    15: 'leftWrist', 16: 'rightWrist', 23: 'leftHip', 24: 'rightHip',
    25: 'leftKnee', 26: 'rightKnee', 27: 'leftAnkle', 28: 'rightAnkle',
}
BILINEAR = Image.Resampling.BILINEAR
RGB_MEAN = np.array([.485, .456, .406], dtype=np.float32)
RGB_STD = np.array([.229, .224, .225], dtype=np.float32)
SEARCH_ITEMS = {'backpack', 'handbag', 'suitcase', 'umbrella'}
MAX_PIXELS = 25_000_000
Image.MAX_IMAGE_PIXELS = MAX_PIXELS


def read_image(raw):
    try:
        with Image.open(BytesIO(raw), formats=('JPEG', 'PNG', 'WEBP')) as source:
            if getattr(source, 'is_animated', False):
                raise ValueError('仅支持单幅静态图片，请先将动图拆成独立图片。')
            if source.width * source.height > MAX_PIXELS:
                raise ValueError('图片超过 2500 万像素，请缩小后再导入。')
            if min(source.size) < 16 or max(source.size) > 20 * min(source.size):
                raise ValueError('请使用宽高均不小于 16 像素、长宽比在 20 以内的图片。')
            source.thumbnail((1600, 1600), Image.Resampling.LANCZOS)
            image = ImageOps.exif_transpose(source)
            if 'A' in image.getbands() or 'transparency' in image.info:
                layer = image.convert('RGBA')
                image = Image.new('RGB', layer.size, 'white')
                image.paste(layer, mask=layer.getchannel('A'))
            else:
                image = image.convert('RGB')
            image.info.clear()
            return image
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, SyntaxError) as exc:
        raise ValueError('图片无法读取，请换一张完整的 JPG、PNG 或 WebP 静态图。') from exc


def session(filename):
    settings = ort.SessionOptions()
    settings.intra_op_num_threads = 4
    settings.inter_op_num_threads = 1
    settings.add_session_config_entry('session.intra_op.allow_spinning', '0')
    settings.log_severity_level = 3
    return ort.InferenceSession(str(MODELS / filename), settings, providers=['CPUExecutionProvider'])


def quantized_color(region):
    """Estimate a dominant colour with a smooth neighbourhood across RGB bin edges."""
    pixels = np.asarray(region.resize((16, 16), BILINEAR), dtype=np.int32).reshape(-1, 3)
    # Subsample possible centres only. All pixels vote for nearby colours.
    centres = pixels[::5]
    distances = np.max(np.abs(pixels[:, None] - centres), axis=2)
    weights = np.maximum(0, 56 - distances)
    winner = weights.sum(axis=0).argmax()
    rgb = np.average(pixels, weights=weights[:, winner], axis=0).round().astype(int)
    return '#%02x%02x%02x' % tuple(rgb)


def overlaps_detection(found, kind, x1, y1, x2, y2):
    """Suppress duplicate boxes of one category without merging different objects."""
    area = (x2 - x1) * (y2 - y1)
    for box in found:
        if box['type'] != kind:
            continue
        width = max(0., min(x2, box['x'] + box['w']) - max(x1, box['x']))
        height = max(0., min(y2, box['y'] + box['h']) - max(y1, box['y']))
        intersection = width * height
        if intersection >= .55 * (area + box['w'] * box['h'] - intersection):
            return True
    return False


def merge_views(first, second, unmatched_weight=.75):
    """Fuse a normal and mirrored view while retaining each physical object once."""
    remaining = list(second)
    merged = []
    for item in first:
        choices = [(overlap_ratio(item, other), index)
                   for index, other in enumerate(remaining) if other['type'] == item['type']]
        similarity, index = max(choices, default=(0, None))
        if similarity < .4:
            merged.append({**item, 'score': round(item['score'] * unmatched_weight, 4)})
            continue
        other = remaining.pop(index)
        merged.append({
            **{key: (item[key] + other[key]) / 2 for key in ('x', 'y', 'w', 'h')},
            'type': item['type'], 'score': round((item['score'] + other['score']) / 2, 4),
            'pose': None,
        })
    merged.extend({**item, 'score': round(item['score'] * unmatched_weight, 4)} for item in remaining)
    return merged


def overlap_ratio(first, second):
    width = max(0., min(first['x'] + first['w'], second['x'] + second['w']) -
                max(first['x'], second['x']))
    height = max(0., min(first['y'] + first['h'], second['y'] + second['h']) -
                 max(first['y'], second['y']))
    common = width * height
    return common / max(first['w'] * first['h'] + second['w'] * second['h'] - common, 1e-9)


def proposal_threshold(kind, mode, height):
    if mode in ('01', '05') and kind == 'person':
        return .40 if height < .16 else .32
    if mode == '02':
        return .34
    if mode == '06' and kind == 'knife':
        return .22  # objects.py subsequently checks shape and context.
    if mode in ('07', '09'):
        return .25 if kind in SEARCH_ITEMS else .34
    return .40


def box_crop(image, box, region=(0, 0, 1, 1)):
    left, top, width, height = (box[k] for k in ('x', 'y', 'w', 'h'))
    start_x, start_y, end_x, end_y = region
    x1 = max(0, int((left + start_x * width) * image.width))
    y1 = max(0, int((top + start_y * height) * image.height))
    x2 = min(image.width, max(x1 + 1, round((left + end_x * width) * image.width)))
    y2 = min(image.height, max(y1 + 1, round((top + end_y * height) * image.height)))
    return image.crop((x1, y1, x2, y2))


class Vision:
    def __init__(self, pages):
        self.detector = session('rfdetr_medium.onnx')
        self.pose = session('pose_estimation_mediapipe_2023mar.onnx') if {'03','04'} & set(pages) else None
        self.classifier = session('image_classification_mobilenetv2_2022apr.onnx') if {'06','08'} & set(pages) else None
        self.detect(Image.new('RGB', (640, 420), '#aaaaaa'))
        if self.pose:
            self.landmarks(Image.new('RGB', (128, 256)), dict(x=0, y=0, w=1, h=1))
        if self.classifier:
            self.classify(Image.new('RGB', (224, 224)))

    def detect(self, image, mode=None):
        if mode in ('01', '05', '06', '07', '09'):
            normal = self.detect_view(image, mode)
            mirrored = self.detect_view(image, mode, flip=True)
            # A small knife visible in only one view still needs human review.
            # Preserve that proposal's original detector score in this mode.
            return merge_views(normal, mirrored, unmatched_weight=1 if mode == '06' else .75)
        return self.detect_view(image, mode)

    def detect_view(self, image, mode=None, flip=False):
        # One pass per image. The detector returns normalized cx,cy,w,h.
        resized = image.resize((576, 576), BILINEAR)
        pixels = np.asarray(resized, dtype=np.float32) / 255
        if mode in ('01', '02', '05', '06', '07', '09'):
            pixels = (pixels - RGB_MEAN) / RGB_STD
        if flip:
            pixels = pixels[:, ::-1]
        tensor = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None])
        boxes, logits = self.detector.run(['pred_boxes', 'logits'], {'pixel_values': tensor})
        classes = logits[0].argmax(axis=1)
        scores = 1 / (1 + np.exp(-np.clip(logits[0].max(axis=1), -30, 30)))
        found = []
        for index in scores.argsort()[::-1]:
            score = float(scores[index])
            if score < .22:
                break
            kind = CATEGORIES.get(int(classes[index]))
            if kind is None:
                continue
            cx, cy, w, h = map(float, boxes[0, index])
            if not all(np.isfinite([cx, cy, w, h, score])):
                continue
            if flip:
                cx = 1 - cx
            left, top = max(0., cx - w / 2), max(0., cy - h / 2)
            right, bottom = min(1., cx + w / 2), min(1., cy + h / 2)
            if score < proposal_threshold(kind, mode, bottom - top):
                continue
            if (right - left) * image.width < 2 or (bottom - top) * image.height < 2:
                continue
            if overlaps_detection(found, kind, left, top, right, bottom):
                continue
            found.append(dict(type=kind, score=round(score, 4), x=left, y=top,
                              w=right - left, h=bottom - top, pose=None))
        return found

    def landmarks(self, image, box):
        width, height = box['w'] * image.width, box['h'] * image.height
        if max(width, height) < 44:
            return None
        side = int(max(width, height) * 1.22)
        left = round((box['x'] + box['w'] / 2) * image.width - side / 2)
        top = round((box['y'] + box['h'] / 2) * image.height - side / 2)
        crop = image.crop((left, top, left + side, top + side)).resize((256, 256), BILINEAR)
        # A horizontal pose can be much easier to estimate after a quarter turn.
        rotations = (0, 1, 3) if width > height * 1.08 else (0,)
        best = None
        reliability = .3
        for turns in rotations:
            tensor = np.rot90(np.asarray(crop), turns).astype(np.float32)[None] / 255
            points, presence = self.pose.run(None, {self.pose.get_inputs()[0].name: tensor})[:2]
            probability = float(presence.flat[0])
            if probability < reliability:
                continue
            body = points.reshape(-1, 5)[list(JOINTS)]
            confidence = 1 / (1 + np.exp(-np.clip(body[:, 3:5], -30, 30)))
            result = {}
            for name, point, certainty in zip(JOINTS.values(), body, confidence):
                x, y = float(point[0]) / 256, float(point[1]) / 256
                if turns == 1:
                    x, y = 1 - y, x
                elif turns == 3:
                    x, y = y, 1 - x
                x, y = (left + x * side) / image.width, (top + y * side) / image.height
                score = min(float(certainty.min()), probability) if 0 <= x <= 1 and 0 <= y <= 1 else 0
                result[name] = [round(max(0, min(1, x)), 5), round(max(0, min(1, y)), 5), round(score, 4)]
            best, reliability = result, probability
            if reliability > .95:
                break
        return best

    def classify(self, crop):
        scaled = crop.resize((256, 256), BILINEAR).crop((16, 16, 240, 240))
        rgb = np.asarray(scaled, dtype=np.float32) / 255
        normalized = (rgb - RGB_MEAN) / RGB_STD
        tensor = normalized.astype(np.float32).transpose(2, 0, 1)[None]
        logits = self.classifier.run(None, {self.classifier.get_inputs()[0].name: tensor})[0].ravel()
        scores = np.exp(logits - logits.max())
        return scores / scores.sum()

    def analyze(self, raw, mode, pose=False):
        started = perf_counter()
        image = read_image(raw)
        objects = self.detect(image, mode)
        pose_budget = 12
        for box in objects:
            is_person = box['type'] == 'person'
            if is_person and pose and self.pose and pose_budget:
                pose_budget -= 1
                box['pose'] = self.landmarks(image, box)
            if mode in ('07', '09'):
                if is_person:
                    box['top'] = quantized_color(box_crop(image, box, (.28, .24, .72, .49)))
                    box['bottom'] = quantized_color(box_crop(image, box, (.24, .61, .76, .84)))
                    box['color'] = box['top']
                else:
                    box['color'] = quantized_color(box_crop(image, box, (.2, .2, .8, .8)))
        hints = []
        if mode in ('06', '08') and self.classifier:
            from objects import inspect_items
            hints = inspect_items(image, objects, mode, self.classify)
            if mode == '06':
                objects = [item for item in objects if item['type'] != 'knife']
        buffer = BytesIO()
        image.save(buffer, format='JPEG', quality=91)
        preview = 'data:image/jpeg;base64,' + b64encode(buffer.getvalue()).decode('ascii')
        return dict(width=image.width, height=image.height, preview=preview, objects=objects,
                    hints=hints, inferenceMs=round((perf_counter() - started) * 1000, 2))
