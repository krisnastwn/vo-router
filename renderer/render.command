#!/bin/bash
# macOS: double-click, then drag the project folder into the window and press Enter.
# Homebrew's ffmpeg-full (needed for captions) is not on PATH by itself.
export PATH="$HOME/.pulse/bin:/opt/homebrew/opt/ffmpeg-full/bin:/usr/local/opt/ffmpeg-full/bin:$PATH:/opt/homebrew/bin:/usr/local/bin"
here="$(cd "$(dirname "$0")" && pwd)"
folder="$1"
if [ -z "$folder" ]; then
  echo "Drag the folder with the voice-over, script.txt and clips here, then press Enter:"
  # Without -r, read turns Terminal's "My\ Folder" back into "My Folder".
  read folder
fi
node "$here/render.mjs" "$folder"
