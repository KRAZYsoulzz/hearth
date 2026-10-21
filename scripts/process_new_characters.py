import os
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

def cutout(img_path):
    img = Image.open(img_path).convert("RGBA")
    data = np.array(img, dtype=np.float32)
    h, w, _ = data.shape
    r, g, b = data[:, :, 0], data[:, :, 1], data[:, :, 2]

    # Threshold for studio white
    is_white = (r > 235) & (g > 235) & (b > 235)

    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()

    for x in range(w):
        if is_white[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if is_white[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_white[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if is_white[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_white[ny, nx]:
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    # Also detect background between legs / arms if pure white (>245) and not near face center
    for y in range(int(h * 0.15), int(h * 0.95)):
        for x in range(w):
            if not bg_mask[y, x] and r[y, x] > 246 and g[y, x] > 246 and b[y, x] > 246:
                # Avoid eyes
                in_face = (0.35 * w <= x <= 0.65 * w) and (0.10 * h <= y <= 0.32 * h)
                if not in_face:
                    bg_mask[y, x] = True

    # Dilate mask for anti-aliasing edge
    bg_pil = Image.fromarray((bg_mask * 255).astype(np.uint8), mode="L")
    dilated_pil = bg_pil.filter(ImageFilter.MaxFilter(5))
    dilated_mask = np.array(dilated_pil) > 128
    edge_zone = dilated_mask & ~bg_mask

    alpha = np.ones((h, w), dtype=np.float32) * 255.0
    alpha[bg_mask] = 0.0

    min_channel = np.minimum(np.minimum(r, g), b)
    edge_alpha = np.clip((248.0 - min_channel) / 50.0, 0.0, 1.0) * 255.0
    alpha[edge_zone] = np.minimum(alpha[edge_zone], edge_alpha[edge_zone])

    # Un-premultiply white halo
    mask_semi = (alpha > 0) & (alpha < 255)
    alpha_norm = alpha[mask_semi] / 255.0
    for c in range(3):
        channel = data[:, :, c]
        fg = (channel[mask_semi] - 255.0 * (1.0 - alpha_norm)) / np.maximum(alpha_norm, 0.08)
        channel[mask_semi] = np.clip(fg, 0, 255)
        data[:, :, c] = channel

    data[:, :, 3] = alpha
    out_img = Image.fromarray(data.astype(np.uint8), "RGBA")

    # Tight crop
    solid_y, solid_x = np.where(alpha > 15)
    top, bottom = int(solid_y.min()), int(solid_y.max()) + 1
    left, right = int(solid_x.min()), int(solid_x.max()) + 1
    cropped = out_img.crop((left, top, right, bottom))
    return cropped

def make_portrait(cropped_full, size=(512, 512)):
    # Focus on head & shoulders (top ~45% of height)
    cw, ch = cropped_full.size
    head_h = int(ch * 0.45)
    # Center horizontally
    head_crop = cropped_full.crop((0, 0, cw, head_h))
    
    # Crop tightly to head alpha
    data = np.array(head_crop)
    alpha = data[:, :, 3]
    solid_y, solid_x = np.where(alpha > 15)
    if len(solid_y) > 0 and len(solid_x) > 0:
        top, bottom = int(solid_y.min()), int(solid_y.max()) + 1
        left, right = int(solid_x.min()), int(solid_x.max()) + 1
        head_tight = head_crop.crop((left, top, right, bottom))
    else:
        head_tight = head_crop

    hw, hh = head_tight.size
    # Fit into 512x512 square with padding
    target_dim = 440
    scale = target_dim / max(hw, hh)
    nw, nh = int(hw * scale), int(hh * scale)
    resized = head_tight.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", size, (0, 0, 0, 0))
    canvas.paste(resized, ((size[0] - nw) // 2, (size[1] - nh) // 2), resized)
    return canvas

def main():
    brain = r"C:\Users\gagee\.gemini\antigravity\brain\dca172b9-3e35-401d-a04a-05a593a6d778"
    out_dir = r"c:\Users\gagee\Documents\antigravity\bold-meitner\public\avatars"
    os.makedirs(out_dir, exist_ok=True)

    items = [
        ("boy", os.path.join(brain, "character_boy_png_1792561141814.jpg")),
        ("dog", os.path.join(brain, "character_dog_png_1792561155602.jpg")),
        ("cat", os.path.join(brain, "character_cat_white_bg_png_1792561189146.jpg")),
        ("bear", os.path.join(brain, "character_bear_png_1792561207094.jpg")),
        ("bunny", os.path.join(brain, "character_bunny_png_1792561221369.jpg")),
    ]

    for name, path in items:
        print(f"Processing {name} from {path}...")
        cut = cutout(path)
        full_path = os.path.join(out_dir, f"{name}-full.png")
        cut.save(full_path, "PNG", optimize=True)
        print(f"  Saved {full_path} ({cut.size})")

        portrait = make_portrait(cut)
        portrait_path = os.path.join(out_dir, f"{name}.png")
        portrait.save(portrait_path, "PNG", optimize=True)
        print(f"  Saved {portrait_path} ({portrait.size})")

if __name__ == "__main__":
    main()
