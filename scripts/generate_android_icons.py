import os
from PIL import Image, ImageDraw

MIPMAP_DIR = "android/app/src/main/res"

# Dimensions according to Android Adaptive Icon & Legacy Icon specs
DENSITIES = {
    "mipmap-mdpi": {"foreground": 108, "launcher": 48},
    "mipmap-hdpi": {"foreground": 162, "launcher": 72},
    "mipmap-xhdpi": {"foreground": 216, "launcher": 96},
    "mipmap-xxhdpi": {"foreground": 324, "launcher": 144},
    "mipmap-xxxhdpi": {"foreground": 432, "launcher": 192},
}

maskable_src = Image.open("public/icons/icon-maskable-512.png").convert("RGBA")
std_src = Image.open("public/icons/icon-512.png").convert("RGBA")

def create_rounded_icon(src_img, size, radius_ratio=0.20):
    # 4x supersampling for high-quality antialiasing
    scale = 4
    large_size = size * scale
    img_large = src_img.resize((large_size, large_size), Image.Resampling.LANCZOS)
    
    mask = Image.new("L", (large_size, large_size), 0)
    draw = ImageDraw.Draw(mask)
    r = int(large_size * radius_ratio)
    draw.rounded_rectangle([0, 0, large_size - 1, large_size - 1], radius=r, fill=255)
    
    img_large.putalpha(mask)
    return img_large.resize((size, size), Image.Resampling.LANCZOS)

def create_round_icon(src_img, size):
    # 4x supersampling for circular mask
    scale = 4
    large_size = size * scale
    img_large = src_img.resize((large_size, large_size), Image.Resampling.LANCZOS)
    
    mask = Image.new("L", (large_size, large_size), 0)
    draw = ImageDraw.Draw(mask)
    draw.ellipse([0, 0, large_size - 1, large_size - 1], fill=255)
    
    img_large.putalpha(mask)
    return img_large.resize((size, size), Image.Resampling.LANCZOS)

for folder, sizes in DENSITIES.items():
    target_folder = os.path.join(MIPMAP_DIR, folder)
    os.makedirs(target_folder, exist_ok=True)
    
    # 1. Foreground for adaptive icons (108dp base)
    fg_size = sizes["foreground"]
    fg_img = maskable_src.resize((fg_size, fg_size), Image.Resampling.LANCZOS)
    fg_path = os.path.join(target_folder, "ic_launcher_foreground.png")
    fg_img.save(fg_path, "PNG")
    print(f"Saved {fg_path} ({fg_size}x{fg_size})")
    
    # 2. Legacy launcher icon (squircle / rounded rect)
    launcher_size = sizes["launcher"]
    sq_img = create_rounded_icon(std_src, launcher_size, radius_ratio=0.18)
    sq_path = os.path.join(target_folder, "ic_launcher.png")
    sq_img.save(sq_path, "PNG")
    print(f"Saved {sq_path} ({launcher_size}x{launcher_size})")
    
    # 3. Round launcher icon
    round_img = create_round_icon(maskable_src, launcher_size)
    round_path = os.path.join(target_folder, "ic_launcher_round.png")
    round_img.save(round_path, "PNG")
    print(f"Saved {round_path} ({launcher_size}x{launcher_size})")

# Also update splash screens to match Hearth branding (#fff4e4 background + centered Hearth logo)
BG_COLOR = (255, 244, 228)  # #fff4e4

splash_targets = [
    ("drawable", (480, 320)),
    ("drawable-land-hdpi", (800, 480)),
    ("drawable-land-mdpi", (480, 320)),
    ("drawable-land-xhdpi", (1280, 720)),
    ("drawable-land-xxhdpi", (1600, 960)),
    ("drawable-land-xxxhdpi", (1920, 1280)),
    ("drawable-port-hdpi", (480, 800)),
    ("drawable-port-mdpi", (320, 480)),
    ("drawable-port-xhdpi", (720, 1280)),
    ("drawable-port-xxhdpi", (960, 1600)),
    ("drawable-port-xxxhdpi", (1280, 1920)),
]

for folder, (w, h) in splash_targets:
    target_folder = os.path.join(MIPMAP_DIR, folder)
    if not os.path.exists(target_folder):
        continue
    splash_img = Image.new("RGB", (w, h), BG_COLOR)
    
    # Logo size: ~25-30% of smaller dimension
    logo_dim = min(w, h) // 3
    logo = std_src.resize((logo_dim, logo_dim), Image.Resampling.LANCZOS)
    
    # Center logo
    pos = ((w - logo_dim) // 2, (h - logo_dim) // 2)
    splash_img.paste(logo, pos, mask=logo if logo.mode == 'RGBA' else None)
    
    splash_path = os.path.join(target_folder, "splash.png")
    splash_img.save(splash_path, "PNG")
    print(f"Saved {splash_path} ({w}x{h})")

print("All Android icons and splashes updated successfully!")
