"""Kalibrlangan tekislik bo‘yicha ekran tasviridan kamera o‘rnini topadi."""

from dataclasses import dataclass
import math

import cv2
import numpy as np

from capture import HEIGHT, WIDTH


def intrinsics(horizontal_fov):
    """O‘yin kamerasi markazi kadr markazida deb olinadi."""
    focal = (WIDTH / 2) / math.tan(math.radians(horizontal_fov / 2))
    return np.array([[focal, 0, WIDTH / 2], [0, focal, HEIGHT / 2], [0, 0, 1]])


def ground_pose(homography, camera):
    """Xarita → ekran proyeksiyasidan kameraning xaritadagi markazini oladi."""
    normalized = np.linalg.solve(camera, homography)
    first, second, translation = normalized.T
    first_norm, second_norm = np.linalg.norm(normalized[:, :2], axis=0)
    scale = (first_norm + second_norm) / 2
    if scale < 1e-9:
        return None

    # Tekislik metr jihatidan mos bo‘lsa, birinchi ikki ustun ortogonal.
    skew = abs(first @ second) / (first_norm * second_norm)
    if skew > 0.24 or abs(first_norm - second_norm) / scale > 0.24:
        return None

    sign = 1 if translation[2] >= 0 else -1
    first, second, translation = (
        vector * sign / scale for vector in (first, second, translation)
    )
    approximate = np.column_stack((first, second, np.cross(first, second)))
    left, _, right = np.linalg.svd(approximate)
    rotation = left @ right
    return -rotation.T @ translation


def feature_mask():
    """Joystick, nishon, qurol va o‘zgaruvchan HUD joylarini chetlab o‘tadi."""
    mask = np.full((HEIGHT, WIDTH), 255, np.uint8)
    hud = [
        (0, 0, 257, 61), (20, 65, 99, 139), (111, 115, 181, 171),
        (38, 195, 236, 390), (210, 141, 309, 239), (396, 40, 566, 95),
        (544, 12, 960, 70), (464, 198, 496, 233), (709, 149, 809, 246),
        (847, 76, 960, 160), (882, 203, 960, 278),
        (270, 350, 430, 416), (559, 245, 960, 432),
    ]
    for x0, y0, x1, y1 in hud:
        mask[y0:y1, x0:x1] = 0
    return mask


@dataclass
class Reference:
    descriptors: np.ndarray
    image_points: np.ndarray
    from_local: np.ndarray
    origin: np.ndarray
    height: float
    wall_axis: np.ndarray | None
    approximate: bool


class Tracker:
    def __init__(self, horizontal_fov, map_shape):
        self.camera = intrinsics(horizontal_fov)
        self.map_height, self.map_width = map_shape[:2]
        self.sift = cv2.SIFT_create(nfeatures=1400, contrastThreshold=0.012)
        self.dark_gamma = (255 * (np.arange(256) / 255) ** 0.7).astype(np.uint8)
        self.matcher = cv2.BFMatcher(cv2.NORM_L2)
        self.mask = feature_mask()
        self.references = []
        self.last_approximate = False

    def features(self, frame, mask):
        if frame.mean() < 105:
            frame = cv2.LUT(frame, self.dark_gamma)
        return self.sift.detectAndCompute(frame, mask)

    def add(self, frame, image_points, map_points, wall=False, approximate=False, exclude=None):
        image_points = np.asarray(image_points, dtype=np.float64)
        map_points = np.asarray(map_points, dtype=np.float64)
        if image_points.ndim != 2 or image_points.shape[1] != 2:
            raise ValueError("Ekran nuqtalarining formati xato.")
        if cv2.contourArea(cv2.convexHull(image_points.astype(np.float32))) < 1800:
            raise ValueError("Ekrandagi nuqtalarni kengroq joylashtiring.")

        wall_axis = None
        if wall:
            if image_points.shape != (4, 2) or map_points.shape != (2, 2):
                raise ValueError("Devor uchun ekranda 4 va xaritada 2 nuqta kerak.")
            vector = map_points[1] - map_points[0]
            width = float(np.linalg.norm(vector))
            if width < 7:
                raise ValueError("Devorning xaritadagi ikki uchi bir-biriga juda yaqin.")
            wall_axis = vector / width
            origin = map_points[0]
            local = np.float64([[0, 0], [width, 0], [width, 1], [0, 1]])
            from_local, _ = cv2.findHomography(local, image_points, 0)
            if from_local is not None:
                axes = np.linalg.solve(self.camera, from_local)[:, :2]
                norms = np.linalg.norm(axes, axis=0)
                if min(norms) < 1e-9:
                    raise ValueError("Devorning to‘rt burchagini tekshiring.")
                height = norms[1] / norms[0]
                local[:, 1] *= height
                from_local[:, 1] /= height
        else:
            if image_points.shape != map_points.shape or len(image_points) < 4:
                raise ValueError("Kamida to‘rtta mos juft nuqta kerak.")
            if cv2.contourArea(cv2.convexHull(map_points.astype(np.float32))) < 12:
                raise ValueError("Xaritadagi nuqtalarni bir-biridan uzoqroq belgilang.")
            origin = map_points.mean(axis=0)
            local = map_points - origin
            from_local, _ = cv2.findHomography(local, image_points, 0)

        if from_local is None or abs(np.linalg.det(from_local)) < 1e-9:
            raise ValueError("Nuqtalardan tekislik proyeksiyasini hisoblab bo‘lmadi.")
        predicted = cv2.perspectiveTransform(local[None], from_local)[0]
        if not np.isfinite(predicted).all() or np.max(np.linalg.norm(predicted - image_points, axis=1)) > 9:
            raise ValueError("Juft nuqtalar bir tekislikka mos kelmadi.")

        pose = ground_pose(from_local, self.camera)
        height_axis = 1 if wall else 2
        if pose is None or not 0.7 < abs(pose[height_axis]) < 100:
            raise ValueError("Xarita va ekran burchaklari mos tushmadi. Belgilangan nuqtalarni tekshiring.")

        plane = np.zeros_like(self.mask)
        boundary = cv2.convexHull(np.rint(image_points).astype(np.int32))
        cv2.fillConvexPoly(plane, boundary, 255)
        if exclude:
            blocked = [np.asarray(polygon, dtype=np.int32) for polygon in exclude]
            cv2.fillPoly(plane, blocked, 0)
        plane = cv2.bitwise_and(plane, self.mask)
        keypoints, descriptors = self.features(frame, plane)
        if descriptors is None or len(keypoints) < 24:
            raise ValueError("Belgilangan yuzada tafsilot kam. Kengroq yoki naqshli joyni tanlang.")

        self.references.append(Reference(
            descriptors, np.float32([point.pt for point in keypoints]),
            from_local, origin, float(pose[height_axis]), wall_axis, approximate,
        ))

    def locate(self, frame):
        self.last_approximate = False
        keypoints, descriptors = self.features(frame, self.mask)
        if descriptors is None or len(descriptors) < 2:
            return None
        image_points = np.float32([point.pt for point in keypoints])
        candidates = []
        for reference in self.references:
            pairs = self.matcher.knnMatch(reference.descriptors, descriptors, k=2)
            # Har bir joriy nuqta faqat eng yaqin moslik bilan qatnashadi.
            matches = {}
            for pair in pairs:
                if len(pair) != 2:
                    continue
                best, next_best = pair
                old = matches.get(best.trainIdx)
                if best.distance < 0.77 * next_best.distance and (
                    old is None or best.distance < old.distance
                ):
                    matches[best.trainIdx] = best
            if len(matches) < 12:
                continue
            source = reference.image_points[[match.queryIdx for match in matches.values()]]
            target = image_points[list(matches)]
            motion, mask = cv2.findHomography(
                source, target, cv2.RANSAC, 2.7, maxIters=800,
            )
            if motion is None:
                continue
            inliers = mask.ravel().astype(bool)
            count = int(inliers.sum())
            if count < 12 or count / len(matches) < 0.60:
                continue
            source_area = cv2.contourArea(cv2.convexHull(source[inliers]))
            target_area = cv2.contourArea(cv2.convexHull(target[inliers]))
            if min(source_area, target_area) < 650:
                continue

            from_map = motion @ reference.from_local
            # Kamera markazini yaqin koordinatalar tizimida hisoblaymiz.
            pose = ground_pose(from_map, self.camera)
            if pose is None or not np.isfinite(pose).all():
                continue
            if reference.wall_axis is None:
                point = pose[:2] + reference.origin
                height = pose[2]
            else:
                axis = reference.wall_axis
                normal = np.array([-axis[1], axis[0]])
                point = reference.origin + pose[0] * axis + pose[2] * normal
                height = pose[1]
            if not 0.55 < height / reference.height < 1.8:
                continue
            if 0 <= point[0] < self.map_width and 0 <= point[1] < self.map_height:
                candidates.append((count, point, reference.approximate))

        if not candidates:
            return None
        candidates.sort(key=lambda candidate: candidate[0], reverse=True)
        strength, point, approximate = candidates[0]
        for other_strength, other_point, _ in candidates[1:]:
            if other_strength >= 0.8 * strength and np.linalg.norm(other_point - point) > 22:
                return None
        self.last_approximate = approximate
        return point
