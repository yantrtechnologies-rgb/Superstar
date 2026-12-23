#!/usr/bin/env bash
# Rebuilds every Superstar icon and splash image (website, Android, iOS) from one 1024x1024 picture.
# To change the icon: replace the source picture, run `bash scripts/make-icons.sh` (needs ffmpeg), and commit.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=apps/web/public/brand/superstar-icon-genz-1024.png
SPLASH_BG=0x0a0910
RES=mobile/android/app/src/main/res
IOS=mobile/ios/App/App/Assets.xcassets
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
ff() { ffmpeg -nostdin -v error -y "$@"; }
size() { ff -i "$1" -vf "scale=$2:$2:flags=lanczos" -frames:v 1 "$3"; }

# Rounded-square and round versions with transparent corners.
ff -i "$SRC" -vf "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(230.5-hypot(max(abs(X-511.5)-282,0),max(abs(Y-511.5)-282,0)),0,1)'" -frames:v 1 "$TMP/rounded.png"
ff -i "$SRC" -vf "format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*clip(512-hypot(X-511.5,Y-511.5),0,1)'" -frames:v 1 "$TMP/round.png"
# Android's adaptive icon shows the middle two thirds of its layer, so the picture's edges are extended around it.
ff -i "$SRC" -vf "format=gbrp,pad=1536:1536:256:256,fillborders=256:256:256:256:smear" -frames:v 1 "$TMP/adaptive.png"

# Website
size "$TMP/rounded.png" 64 apps/web/app/icon.png
size "$SRC" 180 apps/web/app/apple-icon.png
cp "$SRC" apps/web/public/brand/superstar-app-icon-1024.png   # older addresses that other sites may still use
cp "$SRC" apps/web/public/superstar-app-icon.png

# Android
while read -r d icon layer; do
  size "$TMP/rounded.png" "$icon" "$RES/mipmap-$d/ic_launcher.png"
  size "$TMP/round.png" "$icon" "$RES/mipmap-$d/ic_launcher_round.png"
  size "$TMP/adaptive.png" "$layer" "$RES/mipmap-$d/ic_launcher_background.png"
done <<< "ldpi 36 81
mdpi 48 108
hdpi 72 162
xhdpi 96 216
xxhdpi 144 324
xxxhdpi 192 432"

# Splash screens: the rounded icon in the middle of the app's dark background, at each file's existing size.
for f in "$RES"/drawable*/splash.png "$IOS"/Splash.imageset/*.png; do
  IFS=, read -r w h < <(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$f" | tr -d '\r')
  short=$(( w < h ? w : h )); part=36
  case "$f" in "$IOS"/*) part=18 ;; esac   # iOS crops the square picture to the phone's shape
  ff -f lavfi -i "color=$SPLASH_BG:s=${w}x${h}" -i "$TMP/rounded.png" \
    -filter_complex "[0]format=gbrp[b];[1]scale=$((short*part/100)):-1:flags=lanczos[i];[b][i]overlay=(W-w)/2:(H-h)/2:format=gbrp,format=rgb24" -frames:v 1 "$TMP/splash.png"
  cp "$TMP/splash.png" "$f"
done

# iOS app icon (no transparency allowed) and the web app manifest icons
ff -i "$SRC" -pix_fmt rgb24 -frames:v 1 "$IOS/AppIcon.appiconset/AppIcon-512@2x.png"
for s in 48 72 96 128 192 256 512; do
  ff -i "$TMP/rounded.png" -vf "scale=$s:$s:flags=lanczos" -c:v libwebp -quality 90 -frames:v 1 "mobile/icons/icon-$s.webp"
done
echo "Icons rebuilt from $SRC"
