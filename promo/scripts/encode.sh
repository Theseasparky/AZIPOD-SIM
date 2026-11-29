#!/bin/sh
# frames/<shot>/NNNN.jpg -> public/clips/<shot>.mp4 (30 fps, H.264, near-lossless so the final render is the only real encode)
set -e
FR=${1:-frames}; mkdir -p public/clips
for d in "$FR"/s*/; do n=$(basename "$d"); [ -e "$d/0000.jpg" ] || continue; ffmpeg -y -v error -framerate 30 -i "$d/%04d.jpg" -c:v libx264 -preset slow -crf 17 -pix_fmt yuv420p "public/clips/$n.mp4"; echo "clip $n"; done
