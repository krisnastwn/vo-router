#!/bin/bash
# For Intel Macs, where Homebrew builds ffmpeg-full from source. Puts a ready-made ffmpeg
# (with libass, for captions) in ~/.pulse/bin, where the .command files look for it.
set -e
base="https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1"
dir="$HOME/.pulse/bin"
mkdir -p "$dir"
get() {
  echo "Downloading $1..."
  curl -fL --progress-bar "$base/$1-darwin-x64.gz" | gunzip > "$dir/$1.new"
  if [ "$(shasum -a 256 "$dir/$1.new" | cut -d' ' -f1)" != "$2" ]; then
    rm "$dir/$1.new"
    echo "$1: the download does not match, try again"
    exit 1
  fi
  chmod +x "$dir/$1.new"
  mv "$dir/$1.new" "$dir/$1"
}
get ffmpeg ebdddc936f61e14049a2d4b549a412b8a40deeff6540e58a9f2a2da9e6b18894
get ffprobe fa3add0ce901f7241abe0dfc0155d958fc834aca3f8ce61f87cc712ae669c1e0
"$dir/ffmpeg" -hide_banner -filters | grep -q " ass " && echo "Done: ffmpeg can draw captions."
