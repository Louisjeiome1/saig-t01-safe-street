"""Object-level proposals. These are visual hints for a human reviewer."""
import math

from vision import box_crop


def hint(kind, region, score, reason):
    return dict(type=kind, score=round(float(score), 4), reason=reason,
                **{k: region[k] for k in ('x', 'y', 'w', 'h')})


def overlaps(first, second):
    dx = min(first['x'] + first['w'], second['x'] + second['w']) - max(first['x'], second['x'])
    dy = min(first['y'] + first['h'], second['y'] + second['h']) - max(first['y'], second['y'])
    return max(0, dx) * max(0, dy) / max(first['w'] * first['h'], 1e-6)


def blades(image, objects, classify):
    # COCO has a generic knife category. Relative visual extent is not a physical length.
    controls = {'umbrella', 'baseball bat', 'tennis racket', 'sandwich', 'hot dog', 'scissors'}
    exclude = [obj for obj in objects if obj['type'] in controls]
    proposals = []
    for box in objects:
        if box['type'] != 'knife':
            continue
        if any(min(overlaps(box, other), overlaps(other, box)) > .6 for other in proposals):
            continue
        if any(overlaps(box, other) > .6 and other['score'] > box['score'] for other in exclude):
            continue
        width, height = box['w'] * image.width, box['h'] * image.height
        extent = math.hypot(width, height) / max(image.size)
        # Retain small, elongated knife candidates for reviewer inspection.
        if extent < .032 or max(width, height) < 18:
            continue
        probs = classify(box_crop(image, box, (-.18, -.18, 1.18, 1.18)))
        tool = float(probs[499] + probs[623])
        if probs[879] > .15 or (box['score'] < .25 and tool < .08):
            continue
        if max(width, height) < 1.6 * min(width, height) and box['score'] < .40 and tool < .12:
            continue
        proposals.append(hint('knife', box, box['score'],
                              f'刀形候选框对角线约占画面长边 {extent:.0%}，请核对实物类别和尺度。'))
        if len(proposals) >= 8:
            break
    if not proposals:
        # A large prop can fill the frame and fail small-object detection.
        scores = classify(image)
        if scores[499] > .55 and not exclude:
            proposals.append(hint('knife', dict(x=0, y=0, w=1, h=1), scores[499],
                                  '整图外形接近宽刃工具，未定位到局部，请人工核实。'))
    return proposals


def items_near_people(image, objects, classify):
    people = sorted((b for b in objects if b['type'] == 'person' and b['h'] * image.height >= 85),
                    key=lambda b: b['h'], reverse=True)[:10]
    proposals = []
    for package in objects:
        if package['type'] not in ('backpack', 'suitcase', 'handbag'):
            continue
        for person in people:
            dx = abs(package['x'] + package['w']/2 - person['x'] - person['w']/2)
            dy = (package['y'] + package['h']/2 - person['y']) / person['h']
            if dx > (package['w'] + person['w']) * .68 or not .15 < dy < 1.05:
                continue
            relative_area = (package['w'] * package['h']) / (person['w'] * person['h'])
            if relative_area >= .65 and package['h'] > .46 * person['h'] and package['score'] >= .45:
                proposals.append(hint('parcel', package, package['score'],
                                      '箱包框面积超过邻近人体框的 65%，请核对实际大小及携带关系。'))
                break
    for person in people:
        x, y, w, h = (person[key] for key in ('x', 'y', 'w', 'h'))
        # Upper region only. No face detector, face features, or demographic categories.
        upper = dict(x=x + w*.13, y=y, w=w*.74, h=min(h*.34, w * image.width / image.height))
        if upper['h'] * image.height > 28:
            probs = classify(box_crop(image, upper))
            # ImageNet ski mask, gas mask. The broad "mask" class also covers half masks.
            cover = max(probs[796], probs[570])
            if cover > .34 and cover > max(probs[518], probs[560], probs[691]):
                proposals.append(hint('cover', upper, cover,
                                      '上部区域出现全覆盖物外形，需复核遮挡范围与停留时长。'))
        # Compare a wide, torso-sized carton candidate against its surroundings.
        radius = min(.48 * h * image.height / image.width, w * 1.25)
        x1, x2 = max(0, x + w/2 - radius), min(1, x + w/2 + radius)
        area = dict(x=x1, y=y + .19*h, w=x2-x1, h=.57*h)
        probs = classify(box_crop(image, area))
        score = max(probs[478], probs[519])
        if score > .48 and not any(p['type'] == 'parcel' and overlaps(area, p) > .28 for p in proposals):
            proposals.append(hint('parcel', area, score,
                                  '躯干周围大范围疑似箱体，候选范围为估计值，请核实是否随身携带。'))
    return proposals


def inspect_items(image, objects, mode, classify):
    if mode == '06':
        return blades(image, objects, classify)
    return items_near_people(image, objects, classify)
