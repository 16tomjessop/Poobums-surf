#!/usr/bin/env python3
"""Make the photo and terrain files in maps/ for the spots in app.js.

    pip install numpy scipy pillow rasterio mgrs
    python3 tools/spot-maps/build.py llandudno thespot     # some spots
    python3 tools/spot-maps/build.py                       # every spot

For each spot it writes maps/<id>.webp (5.2 km square photo, north up) and
maps/<id>.js (sea depth, land height and sea outline, read by maps.js).

Sources, all open data on AWS and needing no account:
  photo and coastline  Sentinel-2, the median of up to 36 clear passes, which
                       drops clouds, glint and most breaking waves
  land height          Copernicus DEM, 30 m
  sea depth            Terrain Tiles more than about 1.5 km out. Closer in it is
                       too coarse, so a normal beach slope is fitted to it.
"""
import base64, io, json, math, os, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

os.environ.update(AWS_NO_SIGN_REQUEST='YES', GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', VSI_CACHE='TRUE')
import mgrs
import numpy as np
import rasterio
from PIL import Image, ImageFilter
from rasterio.enums import Resampling
from rasterio.transform import from_origin
from rasterio.vrt import WarpedVRT
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, label, map_coordinates

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'maps'
S2 = 'https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
PHOTO = 5200                    # these three must match maps.js
INNER_N, INNER_DX = 130, 40
OUTER_N, OUTER_DX = 200, 104
YEARS = (2024, 2025, 2026)

# Where the map should sit when the forecast point in app.js isn't by the break.
PLACE = {
    'stfrancisbay': dict(lat=-34.1775, lon=24.8435, facing=50, snap=False),    # Bruce's Beauties side
    'ndesinganepoint': dict(snap=False),    # placed by hand, already exact
    'umzumbe': dict(snap=False),
}
# Beaches steeper than the coarse depths show, going by how little the swell bends there.
DEEPER = {'llandudno': 2.8}
# Shore end and sea end, read off a sharpened Sentinel-2 composite, good to about 10 m.
PIERS = {
    'Bay of Plenty Pier': ((-29.84769, 31.03804), (-29.84753, 31.03980)),
    'North Beach Pier': ((-29.85032, 31.03882), (-29.85019, 31.04084)),
    'New Pier': ((-29.85296, 31.04019), (-29.85278, 31.04187)),
}
GLINT = {'pajezanzibar'}        # sun glint looks like land here, so trust the height map offshore


def spots():
    js = (ROOT / 'app.js').read_text()
    block = js[js.index('const BASE_BREAKS = ['):js.index('\n];')]
    pat = r"id: '([^']+)'.*?lat: (-?[\d.]+), lon: (-?[\d.]+), facing: (\d+)"
    return [dict(id=i, lat=float(a), lon=float(o), facing=float(f)) for i, a, o, f in re.findall(pat, block, re.S)]


def get(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        return r.read()


def move(lat, lon, east, north):
    return lat + north / 110900, lon + east / (111320 * math.cos(math.radians(lat)))


def read(url, at, half, res, how):
    """A square of a remote raster centred on `at`, north up, in metres."""
    n = int(2 * half / res)
    crs = f'+proj=aeqd +lat_0={at[0]} +lon_0={at[1]} +datum=WGS84 +units=m'
    with rasterio.open(url) as src, WarpedVRT(src, crs=crs, transform=from_origin(-half, half, res, res),
                                              width=n, height=n, resampling=how, nodata=0) as v:
        return v.read()


# ---------------------------------------------------------------- terrain
def land_height(at, half, res):
    n = int(2 * half / res)
    z = np.zeros((n, n), 'f4')
    dlat = half / 105000
    dlon = dlat / math.cos(math.radians(at[0]))
    for la in range(math.floor(at[0] - dlat), math.floor(at[0] + dlat) + 1):
        for lo in range(math.floor(at[1] - dlon), math.floor(at[1] + dlon) + 1):
            name = (f"Copernicus_DSM_COG_10_{'N' if la >= 0 else 'S'}{abs(la):02d}_00_"
                    f"{'E' if lo >= 0 else 'W'}{abs(lo):03d}_00_DEM")
            url = f'https://copernicus-dem-30m.s3.amazonaws.com/{name}/{name}.tif'
            try:
                z = np.maximum(z, read(url, at, half, res, Resampling.average)[0])
            except rasterio.errors.RasterioIOError:
                pass                                        # no tile: open sea
    return z


def open_sea(z):
    """Sea-level cells that belong to a large body of water."""
    parts, k = label(z <= 0.3)
    size = np.bincount(parts.ravel(), minlength=k + 1)
    size[0] = 0
    return np.isin(parts, np.where(size > 0.02 * z.size)[0])


def coarse_depth(at, half, res, zoom=10):
    n = int(2 * half / res)
    g = (np.arange(n) + 0.5) * res - half
    lat, lon = move(at[0], at[1], g, -g)
    world = 2 ** zoom * 256
    px = (lon + 180) / 360 * world
    r = np.radians(lat)
    py = (1 - np.log(np.tan(r) + 1 / np.cos(r)) / math.pi) / 2 * world
    x0, x1, y0, y1 = (int(v // 256) for v in (px[0], px[-1], py[0], py[-1]))

    def tile(x, y):
        a = np.array(Image.open(io.BytesIO(get(
            f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{zoom}/{x}/{y}.png'))).convert('RGB')).astype('f4')
        return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    m = np.vstack([np.hstack([tile(x, y) for x in range(x0, x1 + 1)]) for y in range(y0, y1 + 1)])
    grid = np.meshgrid(py - y0 * 256 - 0.5, px - x0 * 256 - 0.5, indexing='ij')
    return np.maximum(-map_coordinates(m, grid, order=1, mode='nearest'), 0)


def sea_depth(sea, res, at, half, deeper=1):
    off = edt(sea) * res - res * 0.4
    known = coarse_depth(at, half, res)
    def around(metres):
        ring = sea & (abs(off - metres) < 150)
        return np.median(known[ring]) if ring.any() else 12
    # Cells near the shore are averaged with land and read too shallow, so the depth 3 km
    # out sets a floor. Swell lines in satellite photos agree better with that.
    at_1km = np.clip(max(around(1000), min(20, around(3000))), 8, 26) * deeper
    beach = at_1km * (np.maximum(off, res * 0.3) / 1000) ** (2 / 3)
    known = gaussian_filter(np.where(sea, known, 0), 2) / np.maximum(gaussian_filter(sea.astype(float), 2), 0.05)
    t = np.clip((off - 800) / 1500, 0, 1)
    return np.where(sea, np.clip(beach * (1 - t) + np.maximum(known, beach * 0.6) * t, 0.5, 400), 0)


def piers_on(at):
    """Piers in the photo, as shares of its width and height."""
    def share(lat, lon):
        return [round(0.5 + (lon - at[1]) * 111320 * math.cos(math.radians(at[0])) / PHOTO, 5),
                round(0.5 - (lat - at[0]) * 110900 / PHOTO, 5)]
    lines = {name: [share(*end) for end in ends] for name, ends in PIERS.items()}
    return [dict(name=n, line=l) for n, l in lines.items() if all(0 < v < 1 for end in l for v in end)]


def encode(sea, depth, height):
    """One byte a cell: 1-127 sea depth to 200 m, 128-255 land height to 1200 m, both square-rooted."""
    wet = np.clip(np.sqrt(depth / 200) * 127, 1, 127)
    dry = 128 + np.clip(np.sqrt(np.maximum(height, 0) / 1200) * 127, 0, 127)
    return base64.b64encode(np.where(sea, wet, dry).round().astype('u1').tobytes()).decode()


# ---------------------------------------------------------------- photo
def scenes(tile):
    zone, band, square = tile

    def folders(prefix):
        xml = get(f'{S2}?list-type=2&prefix={prefix}&delimiter=/&max-keys=1000').decode()
        return re.findall(r'<CommonPrefixes><Prefix>(.*?)</Prefix>', xml)

    def cloud(path):
        try:
            return json.loads(get(f"{S2}{path}{path.split('/')[-2]}.json"))['properties'].get('eo:cloud_cover', 99), path
        except Exception:
            return 99, path
    months = [m for y in YEARS for m in folders(f'sentinel-s2-l2a-cogs/{zone}/{band}/{square}/{y}/')]
    with ThreadPoolExecutor(32) as ex:
        paths = [p for f in ex.map(folders, months) for p in f]
        return [p for c, p in sorted(ex.map(cloud, paths)) if c < 15]


def tiles_near(at):
    """Tiles overlap, and their band letter doesn't always follow the point's, so try the neighbours."""
    found = []
    for east, north in ((0, 0), (-12000, 0), (0, 12000), (-12000, 12000)):
        name = mgrs.MGRS().toMGRS(*move(*at, east, north), MGRSPrecision=0)
        zone, band, square = int(name[:-3]), name[-3], name[-2:]
        letters = 'CDEFGHJKLMNPQRSTUVWX'
        i = letters.index(band)
        for b in (band, letters[i - 1], letters[i + 1]):
            if (zone, b, square) not in found:
                found.append((zone, b, square))
    return found


def passes(at):
    """Clear views of the spot from whichever tile covers it whole."""
    def view(path):
        try:
            scl = read(f'{S2}{path}SCL.tif', at, PHOTO / 2, 20, Resampling.nearest)[0]
            if (scl == 0).mean() > 0.001 or np.isin(scl, [1, 3, 8, 9, 10]).mean() > 0.02:
                return None
            rgb = read(f'{S2}{path}TCI.tif', at, PHOTO / 2, 5, Resampling.cubic)
            bands = [read(f'{S2}{path}{b}.tif', at, PHOTO / 2, 10, Resampling.bilinear)[0] for b in ('B03', 'B11')]
            return rgb, np.stack(bands)
        except rasterio.errors.RasterioIOError:
            return None
    best = []
    for tile in tiles_near(at):
        with ThreadPoolExecutor(12) as ex:
            got = [v for v in ex.map(view, scenes(tile)[:36]) if v]
        if len(got) > len(best):
            best = got
        if len(best) >= 12:
            break
    if not best:
        raise SystemExit('no clear satellite pass found')
    return best


# ---------------------------------------------------------------- one spot
def build(spot):
    place = {**spot, 'snap': True, **PLACE.get(spot['id'], {})}
    lat, lon = place['lat'], place['lon']
    if place['snap']:                                       # pin the nearest shoreline
        z = land_height((lat, lon), 3000, 30)
        sea = open_sea(z)
        c = len(z) // 2
        y, x = (i[c, c] for i in edt(sea if sea[c, c] else ~sea, return_indices=True)[1])
        lat, lon = move(lat, lon, (x - c) * 30, (c - y) * 30)
    a = math.radians(place['facing'])
    at = move(lat, lon, 900 * math.sin(a), 900 * math.cos(a))    # and look out to sea from it

    views = passes(at)
    photo = np.median(np.stack([v[0] for v in views]), 0)
    green, infrared = np.median(np.stack([v[1] for v in views]), 0).astype('f4')

    fine = land_height(at, PHOTO / 2, 10)
    level = fine <= 0.3
    off = edt(level) * 10
    sea = ((green - infrared) / np.maximum(green + infrared, 1) > 0.12) & (infrared < 900) & (fine < 6)
    sea |= (off > 60) & (infrared < 500) & (green < 900)    # kelp
    if spot['id'] in GLINT:
        sea |= off > 300
    parts, k = label(sea)                                   # keep water that joins the open sea
    keep = np.bincount(parts[level & (off > 80)], minlength=k + 1) > 200
    keep[0] = False
    sea = keep[parts]
    specks, k = label(~sea)
    small = np.bincount(specks.ravel(), minlength=k + 1) < 4
    small[0] = False
    sea |= small[specks]

    outline = Image.fromarray((sea * 255).astype('u1')).filter(ImageFilter.GaussianBlur(0.8))
    mask = Image.new('LA', outline.size, 255)
    mask.putalpha(outline)
    png = io.BytesIO()
    mask.save(png, 'PNG', optimize=True)

    f = INNER_DX // 10
    blocks = lambda v: v.reshape(INNER_N, f, INNER_N, f).mean((1, 3))
    near = blocks(sea) > 0.5
    wide = land_height(at, OUTER_N * OUTER_DX / 2, OUTER_DX)
    wide_sea = open_sea(wide)
    deeper = DEEPER.get(spot['id'], 1)
    data = dict(
        o=encode(wide_sea, sea_depth(wide_sea, OUTER_DX, at, OUTER_N * OUTER_DX / 2, deeper), wide),
        i=encode(near, sea_depth(near, INNER_DX, at, PHOTO / 2, deeper), blocks(fine)),
        m='data:image/png;base64,' + base64.b64encode(png.getvalue()).decode(),
        pin=[round(0.5 - 900 * math.sin(a) / PHOTO, 4), round(0.5 + 900 * math.cos(a) / PHOTO, 4)])
    piers = piers_on(at)
    if piers:
        data['piers'] = piers
    (OUT / f"{spot['id']}.js").write_text(
        f"(window.SPOT_MAPS=window.SPOT_MAPS||{{}})[{json.dumps(spot['id'])}]={json.dumps(data, separators=(',', ':'))};\n")

    img = Image.fromarray(((photo / 255) ** 0.88 * 255).astype('u1').transpose(1, 2, 0))
    img = img.filter(ImageFilter.UnsharpMask(1.5, 60, 2)).resize((960, 960), Image.LANCZOS)
    img.save(OUT / f"{spot['id']}.webp", quality=74, method=5)
    print(f"{spot['id']}: {len(views)} passes, {sea.mean():.0%} sea", flush=True)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True)
    wanted = sys.argv[1:]
    every = spots()
    unknown = set(wanted) - {s['id'] for s in every}
    if unknown:
        raise SystemExit(f"not in app.js: {', '.join(sorted(unknown))}")
    for s in every:
        if not wanted or s['id'] in wanted:
            build(s)
